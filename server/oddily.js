// Skládání úvodní stránky a oddělení. Velké oddělení má přes dvě stě tisíc výrobků, proto se tu pracuje rovnou se sloupci čísel
// ze skladu (zbozi.js) a nikde nevzniká objekt na výrobek. Pravidla jsou stejná jako ve filtr.js, který filtruje výsledky hledání.
import { CLOUD } from './db.js';
import { ODDELENI, oddeleniPro, podleNazvu } from '../public/oddeleni.js';
import { uprav, HODNOCENI, OBCHODU } from '../public/filtr.js';
import { S, verze, kategorieZ, znackyZ, vKategorii, zmenyKategorie, novePodleKategorii, zaznam, adresaMista, zlevnene } from './zbozi.js';

/** Prohlížeč pozná oddělení podle názvu kategorie. Kde by se spletl, pošleme mu ho. */
export const jineOddeleni = kat => { const o = kat && oddeleniPro(kat); return o && podleNazvu(kat) !== o ? o.id : undefined; };

/** Kolik prodávaného zboží má která kategorie, od největší: [číslo kategorie, počet]. */
function spocti(nove) {
  const l = [];
  kategorieZ().forEach((nazev, k) => { const { od, do: kon } = vKategorii(k, true); let n = 0; for (let i = od; i < kon; i++) if (S.OB[i]) n++; for (const i of nove.get(k) ?? []) if (S.OB[i]) n++; if (n && nazev) l.push([k, n]); });
  return l.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}
/** Co je na úvodní stránce: oddělení s počty, zlevněné zboží a zboží, které prodává nejvíc obchodů. */
export function slozVyber() {
  const nove = novePodleKategorii(), pocty = spocti(nove), nazvy = kategorieZ(), podle = new Map(), vaha = i => S.OB[i] * Math.min(1, (S.OD[i] || 1e5) / 1e5);
  for (const [k, n] of pocty) {
    const o = oddeleniPro(nazvy[k]); if (!o) continue;
    const s = podle.get(o.id) ?? podle.set(o.id, { id: o.id, pocet: 0, vzor: [], kat: 0 }).get(o.id); s.pocet += n;
    // Z každé kategorie nejvýš jeden, ať není celý výběr z telefonů. Vybíráme ze čtyřiceti největších.
    if (++s.kat <= 40) {
      const { od, do: kon } = vKategorii(k, true); let nej = -1; const zkus = i => { if (S.OB[i] && (nej < 0 || vaha(i) > vaha(nej))) nej = i; };
      for (let i = od; i < Math.min(kon, od + 8); i++) zkus(i); (nove.get(k) ?? []).slice(0, 200).forEach(zkus); if (nej >= 0) s.vzor.push(nej);
    }
  }
  for (const s of podle.values()) s.vzor = s.vzor.sort((a, b) => vaha(b) - vaha(a) || a - b).slice(0, 3);
  const l = ODDELENI.map(o => podle.get(o.id)).filter(Boolean);
  return {
    cas: Date.now(), verze, pocty: pocty.map(([k, n]) => ({ kat: nazvy[k], n })), oddeleni: l.map(s => ({ id: s.id, pocet: s.pocet })),
    slevy: zlevnene().filter(i => S.OB[i] > 2 && oddeleniPro(zaznam(i).kat)).slice(0, 20).map(adresaMista),
    oblibene: [0, 1, 2].flatMap(i => l.map(s => s.vzor[i]).filter(x => x !== undefined)).slice(0, 36).map(adresaMista),
  };
}

