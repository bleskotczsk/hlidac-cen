// Vyhledávání zboží. Názvy bereme z veřejné mapy webu Zboží.cz do vlastního katalogu, takže samotné
// hledání Zboží.cz nezatěžuje (jeho výsledky hledání robots.txt zakazuje). Ceny se čtou ze stránky výrobku.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { DATA, db, q, transakce } from './db.js';
import { stahni, stahniBajty, stahniJson, Chyba, PREDNOST, popozen } from './stahni.js';
import { odent } from './extract.js';
import { rozeberVariantu, barva, jeDoplnek, JINAK, rozepis } from '../public/varianty.js';
import { ODDELENI, REGAL, oddeleniPro } from '../public/oddeleni.js';
import { slozVyber, zaradKategorie, jineOddeleni, vlaknoOddeleni } from './oddily.js';
import { analyza } from '../public/cena.js';
import { vyfiltruj, pestre, jenZnacka, uprav, kolik, RADIT } from '../public/filtr.js';

const gunzip = promisify(zlib.gunzip);
export const ZBOZI = process.env.ZBOZI_URL || 'https://www.zbozi.cz';
const SOUBOR = path.join(DATA, 'katalog.db'), DEN = 864e5, TYDEN = 7 * DEN, CERSTVE = 30 * 60e3, KARTA = 2 * 36e5, OBNOVA = 100 * 60e3, CENA = 10 * 60e3;
let jeKatalog = fs.existsSync(SOUBOR), ctenar = null, stavi = false, stav = { hotovo: 0, celkem: 0, bezi: false };

/** Vlákno, které čte velký katalog (ctenar.js). Spustíme ho, až když je potřeba. */
const cekaNa = new Map(); let cislo = 0;
function otevriCtenare() {
  const w = ctenar = new Worker(new URL('./ctenar.js', import.meta.url), { workerData: SOUBOR });
  w.on('message', ({ id, ...r }) => { cekaNa.get(id)?.(r); cekaNa.delete(id); if (!cekaNa.size) w.unref(); });
  w.on('error', e => { jeKatalog = false; console.error('Katalog:', e.message); });
  w.on('exit', () => { if (ctenar === w) ctenar = null; for (const f of cekaNa.values()) f({ l: [], neuplne: true }); cekaNa.clear(); });
  return w;
}
const zavriCtenare = () => ctenar && new Promise(ok => { ctenar.ref(); ctenar.once('exit', ok); ctenar.postMessage({}); });
/** Názvy, které obsahují začátky všech slov. Co vlákno nestihne přečíst včas, přijde při dalším hledání. */
const zKatalogu = (ss, lhuta) => new Promise(ok => {
  if (stavi || !jeKatalog) return ok({ l: [], neuplne: stavi });
  const dotaz = ss.map((w, i) => w.length < 3 && !(/\d/.test(w) && i === ss.length - 1) ? `"${w}"` : `"${kmen(w)}"*`).join(' AND '), w = ctenar ?? otevriCtenare();
  w.ref(); cekaNa.set(++cislo, ok); w.postMessage({ id: cislo, dotaz, lhuta });
});
export const stavKatalogu = () => ({ pripraven: jeKatalog, ...stav });

// Katalog má přes 230 MB. Na disku 0,5 GB (Railway zdarma) by se starý a nový vedle sebe nevešly
const maloMista = () => { try { const d = fs.statfsSync(DATA); return d.bavail * d.bsize < 3.5e8; } catch { return false; } };

