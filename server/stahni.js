// Slušné a bezpečné stahování: robots.txt, rozestupy na doménu, žádné adresy vnitřní sítě.
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import dns from 'node:dns';
import net from 'node:net';
import os from 'node:os';
import { CLOUD, priProbuzeni } from './db.js';

export const UA = process.env.USER_AGENT || 'HlidacCenBot/1.0';
const MAX = 12e6;
const ROZESTUP = Number(process.env.ROZESTUP_MS ?? 4000);
const vnitrniPovoleny = () => process.env.POVOLIT_VNITRNI === '1';

const zakazane = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) zakazane.addSubnet(a, p, 'ipv4');
const verejna = new net.BlockList();
verejna.addSubnet('2000::', 3, 'ipv6');
for (const [a, p] of [['2001:db8::', 32], ['2002::', 16], ['2001::', 32], ['64:ff9b::', 96]]) zakazane.addSubnet(a, p, 'ipv6');
export const jeVnitrni = ip => net.isIPv6(ip)
  ? !verejna.check(ip, 'ipv6') || zakazane.check(ip, 'ipv6')
  : zakazane.check(ip, 'ipv4');

// Doma běží aplikace uvnitř domácí sítě. Veřejné adresy téhle sítě (router, ostatní zařízení přes IPv6) proto cizím lidem číst nesmí.
let domaci = { do: 0, l: null }; const mojeAdresy = new Map();
export const zapamatujSvou = ip => { if (net.isIP(ip)) { mojeAdresy.delete(ip); mojeAdresy.set(ip, Date.now()); if (mojeAdresy.size > 20) mojeAdresy.delete(mojeAdresy.keys().next().value); domaci.do = 0; } };
export function jeDomaci(ip) {
  if (process.env.DOMA !== '1') return false;
  if (domaci.do < Date.now()) {
    // Jen veřejné adresy, vnitřní zakazuje jeVnitrni. Každý druh má vlastní seznam: rozsah kolem ::1 by v tom společném zakázal i všechny adresy IPv4.
    const l = { ipv4: new net.BlockList(), ipv6: new net.BlockList() };
    const pridej = (a, p) => {
      a = a.split('%')[0]; const druh = { 4: 'ipv4', 6: 'ipv6' }[net.isIP(a)]; if (!druh || jeVnitrni(a)) return;
      // IPv6 dostává domácnost po celých /64 a víc. Nesmyslně velký rozsah (VPN) by zakázal kus internetu, tam stačí samotná adresa.
      l[druh].addSubnet(a, druh === 'ipv6' ? p >= 48 && p < 64 ? p : 64 : p >= 16 ? p : 32, druh);
    };
    for (const x of Object.values(os.networkInterfaces()).flat()) pridej(x.address, Number(x.cidr?.split('/')[1]));
    for (const a of mojeAdresy.keys()) pridej(a);
    domaci = { do: Date.now() + 60e3, l };
  }
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1] ?? ip;
  return net.isIPv6(v4) ? domaci.l.ipv6.check(v4, 'ipv6') : domaci.l.ipv4.check(v4, 'ipv4');
}
const zakazana = ip => jeVnitrni(ip) || jeDomaci(ip);

export class Chyba extends Error { constructor(msg, kod = 400) { super(msg); this.kod = kod; } }

// Kontrola probíhá při samotném připojení, takže ji neobejde ani změna DNS mezi kontrolou a stažením
export function lookup(host, opts, cb) {
  dns.lookup(host, { ...opts, all: true }, (e, adresy) => {
    if (e) return cb(e);
    if (!vnitrniPovoleny() && adresy.some(a => zakazana(a.address))) return cb(new Chyba('Tuhle adresu nelze sledovat.'));
    opts.all ? cb(null, adresy) : cb(null, adresy[0].address, adresy[0].family);
  });
}

export function overUrl(s) {
  let u;
  try { u = new URL(s); } catch { throw new Chyba('To nevypadá jako odkaz. Vložte celou adresu včetně https://.'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Chyba('Podporujeme jen běžné odkazy http a https.');
  const ip = u.hostname.replace(/^\[|\]$/g, '');
  if (!vnitrniPovoleny() && ((net.isIP(ip) && zakazana(ip)) || (u.port && !['80', '443'].includes(u.port)))) throw new Chyba('Tuhle adresu nelze sledovat.');
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid|msclkid)/i.test(k)) u.searchParams.delete(k);
  return u;
}

