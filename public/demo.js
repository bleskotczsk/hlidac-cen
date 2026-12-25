// Ukázkový režim bez serveru: změny zůstávají jen v tomto prohlížeči.
import { analyza, maUpozornit, kc, pct } from './cena.js';
import { oddeleniPro, zaradDo } from './oddeleni.js';
import { vyfiltruj, pestre, jenZnacka, uprav, kolik, RADIT } from './filtr.js';
import { bezDia, slovaDotazu, podleDotazu, nazevVarianty, pameti, prvniVysledek, balicek, JINAK, rozepis } from './varianty.js';
import { bajty, rozbal, kmen, ma, shodaKategorie, bodyNazvu, udelej } from './velky.js';
const KL = 'hlidac-cen-ukazka-2';
const zaklad = { mena: 'CZK', zdroj: 'rucne', prah: 5, cil: null, puvodni: null, chyba: null, url: null, sklad: null, let: null };
const chyba = m => { throw new Error(m); };
const cislo = v => { const n = Number(v); return n > 0 && n < 1e9 ? n : chyba('Zadejte cenu jako kladné číslo.'); };
const NEJDE = 'Výrobky ukázky se nepodařilo načíst. Zkuste to znovu.';

// ---------- data
// Snímek skutečných nabídek ze Zboží.cz k jednomu dni; živé ceny umí jen nasazená aplikace.
const soubory = {};
const soubor = f => soubory[f] ??= fetch(f + '.json').then(r => r.ok ? r.json() : Promise.reject()).catch(() => { delete soubory[f]; throw new Error(NEJDE); });

const adresaDat = s => { if (s.startsWith('data:')) return s; const b = bajty(s); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return 'data:image/avif;base64,' + btoa(t); };
const obchody = () => soubory['=obchody'] ??= soubor('obchody').then(rozbal).catch(() => { delete soubory['=obchody']; throw new Error(NEJDE); });

/** Soubor po řádcích, na každém ["klíč", hodnota]. Čteme ho průběžně, takže záznam z jeho začátku je k mání dřív, než dorazí celý. */
const proudy = new Map();
function proud(f) {
  let p = proudy.get(f);
  if (p) { proudy.delete(f); proudy.set(f, p); return p; }
  const mam = new Map(), cekaji = new Map(), stop = new AbortController();
  p = { hotovo: false, stop, dej: k => mam.has(k) ? Promise.resolve(mam.get(k)) : p.hotovo ? Promise.reject(new Error(NEJDE)) : new Promise((ok, ne) => { cekaji.get(k)?.push([ok, ne]) ?? cekaji.set(k, [[ok, ne]]); }) };
  proudy.set(f, p);
  const radek = t => {
    if (t.length < 4) return;
    const [k, v] = JSON.parse(t.endsWith(',') ? t.slice(0, -1) : t);
    mam.set(k, v); cekaji.get(k)?.forEach(([ok]) => ok(v)); cekaji.delete(k);
  };
  (async () => {
    try {
      const id = f.startsWith('fotky-') && (await soubor('sklad'))[f.slice(6)], r = await fetch(id ? '/_blob/' + id : f + '.json', { signal: stop.signal });
      if (!r.ok) throw new Error(NEJDE);
      if (!r.body?.getReader) (await r.text()).split('\n').forEach(radek);
      else {
        const c = r.body.getReader(), d = new TextDecoder(); let kusy = [];
        for (;;) {
          const { done, value } = await c.read(); if (done) break;
          const l = d.decode(value, { stream: true }).split('\n');
          if (l.length === 1) { kusy.push(l[0]); continue; }
          radek(kusy.join('') + l[0]); for (const t of l.slice(1, -1)) radek(t); kusy = [l.at(-1)];
        }
        radek(kusy.join(''));
      }
    } catch { proudy.delete(f); }
    p.hotovo = true; for (const l of cekaji.values()) l.forEach(([, ne]) => ne(new Error(NEJDE))); cekaji.clear();
  })();
  return p;
}
/** Velké fotky jiného výrobku už nikdo nečeká a starší balíčky zbytečně zabírají paměť. */
function uklid(nech) {
  const v = [...proudy].filter(([f]) => f.startsWith('fotky-') && !nech.has(f));
  for (const [f, p] of v) if (!p.hotovo) { proudy.delete(f); p.stop.abort(); }
  for (const [f] of v.slice(0, Math.max(0, v.length - 10))) proudy.delete(f);
}
/** Adresy obrázků: k: karta, f: velká fotka, n: malý náhled barvy, l: logo obchodu. Před lomítkem je číslo balíčku. */
const BALICKY = { k: 'karty-', n: 'barvy-', f: 'fotky-', l: 'loga-' };
export const obrazek = k => {
  const i = k.indexOf('/'), klic = k.slice(i + 1), p = proud(BALICKY[k[0]] + k.slice(2, i)).dej(klic);
  // Uložená adresa z dřívější verze ukázky: výrobek najdeme podle názvu v dnešním seznamu
  return (k[0] !== 'k' && k[0] !== 'n' ? p : p.catch(async e => { const x = await najdiVyrobek(klic.split('/')[0]).catch(() => null); if (!x) throw e; return proud('karty-' + x.k).dej(x.slug); })).then(adresaDat);
};