export async function postavKatalog({ malo = maloMista() } = {}) {
  if (stav.bezi) return;
  stav = { hotovo: 0, celkem: 0, bezi: true };
  // Když je místa málo, stavíme v dočasné složce a starý katalog smažeme, až když je nový celý
  const vedle = SOUBOR + '.novy', slozka = malo ? fs.mkdtempSync(path.join(os.tmpdir(), 'hc-katalog-')) : null, novy = slozka ? path.join(slozka, 'katalog.db') : vedle;
  let d;
  try {
    const mapa = await stahni(ZBOZI + '/sitemap/index.xml');
    const casti = [...mapa.matchAll(/<loc>([^<]*\/sitemap\/d\d+\.xml\.gz)<\/loc>/g)].map(m => m[1]);
    if (!casti.length) throw new Chyba('Mapa webu je prázdná.');
    stav.celkem = casti.length;
    fs.rmSync(novy, { force: true });
    d = new DatabaseSync(novy);
    // Velikost drží dole detail=none; pořadí slov pro hledání nepotřebujeme
    d.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; CREATE VIRTUAL TABLE k USING fts5(slug, detail=none, prefix='3')");
    const vloz = d.prepare('INSERT INTO k(slug) VALUES(?)');
    let posledni = '', n = 0;
    for (const c of casti) {
      const xml = (await gunzip(await stahniBajty(new URL(new URL(c).pathname, ZBOZI).href), { maxOutputLength: 1e8 })).toString();
      d.exec('BEGIN');
      // Varianty jednoho výrobku jdou v mapě za sebou. Po kouscích, ať web mezitím odpovídá.
      let kus = 0;
      for (const m of xml.matchAll(/\/vyrobek\/([a-z0-9-]+)\//g)) if (m[1] !== posledni) { vloz.run(posledni = m[1]); n++; if (++kus % 3000 === 0) await new Promise(ok => setImmediate(ok)); }
      d.exec('COMMIT');
      stav.hotovo++;
    }
    d.close(); d = null;
    if (!n) throw new Chyba('V mapě webu nejsou výrobky.');
    stavi = true; await zavriCtenare(); // Windows otevřený soubor nahradit nedovolí
    if (slozka) { fs.rmSync(SOUBOR, { force: true }); await fs.promises.copyFile(novy, vedle); }
    fs.renameSync(vedle, SOUBOR);
    console.log(`Katalog připraven: ${n} názvů.`);
  } finally { d?.close(); fs.rmSync(vedle, { force: true }); if (slozka) fs.rmSync(slozka, { recursive: true, force: true }); stavi = false; jeKatalog = fs.existsSync(SOUBOR); hledano.clear(); stav.bezi = false; }
}
export function hlidejKatalog() {
  const kolo = () => {
    let stari = Infinity; try { stari = Date.now() - fs.statSync(SOUBOR).mtimeMs; } catch { /* ještě není */ }
    if (stari > TYDEN) postavKatalog().catch(e => console.error('Katalog se nepodařilo stáhnout:', e.message));
  };
  setInterval(kolo, 36e5).unref(); kolo();
}

export const bezDia = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slova = s => [...new Set(bezDia(s).match(/[a-z0-9]+/g) ?? [])].slice(0, 8);
const nazevZ = slug => { const s = slug.replace(/-/g, ' '); return s[0].toUpperCase() + s.slice(1); };
const DOPLNKY = new Set('pro kryt kryty obal pouzdro sklo folie nahradni baterie nabijecka kabel drzak redukce adapter remen reminek filtr hadice sacky sada dil nalepka samolepka hracka detska compatible kompatibilni ochranne ochranna tvrzene case cover'.split(' '));

// Názvy v katalogu neříkají, co je pračka a co hračka. To se učíme z výrobků samotných: každý uvádí kategorii
// a podobné výrobky. Začneme zástupci běžných kategorií a pak po jednom čteme nejprodávanější známé výrobky.
const SEMINKA = `apple-iphone-17 samsung-galaxy-s25 sony-wh-1000xm5 jbl-flip-5 bosch-wan282h0 samsung-qe55q7c lenovo-ideapad-81mu0052ck
  chladnicka-rf48a401eb4-ef-cerna de-longhi-magnifica-s-ecam21-110-b dyson-v11-extra roborock-s8 philips-airfryer-xl-hd9257-80 bosch-smv24ax00e
  garmin-fenix-7 apple-ipad-11-2025 sony-playstation-5 nintendo-switch-2 canon-pixma-g540 canon-eos-r logitech-mx-master-3s samsung-ssd-t5 remoska-m14
  rychlovarna-konvice-taurus-aroa-premium oral-b-io6 philips-lumea-bri976-00 lego-75461-star-wars-zvetsena-minifigurka-darth-vadera
  kocarek-x-lander-x-run-2013 nokian-line-205-55-r16-91-h adidas-samba-id2054 makita-ddf485 matrace-gilda xiaomi-electric-scooter-4
  pampers-sensitive husqvarna-automower-305 msi-geforce-rtx-2070-aero-8g`.split(/\s+/);
// Orientační cenu ze základu ukážeme s „asi“, dokud není starší než měsíc; jakmile je karta na obrazovce, ověří se
let zakladCas = null;
const odhadPlati = () => (zakladCas ??= Number(q("SELECT hodnota FROM stav WHERE klic='zaklad_cas'").get()?.hodnota ?? 0)) > Date.now() - 30 * DEN;
const ZAKLAD = path.join(import.meta.dirname, 'zaklad.json.br');
/** Základ po kouscích: napřed hlavička, pak vždy pár set výrobků. Rozbaluje se mimo hlavní vlákno a nikdy není v paměti celý. */
async function* kusyZakladu(soubor) {
  const cti = fs.createReadStream(soubor, { highWaterMark: 1 << 18 }), proud = soubor.endsWith('.br') ? cti.pipe(zlib.createBrotliDecompress({ chunkSize: 1 << 17 })) : cti, ZACATEK = '"vyrobky":[\n';
  if (proud !== cti) cti.on('error', e => proud.destroy(e));
  const d = new TextDecoder(); let zbytek = '', hlavicka = false;
  for await (const k of proud) {
    zbytek += d.decode(k, { stream: true });
    if (!hlavicka) { const i = zbytek.indexOf(ZACATEK); if (i < 0) continue; hlavicka = true; yield JSON.parse(zbytek.slice(0, i) + '"vyrobky":[]}'); zbytek = zbytek.slice(i + ZACATEK.length); }
    // Každý výrobek je na vlastním řádku; nedočtený poslední počká na další kousek
    const n = zbytek.lastIndexOf('],\n'); if (n > 0) { yield JSON.parse('[' + zbytek.slice(0, n + 1) + ']'); zbytek = zbytek.slice(n + 3); }
  }
  const n = zbytek.lastIndexOf('\n]'); if (!hlavicka || n < 0) throw new Error('Soubor se základním zbožím není celý.');
  if (n > 0) yield JSON.parse('[' + zbytek.slice(0, n) + ']');
}
/** Adresa výrobku je skoro vždycky jeho název bez diakritiky, v základu proto bývá jen nula. Kde je zapsaná, liší se od názvu. */
const adresaZNazvu = nazev => slova2(nazev).replaceAll(' ', '-');
/** Nový server zná jen názvy, a nepoznal by pračku od odsavače. Základ proto přidá výrobky s kategoriemi a orientační cenou; dnešní ceny si server načte sám.
 *  Starší databáze dostane jen to, co ještě nezná. Pracuje po kouscích, ať web mezitím odpovídá. */
export async function naplnZaklad(soubor = ZAKLAD) {
  const znak = String(fs.statSync(soubor).size); if (q("SELECT hodnota FROM stav WHERE klic='zaklad'").get()?.hodnota === znak) { rejstrikVcas(); return 0; }
  const kolik = () => q('SELECT count(*) n FROM vyrobky').get().n, bylo = kolik(), stavZaklad = (klic, x) => q('INSERT INTO stav(klic,hodnota) VALUES(?,?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota').run(klic, String(x));
  // Co už známe, tomu necháme název, cenu i kategorii a doplníme jen orientační cenu a číslo výrobku
  const vloz = q(`INSERT INTO vyrobky(slug,nazev,obrazek,obchodu,hledani,kategorie,cas,kat,znacka,hod,hlasu,odhad,cislo) VALUES(?,?,?,?,?,'',0,?,?,?,?,?,?)
    ON CONFLICT(slug) DO UPDATE SET odhad=excluded.odhad, cislo=CASE WHEN precteno IS NULL THEN excluded.cislo ELSE coalesce(cislo,excluded.cislo) END, hledani=CASE WHEN nazev=excluded.nazev THEN excluded.hledani ELSE hledani END, kategorie=''`);
  let z = null;
  const zacatek = x => {
    z = x; transakce(() => z.kategorie.forEach((k, i) => {
      if (z.vzory?.[i]?.length) q('INSERT INTO kategorie(nazev,vzory) VALUES(?,?) ON CONFLICT(nazev) DO UPDATE SET vzory=excluded.vzory').run(k, JSON.stringify(z.vzory[i]));
      if (z.oddeleni?.[i]) q('UPDATE kategorie SET oddeleni=? WHERE nazev=?').run(z.oddeleni[i], k);
    }));
    zaradKategorie(q);
  };
  const uloz = l => transakce(() => { for (const [slug, nazev, k, obchodu, foto, odhad, znacka, cislo, hodnoceni, hlasu] of l)
    vloz.run(slug || adresaZNazvu(nazev), nazev, foto ? obrazek('https://' + foto) : null, obchodu, slug ? ' ' + slova2(nazev) : '', z.kategorie[k], znacka ? z.znacky[znacka - 1] : null, hodnoceni ?? null, hlasu ?? null, odhad ?? null, cislo || null); });
  // Na pomalém disku by čekání na zápis po každém kousku trvalo minuty. O data přitom přijít nejde, nanejvýš se poslední kousek zopakuje.
  db.exec('PRAGMA cache_size=-96000; PRAGMA wal_autocheckpoint=8000');
  try {
    for await (const kus of kusyZakladu(soubor)) {
      if (!z) { zacatek(kus); continue; }
      for (let i = 0; i < kus.length; i += 500) { uloz(kus.slice(i, i + 500)); await new Promise(ok => setImmediate(ok)); }
    }
  } finally { db.exec('PRAGMA cache_size=-32000; PRAGMA wal_autocheckpoint=1000; PRAGMA shrink_memory'); }
  stavZaklad('zaklad', znak); stavZaklad('zaklad_cas', z.cas ?? 0); stavZaklad('znacky', JSON.stringify(z.znacky)); zakladCas = null;
  zapomenRejstrik(); znacky = null; zapomenPripravene(); await rejstrikZbozi(); // první hledání pak nečeká
  return kolik() - bylo;
}
export { jineOddeleni };
zaradKategorie(q);
let znacky = null;
/** Značku seznam neuvádí, ale názvem začíná: „Bosch Serie 4…“. */
function znackaZNazvu(nazev) {
  // Seznam značek ze základu máme uložený: vybírat ho z celého katalogu by na chvíli zastavilo web
  if (!znacky) { const u = q("SELECT hodnota FROM stav WHERE klic='znacky'").get()?.hodnota, l = u ? JSON.parse(u) : q('SELECT DISTINCT znacka FROM vyrobky WHERE znacka IS NOT NULL').all().map(x => x.znacka); znacky = new Map(l.map(x => [bezDia(x), x])); }
  const s = nazev.split(' '); for (let i = Math.min(4, s.length - 1); i > 0; i--) { const z = znacky.get(bezDia(s.slice(0, i).join(' '))); if (z) return z; }
  return null;
}
/** Obnoví ceny výrobků kategorie a přidá ty, které ještě neznáme. Podobné zboží vrací Zboží.cz jen v ceně blízké vzoru. Vzor, který už nikdo neprodává
 *  (záporné číslo), cenu nemá, a tak přes něj přijde celá kategorie, 300 kusů na dotaz a nejvýš 900. Když někdo čeká na kartu, stačí první stránka. */
export async function obnovKategorii(nazev, prednost = PREDNOST.pozadi) {
  const k = q('SELECT * FROM kategorie WHERE nazev=?').get(nazev), ted = Date.now(); if (!k) return 0;
  const cas = q('UPDATE kategorie SET cas=? WHERE nazev=?'); cas.run(ted, nazev);
  const vzory = JSON.parse(k.vzory), celek = vzory.filter(id => id < 0), videno = new Set();
  for (const id of vzory) {
    for (let od = 0; od < 900; od += 300) {
      const r = await stahniJson(`${ZBOZI}/api/v1/product/${Math.abs(Number(id))}/similar?limit=300${od ? '&offset=' + od : ''}`, undefined, { p: prednost }).catch(e => { if (e.neni) return; if (e.pauza) cas.run(k.cas, nazev); throw e; });
      const l = zPodobnych(r, '').filter(x => !videno.has(x.slug)); for (const x of l) videno.add(x.slug);
      if (l.length) transakce(() => {
        for (const x of l) ulozZeSeznamu(x, nazev, ted);
        const v = od ? [] : l.slice(0, 3).map(x => x.id).filter(Boolean); if (v.length) q('UPDATE kategorie SET vzory=? WHERE nazev=?').run(JSON.stringify([...celek, ...v]), nazev);
      });
      if (id > 0 || prednost !== PREDNOST.pozadi || !(r?.products?.length >= 300)) break;
    }
    if (videno.size) return videno.size;
  }
  return 0;
}
/** Seznam počítá i použité kusy, proto nepřepisuje cenu, kterou jsme nedávno přečetli přímo u výrobku. */
function ulozZeSeznamu(x, kategorie, cas) {
  const z = q('SELECT kat,cas,precteno,od,pokles,minrok FROM vyrobky WHERE slug=?').get(x.slug);
  if (z?.precteno === z?.cas && z?.cas > cas - 6 * 36e5) return;
  if (!z) { ulozVyrobek({ ...x, znacka: znackaZNazvu(x.nazev) }, kategorie, cas, null); return; }
  // Vyšší cena ruší slevu spočítanou z té dřívější
  const drazsi = z.od && !(x.od <= z.od);
  q('UPDATE vyrobky SET od=?, obchodu=?, cas=?, obrazek=coalesce(obrazek,?), hod=coalesce(?,hod), hlasu=coalesce(?,hlasu), pokles=?, minrok=? WHERE slug=?').run(x.od, x.obchodu, cas, x.obrazek, x.hodnoceni, x.hlasu, drazsi ? 0 : z.pokles, drazsi ? 0 : z.minrok, x.slug);
}
// Kategorie, na které se právě někdo dívá, obnovíme přednostně
const chtene = new Set();
const chci = l => { for (const x of l) if (x.kategorie && chtene.size < 40) chtene.add(x.kategorie); };
function dalsiKategorie() {
  for (const k of chtene) { chtene.delete(k); const z = q('SELECT cas FROM kategorie WHERE nazev=?').get(k); if (z && z.cas < Date.now() - DEN / 2) return { nazev: k, hned: true }; }
  return q('SELECT nazev FROM kategorie WHERE cas<? ORDER BY cas LIMIT 1').get(Date.now() - 2 * DEN);
}
export function ucSe() {
  let bezi = false;
  const plni = naplnZaklad().catch(e => console.error('Základní výrobky:', e.message));
  let fronta = null, kPrecteni = [];
  let znovu = 0;
  const krok = async () => {
    if (bezi) return;
    bezi = true; await plni; fronta ??= q('SELECT 1 FROM vyrobky LIMIT 1').get() ? [] : [...SEMINKA]; // semínka jen bez základu
    try {
      // Nejvýš jeden výrobek a jedna kategorie za krok; jen regál se po spuštění načte celý najednou
      for (let x; (x = coObnovit());) { await vyrobek(x.slug, x.varianta, OBNOVA, PREDNOST.pozadi).catch(() => nejde.set(klicV(x.slug, x.varianta), Date.now())); if (!x.regal) break; }
      await pripravGrafy();
      const kt = dalsiKategorie(); if (kt) { await obnovKategorii(kt.nazev).catch(() => {}); if (kt.hned) znovu = 2e3; }
      if (posledni > Date.now() - 55e3) return;
      posledni = Date.now(); uklidNabidky(); uklidTrendy();
      do {
        if (!fronta.length && !kPrecteni.length) kPrecteni = (await dlouhoNeprectene()).reverse(); // na několik hodin dopředu
        const slug = fronta.shift() ?? kPrecteni.pop();
        if (slug) await vyrobek(slug, null, OBNOVA, PREDNOST.pozadi).then(() => navic(slug, null, PREDNOST.pozadi)).catch(() => q('UPDATE vyrobky SET precteno=? WHERE slug=?').run(Date.now(), slug));
      } while (fronta.length);
    } catch (e) { console.error('Učení katalogu:', e.message); } finally { bezi = false; if (znovu) { setTimeout(krok, znovu).unref(); znovu = 0; } }
  };
  setInterval(krok, 15e3).unref();
  krok();
}
/** Nejprodávanější výrobky, které jsme přímo četli nejdéle před týdnem. Rejstřík je podle prodejnosti seřazený, celý katalog kvůli nim neprocházíme. */
async function dlouhoNeprectene(kolik = 300) {
  const { bloky } = await rejstrikZbozi(), cti = q('SELECT precteno,obchodu FROM vyrobky WHERE slug=?'), nove = [], stare = []; let n = 0;
  for (const t of bloky) {
    for (let i = 0; i < t.length && nove.length < kolik; i = t.indexOf('\n', i) + 1) {
      const slug = t.slice(i + 1, t.indexOf('\t', i)).replaceAll(' ', '-'), z = cti.get(slug); n++;
      if (z?.obchodu > 0 && !(z.precteno > Date.now() - TYDEN)) (z.precteno ? stare : nove).push(slug);
    }
    if (nove.length >= kolik || n >= 40000) break; await new Promise(ok => setImmediate(ok));
  }
  return [...nove, ...stare].slice(0, kolik);
}
const nejde = new Map(); let posledni = 0;
/** Grafy zboží z úvodní stránky, na které se kliká nejčastěji, si načteme dopředu: nejvýš čtyři za krok a znovu až po třech dnech. */
const grafy = new Map();
async function pripravGrafy() {
  const v = vitrina(), stari = Date.now() - 3 * DEN; let n = 0;
  for (const x of [...REGAL, ...v.slevy, ...v.oblibene]) {
    const k = klicV(x.slug, x.varianta), m = grafy.get(k) > stari ? null : ulozene(k); if (!m || m.ceka) continue;
    const id = Number((await m.p).id); grafy.set(k, Date.now());
    if (!id || q('SELECT cas FROM trendy WHERE id=?').get(id)?.cas > stari) continue;
    try { await nactiTrend(id, PREDNOST.pozadi); } catch { grafy.delete(k); return; }
    if (++n >= 4) return;
  }
}
/** Co z viditelného zboží má nejstarší cenu: regál, úvodní stránka a výrobky otevřené v posledním týdnu. */
function coObnovit() {
  const ted = Date.now(), stare = (k, z) => !(z?.cas > ted - OBNOVA) && !(nejde.get(k) > ted - 36e5);
  const r = REGAL.find(r => { const k = klicV(r.slug, r.varianta); return stare(k, cenaUlozena(k)); });
  if (r) return { slug: r.slug, varianta: r.varianta, regal: true };
  const v = vitrina(), u = [...v.slevy, ...v.oblibene].find(x => stare(klicV(x.slug), x)); if (u) return { slug: u.slug };
  for (const z of q('SELECT klic FROM nabidky WHERE videno>? AND cas<? ORDER BY videno DESC LIMIT 20').all(ted - TYDEN, ted - OBNOVA)) {
    const k = z.klic.slice(PODOBA.length); if (stare(k, null)) { const [slug, varianta] = k.split('?'); return { slug, varianta: varianta || null }; }
  }
  return null;
}

const hledano = new Map();
const STRANKA = 24;
// Dokud živou cenu neznáme, filtruje a řadí se podle ceny ze základu
const proFiltr = (slug, z) => ({ slug, kategorie: z?.kat ?? null, znacka: z?.znacka ?? null, od: z?.od ?? z?.odhad ?? null, obchodu: z?.obchodu ?? 0, hod: z?.hod ?? null, hlasu: z?.hlasu ?? null, pokles: z?.pokles ?? null, minrok: !!z?.minrok });
/** Hledání podle názvu. Seřazený výsledek si chvíli pamatujeme: filtr i další strana se ptají na totéž. Našeptávači stačí pár prvních. */
export async function hledej(dotaz, { od = 0, pocet = STRANKA, filtr = null, razeni, predem = false } = {}) {
  const klic = slova2(dotaz), par = pocet < STRANKA ? '~' + klic : klic, plati = z => z?.do > Date.now() ? z : null;
  let z = plati(hledano.get(klic)) ?? plati(hledano.get(par));
  if (!z) {
    hledano.delete(par); for (const [k, x] of hledano) if (x.do < Date.now() || hledano.size > 80) hledano.delete(k);
    const n = z = { do: Infinity, p: najdiVse(dotaz, pocet < STRANKA) }; hledano.set(par, n);
    n.p.then(r => { n.do = Date.now() + (r.neuplne ? 3e3 : 60e3); }, () => { if (hledano.get(par) === n) hledano.delete(par); });
  }
  const { l, neuplne } = await z.p, v = vyfiltruj(l, filtr, razeni); if (pocet === STRANKA && !predem) chci(v.l.slice(od, od + STRANKA)); // co se načítá dopředu při psaní, si možná nikdo neotevře
  return { vse: l.length, celkem: v.l.length, neuplne, stav: stavKatalogu(), vysledky: v.l.slice(od, od + pocet).map(dnesni), moznosti: v.moznosti };
}
// Skloňování: u delších slov bez číslic stačí shoda bez koncovky (pračka, pračky, kočárek, kočárky)
const kmen = w => /\d/.test(w) || w.length < 5 ? w : /e[kc]$/.test(w) && w.length > 6 ? w.slice(0, -2) : w.slice(0, -1);
const jinak = w => JINAK[w] ?? [];
function rozeberDotaz(dotaz) {
  dotaz = dotaz.replace(/delonghi/gi, 'de longhi'); // v katalogu se značka píše dvěma slovy
  // Paměť bývá varianta výrobku a v názvu není. Hledáme bez ní, výrobky s ní v názvu jen posuneme výš.
  const pamet = rozeberVariantu(dotaz).pamet, bezPameti = pamet ? dotaz.replace(/(\d+\s*(gb)?\s*[/+]\s*)?\d+\s*(gb|tb)(?![a-z])/gi, ' ') : dotaz;
  return { pamet, sl: slova(slova(bezPameti).join('').length > 1 ? bezPameti : dotaz) };
}
/** Stačí tolik známých výrobků, které někdo prodává, a velký katalog už neprohledáváme: hledání je pak hned a bez zboží, které nikdo nemá.
 *  Když je co ukázat, čekáme na něj jen chvilku. Zbytek si stránka vyžádá sama za chvíli (neuplne). */
const DOST = 60, DOST_NAPOVEDA = 6;
async function najdiVse(dotaz, napoveda) {
  const cele = rozepis(dotaz), dotazy = [cele, dotaz].filter(Boolean).map(rozeberDotaz).filter(d => d.sl.length && d.sl.join('').length > 1);
  if (!dotazy.length) throw new Chyba('Napište aspoň dva znaky.');
  const zname = q('SELECT kat,znacka,od,odhad,obchodu,hod,hlasu,pokles,minrok FROM vyrobky WHERE slug=?'), nalez = new Map(), zaznamy = new Map(); let neuplne = false;
  const zaznam = slug => { if (!zaznamy.has(slug)) zaznamy.set(slug, zname.get(slug) ?? null); return zaznamy.get(slug); };
  // Rozepsaná zkratka má přednost: kdo píše „gta“, chce nejspíš hru
  const pridej = (d, l, trest) => { const b = body(d); for (const slug of l) { const n = b(slug, zaznam(slug)) + trest - (cele && d === dotazy[0] ? 20 : 0); if (!(nalez.get(slug) <= n)) nalez.set(slug, n); } };
  for (const d of dotazy) pridej(d, await najdiZname(d.sl), 0);
  const prodavanych = () => { let n = 0; for (const slug of nalez.keys()) n += zaznam(slug)?.obchodu > 0; return n; };
  if (prodavanych() < (napoveda ? DOST_NAPOVEDA : DOST) && jeKatalog) {
    const hledejVe = async (d, ss, trest) => { if (!ss.length) return; const mame = prodavanych() >= (napoveda ? 1 : 12), r = await zKatalogu(ss, napoveda ? mame ? 80 : 250 : mame ? 150 : 1200); neuplne ||= r.neuplne; pridej(d, r.l, trest); };
    for (const d of dotazy) await hledejVe(d, d.sl, 0);
    // Když nic nemá všechna slova, zkusíme vždy jedno vynechat
    if (!nalez.size) for (const d of dotazy) if (d.sl.length > 1) for (let i = 0; i < d.sl.length; i++) await hledejVe(d, d.sl.filter((_, j) => j !== i), 50);
  }
  // Co teď nikdo neprodává, jen překáží. Ukážeme to, až když není nic lepšího.
  const dost = prodavanych(), jenKod = slug => dotazy.every(d => d.sl.some(w => !/\d/.test(w) && w.length < 5 && !slug.split('-').some(t => t.startsWith(w) && !/\d/.test(t.slice(w.length)))));
  let l = [...nalez].filter(([slug]) => { const z = zaznam(slug); return !(z && !z.obchodu && dost >= 12) && !(!z && dost && jenKod(slug)); });
  l = l.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)).map(([slug]) => proFiltr(slug, zaznam(slug)));
  return { l: jenZnacka(l, dotaz) ? pestre(l) : l, neuplne };
}
/** Jak dobře výrobek sedí na dotaz; menší číslo je lepší. */
function body({ sl, pamet }) {
  // Slova dotazu, která jsou názvem známé kategorie: „sluchátka sony“ má dát sluchátka, ne baterie do nich
  // „telefon“ jsou mobilní telefony, ale ne držáky na telefon
  const vKat = (k, w) => k.startsWith(w) ? 30 : k.includes(' ' + w) && !/ (na|pro|k|ke|do|detsk|hrack)/.test(' ' + k) ? 22 : 0;
  const katSlova = [...sl.filter(w => w.length > 4).map(kmen), ...sl.flatMap(jinak)].filter(w => nazvyKategorii().some(k => vKat(k, w)));
  const chce = new Set(sl), kmeny = sl.map(kmen), presPamet = pamet && new RegExp(`(^|-)${pamet.replace(' ', '-?').toLowerCase()}(-|$)`);
  return (slug, z) => {
    const t = slug.split('-');
    let b = t.length * 2;
    for (const w of sl) b += t.includes(w) ? -8 : t.some(x => x.startsWith(w)) ? 3 : 5;
    for (const x of t) if (DOPLNKY.has(x) && !chce.has(x)) b += 14;
    if (!t.slice(0, 2).some(x => x.startsWith(kmeny[0]))) b += 4;
    if (presPamet && !presPamet.test(slug)) b += z && z.obchodu ? 0 : 3;
    // „tablety“ jsou nejdřív tablety, až potom tablety do myčky
    const sedi = z && katSlova.length ? Math.max(...katSlova.map(w => vKat(slovaKat(z.kat), w))) : 0;
    if (sedi) b -= sedi + Math.min(14, 2 * Math.log2(z.obchodu + 1)) + (slovaKat(z.kat).split(' ').every(x => sl.some(w => x.startsWith(kmen(w)))) ? 12 : 0);
    if (z && jeDoplnek(slovaKat(z.kat), kmeny)) b += 14;
    return b + (z ? z.obchodu ? -12 - Math.min(6, Math.log2(z.obchodu + 1)) : 40 : 12);
  };
}
/** Úvodní stránka: ceny výrobků na regálu, oddělení s fotkou a zboží, které prodává nejvíc obchodů. */
export function vitrina() {
  const v = dejVyber(), zname = q('SELECT * FROM vyrobky WHERE slug=?'), karty = l => l.map(s => zname.get(s)).filter(z => z?.obchodu > 0).map(z => naKartu(z.slug, z));
  return { regal: REGAL.map(naRegal), oddeleni: v.oddeleni, slevy: karty(v.slevy), oblibene: karty(v.oblibene) };
}
// Úvodní výběr a první stránky oddělení si ukládáme i na disk, ať jsou hned po spuštění. Nové skládá na pozadí vlákno, do té doby ukazujeme minulé.
const vlakno = vlaknoOddeleni(path.join(DATA, 'hlidac.db')), zeStavu = klic => { try { return JSON.parse(q('SELECT hodnota FROM stav WHERE klic=?').get(klic)?.hodnota ?? 'null'); } catch { return null; } };
const doStavu = (klic, x) => q('INSERT INTO stav(klic,hodnota) VALUES(?,?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota').run(klic, JSON.stringify(x));
let vyber = null, vyberBezi = false;
function dejVyber() {
  if (!vyber?.oddeleni.length) { vyber = zeStavu('vyber'); if (!vyber?.oddeleni?.length) { vyber = slozVyber(q); if (vyber.oddeleni.length) doStavu('vyber', vyber); } }
  if (vyber.oddeleni.length && vyber.cas < Date.now() - 15 * 60e3 && !vyberBezi) {
    vyberBezi = true; const g = zaklad;
    vlakno.udelej('vyber').then(v => { if (g === zaklad) doStavu('vyber', vyber = v); }).catch(e => { console.error('Úvodní výběr:', e.message); vyber.cas = Date.now(); }).finally(() => { vyberBezi = false; });
  }
  return vyber;
}
/** Základ se vyměnil, všechno předem připravené zahodíme. Číslo pozná výsledek, který se začal skládat ještě ze starého. */
let zaklad = 0;
function zapomenPripravene() { zaklad++; vyber = null; prvniStranky.clear(); q("DELETE FROM stav WHERE klic='vyber' OR klic LIKE 'odd:%'").run(); vlakno.zapomen(); }
/** Na regálu stojí konkrétní barva nebo velikost, a tak u ní má být její cena; než ji zjistíme, ukážeme cenu od nejlevnější varianty. */
function naRegal(r) {
  const p = cenaUlozena(klicV(r.slug, r.varianta)); if (p) return { ...r, od: p.od ?? null, obchodu: p.obchodu ?? null, cas: p.cas, presne: true };
  const z = q('SELECT od,odhad,obchodu,cas FROM vyrobky WHERE slug=?').get(r.slug), odhad = z?.od == null && z?.odhad && z.obchodu > 0 && odhadPlati(); return { ...r, od: z?.od ?? (odhad ? z.odhad : null), obchodu: z?.obchodu ?? null, cas: null, presne: !r.varianta && !odhad, odhad: odhad ? true : undefined };
}
const poctyKategorii = () => dejVyber().pocty;
/** Všechny kategorie po odděleních, od největší. */
export function kategorie() {
  const podle = new Map(ODDELENI.map(o => [o.id, { id: o.id, pocet: 0, kategorie: [] }]));
  for (const { kat, n } of poctyKategorii()) { const s = podle.get(oddeleniPro(kat)?.id); if (s) { s.pocet += n; s.kategorie.push([kat, n]); } }
  return { oddeleni: [...podle.values()].filter(s => s.pocet) };
}
const PREDEM = 240, prvniStranky = new Map(), skladaSe = new Map();
/** Uložená stránka z minulého běhu. Jiná verze aplikace ji mohla uložit v jiném tvaru, takovou složíme znovu. */
const ulozena = id => { const z = zeStavu('odd:' + id); return z?.slugy && Object.keys(RADIT).every(r => z.razene?.[r]) ? z : null; };
function slozStranku(id) {
  let p = skladaSe.get(id); if (p) return p;
  const g = zaklad; p = vlakno.udelej('zaklad', { odd: id, pocet: PREDEM, razeni: Object.keys(RADIT) }).then(o => { if (g === zaklad && o.vse) { prvniStranky.set(id, o); doStavu('odd:' + id, o); } return o; }).finally(() => skladaSe.delete(id));
  p.catch(e => console.error('Oddělení:', e.message)); skladaSe.set(id, p); return p;
}
/** Oddělení bez filtru otevírá skoro každý, proto ho máme složené předem. Starší než hodina ukážeme hned a na pozadí složíme nové. */
function prvniStranka(id) {
  const z = prvniStranky.get(id) ?? ulozena(id); if (!z) return slozStranku(id);
  prvniStranky.set(id, z); if (z.cas < Date.now() - 36e5) slozStranku(id).catch(() => {});
  return z;
}
/** Po spuštění připraví oddělení, která ještě složená nejsou. */
export async function pripravOddeleni() { for (const { id } of dejVyber().oddeleni) if (!(prvniStranky.has(id) || ulozena(id))) await slozStranku(id).catch(() => {}); }
/** Výrobky jednoho oddělení, které už ze Zboží.cz známe. */
export async function vOddeleni(id, { od = 0, filtr = null, razeni = '', strucne = false, predem = false } = {}) {
  if (!ODDELENI.some(o => o.id === id)) throw new Chyba('Takové oddělení nemáme.', 404);
  const f = uprav(filtr), voleb = kolik(f), prvni = await prvniStranka(id), hotova = !voleb && od + STRANKA <= PREDEM, samaKategorie = voleb > 0 && voleb === f.kategorie.length;
  // Od největší, ať pořadí zboží nezávisí na tom, co člověk zaškrtl dřív
  if (f.kategorie.length > 1) { const mista = new Map(prvni.moznosti.kategorie.map((k, i) => [k.nazev, i])); f.kategorie.sort((a, b) => (mista.get(a) ?? 1e9) - (mista.get(b) ?? 1e9)); }
  let o = prvni; if (!hotova) { o = await vlakno.udelej('stranka', { odd: id, filtr: f, razeni, od, pocet: 3 * STRANKA, samaKategorie }); if (o.castecne) o = { ...prvni, ...o, moznosti: { ...o.moznosti, kategorie: [...prvni.moznosti.kategorie, ...o.moznosti.kategorie.filter(k => !k.pocet)] } }; }
  const slugy = hotova ? (RADIT[razeni] ? o.razene[razeni] : o.slugy).slice(od, od + 3 * STRANKA) : o.slugy, kat = q('SELECT kat FROM vyrobky WHERE slug=?'), vysledky = slugy.slice(0, STRANKA).map(slug => dnesni({ slug }));
  if (!predem) chci(slugy.map(s => ({ kategorie: kat.get(s)?.kat })));
  if (strucne) return { vysledky };
  // Kdo oddělení otevřel, nejspíš bude filtrovat nebo řadit. Seznam si k tomu vlákno připraví, až odpověď odejde.
  if (hotova && !od) setTimeout(() => { if (vlakno.volne()) vlakno.udelej('priprav', { odd: id }).catch(() => {}); }, 300).unref();
  return { vse: o.vse, celkem: hotova ? o.vse : o.celkem, vysledky, moznosti: o.moznosti, ukazky: od ? undefined : o.ukazky };
}
const dnesni = x => naKartu(x.slug, q('SELECT * FROM vyrobky WHERE slug=?').get(x.slug) ?? null);
const naKartu = (slug, z) => ({ ...presna(slug, z), ...z?.od == null && z?.odhad && z.obchodu > 0 && !z.precteno && odhadPlati() ? { od: z.odhad, obchodu: z.obchodu, presne: false, odhad: true } : null });
const presna = (slug, z) => ({ kategorie: z?.kat ?? null, odd: jineOddeleni(z?.kat), slug, nazev: z?.nazev ?? nazevZ(slug), obrazek: z?.obrazek ?? null, od: z?.od ?? null, cas: z?.od == null ? null : z.cas, presne: z?.od == null || z.precteno === z.cas ? undefined : false, obchodu: z?.obchodu && z.od == null ? null : z?.obchodu ?? null, pokles: z?.pokles || null, minrok: !!z?.minrok, hod: z?.hod ?? null, hlasu: z?.hlasu ?? null });

