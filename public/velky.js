// Celý katalog v ukázce bez serveru. Běží ve vlastním vlákně prohlížeče, ať hledání ve statisících výrobků nezasekne stránku.
// Výrobky z vse-*.json mají název, orientační cenu, počet obchodů a hodnocení; fotky a nabídky obchodů mají jen ty z demo.js.
import { vyfiltruj, pestre, jenZnacka } from './filtr.js';
import { bezDia, slovaDotazu, jeDoplnek, JINAK } from './varianty.js';

// ---------- úsporný zápis dvojkových dat: dva znaky nesou třináct bitů, takže je text o osminu kratší než base64
const ZNAKY = new Uint8Array(128); for (let c = 32, i = 0; c < 127; c++) if (c !== 34 && c !== 92) ZNAKY[c] = i++;
export function bajty(s) {
  const n = s.length, out = new Uint8Array((n >> 1) * 13 + (n & 1) * 6 >> 3); let v = 0, b = 0, j = 0;
  for (let i = 0; i + 1 < n; i += 2) { v |= ZNAKY[s.charCodeAt(i)] * 93 + ZNAKY[s.charCodeAt(i + 1)] << b; b += 13; while (b > 7) { out[j++] = v; v >>>= 8; b -= 8; } }
  if (n & 1 && b + 6 > 7) out[j] = v | ZNAKY[s.charCodeAt(n - 1)] << b;
  return out;
}
export const rozbal = async s => JSON.parse(await new Response(new Blob([bajty(s)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());

// ---------- shoda slov, stejná pro malý i velký seznam
// „kočárek“ a „kočárky“, „strojek“ a „strojky“; u delších slov i uprostřed: „koloběžka“ v „elektrokoloběžky“
export const kmen = w => /\d/.test(w) || w.length < 5 ? w : /e[kc]$/.test(w) && w.length > 6 ? w.slice(0, -2) : w.slice(0, -1);
const tvary = new Map();
export const tvar = w => { let r = tvary.get(w); if (!r) { const k = kmen(w); if (tvary.size > 500) tvary.clear(); tvary.set(w, r = [k.length > 6 && !/\d/.test(k) ? k : ' ' + k, ...(JINAK[w] ?? []).map(j => ' ' + j)]); } return r; };
export const ma = (t, w) => { for (const k of tvar(w)) if (t.includes(k)) return true; return false; };
/** Jak dobře hledání sedí na kategorii; menší číslo je lepší. */
export function shodaKategorie(z, ss, kmeny) {
  // „tablety“ jsou nejdřív tablety, až potom tablety do myčky
  // „telefon“ jsou mobilní telefony, ne dětský telefon; „kolo“ není koloběžka
  const vKat = z.trim().split(' '), sedi = (y, w) => (y.startsWith(kmen(w)) && y.length <= w.length + 3) || !!JINAK[w]?.some(j => y.startsWith(j));
  const kat = vKat.every(y => ss.some(w => sedi(y, w))) ? 5 : !/ (na|pro|k|ke|do) /.test(z) && !/ (detsk|hrack)/.test(z) && ss.every(w => vKat.some(y => sedi(y, w))) ? 4 : ss.some(w => sedi(vKat[0], w)) ? 1 : 0;
  return (jeDoplnek(z, kmeny) ? 4 : 0) - kat;
}
/** Kolik bodů má název: menší číslo je lepší. „zk“ je shoda kategorie, „slov“ počet slov názvu. */
export const bodyNazvu = (zk, ss, t, slov, obchodu) => {
  let vNazvu = 0, presne = 0; for (const w of ss) { if (ma(t, w)) vNazvu++; if (t.includes(` ${w} `)) presne++; }
  return zk + (ss.length - vNazvu) * 2.5 - presne * 1.5 + (vNazvu ? (slov - vNazvu) * .5 + (ma(t.slice(0, 20), ss[0]) ? 0 : 1) : 0) - Math.log2(1 + obchodu) * .45;
};
export const slovaNazvu = s => ` ${bezDia(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;

// ---------- soubory katalogu
const NEJDE = 'Celý katalog se nepodařilo načíst. Zkuste to znovu.';
const stahni = async (f, pokus = 0) => {
  try { const r = await fetch(new URL(f + '.json', import.meta.url)); if (!r.ok) throw 0; return await rozbal(await r.json()); }
  catch { if (pokus > 1) throw new Error(NEJDE); await new Promise(ok => setTimeout(ok, 400 * (pokus + 1))); return stahni(f, pokus + 1); }
};
/** Jeden soubor v paměti: názvy, čísla po sloupcích a „t“, text pro hledání s řádkem na výrobek (začátky řádků drží „s“). */
function kus(d, odd) {
  const n = d.c.length, t = ` ${bezDia(d.n).replace(/[^a-z0-9\n]+/g, ' ').replace(/ ?\n ?/g, ' \n ').trim()} \n`, s = new Uint32Array(n + 1), kat = new Uint16Array(n);
  for (let i = 0, p = 0; i < n; i++) { s[i] = p; p = t.indexOf('\n', p) + 1; } s[n] = t.length;
  let j = 0; d.r.forEach((x, k) => { kat.fill(k, j, j += x); });
  return { odd, n, t, s, kat, k: d.k, kt: d.k.map(slovaNazvu), nazvy: d.n.split('\n'), c: Float32Array.from(d.c), o: Uint16Array.from(d.o), z: d.z, b: Uint16Array.from(d.b), h: Uint8Array.from(d.h), l: Uint32Array.from(d.l), a: d.a, zv: zvlastni(d.a) };
}
const zvlastni = a => new Map(Object.entries(a).map(([i, s]) => [s, Number(i)]));
let prehled_, poradi = [];
export const prehled = () => prehled_ ??= stahni('velky').then(p => { poradi = p.odd.flatMap(([id, , , casti]) => casti.map(([f, n, stupen, v]) => ({ f, n, stupen, v, id, kus: null, p: null }))).sort((a, b) => a.stupen - b.stupen || a.f - b.f); return p; }).catch(e => { prehled_ = null; throw e; });
// Nejvýš šest souborů najednou; co člověk potřebuje hned (oddělení), předbíhá
let bezi = 0; const fronta = [], cekaji = new Set();
function dalsi() {
  while (bezi < 6 && fronta.length) {
    const x = fronta.shift(); bezi++;
    stahni('vse-' + x.f).then(d => { x.kus = kus(d, x.id); x.ok(); }, e => { x.p = null; x.ne(e); }).finally(() => { bezi--; for (const c of [...cekaji]) c(); dalsi(); });
  }
}
function nacti(l, hned) {
  const nove = l.filter(x => !x.p && !x.kus); for (const x of nove) { x.p = new Promise((ok, ne) => { x.ok = ok; x.ne = ne; }); x.p.catch(() => {}); }
  if (hned) { const spis = l.filter(x => fronta.includes(x)); for (const x of spis) fronta.splice(fronta.indexOf(x), 1); fronta.unshift(...spis, ...nove); } else fronta.push(...nove);
  dalsi(); return Promise.all(l.map(x => x.p));
}
const celaPamet = () => poradi.every(x => x.kus), podil = () => { let a = 0, b = 0; for (const x of poradi) { b += x.v; if (x.kus) a += x.v; } return b ? a / b : 1; };
const mame = () => poradi.filter(x => x.kus).map(x => x.kus);
/** Počká, až bude načtených aspoň o třetinu katalogu víc než posledně, nebo až je hotovo. */
async function pokracuj(minule) {
  const vse = nacti(poradi), cil = Math.min(1, minule + .3);
  await new Promise((ok, ne) => { const c = () => { if (podil() >= cil || celaPamet()) { cekaji.delete(c); ok(); } }; cekaji.add(c); vse.catch(e => { cekaji.delete(c); ne(e); }); c(); });
}

// ---------- výrobky
const lehky = (q, i, s) => ({ kategorie: q.k[q.kat[i]], znacka: q.b[i] ? q.z[q.b[i]] : null, od: q.c[i], obchodu: q.o[i], hod: q.h[i] || null, hlasu: q.l[i] || null, pokles: null, minrok: false, q, i, s });
const adresa = (q, i) => q.a[i] ?? q.t.slice(q.s[i] + 1, q.s[i + 1] - 2).replaceAll(' ', '-');
const karta = x => x.q ? { slug: adresa(x.q, x.i), nazev: x.q.nazvy[x.i], kategorie: x.kategorie, od: x.od, obchodu: x.obchodu, odhad: true, znacka: x.znacka, varianta: null, pameti: [], pokles: null, minrok: false, hod: x.hod, hlasu: x.hlasu, obrazek: null } : { maly: x.maly };

/** Všechny výrobky, které mají všechna slova v názvu nebo v kategorii. */
function najdi(ss, trest = 0) {
  // Paměť se píše dohromady i zvlášť: „512gb“ a „512 gb“
  const vzory = ss.map(w => { const g = /^(\d+)(gb|tb)$/.exec(w); return g ? [...tvar(w), ` ${g[1]} ${g[2]} `] : tvar(w); }), kmeny = ss.map(kmen), out = [], body = new Map();
  // Začneme nejdelším slovem, to bývá nejvzácnější; ostatní ověříme jen u toho, co zbylo
  const por = ss.map((w, i) => i).sort((a, b) => ss[b].length - ss[a].length);
  for (const q of mame()) {
    let l = null;
    for (const w of por) {
      const vz = vzory[w], vKat = q.kt.map(t => vz.some(v => t.includes(v)));
      if (l) { l = l.filter(i => vKat[q.kat[i]] || (t => vz.some(v => t.includes(v)))(q.t.slice(q.s[i], q.s[i + 1]))); continue; }
      const je = new Uint8Array(q.n);
      if (vKat.includes(true)) for (let i = 0; i < q.n; i++) if (vKat[q.kat[i]]) je[i] = 1;
      for (const v of vz) for (let i = 0, p = q.t.indexOf(v); p >= 0; p = q.t.indexOf(v, q.s[i])) { while (q.s[i + 1] <= p) i++; je[i++] = 1; if (i >= q.n) break; }
      l = []; for (let i = 0; i < q.n; i++) if (je[i]) l.push(i);
    }
    for (const i of l) {
      const z = q.kt[q.kat[i]], t = q.t.slice(q.s[i], q.s[i + 1] - 1); let slov = -1; for (let p = 0; p < t.length; p++) if (t.charCodeAt(p) === 32) slov++;
      let zk = body.get(z); if (zk === undefined) body.set(z, zk = shodaKategorie(z, ss, kmeny));
      out.push(lehky(q, i, bodyNazvu(zk, ss, t, slov, q.o[i]) + trest));
    }
  }
  return out;
}

let minule = null, oddeleni = new Map();
const strana = (v, od, pocet) => ({ celkem: v.l.length, vysledky: v.l.slice(od, od + pocet).map(karta), moznosti: v.moznosti });
const PRACE = {
  /** Spustí stahování celého katalogu, nikdo na něj nečeká. */
  async priprav() { await prehled(); nacti(poradi).catch(() => {}); return podil(); },
  /** Hledání v tom, co už je načtené. „cekej“ je podíl z minulé odpovědi: počká na další kus. „male“ jsou výrobky s fotkami, které našla stránka. */
  async hledej({ dotazy, male = [], dotaz, filtr, razeni, od = 0, pocet = 24, cekej = null }) {
    await prehled(); if (cekej != null) await pokracuj(cekej); else nacti(poradi).catch(() => {});
    const p = podil(), klic = JSON.stringify([dotazy, male.length, male[0]?.maly, p]);
    if (minule?.klic !== klic) {
      const l = new Map(); for (const [ss, trest] of dotazy) for (const x of najdi(ss, trest)) { const k = x.q.odd + adresa(x.q, x.i), y = l.get(k); if (!y || y.s > x.s) l.set(k, x); }
      const vse = [...male, ...l.values()].sort((a, b) => a.s - b.s); minule = { klic, l: jenZnacka(vse, dotaz) ? pestre(vse) : vse };
    }
    return { vse: minule.l.length, ...strana(vyfiltruj(minule.l, filtr, razeni), od, pocet), podil: p };
  },
  /** Oddělení: napřed výrobky s fotkami („male“, už v doporučeném pořadí), za nimi všechno ostatní. */
  async oddeleni({ id, male, filtr, razeni, od = 0, pocet = 24 }) {
    await prehled(); const l = poradi.filter(x => x.id === id); await nacti(l, true);
    let o = oddeleni.get(id); if (!o) { o = [...male, ...pestre(l.flatMap(x => Array.from({ length: x.kus.n }, (_, i) => lehky(x.kus, i, 0))))]; if (oddeleni.size > 2) oddeleni.delete(oddeleni.keys().next().value); oddeleni.set(id, o); }
    return { vse: o.length, ...strana(vyfiltruj(o, filtr, razeni), od, pocet) };
  },
  /** Jeden výrobek podle adresy. Bez známého oddělení se projde celý katalog, jak přichází. */
  async najdi({ slug, odd }) {
    await prehled(); const l = odd ? poradi.filter(x => x.id === odd) : poradi, radek = ` ${slug.replaceAll('-', ' ')} \n`; nacti(l, !!odd).catch(() => {});
    for (const x of l) {
      if (!x.kus) await x.p; const q = x.kus; let i = q.zv.get(slug);
      if (i === undefined) for (let p = q.t.indexOf(radek); p >= 0; p = q.t.indexOf(radek, p + 1)) if (!p || q.t.charCodeAt(p - 1) === 10) { let a = 0, b = q.n; while (b - a > 1) { const s = a + b >> 1; if (q.s[s] <= p) a = s; else b = s; } if (!q.a[a]) i = a; break; }
      if (i !== undefined) return karta(lehky(q, i, 0));
    }
    return null;
  },
  /** Výrobky stejné kategorie v podobné ceně. */
  async podobne({ slug, odd, kategorie, od, pocet = 12 }) {
    await prehled(); const l = poradi.filter(x => x.id === odd), v = []; await nacti(l, true);
    for (const { kus: q } of l) { const k = q.k.indexOf(kategorie); if (k < 0) continue; for (let i = 0; i < q.n; i++) if (q.kat[i] === k) v.push([Math.abs(Math.log(q.c[i] / od)) - q.o[i] / 60, q, i]); }
    return v.sort((a, b) => a[0] - b[0]).slice(0, pocet + 1).map(([, q, i]) => karta(lehky(q, i, 0))).filter(x => x.slug !== slug).slice(0, pocet);
  },
};
export const udelej = (co, d) => PRACE[co](d ?? {});

// Ve vlákně odpovídáme na zprávy; na stránce (když vlákno prohlížeč nepovolí) se volá „udelej“ přímo
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: { n, co, d } }) => udelej(co, d).then(v => postMessage({ n, v }), e => postMessage({ n, chyba: e?.message || NEJDE }));
  postMessage({ n: 0 });
}