// Seznam výrobků je po odděleních a zkráceně. Oddělení si stáhne jen svou část, hledání postupně všechny.
const podle = new Map(), casti = new Map(), kod = n => bezDia(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cast = id => {
  let p = casti.get(id);
  if (!p) casti.set(id, p = soubor('seznam-' + id).then(rozbal).then(d => (d.k.forEach(k => zaradDo(k, id)), d.v.map(([slug, nazev, kat, od, obchodu, varianta, , k, pokles, minrok, znacka, hod, hlasu, b, v = []]) => {
    const x = { slug, nazev, kategorie: d.k[kat], od, obchodu, varianta: varianta || null, k, b, pokles: pokles || null, minrok: !!minrok, znacka: znacka ? d.z[znacka - 1] : null, hod: hod || null, hlasu: hlasu || null,
      varianty: v.map(([n, c, o, kd, jinde, f, hledej]) => ({ kod: kd || kod(n), nazev: n, od: c, obchodu: o, jinde: jinde || undefined, foto: !!f, hledej: hledej || undefined })) };
    podle.set(slug, x); for (const y of x.varianty) if (y.jinde && !podle.has(y.jinde)) podle.set(y.jinde, x);
    return x;
  }))).then(l => { nachystej(l); return pestre(l); }).catch(() => { casti.delete(id); throw new Error(NEJDE); }));
  return p;
};
let seznam;
const vyrobky = () => seznam ??= soubor('vitrina').then(async v => {
  const l = (await Promise.all(v.casti.map(([id]) => cast(id)))).flat();
  return { cas: v.cas, l, kat: [...new Set(l.map(x => x.kategorie))].filter(oddeleniPro) };
}).catch(e => { seznam = null; throw e; });
/** Výrobek podle adresy. Když známe jeho kategorii, stačí jedna část seznamu, jinak bereme první, ve které je. */
async function najdiVyrobek(slug, kategorie) {
  const o = oddeleniPro(kategorie)?.id;
  if (o && !podle.has(slug)) await cast(o).catch(() => {});
  // Neznáme oddělení? Řekne nám ho záznam výrobku, ten najdeme rovnou podle adresy
  if (!podle.has(slug)) { const z = await zaznam(slug).catch(() => null); if (z) await cast(z.o).catch(() => {}); }
  if (podle.has(slug)) return podle.get(slug);
  const c = (await soubor('vitrina')).casti;
  return new Promise((ok, ne) => {
    let zbyva = c.length, spatne = false;
    for (const [id] of c) cast(id).catch(() => { spatne = true; }).then(() => { zbyva--; if (podle.has(slug)) ok(podle.get(slug)); else if (!zbyva) ne(new Error(spatne ? NEJDE : 'V ukázce tenhle výrobek není.')); });
  });
}
// Stránka výrobku se na jeho záznam ptá dvakrát: kvůli cenám a kvůli historii
const zaznamy = new Map();
const zaznam = slug => {
  let p = zaznamy.get(slug);
  if (!p) { if (zaznamy.size > 30) zaznamy.delete(zaznamy.keys().next().value); zaznamy.set(slug, p = soubor('vitrina').then(v => proud('zbozi-' + balicek(slug, v.balicku)).dej(slug)).then(rozbal)); p.catch(() => zaznamy.delete(slug)); }
  return p;
};

const text = s => ' ' + slovaDotazu(s).join(' ') + ' ';
const textKategorie = new Map();
const kategorieText = k => { let t = textKategorie.get(k); if (!t) textKategorie.set(k, t = text(k)); return t; };
/** Totéž co text() pro celý seznam naráz: jeden dlouhý text projde prohlížeč mnohem rychleji než tisíce krátkých. */
const texty = l => bezDia(l.join('\n')).replace(/(\d+)[^\S\n]*(gb|tb)(?![a-z])/g, '$1$2').replace(/[^a-z0-9\n]+/g, ' ').split('\n').map(s => ` ${s.trim()} `);
const radka = s => s.includes('\n') ? s.replace(/\n/g, ' ') : s;
/** Připraví výrobkům oddělení texty pro hledání: n název, k název s kategorií, z kategorie, v varianty. */
function nachystej(l) {
  const n = texty(l.map(x => radka(x.nazev))), v = texty(l.flatMap(x => x.varianty.map(y => radka(`${y.nazev} ${y.hledej ?? ''}`)))); let j = 0;
  l.forEach((x, i) => { const z = kategorieText(x.kategorie); x.t = { n: n[i], k: n[i] + z.slice(1), z, v: v.slice(j, j += x.varianty.length) }; });
}
// Překlep: „samsnug“ i „kavovr“ najde nejbližší slovo, které v ukázce opravdu je
let slovnik;
const vzdal = (a, b, max) => {
  if (Math.abs(a.length - b.length) > max) return 9;
  let p2, p = [...Array(b.length + 1).keys()], drive = 0;
  for (let i = 1; i <= a.length; i++) {
    const r = [i]; let nejm = i;
    for (let j = 1; j <= b.length; j++) {
      r[j] = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); if (p2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], p2[j - 2] + 1);
      if (r[j] < nejm) nejm = r[j];
    }
    if (nejm > max && drive >= max) return 9; // blíž už to nebude
    drive = nejm; p2 = p; p = r;
  }
  return p[b.length];
};
const kostra = t => t.replace(/[aeiouy]/g, '');
const oprav = (w, l) => {
  if (w.length < 4 || /\d/.test(w) || JINAK[w]) return w;
  if (!slovnik) { slovnik = new Map(); for (const x of l) for (const y of new Set(x.t.k.trim().split(' '))) if (y.length > 3 && !/\d/.test(y)) slovnik.set(y, (slovnik.get(y) ?? 0) + 1); slovnik = [...slovnik].map(([y, n]) => { const z = kmen(y); return [y, n, z, kostra(z), kostra(y)]; }); }
  const max = w.length > 7 ? 2 : 1; let nej = w, sk = 99;
  const kw = kostra(w);
  for (const [y, n, z, kz, ky] of slovnik) {
    const d = Math.min(vzdal(w, y, max), vzdal(w, z, max) + .1, y.length > w.length ? vzdal(w, y.slice(0, w.length), max) + .4 : 9);
    // Stejné souhlásky znamenají vynechanou nebo prohozenou samohlásku, to je nejčastější překlep
    const s = d - Math.min(.3, n / 400) - (kz === kw || ky === kw ? .3 : 0);
    if (d <= max + .1 && s < sk) { sk = s; nej = y; }
  }
  return nej;
};
/** Body posledního hledání: podle nich se výrobky s fotkami zařadí mezi ostatní z celého katalogu. */
const skore = new WeakMap();
function najdi(l, ss, dotaz) {
  if (!ss.length) return [];
  const out = [], podleKat = new Map(), kmeny = ss.map(kmen);
  for (const x of l) {
    const t = x.t, zbyva = ss.filter(w => !ma(t.k, w)); let v = null;
    if (zbyva.length) {
      // Slova, která nejsou v názvu, musí mít některá varianta: „iphone 17 512gb“
      const f = x.varianty.filter((_, i) => zbyva.every(w => ma(t.v[i], w)));
      // Přesnou kombinaci barvy a paměti nikdo mít nemusí, pak nabídneme nejbližší
      if (!f.length && !zbyva.every(w => t.v.some(y => ma(y, w)))) continue;
      v = podleDotazu(dotaz, f.length ? f : x.varianty) ?? f[0];
    }
    let zk = podleKat.get(t.z); if (zk === undefined) podleKat.set(t.z, zk = shodaKategorie(t.z, ss, kmeny));
    out.push([bodyNazvu(zk, ss, t.n, new Set(t.n.trim().split(' ')).size, x.obchodu), v ? { ...x, v, od: v.od ?? x.od, obchodu: v.obchodu ?? x.obchodu, pokles: null, minrok: false } : x]);
  }
  return out.sort((a, b) => a[0] - b[0]).map(([b, x]) => { skore.set(x, b); return x; });
}
// Našeptávač, výsledky i jejich další stránky se ptají na totéž
let posledni = null;
function hledej(l, dotaz) {
  if (posledni?.l === l && posledni.dotaz === dotaz) return posledni.v;
  let v = vyhledej(l, dotaz);
  const cele = rozepis(dotaz), c = cele && vyhledej(l, cele); if (c?.r.length && !c.priblizne && !c.opraveno) { const mam = new Set(c.r.map(x => x.slug)); for (const x of c.r) skore.set(x, skore.get(x) - 20); v = { ...c, sl: v.puvodni, puvodni: v.puvodni, r: [...c.r, ...(v.priblizne || v.opraveno ? [] : v.r.filter(x => !mam.has(x.slug)))] }; }
  posledni = { l, dotaz, v }; return v;
}
function vyhledej(l, dotaz) {
  // „iphone17“ je „iphone 17“, pokud tak nezačíná žádný výrobek
  const puvodni = slovaDotazu(dotaz).flatMap(w => /^[a-z]{4,}\d+$/.test(w) && !l.some(x => x.t.k.includes(' ' + w)) ? w.match(/[a-z]+|\d+/g) : [w]); let sl = puvodni, priblizne = false, opraveno = null;
  // „kavovr“ sedí začátkem i na „kávoviny“; když takhle žádné slovo nezačíná a oprava najde víc zboží, vezmeme ji
  const pocet = w => l.reduce((n, x) => n + ma(x.t.k, w), 0), zacina = w => l.some(x => x.t.k.includes(' ' + w) || x.t.v.some(y => y.includes(' ' + w)));
  const upresni = (w, o) => kmen(o).startsWith(kmen(w)); // jen jiný konec slova, o tom psát nemusíme
  const lepsi = sl.map(w => { if (w.length < 5 || /\d/.test(w) || JINAK[w] || zacina(w)) return w; const o = oprav(w, l); return o !== w && (upresni(w, o) || pocet(o) > 2 * pocet(w)) ? o : w; });
  if (lepsi.join() !== sl.join()) { if (!sl.every((w, i) => w === lepsi[i] || upresni(w, lepsi[i]))) opraveno = lepsi.join(' '); sl = lepsi; }
  let r = najdi(l, sl, opraveno ?? dotaz);
  if (!r.length && !opraveno) { const o = sl.map(w => l.some(x => ma(x.t.k, w) || x.t.v.some(y => ma(y, w))) ? w : oprav(w, l)); if (o.join() !== sl.join()) { r = najdi(l, o, o.join(' ')); if (r.length) opraveno = o.join(' '); } }
  // Přesný model ve snímku není: ukážeme aspoň příbuzné bez paměti a pak bez čísla modelu
  for (const f of [w => !/^\d+(gb|tb)$/.test(w), w => !/\d/.test(w)]) if (!r.length) { r = najdi(l, sl.filter(f), dotaz); priblizne = !!r.length; }
  // Všechna slova naráz nemá nic: ukážeme výrobky, na které sedí co nejvíc z nich
  if (!r.length && sl.length > 1) { const p = new Map(); for (const w of sl) if (w.length > 2) for (const x of najdi(l, [w], w)) p.set(x.slug, { x, n: (p.get(x.slug)?.n ?? 0) + 1 }); const max = Math.max(0, ...[...p.values()].map(y => y.n)); r = [...p.values()].filter(y => y.n === max).map(y => y.x); priblizne = !!r.length; }
  return { r: jenZnacka(r, sl.join(' ')) ? pestre(r) : r, priblizne, opraveno, sl: opraveno ? slovaDotazu(opraveno) : sl, puvodni };
}
const naKartu = ({ v = null, ...x }) => ({ slug: x.slug, kategorie: x.kategorie, nazev: v ? nazevVarianty(x.nazev, v.nazev) : x.nazev, od: x.od, obchodu: x.obchodu, varianta: v?.kod ?? null, pameti: pameti(x.varianty), pokles: x.pokles, minrok: x.minrok, hod: x.hod, hlasu: x.hlasu, obrazek: adresaFotky(x, v) });
// Barvy s vlastní fotkou jsou u nabídek, společná fotka výrobku mezi kartami
const adresaFotky = (x, v) => v?.foto ? `n:${x.b}/${x.slug}/${v.kod}` : `k:${x.k}/${x.slug}`;

