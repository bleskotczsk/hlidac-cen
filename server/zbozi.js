// Sklad zboží: základ z balíku (balik.js) a nad ním změny, tedy ceny přečtené za běhu a výrobky, které v základu nejsou.
// Výrobek se pozná podle „místa“: v základu je to pořadí v balíku, nové výrobky pokračují za ním. Sloupce s čísly (cena, obchody, hodnocení…)
// leží v paměti a změny se do nich promítají, takže hledání, filtry i řazení čtou jen je. Názvy a fotky se berou z dílků, až když jsou vidět.
import zlib from 'node:zlib';
import { db, q, transakce, CLOUD } from './db.js';
import { V_TEXTU, KUS, CISLA, SLOUPCE, DOPLNKY, otiskAdresy, adresaZNazvu, celaFotka, bezDia, slova2 } from './balik.js';
import { ODDELENI, zaradDo } from '../public/oddeleni.js';

const V = 1e7; // číslo dílku v databázi = verze balíku * V + číslo dílku
/** Kolik toho smí ležet v paměti. Na Cloudflare má celá aplikace 128 MB. */
const PAMET = CLOUD ? { textu: 160, otisku: 256, slov: 14e6, zmen: 4e4 } : { textu: 1500, otisku: 1024, slov: 1e8, zmen: 6e5 };
/** Kolik nových výrobků si server zapamatuje navíc k základu. */
const NEJVIC_NOVYCH = CLOUD ? 2e4 : 4e5;

export const obrazek = (s, r = 350) => { try { const u = new URL(s, 'https://x'); return u.protocol === 'https:' && /\.sdn\.cz$/.test(u.hostname) ? `${u.origin}${u.pathname}?fl=res%2C${r}%2C${r}%2C1%7Cwebp%2C80` : null; } catch { return null; } };
const prazdny = () => ({ v: 0, znak: null, n: 0, cas: 0, kategorie: [], zacatky: [0], vzory: [], znacky: [], prvni: [], oddeleni: [] });

let B = prazdny(), K = 0, pocet = 0, kapacita = 0;
/** Živé sloupce. PO: sleva v procentech, nejvyšší bit říká, že je cena za rok nejnižší. */
export let S = {};
let noveAdresy = [], noveKat = [], noveHotovo = '', noveZbytek = [];
let katCislo = new Map(), znackaCislo = null, znackyMale = null;
const zmeny = new Map(), maZmeny = new Set(), neulozene = new Set(); let zmenVPameti = 0, casovac = null;
const texty = new Map(), otisky = new Map(), dilky = new Map(); let slovVPameti = 0;
let MARK = new Uint8Array(0), TRIDY = new Uint16Array(0);

const dilek = k => { const d = q('SELECT data FROM balik WHERE id=?').get(B.v * V + k)?.data; if (!d) throw new Error(`V balíku se zbožím chybí dílek ${k}.`); return d; };
/** Vezme z mezipaměti, nebo načte; co se nejdéle nepoužilo, zahodí. */
function zPameti(m, k, nejvic, nacti) {
  let x = m.get(k); if (x !== undefined) { if (m.size > nejvic / 2) { m.delete(k); m.set(k, x); } return x; }
  m.set(k, x = nacti(k)); if (m.size > nejvic) m.delete(m.keys().next().value); return x;
}