// Kdo žádá o text/html, toho Zboží.cz jako prohlížeč posílá na automatické přihlášení Seznamu
const PRIJMU = { 'www.zbozi.cz': '*/*' };
let odeslano = 0;
/** Kolik dotazů už od spuštění odešlo ven. Podle toho si práce na pozadí hlídá, aby jich nebylo moc. */
export const odeslanych = () => odeslano;
const hlavicky = (u, telo) => ({ 'user-agent': UA, accept: PRIJMU[u.hostname] ?? 'text/html,application/xhtml+xml,application/json;q=0.9', 'accept-language': 'cs-CZ,cs;q=0.9', ...telo && { 'content-type': 'application/json' } });
/** Na Cloudflare: do vnitřní sítě se odtud nikdo nedostane a odpověď přijde už rozbalená. */
async function jednouCloud(u, telo) {
  const r = await fetch(u, { method: telo ? 'POST' : 'GET', headers: hlavicky(u, telo), body: telo, redirect: 'manual', signal: AbortSignal.timeout(20000) }), kusy = []; let n = 0;
  if (r.body) for await (const d of r.body) { if ((n += d.length) > MAX) throw new Chyba('Stránka je příliš velká.'); kusy.push(d); }
  return { status: r.status, headers: Object.fromEntries(r.headers), telo: Buffer.concat(kusy) };
}
function jednou(u, telo, surove = false) {
  odeslano++; if (CLOUD) return jednouCloud(u, telo);
  return new Promise((ok, ko) => {
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      method: telo ? 'POST' : 'GET', lookup, signal: AbortSignal.timeout(20000),
      headers: { ...hlavicky(u, telo), 'accept-encoding': 'gzip, br', ...telo && { 'content-length': Buffer.byteLength(telo) } },
    }, res => {
      const enc = res.headers['content-encoding'];
      const z = surove ? null : { gzip: zlib.createGunzip, br: zlib.createBrotliDecompress }[enc]?.();
      const s = z ? res.pipe(z) : res;
      const kusy = []; let n = 0;
      res.on('error', ko);
      s.on('data', d => { if ((n += d.length) > MAX) { req.destroy(); ko(new Chyba('Stránka je příliš velká.')); } else kusy.push(d); });
      s.on('error', ko);
      s.on('end', () => ok({ status: res.statusCode, headers: res.headers, telo: Buffer.concat(kusy) }));
    });
    req.on('error', ko);
    req.end(telo);
  });
}

