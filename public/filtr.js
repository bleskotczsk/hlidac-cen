// Filtry výsledků: výběr, počty u jednotlivých voleb a řazení. Sdílí server i ukázka v prohlížeči.
import { slovaDotazu } from './varianty.js';

export const PRAZDNY = Object.freeze({ kategorie: [], znacky: [], od: null, do: null, hodnoceni: 0, obchodu: 0, sleva: false, minrok: false });
export const HODNOCENI = [90, 80, 70], OBCHODU = [3, 10, 20];

const castka = v => { const n = Math.round(Number(v)); return v != null && v !== '' && n >= 0 && n < 1e9 ? n : null; };
const texty = (v, n) => (Array.isArray(v) ? v : []).filter(x => typeof x === 'string' && x).slice(0, n).map(x => x.slice(0, 80));
/** Cokoli z adresy nebo z požadavku převede na úplný a bezpečný filtr. */
export function uprav(f = {}) {
  f ??= {};
  let od = castka(f.od), do_ = castka(f.do);
  if (od != null && do_ != null && od > do_) [od, do_] = [do_, od];
  return { kategorie: texty(f.kategorie, 40), znacky: texty(f.znacky, 60), od: od || null, do: do_, hodnoceni: HODNOCENI.includes(Number(f.hodnoceni)) ? Number(f.hodnoceni) : 0, obchodu: OBCHODU.includes(Number(f.obchodu)) ? Number(f.obchodu) : 0, sleva: !!f.sleva, minrok: !!f.minrok };
}
/** Kolik voleb je zapnutých; rozsah ceny je jedna. */
export const kolik = f => f.kategorie.length + f.znacky.length + (f.od != null || f.do != null) + !!f.hodnoceni + !!f.obchodu + f.sleva + f.minrok;

// U pár hlasů procenta nic neznamenají, proto je přitahujeme k průměru
const znamka = x => x.hod ? (x.hod * (x.hlasu || 1) + 78 * 15) / ((x.hlasu || 1) + 15) : 0;
const cislo = (v, jinak) => v ?? jinak;
export const RADIT = {
  nejlevnejsi: (a, b) => cislo(a.od, Infinity) - cislo(b.od, Infinity) || b.obchodu - a.obchodu,
  nejdrazsi: (a, b) => cislo(b.od, -1) - cislo(a.od, -1) || b.obchodu - a.obchodu,
  slevy: (a, b) => (b.pokles ?? 0) - (a.pokles ?? 0) || !!b.minrok - !!a.minrok || b.obchodu - a.obchodu,
  hodnoceni: (a, b) => znamka(b) - znamka(a) || b.obchodu - a.obchodu,
  obchody: (a, b) => (b.obchodu ?? 0) - (a.obchodu ?? 0),
};
const SLOUPCU = 26;
/** Rozložení cen do sloupečků; ceny jdou od desítek po statisíce, proto logaritmicky. */
function rozlozeni(ceny) {
  if (!ceny.length) return null;
  let min = Infinity, max = 0; for (const c of ceny) { if (c < min) min = c; if (c > max) max = c; }
  min = Math.floor(min); max = Math.ceil(max);
  const s = Array(SLOUPCU).fill(0), l = Math.log(Math.max(1, min)), r = Math.log(Math.max(1, max)) - l || 1;
  for (const c of ceny) s[Math.min(SLOUPCU - 1, Math.floor((Math.log(Math.max(1, c)) - l) / r * SLOUPCU))]++;
  return { min, max, sloupce: s };
}
// „Asus“ a „ASUS“ je jedna značka; ukážeme zápis, který je v nabídce nejčastější
const male = new Map(), jako = z => { let k = male.get(z); if (k == null) male.set(z, k = z.toLowerCase()); return k; };
const cesky = new Intl.Collator('cs'), poradi = m => [...m].map(([nazev, pocet]) => ({ nazev, pocet })).sort((a, b) => b.pocet - a.pocet || cesky.compare(a.nazev, b.nazev));