// ---------- načtení a výměna balíku
const stavBaliku = () => { try { return JSON.parse(q("SELECT hodnota FROM stav WHERE klic='balik'").get()?.hodnota ?? 'null'); } catch { return null; } };
const nafoukni = kolik => {
  if (kolik <= kapacita && S.OD) return;
  kapacita = kolik + (CLOUD ? 2048 : 20000); const nove = {};
  for (const [k, T] of [...SLOUPCE, ['PO', Uint8Array]]) { nove[k] = new T(kapacita); if (S[k]) nove[k].set(S[k].subarray(0, Math.min(kapacita, S[k].length))); }
  S = nove; MARK = new Uint8Array(kapacita); TRIDY = new Uint16Array(kapacita);
};
/** Načte balík i změny z databáze do paměti; všechno ostatní si dočte, až když je potřeba. Bez balíku je sklad prázdný a plní se jen tím, co server sám přečte. */
export function nactiSklad() {
  clearTimeout(casovac); casovac = null; for (const m of [zmeny, maZmeny, neulozene, texty, otisky, dilky]) m.clear(); zmenVPameti = slovVPameti = 0; S = {}; kapacita = 0; slevy = null; slevyJine = false; znackyMale = znackaCislo = null; poctySlov = null;
  const st = stavBaliku(); B = prazdny();
  if (st) { B.v = st.v; Object.assign(B, JSON.parse(zlib.inflateRawSync(dilek(CISLA.hlavicka)))); }
  K = B.kategorie.length; katCislo = new Map(B.kategorie.map((k, i) => [k, i])); B.oddeleni.forEach((o, i) => { if (o >= 0) zaradDo(B.kategorie[i], ODDELENI[o].id); });
  for (const { nazev } of q('SELECT nazev FROM kat_navic ORDER BY id').all()) { katCislo.set(nazev, B.kategorie.length); B.kategorie.push(nazev); }
  const nove = q('SELECT id,slug,kat,slova FROM nove ORDER BY id').all(); noveAdresy = []; noveKat = []; noveHotovo = ''; noveZbytek = [];
  const nejvyssi = nove.at(-1)?.id ?? 0; nafoukni(B.n + nejvyssi); pocet = B.n + nejvyssi;
  if (B.n) {
    const kusy = []; let misto = 0;
    for (const [k, T] of SLOUPCE) { const cil = new Uint8Array(S[k].buffer, 0, B.n * T.BYTES_PER_ELEMENT); for (let i = 0; i < cil.length;) { const c = misto / KUS | 0, d = kusy[c] ??= dilek(CISLA.sloupce + c), od = misto % KUS, x = d.subarray(od, od + cil.length - i); cil.set(x, i); i += x.length; misto += x.length; if (od + x.length === d.length) kusy[c] = undefined; } }
  }
  for (const x of nove) { noveAdresy[x.id - 1] = x.slug; noveKat[x.id - 1] = zKlice(x.kat); zapisSlova(x.id - 1, x.slug, zKlice(x.kat), x.slova); }
  for (const { kat } of q('SELECT kat FROM zmeny').all()) maZmeny.add(zKlice(kat));
  // Nové výrobky mají všechna čísla jen ve změnách, bez nich by v oddělení chyběly
  for (const k of new Set(noveKat.filter(k => k !== undefined))) zmenyKategorie(k);
  verze++;
}
/** Zvýší se s každou výměnou balíku. Kdo si něco počítal dlouho, pozná, že to patří ke starému. */
export let verze = 0;
// Kategorie, které v základu nejsou, mají v databázi záporná čísla; jejich čísla se tak s novým základem nepohnou
const doKlice = k => k < K ? k : K - k - 1, zKlice = x => x < 0 ? K - x - 1 : x;
export const kolikZbozi = () => pocet - noveKat.filter(k => k === undefined).length;
export const zakladCas = () => B.cas;
export const zakladZnak = () => stavBaliku()?.znak ?? null;
export const vzoryZakladu = () => B.kategorie.slice(0, K).map((nazev, i) => ({ nazev, vzory: B.vzory[i] ?? [], oddeleni: B.oddeleni[i] >= 0 ? ODDELENI[B.oddeleni[i]].id : null }));