function dekoduj({ headers, telo }) {
  const cs = /charset=["']?([\w-]+)/i.exec(headers['content-type'] ?? '')?.[1]
    ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(telo.subarray(0, 4096).toString('latin1'))?.[1] ?? 'utf-8';
  try { return new TextDecoder(cs).decode(telo); } catch { return telo.toString('utf8'); }
}

const roboti = new Map();
export function robotsZakazuje(txt, cesta, ua = UA) {
  const jmeno = ua.split('/')[0].toLowerCase();
  const skupiny = []; let g = null, pravidla = true;
  for (const r of txt.split(/\r?\n/)) {
    const m = r.replace(/#.*/, '').match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const k = m[1].toLowerCase();
    if (k === 'user-agent') { if (pravidla) skupiny.push(g = { ua: [], p: [] }); g.ua.push(m[2].toLowerCase()); pravidla = false; }
    else if ((k === 'allow' || k === 'disallow') && g) { pravidla = true; if (m[2]) g.p.push([k === 'allow', m[2]]); }
  }
  const moje = skupiny.filter(s => s.ua.some(u => u !== '*' && u && jmeno.includes(u)));
  let nej = [true, ''];
  for (const s of moje.length ? moje : skupiny.filter(s => s.ua.includes('*'))) for (const [povol, vzor] of s.p) {
    const re = new RegExp('^' + vzor.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\\\$$/, '$'));
    if (re.test(cesta) && (vzor.length > nej[1].length || (vzor.length === nej[1].length && povol))) nej = [povol, vzor];
  }
  return !nej[0];
}
async function robots(u) {
  let z = roboti.get(u.origin);
  if (!z || z.do < Date.now()) {
    let txt = '';
    try {
      let cil = new URL('/robots.txt', u), r;
      for (let i = 0; i < 4; i++) {
        r = await jednou(cil);
        if (r.status < 300 || r.status >= 400 || !r.headers.location) break;
        cil = overUrl(new URL(r.headers.location, cil).href);
      }
      if (r.status === 200) txt = dekoduj(r);
    } catch { /* nedostupný robots.txt nic nezakazuje */ }
    if (roboti.size > 2000) roboti.clear();
    roboti.set(u.origin, z = { txt, do: Date.now() + 864e5 });
  }
  return z.txt;
}
const smim = async u => !robotsZakazuje(await robots(u), u.pathname + u.search);
export const robotsMapy = async web => [...(await robots(new URL(web))).matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map(m => m[1]).filter(s => /^https?:/.test(s));

// Cizí weby čteme po jednom s rozestupem od konce minulého dotazu. Na Zboží.cz čeká uživatel, proto až 4 dotazy naráz a nejvýš 4 za sekundu.
const HOST_ZBOZI = new URL(process.env.ZBOZI_URL || 'https://www.zbozi.cz').host, ZA_SEKUNDU = 4;
const poOknech = host => process.env.ROZESTUP_MS === undefined && host === HOST_ZBOZI;
const naraz = (host, poradi) => host !== HOST_ZBOZI ? 1 : clovek(poradi) ? 4 : 2; // dvě místa jsou vždycky volná pro člověka
const fronty = new Map(); priProbuzeni(() => { for (const f of fronty.values()) clearTimeout(f.casovac); fronty.clear(); });
/** Přednost dotazu: 2 = člověk otevřel výrobek, 1 = ceny karet na obrazovce, 0,5 = jejich přesné ověření, 0 = práce na pozadí. Objekt se dá povýšit i ve frontě. */
export const PREDNOST = { clovek: 2, karta: 1, overeni: .5, pozadi: 0 };
const clovek = poradi => (poradi?.p ?? 2) >= 2;
/** Kdy smí odejít další dotaz. Na co člověk přímo nečeká, jde nejvýš dvakrát za sekundu. Otevřený výrobek si o nabídky a vývoj ceny řekne najednou, za celou sekundu ale nikdy neodejdou víc než čtyři dotazy. */
const smiOdejit = (host, f, poradi) => !poOknech(host) ? f.dalsi : Math.max(f.odeslane.length < ZA_SEKUNDU ? 0 : f.odeslane.at(-ZA_SEKUNDU) + 1000, clovek(poradi) ? 0 : (f.odeslane.at(-1) ?? 0) + 500);
// Když Zboží.cz řekne, že je dotazů moc, dáme mu pokoj: ceny karet a práce na pozadí počkají minutu, příště dvě, nejvýš čtvrt hodiny.
// Výrobek, který člověk sám otevřel, zkusíme znovu po deseti vteřinách.
const klid = { od: 0, do: 0, krat: 0, vsem: 0 };
/** Domluvená pauza musí přežít i uspání aplikace na Cloudflare. */
export const pauza = { cti: () => ({ ...klid }), vrat: z => Object.assign(klid, z) };
const zadostOPauzu = () => { const d = Number(process.env.PAUZA_MS) || 60e3 * 2 ** Math.min(klid.krat, 4); klid.od = Date.now(); klid.do = klid.od + Math.min(d, 9e5); klid.krat++; };
function pockej(poradi) {
  const ted = Date.now(), konec = Math.max(klid.vsem, clovek(poradi) ? Math.min(klid.do, klid.od + 1e4) : klid.do);
  if (konec > ted) throw Object.assign(new Chyba('Zboží.cz si řeklo o chvilku klidu. Zkuste to za minutu.', 503), { pauza: Math.ceil((konec - ted) / 1e3) });
}
function poRade(host, prace, poradi) {
  if (fronty.size > 1000) for (const [h, f] of fronty) if (!f.bezi && !f.cekaji.length && f.dalsi < Date.now()) fronty.delete(h);
  let f = fronty.get(host);
  if (!f) fronty.set(host, f = { bezi: 0, dalsi: 0, odeslane: [], cekaji: [], casovac: null });
  return new Promise((ok, ko) => { f.cekaji.push({ prace, ok, ko, poradi }); pust(host, f); });
}
function pust(host, f) {
  if (!f.cekaji.length) return;
  const naRade = f.cekaji.reduce((n, x, i, l) => (x.poradi?.p ?? 2) > (l[n].poradi?.p ?? 2) ? i : n, 0), { prace, ok, ko, poradi } = f.cekaji[naRade];
  if (f.bezi >= naraz(host, poradi)) return;
  const cekej = smiOdejit(host, f, poradi) - Date.now();
  clearTimeout(f.casovac); f.casovac = null;
  if (cekej > 0) { f.casovac = setTimeout(() => { f.casovac = null; pust(host, f); }, cekej); return; }
  f.cekaji.splice(naRade, 1);
  f.bezi++; f.dalsi = Date.now() + ROZESTUP; f.odeslane.push(Date.now()); if (f.odeslane.length > ZA_SEKUNDU) f.odeslane.shift();
  prace().then(ok, ko).finally(() => { f.bezi--; if (host !== HOST_ZBOZI) f.dalsi = Date.now() + ROZESTUP; pust(host, f); });
  pust(host, f);
}

/** Dotaz ve frontě dostal větší přednost: podíváme se, jestli už nemůže odejít. */
export const popozen = () => { const f = fronty.get(HOST_ZBOZI); if (f) pust(HOST_ZBOZI, f); };

export const stahni = async url => dekoduj(await odpoved(url));
export const stahniStranku = async url => { const r = await odpoved(url); return { html: dekoduj(r), url: r.url }; };
export const stahniJson = async (url, telo, poradi) => { const r = await odpoved(url, telo && JSON.stringify(telo), false, poradi); try { return JSON.parse(r.telo.toString()); } catch { throw new Chyba('Zdroj teď vrací nečitelná data. Zkuste to za chvíli.', 502); } };
export const stahniBajty = async url => (await odpoved(url)).telo;
/** Mapy webů mívají rozbalené desítky megabajtů, proto je rozbalujeme a předáváme po kouscích. */
export async function* stahniText(url) {
  const { telo, headers } = await odpoved(url, undefined, true), enc = headers['content-encoding'];
  let kusy = enc === 'gzip' || enc === 'br' ? pres([telo], enc === 'br' ? zlib.createBrotliDecompress() : zlib.createGunzip()) : [telo];
  const it = kusy[Symbol.asyncIterator]?.() ?? kusy[Symbol.iterator](), prvni = await it.next();
  if (prvni.done) return;
  const zase = async function* () { yield prvni.value; for (let k; !(k = await it.next()).done;) yield k.value; };
  // Soubor .xml.gz je zabalený sám o sobě
  kusy = prvni.value[0] === 0x1f && prvni.value[1] === 0x8b ? pres(zase(), zlib.createGunzip()) : zase();
  const d = new TextDecoder(); let n = 0;
  for await (const k of kusy) { if ((n += k.length) > 3e8) return; yield d.decode(k, { stream: true }); }
}
async function* pres(zdroj, z) {
  (async () => { for await (const k of zdroj) if (!z.write(k)) await new Promise(ok => z.once('drain', ok).once('close', ok)); z.end(); })().catch(e => z.destroy(e));
  yield* z;
}

async function odpoved(url, telo, surove, poradi) {
  let u = overUrl(url);
  for (let i = 0; i < 6; i++) {
    const zbozi = u.host === HOST_ZBOZI && u.pathname.startsWith('/api/'); if (zbozi) pockej(poradi);
    const r = await poRade(u.host, async () => {
      if (zbozi) pockej(poradi); // mezitím co dotaz čekal ve frontě, mohlo Zboží.cz říct dost
      if (!await smim(u)) throw new Chyba('Obchod si automatické čtení této stránky nepřeje (robots.txt). Cenu můžete zapisovat ručně.');
      try { return await jednou(u, telo, surove); } catch (e) {
        if (e instanceof Chyba) throw e;
        // Bezplatný Cloudflare dovolí na jednu návštěvu 50 dotazů ven, s další návštěvou se počítají znovu
        if (CLOUD && /subrequest/i.test(e.message)) throw Object.assign(new Chyba('Je tu teď hodně lidí najednou. Zkuste to za pár vteřin.', 503), { pauza: 3 });
        throw new Chyba(e.name === 'TimeoutError' ? 'Stránka neodpověděla včas.' : 'K webu se nepodařilo připojit.', 502);
      }
    }, poradi);
    if (zbozi && [403, 429, 503].includes(r.status)) {
      if (klid.do <= Date.now()) zadostOPauzu();
      const po = Number(r.headers['retry-after']); if (po > 0) klid.vsem = Date.now() + Math.min(po, 3600) * 1e3;
      pockej(poradi);
    } else if (zbozi && r.status === 200) klid.krat = 0;
    if (r.status >= 300 && r.status < 400 && r.headers.location) { u = overUrl(new URL(r.headers.location, u).href); continue; }
    // API Zboží.cz hlásí přejmenovaný výrobek kódem 301 bez hlavičky, novou adresu píše do těla
    if (r.status === 301 || r.status === 308) { let presun; try { presun = JSON.parse(r.telo.toString()).url; } catch { /* bez adresy */ } if (typeof presun === 'string') throw Object.assign(new Chyba('Stránka se přestěhovala.'), { presun }); }
    if (r.status === 404 || r.status === 410) throw Object.assign(new Chyba('Stránka už neexistuje.'), { neni: true });
    if ([401, 403, 429, 503].includes(r.status)) throw new Chyba('Obchod automatické čtení blokuje. Cenu můžete zapisovat ručně.');
    if (r.status === 204) throw Object.assign(new Chyba('Web neposlal žádná data.'), { prazdne: true });
    if (r.status !== 200) throw new Chyba(`Web vrátil chybu ${r.status}.`);
    return { ...r, url: u.href };
  }
  throw new Chyba('Příliš mnoho přesměrování.');
}