// ---------- celý katalog
// Statisíce výrobků bez fotek drží a prohledává velky.js ve vlastním vlákně. Když ho prohlížeč nepustí, spočítá totéž stránka.
let vlakno;
const pustVlakno = () => vlakno ??= new Promise(ok => {
  let w, n = 0; const cekaji = new Map(), bez = () => { w?.terminate(); for (const { co, d, ano, ne } of cekaji.values()) udelej(co, d).then(ano, ne); cekaji.clear(); ok(udelej); }, cas = setTimeout(bez, 6000);
  try { w = new Worker(new URL('velky.js', import.meta.url), { type: 'module' }); } catch { clearTimeout(cas); bez(); return; }
  w.onerror = () => { clearTimeout(cas); vlakno = Promise.resolve(udelej); bez(); };
  w.onmessage = ({ data }) => {
    if (!data.n) { clearTimeout(cas); ok((co, d) => new Promise((ano, ne) => { cekaji.set(++n, { co, d, ano, ne }); w.postMessage({ n, co, d }); })); return; }
    const c = cekaji.get(data.n); cekaji.delete(data.n); if (data.chyba) c?.ne(new Error(data.chyba)); else c?.ano(data.v);
  };
});
const velky = async (co, d) => (await pustVlakno())(co, d);
/** Kategorie celého katalogu s počty. Oddělení, která nejdou poznat z názvu kategorie, si zapíšeme. */
let prehled_;
const prehled = () => prehled_ ??= soubor('velky').then(rozbal).then(p => {
  const podle = new Map(p.odd.map(([id, pocet, kat]) => { for (const [k] of kat) zaradDo(k, id); return [id, { pocet, kat }]; }));
  return { pocet: p.pocet, sFotkou: p.sFotkou, cas: p.cas, podle, kat: p.odd.flatMap(o => o[2]).sort((a, b) => b[1] - a[1]).map(x => x[0]) };
}).catch(e => { prehled_ = null; throw e; });
/** Co o výrobku s fotkou potřebuje vlákno vědět, aby ho uměl filtrovat a řadit mezi ostatní. */
const struc = (l, body) => l.map((x, i) => ({ kategorie: x.kategorie, znacka: x.znacka, od: x.od, obchodu: x.obchodu, hod: x.hod, hlasu: x.hlasu, pokles: x.pokles, minrok: x.minrok, maly: i + 1, s: body ? skore.get(x) ?? 0 : 0 }));
const spoj = (l, vysledky) => vysledky.map(v => v.maly ? naKartu(l[v.maly - 1]) : v);
/** Hledání v obou seznamech naráz. Dokud celý katalog nedorazil, vrátí „neuplne“ a stránka se zeptá znovu. */
async function hledejVse({ dotaz, filtr, razeni, od = 0, neuplne }, pocet = STRANKA) {
  const { l } = await vyrobky(), { r, priblizne, opraveno, sl, puvodni } = hledej(l, dotaz), presne = r.length && !priblizne && !opraveno, cele = rozepis(dotaz);
  const ptej = (slova, male) => velky('hledej', { dotazy: [...(cele ? [[slovaDotazu(cele), -20]] : []), [slova, 0]], male: struc(male, true), dotaz, filtr, razeni, od, pocet, cekej: neuplne ?? null });
  let v = await ptej(presne ? sl : puvodni, presne ? r : []), male = presne ? r : [], jak = {};
  const hotovo = v.podil >= 1;
  // Přesně to nikdo nemá: překlep opravíme, a když nepomůže ani to, ukážeme nejbližší z výrobků s fotkami
  if (!presne && r.length && hotovo && v.vse < 3) { const o = await ptej(sl, opraveno ? r : []); if (opraveno && o.vse > 5 * v.vse) { v = o; male = r; jak = { opraveno }; } else if (!v.vse) { const f = vyfiltruj(r, filtr, razeni); return { vse: r.length, celkem: f.l.length, vysledky: f.l.slice(od, od + pocet).map(naKartu), moznosti: f.moznosti, podil: 1, priblizne: true, opraveno }; } }
  return { vse: v.vse, celkem: v.celkem, vysledky: spoj(male, v.vysledky), moznosti: v.moznosti, podil: v.podil, ...jak };
}

