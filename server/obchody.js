// Odkaz „Koupit v obchodě“ vede rovnou na stránku výrobku v obchodě. Zboží.cz ji neuvádí (má jen placené
// prokliky, které robots.txt zakazuje), proto ji hledáme ve veřejné mapě webu obchodu a ověřujeme cenou.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { DATA, CLOUD, q, priProbuzeni } from './db.js';
import { stahni, stahniStranku, stahniText, robotsMapy, Chyba } from './stahni.js';
import { vytahni, odent } from './extract.js';
import { bezDia } from './katalog.js';
import { cistyNazev, dotazObchodu as dotaz, prvniVysledek } from '../public/varianty.js';
export { cistyNazev, dotaz, prvniVysledek };

const gunzip = promisify(zlib.gunzip), gzip = promisify(zlib.gzip);
const MAPY = path.join(DATA, 'mapy'), DEN = 864e5, MAX_MAP = 110, MAX_OBCHODU = 200, MAX_MAPY = 1e8;
if (!CLOUD) fs.mkdirSync(MAPY, { recursive: true });

const domena = h => h.toLowerCase().replace(/^www\./, '');
// Velké obchody, které v názvu na Zboží.cz doménu nemají
const ZNAME = { planeo: 'planeo.cz', datart: 'datart.cz', comfor: 'comfor.cz', sportisimo: 'sportisimo.cz', megapixel: 'megapixel.cz', fotolab: 'fotolab.cz', 'dr.max lékárna': 'drmax.cz', 'benu lékárna': 'benu.cz', 'fotoškoda': 'fotoskoda.cz', queens: 'queens.cz', 't-mobile': 't-mobile.cz', 'husky cz': 'huskycz.cz', naboso: 'naboso.cz',
  'inpraise computers': 'inpraise.cz', 'jirno - store & servis': 'jirno.cz', 'bohemia computers': 'bohemiapc.cz', 'suntech computer s.r.o.': 'suntech.cz', 'elektro oáza': 'oaza.cz', 'dno elektro': 'dno.cz', 'eo computers': 'eo.cz', veashop: 'veashop.cz', 'kamerový svět': 'kamerovysvet.cz', 'xevos store': 'xevos.store', 'penta cz s.r.o.': 'penta.cz', sanitino: 'sanitino.cz', 'pekro - prodejem služby nekončí': 'pekro.cz', 'mobil pohotovost': 'mp.cz', 'mobilprovás': 'mobilprovas.cz', 'jarabák': 'jarabak.cz', 'lékárna ave': 'lekarnaave.cz', 'moje lékárna (sanovia, s.r.o.)': 'mojelekarna.cz', 'pemi drogerie': 'pemi.cz', '4kids': '4kids.cz', 'elektro dvořák': 'elektrodvorak.cz', sevt: 'sevt.cz', bauhaus: 'bauhaus.cz', 'siko koupelny & kuchyně': 'siko.cz', 'knihy dobrovský': 'knihydobrovsky.cz', martinus: 'martinus.cz' };
// Tyhle obchody roboty nepouštějí, takže adresu jejich hledání zjistit neumíme; pro člověka funguje
const HLEDANI = { 'alza.cz': 'https://www.alza.cz/search.htm?exps=%DOTAZ%', 'mironet.cz': 'https://www.mironet.cz/ProductList/showSearch?EXPS=%DOTAZ%', 'smarty.cz': 'https://www.smarty.cz/Vyhledavani?query=%DOTAZ%', 'allegro.cz': 'https://allegro.cz/vyhledavani?string=%DOTAZ%', 'datart.cz': 'https://www.datart.cz/vyhledavani?q=%DOTAZ%', 'lekarna.cz': 'https://www.lekarna.cz/vyhledavani/?query=%DOTAZ%', 'expert.cz': 'https://www.expert.cz/exec/search.aspx?exps=%DOTAZ%' };
export function domenaZJmena(o) {
  if (ZNAME[o.toLowerCase()]) return ZNAME[o.toLowerCase()];
  const m = /(?:^|[\s(])((?:[\p{L}0-9-]+\.)+(?:cz|com|eu|sk|shop|store|online))(?=[\s/)]|$)/iu.exec(o)?.[1].toLowerCase().replace(/^www\./, '');
  // Domény .cz diakritiku neumějí: „Lékárna.cz“ je lekarna.cz a „Svět Počítačů.cz“ je svetpocitacu.cz
  return !m ? null : bezDia(m) === m ? m : bezDia(/^[\p{L}\d -]+\.\p{L}+$/u.test(o.trim()) ? o.replace(/\s+/g, '') : m);
}
const stejnyWeb = (url, web) => { try { const a = domena(new URL(url).hostname), b = domena(new URL(web).hostname); return a === b || a.endsWith('.' + b) || b.endsWith('.' + a); } catch { return false; } };