const haler = x => x > 0 ? Math.round(x) / 100 : null;
const logo = s => { try { const u = new URL(s); return u.protocol === 'https:' && /\.sdn\.cz$/.test(u.hostname) ? u.href : null; } catch { return null; } };
export const obrazek = (s, r = 350) => { try { const u = new URL(s, 'https://x'); return u.protocol === 'https:' && /\.sdn\.cz$/.test(u.hostname) ? `${u.origin}${u.pathname}?fl=res%2C${r}%2C${r}%2C1%7Cwebp%2C80` : null; } catch { return null; } };
/** Kategorie pro našeptávač. */
export function kategoriePro(dotaz) {
  const w = slova(dotaz); if (!w.length) return [];
  // Koncovku slova odpouštíme. Napřed je název, jehož slovo je napsanému nejblíž („kabelk“ jsou Kabelky, „kabel“ kabely), pak kratší: ten bývá hlavní kategorie, delší příslušenství.
  const l = [], kmeny = w.map(x => x.length < 5 ? x : x.replace(/[aeiouy]$/, ''));
  for (const k of poctyKategorii()) {
    const s = slova2(k.kat).split(' '); let navic = 0;
    for (let i = 0; i < w.length && navic >= 0; i++) {
      let nej = Infinity; for (const x of s) { if (x.startsWith(kmeny[i])) nej = Math.min(nej, x.length - kmeny[i].length); else if (w[i].length > 4 && x.startsWith(w[i].slice(0, -1))) nej = Math.min(nej, 50); }
      navic = nej === Infinity ? -1 : navic + nej;
    }
    if (navic >= 0 && oddeleniPro(k.kat)) l.push([navic, s.length, k]);
  }
  return l.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 2).map(([, , k]) => ({ nazev: k.kat, oddeleni: oddeleniPro(k.kat).id }));
}
export const pouzite = (nazev, vykup) => !!vykup || /(^|[^\p{L}])(použit|repasovan|renovovan|refurbished|bazar|rozbalen|zánovní|po servisu)|stav\s*:?\s*[a-c]\b[+-]?|jakost|[-–]\s[abc][+-]?\s*$|\([abc]\)\s*$/iu.test(nazev.normalize('NFC'));