let s;
try { s = JSON.parse(localStorage.getItem(KL)); } catch { /* bez úložiště */ }
const uloz = () => { try { localStorage.setItem(KL, JSON.stringify(s)); } catch { /* bez úložiště */ } };
async function stav(znovu) {
  if (s && !znovu) { if (s.hlidky.some(w => w.typ === 'letenka')) { s.hlidky = s.hlidky.filter(w => w.typ !== 'letenka'); uloz(); } return s; }
  const { hlidky: h } = await soubor('vitrina');
  s = { dalsi: 20, upozorneni: h.upozorneni.map(u => ({ ...u, precteno: 0 })), hlidky: h.hlidky.map(w => ({ ...zaklad, ...w, zkontrolovano: h.cas })) };
  // Co si člověk přidal sám ve starší ukázce, zůstane
  try { for (const w of JSON.parse(localStorage.getItem('hlidac-cen-ukazka-1'))?.hlidky ?? []) if (w.id >= 20 && w.typ !== 'letenka') { s.hlidky.unshift({ ...w, id: s.dalsi++, obrazek: /^data:/.test(w.obrazek ?? '') ? w.obrazek : null }); } localStorage.removeItem('hlidac-cen-ukazka-1'); } catch { /* bez úložiště */ }
  uloz(); return s;
}