/** Uloží nový balík po dílcích (kousky je asynchronní řada [číslo, bajty]) a pak na něj najednou přejde i se změnami, které server za běhu nasbíral. */
export async function vymenBalik(kousky, znak) {
  const v = Number(q('SELECT coalesce(max(id),0) m FROM balik').get().m / V | 0) + 1, oddych = () => new Promise(ok => setImmediate(ok));
  let davka = [], bajtu = 0; const uloz = () => { transakce(() => { for (const [k, d] of davka) q('INSERT OR REPLACE INTO balik(id,data) VALUES(?,?)').run(v * V + k, d); }); davka = []; bajtu = 0; };
  for await (const [k, d] of kousky) { davka.push([k, d]); if ((bajtu += d.length) > 4e6) { uloz(); await oddych(); } }
  uloz(); return prejdi(v, znak);
}
/** Přejde na balík, který už v databázi leží. Vrací, kolik výrobků přibylo. */
export function prejdi(v, znak) {
  const bylo = kolikZbozi(), prenos = [...staraTabulka()];
  for (const k of [...maZmeny, ...zmeny.keys()].filter((x, i, l) => l.indexOf(x) === i)) for (const [i] of zmenyKategorie(k)) prenos.push(zaznam(i));
  clearTimeout(casovac); casovac = null; neulozene.clear();
  transakce(() => {
    for (const t of ['zmeny', 'nove', 'kat_navic']) q(`DELETE FROM ${t}`).run();
    q("INSERT INTO stav(klic,hodnota) VALUES('balik',?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota").run(JSON.stringify({ v, znak }));
  });
  nactiSklad(); slevy = new Set();
  for (const { slug, nazev, obrazek, kat, znacka, od, obchodu, cas, precteno, pokles, minrok, hod, hlasu, cislo } of prenos) if (cas > 0) {
    const i = najdi(slug), ceny = { od, obchodu, cas, precteno, pokles, minrok, hod: hod ?? undefined, hlasu: hlasu ?? undefined };
    if (i < 0) pridej({ slug, nazev, obrazek, kat, znacka, cislo, ...ceny }); else zmen(i, { ...ceny, cislo: precteno && cislo || undefined });
  }
  slevyJine = true; ulozZmeny(); q('DELETE FROM balik WHERE id<?').run(v * V); zrusStarouTabulku();
  return kolikZbozi() - bylo;
}
// Do verze 27 ležel v databázi celý katalog po řádcích. Vezmeme si z něj jen to, co server sám přečetl, a místo vrátíme.
const jeStara = () => !!q("SELECT 1 FROM sqlite_master WHERE type='table' AND name='vyrobky'").get();
function* staraTabulka() { if (jeStara()) for (const z of q('SELECT * FROM vyrobky WHERE cas>0').all()) yield z; }
function zrusStarouTabulku() { if (jeStara()) { db.exec('DROP TABLE vyrobky'); vyklid = true; } }
let vyklid = false;
/** Po starém katalogu zůstaly v souboru databáze stovky megabajtů prázdného místa. Vrátíme je disku; když to teď nejde, nevadí. */
export function uklidPoStarem() { if (!vyklid) return; vyklid = false; try { db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)'); } catch (e) { console.error('Úklid databáze:', e.message); } }

// ---------- čtení
/** Číslo kategorie, ve které výrobek leží. */
export function katZ(i) {
  if (i >= B.n) return noveKat[i - B.n];
  const z = B.zacatky; let a = 0, b = K - 1; while (a < b) { const m = (a + b + 1) >> 1; if (z[m] <= i) a = m; else b = m - 1; } return a;
}
export const kategorieZ = () => B.kategorie, cisloKategorie = nazev => katCislo.get(nazev) ?? -1, znackyZ = () => B.znacky;
/** Místa výrobků jedné kategorie: rozsah v základu a k němu nové výrobky. */
export function vKategorii(k, jenZaklad = false) { const nove = []; if (!jenZaklad) for (let j = 0; j < noveKat.length; j++) if (noveKat[j] === k) nove.push(B.n + j); return { od: k < K ? B.zacatky[k] : 0, do: k < K ? B.zacatky[k + 1] : 0, nove }; }
/** Nové výrobky po kategoriích najednou, když je potřeba projít víc kategorií. */
export function novePodleKategorii() { const m = new Map(); for (let j = 0; j < noveKat.length; j++) if (noveKat[j] !== undefined) { const l = m.get(noveKat[j]); if (l) l.push(B.n + j); else m.set(noveKat[j], [B.n + j]); } return m; }
const radek = i => zPameti(texty, Math.floor(i / V_TEXTU), PAMET.textu, d => zlib.inflateRawSync(dilek(CISLA.texty + d)).toString().split('\n'))[i % V_TEXTU].split('\t');
export function adresaMista(i) { if (i >= B.n) return noveAdresy[i - B.n]; const r = radek(i); return r[1] || adresaZNazvu(r[0]); }
/** Místo výrobku podle adresy, nebo -1. */
export function najdi(slug) {
  if (B.n) {
    const [d, a, b] = otiskAdresy(slug), u = zPameti(otisky, d, PAMET.otisku, d => { const x = q('SELECT data FROM balik WHERE id=?').get(B.v * V + CISLA.otisky + d)?.data; return x ? new Uint32Array(x.slice().buffer) : new Uint32Array(0); });
    let l = 0, p = u.length >> 1; while (l < p) { const m = (l + p) >> 1; if (u[m * 2] < a) l = m + 1; else p = m; }
    for (; l * 2 < u.length && u[l * 2] === a; l++) if (u[l * 2 + 1] >>> 24 === b) return u[l * 2 + 1] & 0xffffff;
  }
  const z = q('SELECT id FROM nove WHERE slug=?').get(slug); return z ? B.n + z.id - 1 : -1;
}
/** Všechno, co o výrobku víme. „od“ je přečtená cena, „odhad“ cena ze základu. */
export function zaznam(i) {
  const m = zmenyKategorie(katZ(i)).get(i);
  if (i >= B.n) return { i, slug: noveAdresy[i - B.n], ...m, kat: m.kat ?? B.kategorie[noveKat[i - B.n]] };
  const [nazev, slug, foto, cislo] = radek(i), zaklad = { i, slug: slug || adresaZNazvu(nazev), nazev, obrazek: foto ? obrazek(celaFotka(foto)) : null, kat: B.kategorie[katZ(i)], znacka: S.ZN[i] ? B.znacky[S.ZN[i] - 1] : null, cislo: Number(cislo) || null };
  if (!m) return Object.assign(zaklad, { od: null, odhad: S.OD[i] / 100 || null, obchodu: S.OB[i], hod: S.HO[i] || null, hlasu: S.HL[i] || null, pokles: null, minrok: null, cas: 0, precteno: null });
  for (const k in m) if (m[k] !== undefined) zaklad[k] = m[k]; return zaklad;
}
export const podleAdresy = slug => { const i = najdi(slug); return i < 0 ? null : zaznam(i); };
/** Načte změny kategorií, ve kterých výrobky leží, od těch nejdůležitějších; po uplynutí lhůty (ms) nechá zbytek s cenou ze základu. */
export function nactiZmeny(vyrobky, lhuta) {
  const pocty = new Map(); for (const { i } of vyrobky) if (i >= 0) { const k = katZ(i); if (maZmeny.has(k) && !zmeny.has(k)) pocty.set(k, (pocty.get(k) ?? 0) + 1); }
  const konec = Date.now() + lhuta; for (const [k] of [...pocty].sort((a, b) => b[1] - a[1])) { zmenyKategorie(k); if (Date.now() > konec) return; }
}
/** Místa výrobků, které prodává nejvíc obchodů. */
export function nejprodavanejsi(kolik) {
  const podle = new Uint32Array(256); for (let i = 0; i < pocet; i++) podle[S.OB[i]]++; let hranice = 255, n = 0; while (hranice > 1 && n + podle[hranice] < kolik) n += podle[hranice--];
  const l = []; for (let i = 0; i < pocet; i++) if (S.OB[i] >= hranice) l.push(i); return l.sort((a, b) => S.OB[b] - S.OB[a] || a - b).slice(0, kolik);
}
/** Výrobek pro filtr: jen čísla, bez čtení názvů. */
export const proFiltr = i => ({ i, kategorie: B.kategorie[katZ(i)], znacka: S.ZN[i] ? B.znacky[S.ZN[i] - 1] : null, od: S.OD[i] / 100 || null, obchodu: S.OB[i], hod: S.HO[i] || null, hlasu: S.HL[i] || null, pokles: S.PO[i] & 127 || null, minrok: S.PO[i] > 127 });

// ---------- změny
const POLE = ['od', 'obchodu', 'cas', 'precteno', 'pokles', 'minrok', 'hod', 'hlasu', 'odhad'], NAVIC = ['cislo', 'kat', 'znacka', 'nazev', 'obrazek'];
/** Změny jedné kategorie. Načtou se, až když je někdo potřebuje, a hned se promítnou do sloupců. */
export function zmenyKategorie(k) {
  let m = zmeny.get(k); if (m) { if (zmenVPameti > PAMET.zmen / 2) { zmeny.delete(k); zmeny.set(k, m); } return m; }
  m = new Map();
  if (maZmeny.has(k)) for (const [i, a, navic] of JSON.parse(zlib.inflateRawSync(q('SELECT data FROM zmeny WHERE kat=?').get(doKlice(k)).data))) {
    const z = navic ?? {}; POLE.forEach((p, j) => { z[p] = a[j] ?? null; }); const misto = i < 0 ? B.n - i - 1 : i; m.set(misto, z); promitni(misto, z);
  }
  zmeny.set(k, m); zmenVPameti += m.size;
  if (zmenVPameti > PAMET.zmen) for (const [k2, x] of zmeny) { if (zmenVPameti <= PAMET.zmen * .8) break; if (k2 === k || neulozene.has(k2)) continue; zmeny.delete(k2); zmenVPameti -= x.size; }
  return m;
}
function promitni(i, z) {
  S.OD[i] = Math.round((z.od ?? (z.obchodu > 0 ? z.odhad : 0) ?? 0) * 100); S.OB[i] = Math.min(255, z.obchodu ?? 0); S.HO[i] = Math.round(z.hod ?? 0); S.HL[i] = Math.min(65535, z.hlasu ?? 0); S.PO[i] = Math.max(0, Math.min(100, Math.round(z.pokles ?? 0))) | (z.minrok ? 128 : 0);
  if (z.znacka) S.ZN[i] = cisloZnacky(z.znacka);
  if (slevy) { const je = (S.PO[i] & 127) >= 5 && S.OB[i] > 0; if (je !== slevy.has(i)) { je ? slevy.add(i) : slevy.delete(i); slevyJine = true; } }
}
let slevy = null, slevyJine = false;
/** Zlevněné výrobky od největší slevy. Seznam je uložený zvlášť, ať se kvůli němu nemusí číst změny všech kategorií. */
export function zlevnene() {
  if (!slevy) { const l = JSON.parse(q("SELECT hodnota FROM stav WHERE klic='slevy'").get()?.hodnota ?? '[]').map(najdi).filter(i => i >= 0); for (const i of l) zmenyKategorie(katZ(i)); slevy = new Set(l.filter(i => (S.PO[i] & 127) >= 5 && S.OB[i])); }
  return [...slevy].sort((a, b) => (S.PO[b] & 127) - (S.PO[a] & 127) || a - b);
}
function cisloZnacky(z) { znackaCislo ??= new Map(B.znacky.map((x, i) => [x, i + 1])); let c = znackaCislo.get(z); if (!c && B.znacky.length < 65535) { B.znacky.push(z); znackaCislo.set(z, c = B.znacky.length); znackyMale?.set(bezDia(z), z); } return c ?? 0; }
/** Přepíše, co o výrobku víme. Neuvedené údaje zůstanou, na disk to jde za chvilku i s ostatními změnami v kategorii. */
export function zmen(i, nove) {
  if (nove.pokles && !slevy) zlevnene();
  const k = katZ(i), m = zmenyKategorie(k); let z = m.get(i);
  if (!z) { z = i < B.n ? { od: null, obchodu: S.OB[i], cas: 0, precteno: null, pokles: null, minrok: null, hod: S.HO[i] || null, hlasu: S.HL[i] || null, odhad: S.OD[i] / 100 || null } : {}; m.set(i, z); zmenVPameti++; }
  // Co je stejné jako v základu, podruhé neukládáme
  let zaklad = null; const vZakladu = p => {
    if (p === 'kat') return B.kategorie[k]; if (i >= B.n) return undefined; if (p === 'znacka') return S.ZN[i] ? B.znacky[S.ZN[i] - 1] : null;
    zaklad ??= radek(i); return p === 'nazev' ? zaklad[0] : p === 'obrazek' ? zaklad[2] ? obrazek(celaFotka(zaklad[2])) : null : Number(zaklad[3]) || null;
  };
  for (const p in nove) if (nove[p] !== undefined && p !== 'slug' && p !== 'i') { if (NAVIC.includes(p) && vZakladu(p) === nove[p]) { if (p !== 'znacka') delete z[p]; } else z[p] = nove[p]; }
  promitni(i, z); oznacZmenu(k); return i;
}
function oznacZmenu(k) { neulozene.add(k); casovac ??= setTimeout(() => { casovac = null; try { ulozZmeny(); } catch (e) { console.error('Uložení cen:', e.message); } }, CLOUD ? 3000 : 1000); casovac.unref?.(); }
export function ulozZmeny() {
  clearTimeout(casovac); casovac = null; if (!neulozene.size && !slevyJine) return;
  transakce(() => {
    for (const k of neulozene) {
      const l = []; for (const [i, z] of zmeny.get(k)) { let navic = 0; for (const p of NAVIC) if (z[p] !== undefined) (navic ||= {})[p] = z[p]; const a = POLE.map(p => z[p] ?? 0); l.push(navic ? [i < B.n ? i : B.n - i - 1, a, navic] : [i < B.n ? i : B.n - i - 1, a]); }
      q('INSERT INTO zmeny(kat,data) VALUES(?,?) ON CONFLICT(kat) DO UPDATE SET data=excluded.data').run(doKlice(k), zlib.deflateRawSync(JSON.stringify(l), { level: 3 })); maZmeny.add(k);
    }
    if (slevyJine) { slevyJine = false; q("INSERT INTO stav(klic,hodnota) VALUES('slevy',?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota").run(JSON.stringify(zlevnene().slice(0, 300).map(adresaMista))); }
  });
  neulozene.clear();
}
function kategorieProNovy(nazev) {
  let k = katCislo.get(nazev); if (k !== undefined) return k;
  q('INSERT INTO kat_navic(nazev) VALUES(?)').run(nazev); k = B.kategorie.length; B.kategorie.push(nazev); katCislo.set(nazev, k); poctySlov = null; return k;
}
/** Výrobek, který v základu není. Vrací jeho místo, nebo -1, když už je jich moc. */
export function pridej({ slug, nazev, obrazek = null, kat = '', ...z }) {
  if (noveKat.length >= NEJVIC_NOVYCH) return -1;
  const k = kategorieProNovy(kat ?? ''), n = slova2(nazev), slova = n.replaceAll(' ', '-') === slug ? '' : n;
  const id = Number(q('INSERT INTO nove(slug,kat,slova) VALUES(?,?,?)').run(slug, doKlice(k), slova).lastInsertRowid), i = B.n + id - 1;
  nafoukni(i + 1); pocet = i + 1; noveAdresy[id - 1] = slug; noveKat[id - 1] = k; zapisSlova(id - 1, slug, k, slova);
  const cely = { nazev, obrazek }; for (const p of [...POLE, 'cislo', 'znacka']) if (z[p] != null) cely[p] = z[p]; cely.obchodu ??= 0; cely.cas ??= 0; for (const p of POLE) cely[p] ??= null;
  zmenyKategorie(k).set(i, cely); zmenVPameti++; promitni(i, cely); oznacZmenu(k); return i;
}
/** Značku seznam neuvádí, ale názvem začíná: „Bosch Serie 4…“. */
export function znackaZNazvu(nazev) {
  znackyMale ??= new Map(B.znacky.map(x => [bezDia(x), x]));
  const s = nazev.split(' '); for (let i = Math.min(4, s.length - 1); i > 0; i--) { const z = znackyMale.get(bezDia(s.slice(0, i).join(' '))); if (z) return z; }
  return null;
}

// ---------- hledání
let poctySlov = null;
/** Slova názvů kategorií, jak se v nich hledá. */
export const slovaKategorii = () => poctySlov ??= B.kategorie.map(slova2);
const zapisSlova = (j, slug, k, slova) => { noveZbytek.push(` ${slug.replaceAll('-', ' ')}\t ${slova2(B.kategorie[k] ?? '')} ${slova ?? ''}\t${j}\n`); if (noveZbytek.length > 3000) { noveHotovo += noveZbytek.join(''); noveZbytek = []; } };
/** Kousek rejstříku: slova podle abecedy a u každého, kde začínají a končí jeho místa. */
function slovnik(j) {
  let d = dilky.get(j); if (d) { dilky.delete(j); dilky.set(j, d); return d; }
  const b = dilek(CISLA.slova + j), slova = [], od = []; let i = 0, pred = '';
  const cislo = () => { let x = 0, s = 0, c; do { c = b[i++]; x |= (c & 127) << s; s += 7; } while (c > 127); return x; };
  while (i < b.length) { const stejne = cislo(), dal = cislo(); let s = pred.slice(0, stejne); for (const kon = i + dal; i < kon; i++) s += String.fromCharCode(b[i]); const delka = cislo(); slova.push(pred = s); od.push(i, i += delka); }
  dilky.set(j, d = { b, slova, od }); slovVPameti += b.length; while (slovVPameti > PAMET.slov && dilky.size > 1) { const [k, x] = dilky.entries().next().value; dilky.delete(k); slovVPameti -= x.b.length; }
  return d;
}
/** Projde všechna slova rejstříku, která takhle začínají. */
function projdi(zacatek, cele, delej) {
  const p = B.prvni; if (!p.length) return; let a = 0, z = p.length - 1; while (a < z) { const m = (a + z + 1) >> 1; if (p[m] <= zacatek) a = m; else z = m - 1; }
  for (; a < p.length; a++) {
    const { b, slova, od } = slovnik(a); let l = 0, r = slova.length; while (l < r) { const m = (l + r) >> 1; if (slova[m] < zacatek) l = m + 1; else r = m; }
    for (; l < slova.length; l++) { if (cele ? slova[l] !== zacatek : !slova[l].startsWith(zacatek)) return; delej(slova[l], b, od[l * 2], od[l * 2 + 1]); if (cele) return; }
    if (a + 1 < p.length && !p[a + 1].startsWith(zacatek)) return;
  }
}
const NEJVIC = 1500;
/** Výrobky, jejichž název nebo kategorie obsahuje začátky všech slov; když je jich moc, tak ty, které prodává nejvíc obchodů. „slova“ jsou [slovo, [začátky]], „pamet“ třeba „256gb“.
 *  Vrací místa a u každého, jak na dotaz sedí: pro každé slovo 2 = je v názvu celé, 1 = začíná jím slovo názvu; prvni = první slovo dotazu je mezi prvními dvěma slovy názvu. */
export function najdiPodleSlov(slova, pamet = null) {
  // MARK: spodní čtyři bity říkají, kolik slov dotazu už sedělo, horní nesou příznaky
  const M = MARK, T = TRIDY, kategorie = slovaKategorii(), nove = novePodleKategorii(); M.fill(0); T.fill(0);
  slova.forEach(([w, koreny], s) => {
    for (const koren of koreny) {
      projdi(koren, false, (t, b, i, kon) => {
        const tr = (t === w ? 2 : t.startsWith(w) ? 1 : 0) << 2 * s, prvni = s === 0 && koren === koreny[0]; let m = 0;
        while (i < kon) { let x = 0, p = 0, c; do { c = b[i++]; x |= (c & 127) << p; p += 7; } while (c > 127); m += x >>> 1; const y = M[m]; if ((y & 15) >= s) { M[m] = y & 240 | s + 1 | (prvni && x & 1 ? 128 : 0); T[m] |= tr; } }
      });
      for (const l of [noveHotovo, ...noveZbytek]) for (let i = l.indexOf(' ' + koren); i >= 0; i = l.indexOf(' ' + koren, i + 1)) {
        const kon = l.indexOf('\n', i), m = B.n + Number(l.slice(l.lastIndexOf('\t', kon) + 1, kon)), y = M[m]; if ((y & 15) < s) continue;
        let k = i + 1; while (l.charCodeAt(k) > 32) k++; const t = l.slice(i + 1, k), zac = l.lastIndexOf('\n', i) + 1, vAdrese = i < l.indexOf('\t', zac);
        M[m] = y & 240 | s + 1 | (vAdrese && s === 0 && koren === koreny[0] && (i === zac || l.indexOf(' ', zac + 1) === i) ? 128 : 0); if (vAdrese) T[m] |= (t === w ? 2 : t.startsWith(w) ? 1 : 0) << 2 * s;
      }
      for (let k = 0; k < K; k++) if ((' ' + kategorie[k]).includes(' ' + koren)) for (let m = B.zacatky[k]; m < B.zacatky[k + 1]; m++) if ((M[m] & 15) === s) M[m]++;
      for (const [k, l] of nove) if ((' ' + kategorie[k]).includes(' ' + koren)) for (const m of l) if ((M[m] & 15) === s) M[m]++;
    }
  });
  const chci = slova.length, podle = new Uint32Array(256); let vse = 0; for (let m = 0; m < pocet; m++) if ((M[m] & 15) === chci) { podle[S.OB[m]]++; vse++; }
  let hranice = 255, zbyva = NEJVIC; while (hranice > 0 && podle[hranice] <= zbyva) zbyva -= podle[hranice--]; if (vse <= NEJVIC) hranice = -1;
  const mista = []; for (let m = 0; m < pocet; m++) if ((M[m] & 15) === chci && (S.OB[m] > hranice || S.OB[m] === hranice && zbyva-- > 0)) mista.push(m);
  const sPameti = new Set();
  if (pamet && mista.length) {
    const jsou = new Set(mista), [, cislo, jednotka] = /^(\d+)(\w+)$/.exec(pamet) ?? [], sCislem = new Set();
    const mistaSlova = (t, f) => projdi(t, true, (_, b, i, kon) => { let m = 0; while (i < kon) { let x = 0, p = 0, c; do { c = b[i++]; x |= (c & 127) << p; p += 7; } while (c > 127); m += x >>> 1; if (jsou.has(m)) f(m); } });
    mistaSlova(pamet, m => sPameti.add(m)); if (cislo) { mistaSlova(cislo, m => sCislem.add(m)); mistaSlova(jednotka, m => { if (sCislem.has(m)) sPameti.add(m); }); }
    for (const m of mista) if (m >= B.n && new RegExp(`(^|-)${cislo}-?${jednotka}(-|$)`).test(noveAdresy[m - B.n])) sPameti.add(m);
  }
  return mista.map(i => ({ i, tridy: T[i], prvni: M[i] > 127, pamet: sPameti.has(i), slov: i < B.n ? S.SL[i] & 31 : noveAdresy[i - B.n].split('-').length, doplnku: i < B.n ? S.SL[i] >> 5 : noveAdresy[i - B.n].split('-').filter(x => DOPLNKY.has(x)).length }));
}
/** Totéž pro název, který známe jen z mapy webu. */
export function sedeni(slug, slova, pamet = null) {
  const t = slug.split('-'); let tridy = 0; slova.forEach(([w], s) => { tridy |= (t.includes(w) ? 2 : t.some(x => x.startsWith(w)) ? 1 : 0) << 2 * s; });
  const [, cislo, jednotka] = /^(\d+)(\w+)$/.exec(pamet ?? '') ?? [];
  return { i: -1, slug, tridy, prvni: t.slice(0, 2).some(x => x.startsWith(slova[0][1][0])), pamet: !!cislo && new RegExp(`(^|-)${cislo}-?${jednotka}(-|$)`).test(slug), slov: t.length, doplnku: t.filter(x => DOPLNKY.has(x)).length };
}