/**
 * Vybere z řady výrobků {kategorie, znacka, od, obchodu, hod, hlasu, pokles, minrok} ty, které sedí na filtr.
 * Počty u voleb říkají, kolik výrobků zbude po jejich zapnutí, takže se počítají bez filtru vlastní skupiny.
 */
export function vyfiltruj(l, filtr, razeni) {
  const f = uprav(filtr), kat = f.kategorie.length ? new Set(f.kategorie) : null, zn = f.znacky.length ? new Set(f.znacky.map(jako)) : null, zapisy = new Map();
  const out = [], pk = new Map(), pz = new Map(), ceny = [], hod = HODNOCENI.map(() => 0), obch = OBCHODU.map(() => 0);
  let sleva = 0, minrok = 0;
  for (const x of l) {
    if (x.znacka) zapisy.set(x.znacka, (zapisy.get(x.znacka) ?? 0) + 1);
    const c = x.od ?? null, sl = x.pokles > 0;
    const m = (kat && !kat.has(x.kategorie) ? 1 : 0) | (zn && !(x.znacka && zn.has(jako(x.znacka))) ? 2 : 0) | (f.od != null && !(c >= f.od) || f.do != null && !(c != null && c <= f.do) ? 4 : 0)
      | (f.hodnoceni && !(x.hod >= f.hodnoceni) ? 8 : 0) | (f.obchodu && !(x.obchodu >= f.obchodu) ? 16 : 0) | (f.sleva && !sl ? 32 : 0) | (f.minrok && !x.minrok ? 64 : 0);
    if (!m) out.push(x);
    if (!(m & ~1) && x.kategorie) pk.set(x.kategorie, (pk.get(x.kategorie) ?? 0) + 1);
    if (!(m & ~2) && x.znacka) { const z = jako(x.znacka); pz.set(z, (pz.get(z) ?? 0) + 1); }
    if (!(m & ~4) && c > 0) ceny.push(c);
    if (!(m & ~8) && x.hod) HODNOCENI.forEach((h, i) => { if (x.hod >= h) hod[i]++; });
    if (!(m & ~16)) OBCHODU.forEach((h, i) => { if (x.obchodu >= h) obch[i]++; });
    if (!(m & ~32) && sl) sleva++;
    if (!(m & ~64) && x.minrok) minrok++;
  }
  // Zvolené volby nesmí z nabídky zmizet, ani když jim filtr vedle vzal všechno zboží
  for (const k of f.kategorie) if (!pk.has(k)) pk.set(k, 0);
  for (const z of f.znacky) if (!pz.has(jako(z))) pz.set(jako(z), 0);
  const zapis = new Map(); for (const [z] of [...zapisy].sort((a, b) => a[1] - b[1])) zapis.set(jako(z), z);
  for (const z of f.znacky) zapis.set(jako(z), z);
  if (RADIT[razeni]) out.sort(RADIT[razeni]);
  return { l: out, moznosti: { kategorie: poradi(pk), znacky: poradi(pz).map(x => ({ ...x, nazev: zapis.get(x.nazev) })), cena: rozlozeni(ceny), hodnoceni: hod, obchodu: obch, sleva, minrok } };
}

// ---------- filtr v adrese stránky: „#hledat?q=notebook&znacka=Asus&do=15000&razeni=nejlevnejsi“
export function doAdresy(f, razeni, vychozi, q) {
  const p = new URLSearchParams(); if (q) p.set('q', q);
  for (const k of f.kategorie) p.append('kategorie', k); for (const z of f.znacky) p.append('znacka', z);
  for (const k of ['od', 'do']) if (f[k] != null) p.set(k, f[k]);
  for (const k of ['hodnoceni', 'obchodu']) if (f[k]) p.set(k, f[k]);
  for (const k of ['sleva', 'minrok']) if (f[k]) p.set(k, '1');
  if (razeni && razeni !== vychozi) p.set('razeni', razeni);
  const s = p.toString(); return s ? '?' + s : '';
}
export function zAdresy(cast) {
  const p = new URLSearchParams(cast);
  return { q: p.get('q') ?? '', razeni: p.get('razeni'), filtr: uprav({ kategorie: p.getAll('kategorie'), znacky: p.getAll('znacka'), od: p.get('od'), do: p.get('do'), hodnoceni: p.get('hodnoceni'), obchodu: p.get('obchodu'), sleva: p.get('sleva') === '1', minrok: p.get('minrok') === '1' }) };
}