const STRANKA = 24;
/** Každá kategorie oddělení s výrobkem na dlaždici; seznam je v doporučeném pořadí, takže první z kategorie je ten hlavní. */
const ukazky = (l, pocty) => { const m = new Map(); for (const x of l) { const y = m.get(x.kategorie); if (!y) m.set(x.kategorie, { x, n: 1 }); } for (const [k, y] of m) y.n = pocty.get(k) ?? 1; return [...m].sort((a, b) => b[1].n - a[1].n).slice(0, 18).map(([nazev, { x, n }]) => ({ nazev, pocet: n, obrazek: adresaFotky(x) })); };
/** Výrobky s fotkou ze stejné kategorie a v podobné ceně. */
const sPodobnou = async (v, pocet) => (await cast(oddeleniPro(v.kategorie)?.id ?? 'jine').catch(() => [])).filter(x => x.slug !== v.slug && x.kategorie === v.kategorie).map(x => [Math.abs(Math.log(x.od / v.od)) - x.obchodu / 60, x]).sort((x, y) => x[0] - y[0]).slice(0, pocet).map(x => naKartu(x[1]));
/** Výrobek, který máme jen v celém katalogu, nebo null, když patří mezi ty s fotkami. „odhad“ říká, že to víme už z karty. */
const nalezene = new Map();
async function bezFotek(slug, kategorie, odhad) {
  if (nalezene.has(slug)) return nalezene.get(slug);
  if (!odhad && (podle.has(slug) || await najdiVyrobek(slug, kategorie).then(() => true, () => false))) return null;
  await prehled(); const x = await velky('najdi', { slug, odd: kategorie && oddeleniPro(kategorie)?.id }) ?? chyba('V ukázce tenhle výrobek není.');
  if (nalezene.size > 60) nalezene.clear(); nalezene.set(slug, x); return x;
}
let nacteno = false; // celý katalog už je aspoň z půlky v paměti