// ---------- web obchodu a jeho vyhledávání
const holy = t => bezDia(t).replace(/[^a-z0-9]+/g, '');
/** Domény, které by obchod bez domény v názvu mohl mít: „ABS MOBIL“ → absmobil.cz, abs-mobil.cz */
export function moznaDomena(jmeno) {
  const sl = bezDia(jmeno.split(/[–—+/,(|]| - /)[0]).replace(/\b(s\.? ?r\.? ?o\.?|a\.s\.?|spol\.?|e-?shop|eshop)(?=\s|$)/g, ' ').match(/[a-z0-9]+/g) ?? [];
  if (!sl.length) return [];
  return [...new Set([sl.join(''), sl.join('-'), sl[0].length >= 5 ? sl[0] : null])].filter(x => x?.length >= 3).map(x => x + '.cz');
}
async function zjistiWeb(jmeno) {
  const d = domenaZJmena(jmeno);
  if (d) return uvod(d);
  for (const k of moznaDomena(jmeno)) {
    const u = await uvod(k).catch(() => null);
    // Cizí web poznáme podle toho, že se v názvu stránky obchod nehlásí
    const t = u && holy((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(u.html)?.[1] ?? '') + (/<meta[^>]*og:site_name[^>]*>/i.exec(u.html)?.[0] ?? ''));
    if (t && t.includes(holy(k.slice(0, -3)))) return u;
  }
  return null;
}
async function uvod(domena) {
  for (const web of ['https://www.' + domena, 'https://' + domena]) {
    try {
      let s = await stahniStranku(web + '/');
      const dal = /<meta[^>]+http-equiv=["']?refresh[^>]+url=([^"'>\s]+)/i.exec(s.html)?.[1];
      if (dal) { const cil = new URL(odent(dal), s.url).href; if (stejnyWeb(cil, web)) s = await stahniStranku(cil).catch(() => ({ html: '', url: cil })); }
      return { web: new URL(s.url).origin, html: s.html };
    } catch (e) { if (!(e instanceof Chyba)) throw e; }
  }
  // Obchod roboty nepouští, člověku se ale stránka otevře
  const h = new URL('https://' + domena).hostname;
  return { web: 'https://' + (h.split('.').length === 2 ? 'www.' : '') + h, html: '' };
}

/** Adresa hledání přímo v obchodě: nejdřív standardní SearchAction, pak vyhledávací formulář. */
export function sablonaHledani(html, web) {
  web = web.replace(/\/+$/, '');
  for (const m of html.matchAll(/"target"\s*:\s*(?:"([^"]+)"|\{[^{}]*?"urlTemplate"\s*:\s*"([^"]+)")/g)) {
    const s = odent((m[1] ?? m[2]).replace(/\\\//g, '/').replace(/\\u002F/gi, '/'));
    const t = s.replace(/\{[^{}]*\}/, '%DOTAZ%');
    if (t.includes('%DOTAZ%') && stejnyWeb(t.replace('%DOTAZ%', 'x'), web)) return t.replace(/^http:/, 'https:');
  }
  const at = (tag, a) => { const m = new RegExp(`\\s${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? odent(m[1] ?? m[2]) : null; };
  for (const [, tag, telo] of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    if (/post/i.test(at(' ' + tag, 'method') ?? '')) continue;
    const vst = [...telo.matchAll(/<input\b[^>]*>/gi)].map(m => m[0]);
    const pole = vst.find(i => at(i, 'type') === 'search' && at(i, 'name')) ?? vst.find(i => /^(q|query|string|search|s|hledej|hledat|hledani|text|phrase|fraze|dotaz|term|keyword|vyhledavani|search_query|fulltext|slovo|exps|[a-z]+\[(k|q|s|query|search|text)\])$/i.test(at(i, 'name') ?? ''));
    if (!pole) continue;
    try {
      const u = new URL(at(' ' + tag, 'action') || '/', web);
      for (const i of vst) if (at(i, 'type') === 'hidden' && at(i, 'name') && (at(i, 'value') ?? '').length < 60) u.searchParams.set(at(i, 'name'), at(i, 'value') ?? '');
      u.searchParams.set(at(pole, 'name'), 'DOTAZZDE');
      if (stejnyWeb(u.href, web)) return u.href.replace('DOTAZZDE', '%DOTAZ%');
    } catch { /* zkusíme další formulář */ }
  }
  // Formulář jen pro skript, ale stránka sama odkazuje na nějaké hotové hledání
  for (const m of html.matchAll(/\shref\s*=\s*["']([^"'\s]*(?:hled[aeá]|vyhled|search)[^"'\s?]*\?[^"'\s]+)["']/gi)) {
    try {
      const u = new URL(odent(m[1]), web), p = [...u.searchParams.keys()].find(k => /^(q|query|keywords?|string|search|s|text|phrase|fraze|dotaz|term|hledat)$/i.test(k));
      if (!p || !stejnyWeb(u.href, web)) continue;
      return `${u.origin}${u.pathname}?${encodeURIComponent(p)}=%DOTAZ%`;
    } catch { /* zkusíme další odkaz */ }
  }
  // OpenCart hledá skriptem, formulář nemá, adresa je ale vždy stejná
  if (/index\.php\?route=|catalog\/view\/(javascript|theme)/.test(html)) return web + '/index.php?route=product/search&search=%DOTAZ%';
  // Shoptet, nejrozšířenější e-shopové řešení u nás, má hledání vždy na stejné adrese
  return /cdn\.myshoptet\.com/.test(html) ? web + '/vyhledavani/?string=%DOTAZ%' : null;
}
async function obchod(o) {
  const klic = String(o.id ?? o.jmeno), z = q('SELECT * FROM obchody WHERE klic=?').get(klic);
  if (z && z.cas > Date.now() - (z.hledani ? 60 : 2) * DEN) return z;
  let web = null, hledani = null;
  try {
    const u = await zjistiWeb(o.jmeno);
    if (u) { web = u.web; hledani = HLEDANI[domena(new URL(web).hostname)] ?? sablonaHledani(u.html, web); }
  } catch (e) { if (!(e instanceof Chyba)) throw e; }
  const n = { klic, web, hledani, cas: Date.now() };
  q('INSERT OR REPLACE INTO obchody(klic,web,hledani,cas) VALUES(?,?,?,?)').run(klic, web, hledani, n.cas);
  return n;
}

// ---------- mapa webu obchodu
const mapyBezi = new Map();
async function mapa(web) {
  if (CLOUD) return []; // mapy obchodů mají i desítky megabajtů; na Cloudflare stačí zeptat se hledání v obchodě
  const f = path.join(MAPY, domena(new URL(web).hostname).replace(/[^a-z0-9.-]/g, '_') + '.gz');
  try { const s = fs.statSync(f); if (s.mtimeMs > Date.now() - 7 * DEN) return (await gunzip(await fs.promises.readFile(f))).toString().split('\n'); } catch { /* stáhneme */ }
  if (!mapyBezi.has(f)) mapyBezi.set(f, (async () => {
    const zdroje = await robotsMapy(web), fronta = (zdroje.length ? zdroje : [web + '/sitemap.xml']).filter(u => stejnyWeb(u, web)), videno = new Set(), adresy = new Set();
    let n = 0;
    while (fronta.length && n < MAX_MAP && adresy.size < 5e5) {
      const u = fronta.shift();
      if (videno.has(u)) continue;
      videno.add(u); n++;
      const loc = []; let zbytek = '', rozcestnik = null;
      try {
        for await (const k of stahniText(u)) {
          zbytek += k;
          const konec = zbytek.lastIndexOf('</loc>'); if (konec < 0) { if (zbytek.length > 1e6) break; continue; }
          rozcestnik ??= /<sitemapindex/i.test(zbytek.slice(0, 3000));
          for (const m of zbytek.slice(0, konec).matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)) { const x = odent(m[1]); if (stejnyWeb(x, web)) loc.push(x); }
          zbytek = zbytek.slice(konec + 6);
          if (loc.length > 5e5) break;
        }
      } catch { if (!loc.length) continue; }
      // Rozcestník map: přednost mají ty s výrobky
      if (rozcestnik) fronta.unshift(...loc.filter(x => /produ|product|zbozi|goods|item|detail/i.test(x)), ...loc.filter(x => !/produ|product|zbozi|goods|item|detail|image|blog|clan|categ|kateg|brand|znack/i.test(x)));
      else for (const x of loc) adresy.add(x);
    }
    const s = [...adresy];
    await fs.promises.writeFile(f, await gzip(s.join('\n')));
    // Prázdná mapa bývá jen výpadek obchodu, zkusíme ji znovu za hodinu, ne až za týden
    if (!s.length) { const t = (Date.now() - 7 * DEN + 36e5) / 1e3; await fs.promises.utimes(f, t, t); }
    // Držíme jen naposledy stažené mapy, aby disk nerostl donekonečna
    let misto = MAX_MAPY;
    fs.readdirSync(MAPY).map(x => { const p = path.join(MAPY, x), s = fs.statSync(p); return [p, s.mtimeMs, s.size]; }).sort((a, b) => b[1] - a[1])
      .forEach(([x, , b], i) => { if ((misto -= b) < 0 || i >= MAX_OBCHODU) fs.rmSync(x, { force: true }); });
    return s;
  })().finally(() => mapyBezi.delete(f)));
  return mapyBezi.get(f);
}

// ---------- porovnání názvu nabídky s adresou
const BARVY = { blue: 'modra', modry: 'modra', modre: 'modra', black: 'cerna', cerny: 'cerna', cerne: 'cerna', white: 'bila', bily: 'bila', bile: 'bila', starlight: 'bila', red: 'cervena', cerveny: 'cervena', cervene: 'cervena', green: 'zelena', zeleny: 'zelena', zelene: 'zelena', pink: 'ruzova', ruzovy: 'ruzova', ruzove: 'ruzova', yellow: 'zluta', zluty: 'zluta', silver: 'stribrna', stribrny: 'stribrna', stribrne: 'stribrna', gray: 'seda', grey: 'seda', sedy: 'seda', sede: 'seda', gold: 'zlata', zlaty: 'zlata', orange: 'oranzova', oranzovy: 'oranzova', purple: 'fialova', fialovy: 'fialova', lavender: 'levandulova', levandulovy: 'levandulova', hnedy: 'hneda', brown: 'hneda' };
const JE_BARVA = new Set(Object.values(BARVY)), VERZE = new Set('pro max plus mini ultra air lite fe se slim edge neo duo oled disc digital'.split(' '));
const SUM = new Set('a v s z na do pro_ html htm php cz eu detail p produkt product products zbozi novy nova nove barva zdarma doprava skladem distribuce apple nepouzity'.split(' '));
export const znaky = t => new Set((bezDia(t).replace(/\+/g, ' plus ').replace(/(\d)(gb|tb|mm|cm|kg|ks|mah|w|l)\b/g, '$1 $2').match(/[a-z0-9]+/g) ?? []).map(w => BARVY[w] ?? w).filter(w => !SUM.has(w)));
const vaha = w => /\d/.test(w) ? (w.length > 4 ? 5 : 3) : JE_BARVA.has(w) ? 2 : 1;
export function shoda(A, url) {
  let cesta; try { cesta = decodeURIComponent(new URL(url).pathname); } catch { return 0; }
  const cast = cesta.split('/').filter(Boolean).sort((a, b) => b.length - a.length)[0] ?? '';
  const B = znaky(cast);
  if (/\/(navod|manual|blog|clan(ek|ky)|magazin|recenze|poradna|servis)[a-z-]*\//i.test(cesta)) return 0;
  const POUZITE = /bazar|zanovni|pouzit|repas|rozbalen|refurb/;
  if (POUZITE.test(bezDia(cesta)) && !POUZITE.test([...A].join(' '))) return 0;
  return shodaSlov(A, B);
}
/** Jak moc se dva názvy shodují: 0 až 1, nula znamená jiný výrobek. */
export function shodaSlov(A, B) {
  if (B.size < 2) return 0;
  // „Pro“ v češtině znamená i „určeno pro“, na konci verze modelu ale rozhoduje
  for (const w of VERZE) if (A.has(w) !== B.has(w)) return 0;
  const bA = [...A].filter(w => JE_BARVA.has(w)), bB = [...B].filter(w => JE_BARVA.has(w));
  if (bA.length && bB.length && !bA.some(w => bB.includes(w))) return 0;
  // Většina slov modelové řady musí sedět („Niceboy Titan 4“ není „Niceboy Airsport 4“) a nový kus nevede do bazaru
  const slova = [...A].filter(w => !/\d/.test(w) && !JE_BARVA.has(w)).slice(0, 5);
  if (slova.filter(w => B.has(w)).length < slova.length * 0.6) return 0;
  let spolu = 0, a = 0, b = 0;
  for (const w of A) { a += vaha(w); if (B.has(w)) spolu += vaha(w); else if (/^\d{1,4}$/.test(w)) return 0; }
  for (const w of B) if (A.has(w) || !/^\d{5,}$/.test(w)) b += vaha(w);
  return a && b ? 2 * spolu / (a + b) : 0;
}


export async function najdiVyrobek(web, nabidka) {
  const A = znaky(cistyNazev(nabidka.nazev));
  if (A.size < 2) return null;
  const kand = [];
  let n = 0;
  for (const u of await mapa(web)) {
    const s = shoda(A, u);
    if (s >= 0.6) kand.push([s, u]);
    if (++n % 4000 === 0) await new Promise(ok => setImmediate(ok)); // velké mapy nesmějí zdržet ostatní požadavky
  }
  return overCenou(kand, nabidka);
}
/** Z nejpodobnějších stránek vybere tu, na které sedí i cena. */
async function overCenou(kand, nabidka) {
  kand.sort((x, y) => y[0] - x[0] || x[1].length - y[1].length);
  let bezCeny = null;
  for (const [s, u] of kand.slice(0, 3)) {
    let r; try { r = vytahni(await stahni(u)); } catch { continue; }
    if (r && sediCena(r, nabidka)) return u;
    if (!r && s >= 0.85) bezCeny ??= u;
  }
  return bezCeny;
}
const sediCena = (r, n) => Math.abs(r.cena - n.cena) <= n.cena * 0.1;

/** Odkazy ze stránky s výsledky hledání, které názvem nebo adresou odpovídají nabídce: [[shoda, adresa]] */
export function vysledkyHledani(html, adresa, A) {
  const nej = new Map(), at = (tag, a) => { const m = new RegExp(`\\s${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? m[1] ?? m[2] : ''; };
  for (const [, tag, telo] of html.matchAll(/<a\b([^>]*)>([\s\S]{0,4000}?)<\/a>/gi)) {
    const h = odent(at(tag, 'href'));
    if (!h || /^(#|javascript:|mailto:|tel:)/i.test(h)) continue;
    let u; try { u = new URL(h, adresa); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || !stejnyWeb(u.href, adresa) || u.pathname === '/' || /kosik|cart|login|prihlas|porovn|wishlist|obliben/i.test(u.pathname)) continue;
    u.hash = '';
    const popisky = [at(tag, 'title'), telo.replace(/<[^>]*>/g, ' '), at(/<img\b[^>]*>/i.exec(telo)?.[0] ?? '', 'alt')].map(x => odent(x).trim()).filter(x => x.length > 5 && x.length < 250);
    const s = Math.max(shoda(A, u.href), ...popisky.map(x => shodaSlov(A, znaky(x))), 0);
    if (s >= 0.6 && s > (nej.get(u.href) ?? 0)) nej.set(u.href, s);
  }
  return [...nej].map(([u, s]) => [s, u]);
}
/** Obchod bez použitelné mapy webu: zeptáme se jeho vlastního hledání a vezmeme výsledek, na který sedí název i cena. */
export async function najdiHledanim(hledani, nabidka) {
  const A = znaky(cistyNazev(nabidka.nazev));
  if (A.size < 2) return null;
  const s = await stahniStranku(hledani.replace('%DOTAZ%', encodeURIComponent(dotaz(nabidka.nazev))));
  // Jediný výsledek obchody často rovnou otevřou
  if (shoda(A, s.url) >= 0.6) { const r = vytahni(s.html); if (r && sediCena(r, nabidka)) return s.url; }
  return overCenou(vysledkyHledani(s.html, s.url, A), nabidka);
}

/** Kam poslat kupujícího: ověřená stránka výrobku → první stránka, kterou v tom obchodě najde vyhledávač. */
const bezi = new Map(); priProbuzeni(() => bezi.clear());
/** Kolika nejlevnějším nabídkám připravíme odkaz dopředu, než na ně někdo klikne. Cloudflare zdarma dovolí jen 50 dotazů ven na jednu návštěvu. */
export const PREDEM = CLOUD ? 4 : Infinity;
export function odkaz(nabidka) {
  const klic = `${nabidka.obchodId ?? nabidka.obchod}|${nabidka.nazev}`.slice(0, 400), z = q('SELECT url,druh FROM odkazy WHERE klic=? AND cas > ? - CASE druh WHEN \'vyrobek\' THEN 7 ELSE 1 END * 86400000').get(klic, Date.now());
  if (z) return Promise.resolve(z);
  if (!bezi.has(klic)) bezi.set(klic, (async () => {
    const o = await obchod({ id: nabidka.obchodId, jmeno: nabidka.obchod });
    if (!o.web) return null;
    const tise = e => { if (!(e instanceof Chyba)) console.error('Hledání v obchodě:', e.message); return null; };
    const u = await najdiVyrobek(o.web, nabidka).catch(tise) ?? (o.hledani && await najdiHledanim(o.hledani, nabidka).catch(tise));
    const r = u ? { url: u, druh: 'vyrobek' } : nahradni(o, nabidka);
    q('INSERT OR REPLACE INTO odkazy(klic,url,druh,cas) VALUES(?,?,?,?)').run(klic, r.url, r.druh, Date.now());
    return r;
  })().finally(() => bezi.delete(klic)));
  return bezi.get(klic);
}
// Na tržišti jednotlivé nabídky rychle mizí a vyhledávač by otevřel neplatnou, tam je jistější jeho vlastní hledání
const TRZISTE = new Set(['allegro.cz']);
export const jeTrziste = web => TRZISTE.has(domena(new URL(web).hostname));
export const nahradni = (o, n) => o.hledani && jeTrziste(o.web) ? { url: o.hledani.replace('%DOTAZ%', encodeURIComponent(dotaz(n.nazev))), druh: 'hledani' } : { url: prvniVysledek(o.web, n.nazev), druh: 'prvni' };

/** Pro klik: když přesná stránka není hotová do 6 s, pošleme člověka na první výsledek vyhledávače. */
export async function odkazHned(nabidka) {
  const r = await Promise.race([odkaz(nabidka).catch(() => null), new Promise(ok => setTimeout(ok, 6000).unref())]);
  if (r) return r.url;
  const o = q('SELECT * FROM obchody WHERE klic=?').get(String(nabidka.obchodId ?? nabidka.obchod));
  if (o?.web) return nahradni(o, nabidka).url;
  const d = domenaZJmena(nabidka.obchod);
  return d ? nahradni({ web: 'https://' + d, hledani: HLEDANI[d] }, nabidka).url : null;
}