// ---------- cena a sleva napsané rovnou do hledání: „notebook do 15 000“, „televize od 5000 do 10000 Kč“, „vysavač ve slevě“
const KOLIK = String.raw`(\d{1,3}(?:[ \u00a0.]\d{3})+|\d+(?:[.,]\d+)?)\s*(kč|korun\S*|czk|tis\S*|k)?(?![\p{L}\d"”×x/])`;
const RE_DO = new RegExp(String.raw`(?<![\p{L}\d])(?:do|pod|max(?:imálně|\.)?|nejvýš|under|below|up to)\s+` + KOLIK, 'iu'), RE_OD = new RegExp(String.raw`(?<![\p{L}\d])(?:od|nad|min(?:imálně|\.)?|aspoň|over|above|from)\s+` + KOLIK, 'iu');
const RE_SLEVA = /(?<![\p{L}\d])(?:ve? (?:slevě|akci)|se slevou|slev[ayu]|zlevněn\S*|akční|on sale|discounted)(?![\p{L}\d])/iu;
export function zDotazu(dotaz) {
  let q = String(dotaz); const f = {};
  for (const [re, k] of [[RE_OD, 'od'], [RE_DO, 'do']]) {
    const m = re.exec(q); if (!m) continue;
    const kc = m[2]?.toLowerCase() ?? '', n = parseFloat(m[1].replace(/[ \u00a0]/g, '').replace(/\.(?=\d{3}(?!\d))/g, '').replace(',', '.')) * (/^(tis|k$)/.test(kc) ? 1000 : 1);
    // „do 65“ je nejspíš velikost nebo úhlopříčka, ne cena
    if (!(n >= 100 || kc)) continue;
    f[k] = Math.round(n); q = q.replace(m[0], ' ');
  }
  const s = q.replace(RE_SLEVA, ' '); if (s !== q && s.trim().length > 1) { f.sleva = true; q = s; }
  q = q.replace(/\s+/g, ' ').trim();
  return Object.keys(f).length && q.length > 1 ? { q, filtr: f } : { q: String(dotaz).trim(), filtr: null };
}

// ---------- doporučené pořadí
/**
 * Pestrý výběr: nejdřív to hlavní, co se hodně prodává, a z každé kategorie po troškách, ať první stránka není samá náplň do tiskárny.
 * Levné drobnosti mají menší váhu, i když je prodává kdekdo.
 */
export function pestre(l) {
  const sk = new Map(), vaha = x => (x.obchodu || 0) * Math.min(1, (x.od ?? 300) / 1500);
  for (const x of l) { const s = sk.get(x.kategorie); if (s) s.push([vaha(x), x]); else sk.set(x.kategorie, [[vaha(x), x]]); }
  const s = [...sk.values()].map(k => ({ k: k.sort((a, b) => b[0] - a[0]), i: 0, v: k[0][0] })), out = [];
  while (s.length) {
    let nej = 0; for (let i = 1; i < s.length; i++) if (s[i].v > s[nej].v) nej = i;
    const y = s[nej]; out.push(y.k[y.i++][1]);
    if (y.i < y.k.length) y.v = y.k[y.i][0] / (1 + y.i * .7); else s.splice(nej, 1);
  }
  return out;
}
/** Hledá se jen značka („samsung“)? Pak dá pestrý výběr lepší přehled než dvacet nejprodávanějších nabíječek. */
export function jenZnacka(l, dotaz) {
  const z = slovaDotazu(dotaz).join(' '), zname = l.filter(x => x.kategorie);
  const je = new Map(), sedi = y => { let v = je.get(y); if (v === undefined) je.set(y, v = slovaDotazu(y).join(' ') === z); return v; };
  return zname.length > 8 && zname.filter(x => x.znacka && sedi(x.znacka)).length > zname.length / 2;
}