export async function api(m, cesta, b = {}) {
  if (cesta === 'vitrina') { setTimeout(() => vyrobky().catch(() => {}), 400); return soubor('vitrina'); }
  if (cesta === 'priprav') { vyrobky().catch(() => {}); pustVlakno(); prehled().catch(() => {}); return null; } // člověk klepl do hledání, seznam bude hned potřeba
  if (cesta === 'kategorie') { const p = await prehled(); return { oddeleni: [...p.podle].map(([id, o]) => ({ id, pocet: o.pocet, kategorie: o.kat })) }; }
  if (cesta === 'naseptavac') {
    // Výrobky s fotkami máme hned; ostatní přidáme, jakmile je katalog načtený, na ten se tu nečeká
    const { l, kat } = await vyrobky(), { r, opraveno } = hledej(l, b.dotaz), k = new Map(), sl = slovaDotazu(opraveno ?? b.dotaz), hned = () => { const v = b.filtr ? vyfiltruj(r, b.filtr).l : r; return { vysledky: v.slice(0, 6).map(naKartu), celkem: v.length }; };
    const [p, v] = await Promise.all([prehled().catch(() => null), nacteno ? hledejVse({ dotaz: b.dotaz, filtr: b.filtr }, 6).catch(hned) : hned()]); if (!nacteno) velky('priprav').then(p => { nacteno ||= p > .5; }).catch(() => {});
    for (const x of p?.kat ?? kat) if (sl.every(w => ma(kategorieText(x), w))) { k.set(x, 1); if (k.size > 2) break; }
    return { kategorie: [...k.keys()].map(nazev => ({ nazev, oddeleni: oddeleniPro(nazev).id })), vysledky: v.vysledky, celkem: v.celkem };
  }
  if (cesta === 'hledani') {
    const p = await prehled(), { podil, priblizne = false, opraveno = null, ...v } = await hledejVse(b); if (podil > .5) nacteno = true;
    return { ...v, neuplne: podil < 1 ? podil || 1e-9 : null, stav: { pripraven: true, bezi: false }, ukazka: { cas: p.cas, pocet: p.pocet, sFotkou: p.sFotkou, priblizne, opraveno } };
  }
  if (cesta === 'oddeleni') {
    // Fotky prvních karet jdou spolu se seznamem, ať na sebe nečekají
    const { casti: c } = await soubor('vitrina'), o = c.find(([id]) => id === b.id); if (o?.[2] && !b.od) proud('karty-' + o[2]);
    if (!o) return { vse: 0, celkem: 0, vysledky: [], moznosti: vyfiltruj([]).moznosti, ukazky: [] };
    const [l, p] = await Promise.all([cast(b.id), prehled()]), od = b.od ?? 0, { pocet, kat } = p.podle.get(b.id), pocty = new Map(kat);
    // Bez filtru jsou první výrobky známé hned. Celé oddělení se stáhne vedle a stránka si pak řekne o přesné filtry.
    const cele = b.neuplne || od + STRANKA > l.length || b.filtr && kolik(uprav(b.filtr)) || RADIT[b.razeni], dotaz = { id: b.id, male: struc(l), filtr: b.filtr, razeni: b.razeni, od, pocet: STRANKA };
    const v = cele ? await velky('oddeleni', dotaz) : vyfiltruj(l); if (!cele) velky('oddeleni', dotaz).catch(() => {});
    return { vse: pocet, celkem: cele ? v.celkem : pocet, neuplne: cele ? null : 1e-9, vysledky: cele ? spoj(l, v.vysledky) : v.l.slice(od, od + STRANKA).map(naKartu), moznosti: cele ? v.moznosti : { ...v.moznosti, kategorie: kat.map(([nazev, pocet]) => ({ nazev, pocet })) }, ukazky: od ? undefined : ukazky(l, pocty) };
  }
  if ((cesta === 'vyrobek' || cesta === 'navic' || cesta === 'hlidky') && b.slug) {
    const x = await bezFotek(b.slug, b.kategorie, b.odhad), url = `https://www.zbozi.cz/vyrobek/${b.slug}/`;
    if (x && cesta === 'navic') { const odd = oddeleniPro(x.kategorie)?.id ?? 'jine', v = [...await sPodobnou(x, 6), ...await velky('podobne', { slug: x.slug, odd, kategorie: x.kategorie, od: x.od }).catch(() => [])]; return { historie: null, podobne: v.slice(0, 12) }; }
    if (x && cesta === 'vyrobek') return { ...x, varianty: [], nabidky: [], galerie: [], karta: null, hodnoceni: x.hod, popis: null, parametry: [], url, cas: (await prehled()).cas };
    if (x) b = { ...b, slug: null, nazev: x.nazev, cena: x.od, cil: null, obrazek: null, url, obchod: null };
  }
  if (cesta === 'vyrobek' || cesta === 'navic' || (cesta === 'hlidky' && b.slug)) {
    zaznam(b.slug).catch(() => {}); if (cesta === 'vyrobek') obchody().catch(() => {}); // ať se všechno potřebné stahuje souběžně
    const { cas } = await soubor('vitrina'), v = await najdiVyrobek(b.slug, b.kategorie);
    const kod = (v.varianty.find(x => x.kod === b.varianta) ?? (v.slug !== b.slug && v.varianty.find(x => x.jinde === b.slug)) ?? null)?.kod ?? v.varianta;
    const z = await zaznam(v.slug), n = z.v[kod ?? ''] ?? chyba('Tuhle variantu teď nikdo nenabízí.'), historie = n.h && { body: n.h.b.map(([d, c]) => [d * 36e5, c]), poMesicich: n.h.m, varianta: n.h.v ?? null };
    // Ostré fotky začneme stahovat hned po otevření výrobku a rozdělané z předchozího zrušíme
    if (b.otevreno) { uklid(new Set(['fotky-' + z.p])); proud('fotky-' + z.p); }
    if (cesta === 'navic') return { historie: historie || null, podobne: await sPodobnou(v, 12) };
    const jinde = v.varianty.find(x => x.kod === kod)?.jinde, url = `https://www.zbozi.cz/vyrobek/${jinde ?? v.slug}/${kod && !jinde ? `?varianta=${kod}` : ''}`, galerie = n.f.map(i => `f:${z.p}/${v.slug}/${i}`), foto = x => adresaFotky(v, x), karta = foto(v.varianty.find(x => x.kod === kod));
    if (cesta === 'vyrobek') {
      const ob = await obchody();
      const nabidky = n.o.map(([o, nazev, cena, doprava, p, q], i) => {
        const [jmeno, hod, hodnotilo, web, hledani, logo] = ob[o], [druh, u] = typeof q === 'string' ? ['vyrobek', q.startsWith('/') ? web + q : q] : hledani ? ['hledani', hledani.replace('%DOTAZ%', encodeURIComponent(q === 1 ? n.q ?? nazev : nazev.replace(/\s*\([^)]*\)/g, '')))] : web ? ['prvni', prvniVysledek(web, nazev)] : ['zbozi', url];
        return { id: String(i), obchod: jmeno, nazev, cena, doprava, skladem: !(p & 1), pouzite: !!(p & 2), hodnoceni: hod || null, hodnotilo: hodnotilo || null, odkaz: u, druh, logo: logo ? `l:${logo}/${o}` : null };
      });
      return { slug: v.slug, nazev: v.nazev, kategorie: v.kategorie, od: v.varianty.find(x => x.kod === kod)?.od ?? v.od, obchodu: n.n, varianta: kod, varianty: v.varianty.map(({ jinde: _, hledej: __, foto: ___, ...x }) => ({ ...x, obrazek: x.kod === kod ? karta : foto(v.varianty.find(y => y.kod === x.kod)) })), nabidky, galerie, obrazek: karta, karta, hodnoceni: z.r?.[0] ?? null, hlasu: z.r?.[1] ?? null, popis: z.t ?? null, parametry: z.b ?? [], url, cas };
    }
    const nej = n.o.filter(x => !(x[4] & 2)).sort((x, y) => x[2] - y[2])[0] ?? chyba('Tuhle variantu teď nikdo nenabízí novou.'), ob = await obchody();
    b = { ...b, nazev: nazevVarianty(v.nazev, v.varianty.find(x => x.kod === kod)?.nazev), cena: nej[2], cil: null, obrazek: karta, url, obchod: ob[nej[0]][0], historie: historie && !historie.varianta && historie.body.at(-1)[1] === nej[2] ? historie.body.slice(historie.poMesicich) : null };
  }
  await stav();
  const [a, id, co] = cesta.split('/'), w = id && s.hlidky.find(x => x.id === Number(id));
  if (a === 'ja') { if (m === 'DELETE') await stav(true); return { ukazka: true, neprectene: s.upozorneni.filter(x => !x.precteno).length }; }
  if (a === 'upozorneni') { if (m === 'POST') { s.upozorneni.forEach(x => x.precteno = 1); uloz(); } return structuredClone(s.upozorneni); }
  if (a !== 'hlidky') chyba('V ukázce není k dispozici.');
  if (m === 'GET') return structuredClone(s.hlidky);
  if (!id) {
    const n = { ...zaklad, id: s.dalsi++, typ: b.typ, prah: b.prah, cil: b.cil, url: b.url || null, obrazek: b.obrazek ?? null, obchod: b.obchod ?? null, zkontrolovano: Date.now(), historie: b.historie?.length ? b.historie : [[Date.now(), cislo(b.cena)]], nazev: b.nazev };
    if (!n.nazev) chyba('Vyplňte název.');
    s.hlidky.unshift(n); uloz(); return structuredClone(n);
  }
  if (!w) chyba('Hlídka neexistuje.');
  if (m === 'DELETE') s.hlidky = s.hlidky.filter(x => x !== w);
  else if (m === 'PATCH') Object.assign(w, b);
  else if (co === 'cena') {
    const c = cislo(b.cena), t = Date.now();
    w.zkontrolovano = t;
    if (c !== w.historie.at(-1)[1]) {
      w.historie.push([t, c]);
      const d = maUpozornit(w.historie, w, t);
      if (d) {
        const r = analyza(w.historie, { now: t, prah: w.prah });
        w.posledniCena = c; w.posledniCas = t;
        s.upozorneni.unshift({ id: s.dalsi++, hlidka: w.id, cas: t, precteno: 0, nadpis: `${w.nazev}: ${kc(c)}`,
          text: (d === 'cil' ? `Cena klesla na váš cíl ${kc(w.cil)}. ` : 'Cena skutečně klesla. ') + (r.pokles > 0 ? `${pct(r.pokles)} pod nejnižší cenou za 30 dní před zlevněním (${kc(r.zaklad)}).` : `Pozor: v posledních 30 dnech už to stálo ${kc(r.zaklad)}.`) });
      }
    }
  }
  uloz(); return structuredClone(w);
}