// ---------- oddělení
const oddily = new Map(), PLATI = 10 * 60e3, NEJVIC_V_PAMETI = CLOUD ? 3.5e5 : 1e6;
export const zapomenOddily = () => oddily.clear();
/** Pořadí celého oddělení: z každé kategorie po troškách, nejdřív to, co se hodně prodává (pestre ve filtr.js). */
function sloz(id) {
  const nove = novePodleKategorii(), nazvy = kategorieZ(), casti = []; let vse = 0;
  nazvy.forEach((nazev, k) => {
    if (oddeleniPro(nazev)?.id !== id) return; zmenyKategorie(k);
    const { od, do: kon } = vKategorii(k, true), dalsi = nove.get(k) ?? []; let n = 0; for (let i = od; i < kon; i++) if (S.OB[i]) n++; for (const i of dalsi) if (S.OB[i]) n++;
    if (n) casti.push({ k, od, kon, dalsi, n }); vse += n;
  });
  casti.sort((a, b) => b.n - a.n || a.k - b.k);
  // Levné drobnosti mají menší váhu, i když je prodává kdekdo
  const vaha = i => S.OB[i] * Math.min(1, (S.OD[i] || 3e4) / 1.5e5), serazene = new Uint32Array(vse); let misto = 0;
  for (const c of casti) {
    const klice = new Float64Array(c.n), jine = c.dalsi; let n = 0; const pridej = (i, j) => { if (S.OB[i]) klice[n++] = (262143 - Math.round(vaha(i) * 1000)) * 4294967296 + (255 - S.OB[i]) * 16777216 + j; };
    for (let i = c.od; i < c.kon; i++) pridej(i, i - c.od); jine.forEach((i, j) => pridej(i, c.kon - c.od + j)); klice.sort();
    c.zac = misto; for (let x = 0; x < n; x++) { const j = klice[x] % 16777216; serazene[misto++] = j < c.kon - c.od ? c.od + j : jine[j - c.kon + c.od]; }
  }
  // Halda: nahoře je kategorie, která je právě na řadě
  const V = new Float64Array(casti.length), I = new Uint32Array(casti.length), h = Array.from(casti.keys()), pred = (a, b) => V[a] > V[b] || V[a] === V[b] && a < b;
  const dolu = i => { for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < h.length && pred(h[l], h[m])) m = l; if (r < h.length && pred(h[r], h[m])) m = r; if (m === i) return; [h[i], h[m]] = [h[m], h[i]]; i = m; } };
  casti.forEach((c, i) => { V[i] = vaha(serazene[c.zac]); }); for (let i = h.length >> 1; i >= 0; i--) dolu(i);
  const poradi = new Uint32Array(vse), kat = new Uint16Array(vse);
  for (let x = 0; x < vse; x++) { const c = h[0], y = casti[c]; poradi[x] = serazene[y.zac + I[c]++]; kat[x] = c; if (I[c] < y.n) V[c] = vaha(serazene[y.zac + I[c]]) / (1 + I[c] * .7); else { h[0] = h[h.length - 1]; h.length--; } dolu(0); }
  // Dlaždice kategorií: nejprodávanější výrobek každé z nich
  const ukazky = casti.slice(0, 18).map(c => { let nej = -1; for (let i = c.od; i < c.kon; i++) if (S.OB[i] > (nej < 0 ? 0 : S.OB[nej])) nej = i; for (const i of c.dalsi) if (S.OB[i] > (nej < 0 ? 0 : S.OB[nej])) nej = i; return { nazev: nazvy[c.k], odd: jineOddeleni(nazvy[c.k]), pocet: c.n, obrazek: zaznam(nej).obrazek }; });
  return { cas: Date.now(), verze, poradi, kat, kategorie: casti.map(c => nazvy[c.k]), ukazky, vybery: new Map() };
}
function oddil(id) {
  let o = oddily.get(id); if (o && o.verze === verze && o.cas > Date.now() - PLATI) { oddily.delete(id); oddily.set(id, o); return o; }
  oddily.delete(id); oddily.set(id, o = sloz(id)); let n = 0; for (const [k, x] of [...oddily].reverse()) if ((n += x.poradi.length) > NEJVIC_V_PAMETI && k !== id) oddily.delete(k);
  return o;
}
const cesky = new Intl.Collator('cs'), NEJVIC_VOLEB = 2000;
/** Od nejčastější. Vzácných značek bývají v oddělení tisíce, ty se do výběru neposílají. */
const poradiVoleb = l => { l.sort((a, b) => b.pocet - a.pocet); if (l.length > NEJVIC_VOLEB) l = l.filter((x, i) => i < NEJVIC_VOLEB || !x.pocet); return l.sort((a, b) => b.pocet - a.pocet || cesky.compare(a.nazev, b.nazev)); };
let maleZnacky = [], malePro = null;
const maleVse = () => { const z = znackyZ(); if (malePro !== z) { malePro = z; maleZnacky = []; } for (let i = maleZnacky.length; i < z.length; i++) maleZnacky.push(z[i].toLowerCase()); return maleZnacky; };
/** Pořadí pro řazení: jedno číslo na výrobek, menší je dřív. Při shodě rozhoduje počet obchodů a pak pořadí v oddělení. */
const RADIT = {
  nejlevnejsi: i => S.OD[i] ? Math.min(33554430, Math.round(S.OD[i] / 10)) : 33554431, nejdrazsi: i => 33554431 - Math.min(33554431, Math.round(S.OD[i] / 10)),
  slevy: i => 255 - (S.PO[i] & 127) * 2 - (S.PO[i] >> 7), hodnoceni: i => { const h = S.HL[i] || 1; return S.HO[i] ? 33554431 - Math.round((S.HO[i] * h + 1170) / (h + 15) * 3e5) : 33554431; }, obchody: () => 0,
};
/** Vybere z oddělení, co sedí na filtr. Počty u voleb říkají, kolik výrobků zbude po jejich zapnutí, takže se počítají bez filtru vlastní skupiny. */
function vyfiltruj(o, filtr, razeni) {
  const f = uprav(filtr), { poradi, kat } = o, n = poradi.length, { OD, OB, HO, PO, ZN } = S, znacky = znackyZ(), male = maleVse(), jako = z => z.toLowerCase();
  const chceKat = f.kategorie.length ? new Uint8Array(o.kategorie.length) : null; if (chceKat) o.kategorie.forEach((k, i) => { if (f.kategorie.includes(k)) chceKat[i] = 1; });
  const chceZn = f.znacky.length ? new Uint8Array(znacky.length + 1) : null; if (chceZn) { const m = new Set(f.znacky.map(jako)); male.forEach((z, i) => { if (m.has(z)) chceZn[i + 1] = 1; }); }
  const od = f.od != null ? f.od * 100 : 0, do_ = f.do != null ? f.do * 100 : Infinity, cena = f.od != null || f.do != null, out = new Uint32Array(n), vK = new Uint32Array(o.kategorie.length), vZ = new Uint32Array(znacky.length + 1), zapisy = new Uint32Array(znacky.length + 1), hod = HODNOCENI.map(() => 0), obch = OBCHODU.map(() => 0);
  let kolik = 0, sleva = 0, minrok = 0, min = Infinity, max = 0; const ceny = new Uint32Array(n); let cen = 0;
  for (let x = 0; x < n; x++) {
    const i = poradi[x], c = OD[i], z = ZN[i], p = PO[i], b = OB[i], h = HO[i]; zapisy[z]++;
    const m = (chceKat && !chceKat[kat[x]] ? 1 : 0) | (chceZn && !(z && chceZn[z]) ? 2 : 0) | (cena && !(c && c >= od && c <= do_) ? 4 : 0) | (f.hodnoceni && !(h >= f.hodnoceni) ? 8 : 0) | (f.obchodu && !(b >= f.obchodu) ? 16 : 0) | (f.sleva && !(p & 127) ? 32 : 0) | (f.minrok && p < 128 ? 64 : 0);
    if (!m) out[kolik++] = i;
    if (!(m & ~1)) vK[kat[x]]++;
    if (!(m & ~2)) vZ[z]++;
    if (!(m & ~4) && c) { ceny[cen++] = c; if (c < min) min = c; if (c > max) max = c; }
    if (!(m & ~8) && h) for (let j = 0; j < hod.length; j++) if (h >= HODNOCENI[j]) hod[j]++;
    if (!(m & ~16)) for (let j = 0; j < obch.length; j++) if (b >= OBCHODU[j]) obch[j]++;
    if (!(m & ~32) && p & 127) sleva++;
    if (!(m & ~64) && p > 127) minrok++;
  }
  // „Asus“ a „ASUS“ je jedna značka; ukážeme zápis, který je v nabídce nejčastější
  const pz = new Map(), zapis = new Map(), nej = new Map();
  for (let z = 1; z < zapisy.length; z++) if (zapisy[z]) { const k = male[z - 1]; if (zapisy[z] >= (nej.get(k) ?? 0)) { nej.set(k, zapisy[z]); zapis.set(k, znacky[z - 1]); } if (vZ[z]) pz.set(k, (pz.get(k) ?? 0) + vZ[z]); }
  const pk = new Map(); vK.forEach((n, i) => { if (n) pk.set(o.kategorie[i], n); });
  // Zvolené volby nesmí z nabídky zmizet, ani když jim filtr vedle vzal všechno zboží
  for (const k of f.kategorie) if (!pk.has(k)) pk.set(k, 0);
  for (const z of f.znacky) { if (!pz.has(jako(z))) pz.set(jako(z), 0); zapis.set(jako(z), z); }
  let l = out.subarray(0, kolik);
  if (RADIT[razeni]) { const klic = RADIT[razeni], k = Float64Array.from(l, (i, x) => (klic(i) * 256 + 255 - OB[i]) * 1048576 + x).sort(), y = new Uint32Array(kolik); for (let x = 0; x < kolik; x++) y[x] = l[k[x] % 1048576]; l = y; } else l = l.slice();
  return { l, moznosti: { kategorie: poradiVoleb([...pk].map(([nazev, pocet]) => ({ nazev, pocet }))), znacky: poradiVoleb([...pz].map(([k, pocet]) => ({ nazev: zapis.get(k), pocet }))), cena: rozlozeni(ceny, cen, min / 100, max / 100), hodnoceni: hod, obchodu: obch, sleva, minrok } };
}
const SLOUPCU = 26;
/** Rozložení cen do sloupečků; ceny jdou od desítek po statisíce, proto logaritmicky. */
function rozlozeni(ceny, n, min, max) {
  if (!n) return null; min = Math.floor(min); max = Math.ceil(max);
  const s = Array(SLOUPCU).fill(0), l = Math.log(Math.max(1, min)), r = (Math.log(Math.max(1, max)) - l || 1) / SLOUPCU, hranice = Array.from({ length: SLOUPCU - 1 }, (_, i) => Math.exp(l + (i + 1) * r) * 100);
  for (let i = 0; i < n; i++) { let a = 0, b = SLOUPCU - 1; const c = ceny[i]; while (a < b) { const m = (a + b) >> 1; if (c >= hranice[m]) a = m + 1; else b = m; } s[a]++; }
  return { min, max, sloupce: s };
}
/** Stránka oddělení: místa výrobků, počty u filtrů a dlaždice kategorií. Další strana se ptá na totéž co první, proto si pár posledních výběrů pamatujeme. */
export function stranka(id, { filtr = null, razeni = '', od = 0, pocet }) {
  const o = oddil(id), klic = JSON.stringify([uprav(filtr), RADIT[razeni] ? razeni : '']); let v = o.vybery.get(klic);
  if (!v) { v = vyfiltruj(o, filtr, razeni); if (o.vybery.size >= 6) o.vybery.delete(o.vybery.keys().next().value); o.vybery.set(klic, v); }
  return { cas: o.cas, vse: o.poradi.length, celkem: v.l.length, mista: Array.from(v.l.subarray(od, od + pocet)), moznosti: v.moznosti, ukazky: o.ukazky };
}