// Úhlopříčky televizí a podobné varianty jsou samostatné výrobky s vlastní adresou
const jinySlug = (url, slug) => { const m = /^\/vyrobek\/([a-z0-9-]+)\/$/.exec(url ?? ''); return m && m[1] !== slug ? m[1] : undefined; };
/** Zboží.cz občas k výrobku přiřadí jen příslušenství („náhradní pouzdro pro…“). Prozradí ho cena hluboko pod ostatními. Čeká nabídky od nejlevnější. */
export function bezOmylu(nabidky) {
  const c = nabidky.filter(o => !o.pouzite).map(o => o.cena), stred = c.length ? (c[(c.length - 1) >> 1] + c[c.length >> 1]) / 2 : 0;
  return c.length < 3 ? nabidky : nabidky.filter(o => o.pouzite || o.cena >= stred * .45);
}
// Dlouhý popis zkrátíme na celé věty
const poVetu = (t, n) => { if (t.length <= n) return t; const i = t.lastIndexOf('. ', n); return i > n / 3 ? t.slice(0, i + 1) : t.slice(0, n).replace(/\s\S*$/, '') + '…'; };
const parametry = p => (p.parameterGroups ?? []).flatMap(g => g?.parameters ?? []).filter(x => x?.displayName && x.displayValue && !/^ne$/i.test(x.displayValue)).slice(0, 14).map(x => [String(x.displayName).slice(0, 80), `${x.displayValue} ${x.displayAbbreviation ?? ''}`.trim().slice(0, 160)]);
/** Výrobek z veřejného API Zboží.cz (robots.txt ho povoluje). Na rozdíl od stránky výrobku vrací nabídky všech obchodů, ne jen pěti nejlevnějších. */
const znacka = p => { const z = odent(String(p?.vendor?.displayName ?? p?.vendorName ?? '')).replace(/\s+/g, ' ').trim(); return z.length > 1 && z.length <= 40 && !/^(neznam|ostatn|nezad|bez zna|no ?name|n\/a)/.test(bezDia(z)) ? z : null; };
export function rozeber(odpoved, slug) {
  const p = odpoved?.product, nazev = odent(String(p?.parentDisplayName || p?.displayName || ''));
  if (!nazev) throw new Chyba('Výrobek se nepodařilo přečíst. Zkuste to později.', 502);
  const vse = (p.cheapestOffers?.offers ?? []).map(o => ({
    id: String(o.id ?? ''), obchodId: o.shop?.id ?? null, foto: obrazek(o.image, 1200),
    obchod: String(o.shop?.displayName ?? 'Neznámý obchod').slice(0, 80), nazev: odent(String(o.displayName ?? '')).slice(0, 200), cena: haler(o.price),
    doprava: o.delivery?.count > 0 ? Math.max(0, o.delivery.minPrice || 0) / 100 : null, skladem: o.availability === 'in_stock', pouzite: pouzite(String(o.displayName ?? ''), o.isBargainPurchase),
    hodnoceni: o.shop?.rating > 0 ? o.shop.rating : null, hodnotilo: o.shop?.overallRatingCount ?? 0, logo: logo(o.shop?.logo),
  })).filter(o => o.cena).sort((a, b) => a.cena - b.cena);
  const nabidky = bezOmylu(vse), varianty = (p.variants ?? []).filter((v, i, l) => v.normalizedName && v.shopCount && l.findIndex(x => x.normalizedName === v.normalizedName && x.shopCount) === i);
  return {
    id: p.id, slug, galerie: galerie([varianty.find(v => v.normalizedName === p.normalizedNameExt)?.image, ...(p.images ?? []), p.image], nabidky.map(o => o.foto), varianty.some(v => barva(v.displayName)) ? 4 : 8), nazev: nazev.slice(0, 200), kategorie: String(p.category?.displayName ?? ''), obrazek: obrazek(p.image ?? p.images?.[0]),
    varianta: varianty.length ? p.normalizedNameExt || null : null, obchodu: new Set(nabidky.map(o => o.obchodId ?? o.obchod)).size, nabidky,
    od: (nabidky.find(o => !o.pouzite) ?? nabidky[0])?.cena ?? null, // použité kusy cenu na kartě nesnižují
    varianty: varianty.map(v => ({ id: Number(v.id) || undefined, kod: v.normalizedName, nazev: String(v.displayName).slice(0, 120), od: haler(v.minPrice), obchodu: v.shopCount, slug: jinySlug(v.url, slug), obrazek: obrazek(v.image) })),
    znacka: znacka(p), hodnoceni: p.votes > 0 && p.rating > 0 ? p.rating : null, hlasu: p.votes ?? 0, popis: poVetu(odent(String(p.description ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(), 900), parametry: parametry(p),
    cas: Date.now(),
  };
}
/** Vývoj nejnižší ceny za rok: starší data po měsících, poslední tři měsíce po dnech. Dny, kdy cenu kazilo příslušenství nebo použitý kus, vynecháme. */
export function zTrendu(odpoved, od = Infinity) {
  // Za kolik se výrobek prodává dnes, za to se prodával i dřív: takový záznam omyl není
  const jisty = x => x.minPriceHa >= od * 97;
  const body = (odpoved?.pricePoints ?? []).filter(x => x.minPriceHa > 0 && (jisty(x) || x.minPriceHa >= (x.medianPriceHa || 0) * .45)).sort((a, b) => a.date - b.date)
    // Jednorázový propad hluboko pod běžnou cenu i pod sousední záznamy není sleva, ale omylem zařazená nabídka
    .filter((x, i, l) => { const okoli = [l[i - 2], l[i - 1], l[i + 1], l[i + 2]].filter(Boolean).map(y => y.minPriceHa).sort((a, b) => a - b); return jisty(x) || !(x.minPriceHa < (x.medianPriceHa || 0) * .62 && okoli.length && x.minPriceHa < okoli[okoli.length >> 1] * .72); })
    .map(x => [x.date * 1000, x.minPriceHa / 100]);
  if (body.length < 2) return null;
  let poMesicich = 0; while (body[poMesicich + 1]?.[0] - body[poMesicich][0] > 20 * DEN) poMesicich++;
  return { body, poMesicich };
}
const zPodobnych = (r, slug) => (r?.products ?? []).filter(p => /^[a-z0-9-]+$/.test(p.normalizedName ?? '') && p.normalizedName !== slug)
  .map(p => ({ id: Number(p.productId) || null, maVarianty: p.numberVariants > 0 || p.parentProductId > 0, slug: p.normalizedName, nazev: odent(String(p.displayName)).slice(0, 200), obrazek: obrazek(p.images?.[0]?.imageUrl), od: haler(p.minPrice), obchodu: p.shopCount ?? 0, hodnoceni: p.reviewsCount > 0 && p.rating > 0 ? p.rating : null, hlasu: p.reviewsCount || null }))
  .filter((p, i, l) => (l.videno ??= new Set()).has(p.slug) ? false : l.videno.add(p.slug));

// Zboží.cz má ke každé barvě vlastní fotky, jen na konci bývají společné snímky v jiných barvách; u barevných variant proto bereme první čtyři.
// Aspoň čtyři fotky: když jich Zboží.cz u výrobku tolik nemá, doplníme je z nabídek obchodů
export function galerie(hlavni, zNabidek, nejvic = 8) {
  const g = [...new Set(hlavni.map(f => obrazek(f, 1200)).filter(Boolean))].slice(0, nejvic);
  for (const f of zNabidek) if (g.length < 4 && f && !g.includes(f)) g.push(f);
  return g;
}
const mezipamet = new Map();
// Značka podoby uložených dat: po její změně se staré záznamy nečtou
const PODOBA = '1|', klicV = (slug, varianta) => `${slug}?${varianta ?? ''}`;
export const kam = slug => q('SELECT na FROM presuny WHERE slug=?').get(slug)?.na ?? slug;
/** Uložený výrobek z paměti, nebo z disku. */
function ulozene(k) {
  const m = mezipamet.get(k); if (m) return m;
  const z = q('SELECT cas,od,obchodu,data FROM nabidky WHERE klic=?').get(PODOBA + k); if (!z) return null;
  try {
    const n = { p: Promise.resolve(JSON.parse(zlib.gunzipSync(z.data))), ceka: false, cas: z.cas, od: z.od, obchodu: z.obchodu };
    mezipamet.set(k, n); return n;
  } catch { return null; }
}
/** Jen cena a její stáří, bez rozbalování nabídek. */
const cenaUlozena = k => { const m = mezipamet.get(k); return m?.cas ? m : q('SELECT cas,od,obchodu FROM nabidky WHERE klic=?').get(PODOBA + k); };
const naDisk = (k, r) => q('INSERT INTO nabidky(klic,cas,od,obchodu,data) VALUES(?,?,?,?,?) ON CONFLICT(klic) DO UPDATE SET cas=excluded.cas,od=excluded.od,obchodu=excluded.obchodu,data=excluded.data').run(PODOBA + k, r.cas, r.od, r.obchodu, zlib.gzipSync(JSON.stringify(r)));
/** Co si lidé otevřeli, obnovujeme na pozadí, ať je to příště čerstvé. */
export const videl = (slug, varianta) => q('UPDATE nabidky SET videno=? WHERE klic=?').run(Date.now(), PODOBA + klicV(slug, varianta));
const uklidNabidky = () => q('DELETE FROM nabidky WHERE klic IN (SELECT klic FROM nabidky ORDER BY coalesce(videno,0)>? DESC, cas DESC LIMIT -1 OFFSET 4000)').run(Date.now() - 30 * DEN);
export function overSlug(slug, varianta) {
  if (!/^[a-z0-9-]{1,300}$/.test(slug ?? '') || (varianta && !/^[a-z0-9-]{1,200}$/.test(varianta))) throw new Chyba('Neplatný výrobek.', 404);
}
/** Zboží.cz počítá do ceny variant i použité kusy. U variant, které už jsme četli, víme cenu nového. */
export const upresniVarianty = (slug, varianty) => varianty.map(v => { const z = cenaUlozena(v.slug ? klicV(v.slug) : klicV(slug, v.kod)); return z?.od && z.cas > Date.now() - DEN ? { ...v, od: z.od } : v; });
export const adresa = (slug, varianta) => `${ZBOZI}/vyrobek/${slug}/${varianta ? `?varianta=${varianta}` : ''}`;
const adresaApi = (slug, varianta) => `${ZBOZI}/api/v3/product/${slug}/?${varianta ? `productVariant=${varianta}&` : ''}limitTopOffers=1&limitCheapOffers=-1&filterFields=$all$`;
let rejstrik = null, rejstrikStavi = null, nazvyKat = null; const pribylo = new Map();
export const zapomenRejstrik = () => { rejstrik = rejstrikStavi = null; hledano.clear(); };
/** Názvy kategorií bez opakování. Skáče po indexu, celý katalog kvůli nim nečte. */
const vsechnyKategorie = () => q('WITH RECURSIVE t(k) AS (SELECT min(kat) FROM vyrobky UNION ALL SELECT (SELECT min(kat) FROM vyrobky WHERE kat>t.k) FROM t WHERE t.k IS NOT NULL) SELECT k FROM t WHERE k IS NOT NULL').all().map(x => x.k);
const nazvyKategorii = () => nazvyKat ??= [...new Set(vsechnyKategorie().map(slova2))];
/** Rejstřík pro hledání je dlouhý text, řádek na výrobek a nahoře ty, které prodává nejvíc obchodů: „ slova adresy⇥ slova kategorie“.
 *  Statisíce samostatných řetězců by zabraly několikrát víc paměti a prohledávaly by se pomaleji. Čte se jen z indexu, tabulka se kvůli němu neprochází. */
async function postavRejstrik() {
  pribylo.clear(); nazvyKat = null;
  // Názvy, které říkají něco jiného než adresa. Bývá jich pár.
  db.exec("CREATE INDEX IF NOT EXISTS i_hledani ON vyrobky(slug) WHERE hledani<>''");
  const jine = new Map(q("SELECT slug,hledani FROM vyrobky WHERE hledani<>''").all().map(x => [x.slug, x.hledani])), podle = new Map();
  // Řádky jedné kategorie se stejným počtem obchodů hned spojíme, statisíce krátkých řetězců se v paměti nesejdou
  const pridej = (l, kat) => {
    const k = kat ? ' ' + slova2(kat) : ''; let kus = [];
    l.forEach(({ slug, obchodu }, i) => { kus.push(` ${slug.replaceAll('-', ' ')}\t${k}${jine.get(slug) ?? ''}\n`); if (l[i + 1]?.obchodu !== obchodu) { (podle.get(obchodu) ?? podle.set(obchodu, []).get(obchodu)).push(kus.join('')); kus = []; } });
  };
  const cti = q('SELECT slug,obchodu FROM vyrobky WHERE kat=? ORDER BY obchodu'), oddych = () => new Promise(ok => setImmediate(ok));
  pridej(q('SELECT slug,obchodu FROM vyrobky WHERE kat IS NULL').all(), null);
  for (const kat of vsechnyKategorie()) { pridej(cti.all(kat), kat); await oddych(); }
  // Text je rozdělený na bloky a u každého víme, jaké začátky slov v něm určitě nejsou. Hledání pak většinu bloků vůbec nečte.
  const bloky = [], znaky = []; let t = performance.now();
  for (const o of [...podle.keys()].sort((a, b) => b - a)) {
    const s = podle.get(o).join(''); podle.delete(o);
    for (let i = 0; i < s.length;) {
      const k = i + BLOK >= s.length ? s.length : s.indexOf('\n', i + BLOK) + 1, b = s.slice(i, k); i = k; bloky.push(b); znaky.push(zacatkySlov(b));
      if (performance.now() - t > 8) { await oddych(); t = performance.now(); }
    }
  }
  return rejstrik = { bloky, znaky, cas: Date.now() };
}
const BLOK = 16000, BITU = 1 << 14;
/** Otisk začátku slova: tři, nebo u delších pět písmen od daného místa. */
const zamichej = h => (h ^ h >>> 13) & BITU - 1;
const otisk = (s, i, n) => { let h = 7; for (let k = 0; k < n; k++) h = Math.imul(h, 31) + s.charCodeAt(i + k) | 0; return zamichej(h); };
function zacatkySlov(b) {
  const z = new Uint8Array(BITU >> 3);
  for (let i = 0, n = b.length - 6; i < n; i++) {
    if (b.charCodeAt(i) !== 32) continue;
    let h = Math.imul(Math.imul(Math.imul(7, 31) + b.charCodeAt(i + 1) | 0, 31) + b.charCodeAt(i + 2) | 0, 31) + b.charCodeAt(i + 3) | 0, o = zamichej(h); z[o >> 3] |= 1 << (o & 7);
    h = Math.imul(Math.imul(h, 31) + b.charCodeAt(i + 4) | 0, 31) + b.charCodeAt(i + 5) | 0; o = zamichej(h); z[o >> 3] |= 1 << (o & 7);
  }
  return z;
}
/** Rejstřík se staví na pozadí, spuštění aplikace na něj nečeká. */
const rejstrikVcas = () => { Promise.resolve(rejstrikZbozi()).catch(e => console.error('Rejstřík:', e.message)); };
function rejstrikZbozi() {
  if (!rejstrik || rejstrik.cas < Date.now() - DEN || pribylo.size > 5000) { if (!rejstrikStavi) { const p = rejstrikStavi = postavRejstrik().finally(() => { if (rejstrikStavi === p) rejstrikStavi = null; }); } if (!rejstrik) return rejstrikStavi; rejstrikStavi.catch(e => console.error('Rejstřík:', e.message)); }
  return rejstrik;
}
/** Nejvýš 1 500 známých výrobků, jejichž název nebo kategorie obsahuje začátky všech slov; nejdřív ty, které prodává nejvíc obchodů. */
async function najdiZname(sl) {
  const h = sl.map(w => [kmen(w), ...jinak(w)].map(k => ' ' + k)), ma = (t, x) => x.length > 1 ? x.some(y => t.includes(y)) : t.includes(x[0]), { bloky, znaky } = await rejstrikZbozi(), ven = [], jsou = new Set();
  for (const [slug, r] of pribylo) if (h.every(x => ma(r, x))) { ven.push(slug); jsou.add(slug); }
  // Bloky procházíme podle nejdelšího slova, to bývá nejvzácnější; ostatní ověříme jen na řádcích, kde je
  const hlavni = h.reduce((a, b) => Math.min(...b.map(x => x.length)) > Math.min(...a.map(x => x.length)) ? b : a), jine = h.filter(x => x !== hlavni);
  // Slova o jednom a dvou písmenech jsou skoro všude, podle těch bloky nevybíráme
  const slovaH = hlavni.map(x => x.slice(1)), sita = h.filter(x => x.every(y => y.length > 3)).map(x => x.map(y => otisk(y, 1, y.length > 5 ? 5 : 3)));
  for (let b = 0; b < bloky.length && ven.length < 1500; b++) {
    const z = znaky[b]; if (!sita.every(x => x.some(o => z[o >> 3] & 1 << (o & 7)))) continue;
    const t = bloky[b], nalezy = [];
    // Hledáme slovo bez mezery před ním a tu ověříme zvlášť: mezer je v textu tolik, že by hledání několikrát zpomalily
    for (const slovo of slovaH) for (let i = t.indexOf(slovo); i >= 0;) {
      if (t.charCodeAt(i - 1) !== 32) { i = t.indexOf(slovo, i + 1); continue; }
      const zac = t.lastIndexOf('\n', i) + 1, kon = t.indexOf('\n', i);
      if (!jine.length || jine.every(x => ma(t.slice(zac, kon), x))) nalezy.push(zac);
      i = t.indexOf(slovo, kon);
    }
    if (hlavni.length > 1) nalezy.sort((x, y) => x - y);
    let pred = -1; for (const zac of nalezy) { if (ven.length >= 1500) break; if (zac === pred) continue; pred = zac; const slug = t.slice(zac + 1, t.indexOf('\t', zac)).replaceAll(' ', '-'); if (!jsou.has(slug)) ven.push(slug); }
  }
  return ven;
}
/** Číslo výrobku pro vývoj ceny. Má-li varianty, uložíme ho záporné: seznam mívá číslo jiné varianty, než která se otevře. */
const cisloSVariantami = p => { const id = Number(p.id) || null; return id && (p.varianty?.length || p.maVarianty) ? -id : id; };
/** Uloží, co o výrobku víme. Do „hledani“ patří jen slova názvu, která nejsou v adrese; kategorie se bere z „kat“. */
function ulozVyrobek(p, kategorie, cas, precteno) {
  const n = slova2(p.nazev); if (nazvyKat && !nazvyKat.includes(slova2(kategorie))) nazvyKat = null; if (p.znacka) znacky?.set(bezDia(p.znacka), p.znacka);
  if (rejstrik || rejstrikStavi) pribylo.set(p.slug, ` ${n} ${slova2(kategorie)}`);
  return q('INSERT INTO vyrobky(slug,nazev,obrazek,od,obchodu,hledani,kategorie,cas,precteno,kat,znacka,hod,hlasu,cislo) VALUES(?,?,?,?,?,?,\'\',?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET nazev=excluded.nazev,obrazek=excluded.obrazek,od=excluded.od,obchodu=excluded.obchodu,hledani=excluded.hledani,kategorie=\'\',kat=excluded.kat,cas=excluded.cas,precteno=coalesce(excluded.precteno,precteno),znacka=coalesce(excluded.znacka,znacka),hod=coalesce(excluded.hod,hod),hlasu=coalesce(excluded.hlasu,hlasu),cislo=coalesce(excluded.cislo,cislo)')
    .run(p.slug, p.nazev, p.obrazek, p.od, p.obchodu, n.replaceAll(' ', '-') === p.slug ? '' : ' ' + n, cas, precteno, kategorie, p.znacka ?? null, p.hodnoceni ?? null, p.hlasu || null, cisloSVariantami(p));
}

/** Přečte výrobek. Starší ceny (nejvýš třídenní) vrátí hned s příznakem „stare“ a na pozadí načte nové. */
export async function vyrobek(slug, varianta = null, cerstve = CERSTVE, prednost = PREDNOST.clovek) {
  overSlug(slug, varianta);
  const k = klicV(slug, varianta), m = ulozene(k);
  if (m && (m.ceka || m.cas > Date.now() - cerstve)) { if (m.ceka) povys(k, prednost); return m.p; }
  if (m && cerstve === CERSTVE && m.cas > Date.now() - 3 * DEN) { nacti(k, slug, varianta, prednost).catch(() => {}); return { ...await m.p, stare: true }; }
  return nacti(k, slug, varianta, prednost);
}
const nacitaSe = new Map();
const povys = (k, p) => { const n = nacitaSe.get(k); if (n && n.poradi.p < p) { n.poradi.p = p; popozen(); } };
/** Stáhne výrobek; když ho Zboží.cz mezitím přejmenovalo nebo zrušilo variantu, dojde až k tomu dnešnímu. */
async function najdi(slug, varianta, poradi) {
  let s = kam(slug), v = varianta;
  for (let i = 0; ; i++) {
    try { return rozeber(await stahniJson(adresaApi(s, v), undefined, poradi), s); } catch (e) {
      const cil = e.presun && i < 3 && zAdresy(new URL(e.presun, ZBOZI).href);
      if (!cil) throw e;
      if (cil.slug !== s) q('INSERT INTO presuny(slug,na) VALUES(?,?) ON CONFLICT(slug) DO UPDATE SET na=excluded.na').run(slug, cil.slug);
      overSlug(cil.slug, cil.varianta); s = cil.slug; v = cil.varianta;
    }
  }
}
function nacti(k, slug, varianta, prednost = PREDNOST.clovek) {
  if (nacitaSe.has(k)) { povys(k, prednost); return nacitaSe.get(k).p; }
  const poradi = { p: prednost }, p = najdi(slug, varianta, poradi), z = { p, ceka: true, cas: 0 }, stary = mezipamet.get(k);
  nacitaSe.set(k, { p, poradi });
  if (!stary) mezipamet.set(k, z);
  return p.then(r => {
    Object.assign(z, { ceka: false, cas: r.cas, od: r.od, obchodu: r.obchodu });
    transakce(() => {
      const pred = varianta ? null : q('SELECT od,pokles,minrok FROM vyrobky WHERE slug=?').get(r.slug);
      // Karta výrobku ukazuje výchozí variantu, cena jiné varianty ji proto nesmí přepsat
      if (!varianta || !q('SELECT 1 FROM vyrobky WHERE slug=? AND precteno IS NOT NULL').get(r.slug)) ulozVyrobek(r, r.kategorie, r.cas, varianta ? null : r.cas);
      // Pod starým jménem už výrobek nenabízíme, prodává se pod novým
      if (r.slug !== slug) q('UPDATE vyrobky SET obchodu=0, od=NULL, precteno=? WHERE slug=?').run(r.cas, slug);
      // Slevu jsme počítali z jiné ceny: po zdražení ji hned zrušíme a z nové ceny ji spočítáme znovu
      if (pred?.od && pred.od !== r.od && (pred.pokles || pred.minrok)) {
        if (!(r.od < pred.od)) q('UPDATE vyrobky SET pokles=0, minrok=0 WHERE slug=?').run(r.slug);
        setTimeout(() => vyvojCeny(slug, null, PREDNOST.pozadi).catch(() => {}), 1000).unref();
      }
      naDisk(k, r);
    });
    mezipamet.delete(k); mezipamet.set(k, z);
    if (!varianta && r.varianta) mezipamet.set(klicV(slug, r.varianta), z);
    for (const v of r.varianty) if (v.id) cislaVariant.set(v.slug ? klicV(v.slug) : klicV(slug, v.kod), v.id); while (cislaVariant.size > 2e4) cislaVariant.delete(cislaVariant.keys().next().value);
    while (mezipamet.size > 1500) mezipamet.delete(mezipamet.keys().next().value);
    return r;
  }, e => {
    if (!stary) mezipamet.delete(k);
    // Zrušený výrobek nesmí v seznamech zůstat se starou cenou
    if (e.neni && !varianta) { q('UPDATE vyrobky SET obchodu=0, od=NULL, precteno=? WHERE slug=?').run(Date.now(), slug); q('DELETE FROM nabidky WHERE klic=?').run(PODOBA + k); mezipamet.delete(k); }
    throw e;
  }).finally(() => nacitaSe.delete(k));
}
/** Cena na kartu nebo na regál: jen to, co karta ukazuje. */
const obnovujeSe = new Map();
/** Cena na kartě. Jedním dotazem obnovíme celou kategorii, takže sousední karty mají cenu taky. Seznam ale počítá i použité kusy,
 *  proto si karta potom řekne ještě o přesné ověření. Když chce mít Zboží.cz klid, zůstane cena, kterou známe. */
export async function cenaKarty(slug, varianta, presne = false) {
  const karta = () => q('SELECT * FROM vyrobky WHERE slug=?').get(slug), z = karta(); let zeSeznamu = null;
  try {
    if (!presne && !varianta && z?.kat) {
      const cerstva = z => z.cas > Date.now() - KARTA && z.obchodu != null, k = q('SELECT cas FROM kategorie WHERE nazev=?').get(z.kat);
      if (!cerstva(z) && k) {
        if (!obnovujeSe.has(z.kat) && k.cas < Date.now() - KARTA) obnovujeSe.set(z.kat, obnovKategorii(z.kat, PREDNOST.karta).finally(() => obnovujeSe.delete(z.kat)));
        await obnovujeSe.get(z.kat)?.catch(e => { if (e.pauza) throw e; });
      }
      const n = karta(); if (cerstva(n)) zeSeznamu = { od: n.od, obchodu: n.obchodu, cas: n.cas, presne: n.precteno === n.cas };
    }
    if (zeSeznamu) return zeSeznamu;
    const r = await vyrobek(slug, varianta, KARTA, presne ? PREDNOST.overeni : PREDNOST.karta);
    return { od: r.od, obchodu: r.obchodu, cas: r.cas, presne: true, ...z?.obrazek ? null : { nazev: r.nazev, obrazek: r.obrazek, kategorie: r.kategorie } };
  } catch (e) { if (!e.pauza) throw e; return { pauza: e.pauza }; }
}

/** Záznamy cen za rok ze Zboží.cz. Ukládáme je na disk: podruhé je graf hned a nové dny se doplní na pozadí, dnešní cenu známe z nabídek. */
const trendy = new Map(), trendBezi = new Map(), TREND = 12 * 36e5;
function trend(id, prednost) {
  let m = trendy.get(id);
  if (!m) { const z = q('SELECT cas,data FROM trendy WHERE id=?').get(id); if (z) trendy.set(id, m = { cas: z.cas, body: JSON.parse(z.data) }); }
  if (m?.cas > Date.now() - TREND) return m.body;
  const p = nactiTrend(id, m ? Math.min(prednost, PREDNOST.karta) : prednost);
  if (m?.cas > Date.now() - 14 * DEN) { p.catch(() => {}); return m.body; }
  return p;
}
function nactiTrend(id, prednost) {
  const b = trendBezi.get(id); if (b) { if (b.poradi.p < prednost) { b.poradi.p = prednost; popozen(); } return b.p; }
  const poradi = { p: prednost }, p = stahniJson(`${ZBOZI}/api/v3/pricetrend/product-v3/${id}`, { monthsBack: 13 }, poradi).catch(e => { if (e.prazdne || e.neni) return null; throw e; }).then(r => {
    const m = { cas: Date.now(), body: (r?.pricePoints ?? []).map(x => ({ date: x.date, minPriceHa: x.minPriceHa, medianPriceHa: x.medianPriceHa })) };
    q('INSERT INTO trendy(id,cas,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET cas=excluded.cas,data=excluded.data').run(id, m.cas, JSON.stringify(m.body));
    trendy.delete(id); trendy.set(id, m); while (trendy.size > 1500) trendy.delete(trendy.keys().next().value);
    return m.body;
  }).finally(() => trendBezi.delete(id));
  trendBezi.set(id, { p, poradi }); return p;
}
const uklidTrendy = () => q('DELETE FROM trendy WHERE id IN (SELECT id FROM trendy ORDER BY cas DESC LIMIT -1 OFFSET 6000)').run();
/** Číslo varianty známe už ze seznamu variant, historie pak nemusí čekat na její nabídky. */
const cislaVariant = new Map();
/** Vývoj ceny za rok pro graf. O data si řekne souběžně s nabídkami. Zboží bez variant má číslo jisté a na nabídky vůbec nečeká;
 *  u ostatních se počká, která varianta se otevře. Když historie není, vrátí null. */
export async function vyvojCeny(slug, varianta = null, prednost = PREDNOST.clovek) {
  overSlug(slug, varianta);
  const z = varianta ? null : q('SELECT cislo,od,odhad FROM vyrobky WHERE slug=?').get(kam(slug)), znama = cislaVariant.get(klicV(slug, varianta)), jiste = znama ?? (z?.cislo > 0 ? z.cislo : null);
  const predem = jiste ?? (z?.cislo ? -z.cislo : null), ceka = predem ? Promise.resolve(trend(predem, prednost)) : null; ceka?.catch(() => {});
  const poNabidkach = (async () => {
    const r = await vyrobek(slug, varianta, CERSTVE, prednost), id = Number(r.id); if (!r.od || !id) return null;
    const historie = zTrendu({ pricePoints: await (id === predem ? ceka : trend(id, prednost)) }, r.od);
    if (historie) { const v = shrnuti(historie, r.od); q('UPDATE vyrobky SET pokles=?, minrok=? WHERE slug=? AND od=?').run(v.pokles, v.minimum ? 1 : 0, r.slug, r.od); }
    return historie;
  })();
  if (!jiste) return poNabidkach;
  poNabidkach.catch(() => {});
  const body = await ceka.catch(() => null), historie = body && zTrendu({ pricePoints: body }, z?.od ?? z?.odhad ?? undefined);
  return historie ?? poNabidkach;
}
/** Podobné zboží pod výrobkem. Ceny z něj se naučí i karty. */
const podobna = new Map();
export async function podobne(slug, varianta = null, prednost = PREDNOST.karta) {
  const r = await vyrobek(slug, varianta, CERSTVE, prednost), k = klicV(slug, varianta), m = podobna.get(k);
  if (m && m.cas > Date.now() - TREND) return m.p;
  const p = stahniJson(`${ZBOZI}/api/v1/product/${Number(r.id)}/similar?limit=24`, undefined, { p: Math.min(prednost, PREDNOST.karta) }).then(x => {
    const l = zPodobnych(x, r.slug);
    // Co jsme nedávno přečetli přímo, víme přesněji: seznam podobných počítá i použité kusy a kategorii neuvádí
    transakce(() => { for (const x of l) ulozZeSeznamu(x, r.kategorie, r.cas); }); return l;
  }).catch(() => { podobna.delete(k); return []; }); // výpadek neukládáme
  podobna.set(k, { p, cas: Date.now() }); while (podobna.size > 1500) podobna.delete(podobna.keys().next().value);
  return p;
}
export async function navic(slug, varianta = null, prednost = PREDNOST.clovek) {
  const [historie, l] = await Promise.all([vyvojCeny(slug, varianta, prednost).catch(() => null), podobne(slug, varianta, prednost)]);
  return { historie, podobne: l };
}
/** Skutečná sleva v procentech a jestli je dnešní cena nejnižší za sledovaný rok. */
export function shrnuti({ body }, od, now = Date.now()) {
  const h = body.filter((b, i) => !i || b[1] !== body[i - 1][1]).map(b => [...b]);
  if (h.at(-1)[1] !== od) h.push([Math.max(now - 1, h.at(-1)[0] + 1), od]);
  const a = analyza(h, { now }), drive = body.map(b => b[1]);
  return { pokles: a.druh === 'skutecna' ? Math.round(a.pokles) : 0, minimum: now - body[0][0] > 60 * DEN && od < Math.min(...drive) * 1.0001 && od < Math.max(...drive) * .97 };
}
const slova2 = s => (bezDia(s).match(/[a-z0-9]+/g) ?? []).join(' ');
const slovaK = new Map(), slovaKat = k => { let s = slovaK.get(k); if (s === undefined) slovaK.set(k, s = slova2(k ?? '')); return s; };

/** Cena pro hlídání: nejlevnější nová nabídka napříč obchody. */
export async function cenaVyrobku(slug, varianta) {
  const r = await vyrobek(slug, varianta, CENA, PREDNOST.karta), n = r.nabidky.find(x => !x.pouzite);
  // Zrušenou variantu Zboží.cz nahradí jinou; její cenu ale nesmíme vydávat za cenu té hlídané
  if (varianta && r.varianta && r.varianta !== varianta) throw new Chyba('Tahle varianta se už neprodává.');
  if (!n) throw new Chyba('Tento výrobek teď nikdo nový neprodává.');
  return { cena: n.cena, mena: 'CZK', puvodni: null, sklad: n.skladem, nazev: r.nazev + (r.varianta ? `, ${r.varianty.find(v => v.kod === r.varianta)?.nazev ?? r.varianta}` : ''), obchod: n.obchod, obrazek: r.obrazek, varianta: r.varianta };
}
export function zAdresy(url) {
  const u = new URL(url), m = /^\/vyrobek\/([a-z0-9-]+)\/?$/.exec(u.pathname);
  return m && u.hostname.replace(/^www\./, '') === new URL(ZBOZI).hostname.replace(/^www\./, '') ? { slug: m[1], varianta: u.searchParams.get('varianta') } : null;
}
