import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import net from 'node:net';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { db, q, historie, transakce, CLOUD, probud as probudModuly } from './db.js';
import { stahni, overUrl, Chyba, zapamatujSvou, PREDNOST, pauza } from './stahni.js';
import { vytahni, najdiKotvu } from './extract.js';
import { hledej, vyrobek, cenaKarty, videl, cenaVyrobku, zAdresy, adresa, overSlug, upresniVarianty, hlidejKatalog, naplnZaklad, naplnZOdkazu, pripravOddeleni, ucSe, ucSeChvili, vitrina, kategorie, vOddeleni, vyvojCeny, podobne, navic, kategoriePro, jineOddeleni, kolikZbozi } from './katalog.js';
import { ulozZmeny } from './zbozi.js';
import { odkaz, odkazHned, PREDEM as ODKAZU_PREDEM } from './obchody.js';
import { recenze } from './recenze.js';
import { zapisCenu, zkontroluj, spustPlanovac, zkontrolujVcas, dalsiKontrola } from './kontrola.js';
import { klicPush, mailZapnuty, posliKod, push, VEREJNA_URL, nastavAdresu } from './oznam.js';
import { soukromi } from './soukromi.js';

const PUBLIC = CLOUD ? null : path.join(import.meta.dirname, '..', 'public'); // na Cloudflare soubory webu posílá sám Cloudflare
const scrypt = promisify(crypto.scrypt), gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const ROK = 180 * 864e5, MAX_HLIDEK = 200, KOD_PLATI = 6e5, DUVERA = 30 * 864e5;

async function hash(heslo, sul = crypto.randomBytes(16).toString('hex')) {
  return `${sul}:${(await scrypt(heslo, sul, 32)).toString('hex')}`;
}
async function hesloSedi(heslo, ulozene) {
  return crypto.timingSafeEqual(Buffer.from(await hash(heslo, ulozene.split(':')[0])), Buffer.from(ulozene));
}

// --- zveřejnění z domácího počítače: návštěvníci přicházejí tunelem Cloudflare, který běží na stejném počítači
const DOMA = process.env.DOMA === '1', VEREJNE = DOMA && process.env.VEREJNE === '1';
const zCloudflare = req => !!(req.headers['cf-connecting-ip'] || req.headers['cf-ray']);
// Hlavičce s adresou návštěvníka věříme, jen když ji předal program na tomto počítači; zařízení z domácí sítě by si ji mohlo vymyslet
const tunelem = req => VEREJNE && zCloudflare(req) && /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(req.socket.remoteAddress ?? '');
const sifrovane = req => CLOUD ? /^https:/.test(req.headers['x-hc-adresa'] ?? '') : VEREJNE ? tunelem(req) : VEREJNA_URL.startsWith('https:');
let overeni = null;
/** Zeptá se přes internet sám sebe. Pozná tak, že adresa opravdu vede sem, a zároveň zjistí veřejnou adresu domácí sítě, kterou pak nikomu nepřečte. */
export async function overAdresu(url) {
  const klic = overeni = crypto.randomBytes(16).toString('hex');
  try { return (await (await fetch(`${url}/api/adresa?overeni=${klic}`, { signal: AbortSignal.timeout(15e3), redirect: 'error' })).json()).overeno === true; } catch { return false; }
}
export { nastavAdresu };

const pokusy = new Map();
function omez(klic, max, okno) {
  if (CLOUD && PRES_USPANI.test(klic)) klic = otiskKlice(klic);
  const t = Date.now(), z = (pokusy.get(klic) ?? []).filter(x => x > t - okno);
  if (z.length >= max) throw new Chyba('Příliš mnoho pokusů. Zkuste to za chvíli.', 429);
  z.push(t); pokusy.set(klic, z); if (CLOUD && PRES_USPANI.test(klic)) ulozPokusy();
}
// Klíče obsahují IP adresy a e-maily, déle než den je nedržíme
const uklidPokusy = () => { const t = Date.now(); for (const [k, v] of pokusy) if (v.at(-1) < t - (k.includes('-den') ? 864e5 : 36e5)) pokusy.delete(k); };
if (!CLOUD) setInterval(uklidPokusy, 6e5).unref();
// Na Cloudflare se aplikace po pár minutách klidu uspí. Limity, které chrání hesla a poštu, proto ukládáme; e-mail v nich je jen jako otisk a IP adresy tam nejsou vůbec.
const PRES_USPANI = /^(mail|kod|heslo|heslo-den|reg-vse|reg-vse-den)(:|$)/; let casPokusu = null;
const otiskKlice = k => { const i = k.indexOf(':'); return i < 0 || k.startsWith('#') ? k : `#${k.slice(0, i)}:${sha(k).slice(0, 32)}`; };
function ulozPokusy() { casPokusu ??= setTimeout(() => { casPokusu = null; uklidPokusy(); q("INSERT INTO stav(klic,hodnota) VALUES('pokusy',?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota").run(JSON.stringify([...pokusy].filter(([k]) => PRES_USPANI.test(k.replace('#', ''))).map(([k, v]) => [otiskKlice(k), v]))); }, 500); }

// --- ověření vstupů
const castka = (v, povinne = true) => {
  if ((v === null || v === undefined || v === '') && !povinne) return null;
  const n = Math.round(Number(v) * 100) / 100;
  if (!(n > 0 && n < 1e9)) throw new Chyba('Zadejte cenu jako kladné číslo.');
  return n;
};
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const prahZ = v => { const n = Number(v ?? 5); if (!(n >= 0 && n <= 90)) throw new Chyba('Neplatná citlivost.'); return n; };

const naVen = w => ({
  id: w.id, typ: w.typ, nazev: w.vlastni || w.nazev, url: w.url, zdroj: w.zdroj, mena: w.mena,
  puvodni: w.puvodni, min30: w.min30, obchod: w.obchod, obrazek: w.obrazek, kod: !!w.kod, sklad: w.sklad, prah: w.prah, cil: w.cil, chyba: w.chyba, overujeme: w.podezrela, zkontrolovano: w.zkontrolovano,
  historie: historie(w.polozka),
});
const HL = `SELECT h.id,h.typ,h.nazev vlastni,h.prah,h.cil,h.polozka,p.nazev,p.url,p.zdroj,p.mena,p.puvodni,p.min30,p.kod,p.obchod,p.obrazek,p.sklad,p.chyba,p.podezrela,p.zkontrolovano
  FROM hlidky h JOIN polozky p ON p.id=h.polozka WHERE h.uzivatel=? AND h.typ<>'letenka'`;
const hlidka = (u, id) => {
  const w = q(HL + ' AND h.id=?').get(u, Number(id));
  if (!w) throw new Chyba('Hlídka neexistuje.', 404);
  return w;
};

function prihlas(res, req, uzivatel) {
  const t = crypto.randomBytes(32).toString('base64url');
  q('INSERT INTO relace VALUES(?,?,?)').run(sha(t), uzivatel, Date.now() + ROK);
  susenka(res, 'hc', t, ROK);
}
const susenka = (res, jmeno, hodnota, doba) => res.appendHeader('set-cookie', `${jmeno}=${hodnota}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${doba / 1000}${sifrovane(res.req) ? '; Secure' : ''}`);
const zeSusenky = (req, jmeno) => new RegExp(`(?:^|;\\s*)${jmeno}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];

// --- druhý krok přihlášení: kód z e-mailu. Zapne se sám, jakmile server umí posílat poštu.
const jeDuveryhodne = (req, uzivatel) => { const t = zeSusenky(req, 'hcz'); return !!t && !!q('SELECT 1 FROM zarizeni WHERE token=? AND uzivatel=? AND plati>?').get(sha(t), uzivatel, Date.now()); };
// Na domácím počítači okno aplikace vidí jen její majitel, tak mu řekneme, co se s kódem stalo
const doma = t => { if (DOMA && !VEREJNE) console.log(t); };
// Gmail tečky v adrese nerozlišuje: jan.novak@gmail.com i jannovak@gmail.com je jedna schránka, tedy i jeden účet a jeden limit
const schranka = e => { const m = /^(.*)@(?:gmail|googlemail)\.com$/.exec(e); return m ? m[1].replaceAll('.', '') + '@gmail.com' : e; };
const najdiUcet = e => q('SELECT id,email,heslo FROM uzivatele WHERE email=?').get(e) ?? (schranka(e).endsWith('@gmail.com')
  ? q("SELECT id,email,heslo FROM uzivatele WHERE (email LIKE '%@gmail.com' OR email LIKE '%@googlemail.com') AND replace(substr(email,1,instr(email,'@')-1),'.','')||'@gmail.com'=? ORDER BY id LIMIT 1").get(schranka(e)) : undefined);
async function dalsiKod({ ucel = 'vstup', email, heslo = null, uzivatel = null, jazyk }, zadost = crypto.randomBytes(24).toString('base64url')) {
  // Šest kódů po pěti pokusech za hodinu: uhodnout šestimístný kód tak nejde ani se znalostí hesla
  // Obnovu hesla může vyvolat kdokoli, proto má vlastní a přísnější limit a přihlášení nezablokuje
  if (ucel === 'heslo') { omez('heslo:' + schranka(email), 3, 36e5); omez('heslo-den:' + schranka(email), 6, 864e5); } else omez('kod:' + schranka(email), 6, 36e5);
  const kod = String(crypto.randomInt(1e6)).padStart(6, '0'), ted = Date.now(), otisk = sha(zadost);
  q('INSERT OR REPLACE INTO kody(zadost,ucel,email,heslo,uzivatel,jazyk,kod,plati,poslano,pokusu) VALUES(?,?,?,?,?,?,?,?,?,0)').run(otisk, ucel, email, heslo, uzivatel, jazyk, sha(otisk + kod), ted + KOD_PLATI, ted);
  // Neznámý e-mail projde stejně, jen nic nepošleme: z odpovědi se nepozná, kdo tu má účet
  if (ucel === 'heslo' && !uzivatel) { doma(`Obnova hesla: s e-mailem ${email} tu nikdo účet nemá, kód jsme neposlali.`); return { zadost, email }; }
  try { await posliKod(email, jazyk, kod, ucel); } catch (e) { console.error('Kód se nepodařilo odeslat:', e.message); throw new Chyba('E-mail s kódem se nepodařilo odeslat. Zkuste to za chvíli.', 502); }
  doma(`Kód odeslán na ${email}.`);
  return { zadost, email };
}
// Railway hlavičku X-Real-IP vždy přepisuje, jinde by si ji mohl návštěvník vymyslet
const NA_RAILWAY = !!process.env.RAILWAY_PROJECT_ID;
const ip = req => sit(CLOUD || tunelem(req) ? String(req.headers['cf-connecting-ip'] ?? '') : process.env.ZA_PROXY === '1' ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()
  : NA_RAILWAY && req.headers['x-real-ip'] || req.socket.remoteAddress);
/** Domácnost s IPv6 má adres nepřeberně, limity proto počítáme na celou její síť (první čtyři skupiny). */
function sit(a) {
  if (!net.isIPv6(a) || /^::ffff:/i.test(a)) return a;
  const [z, k] = a.split('%')[0].split('::'), l = z ? z.split(':') : [], p = k ? k.split(':') : [];
  return (a.includes('::') ? [...l, ...Array(Math.max(0, 8 - l.length - p.length)).fill('0'), ...p] : l).slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':');
}

/** Ověří kód a žádost spotřebuje. Účel hlídá, aby kód pro nové heslo nešel použít k přihlášení a naopak. */
function overKod({ b, req }, ucel) {
  omez('kod-ip:' + ip(req), 40, 9e5);
  const z = sha(String(b.zadost ?? '')), r = q('SELECT * FROM kody WHERE zadost=? AND ucel=? AND plati>?').get(z, ucel, Date.now());
  if (!r || r.pokusu >= 5) throw new Chyba('Kód už neplatí. Nechte si poslat nový.', 410);
  q('UPDATE kody SET pokusu=pokusu+1 WHERE zadost=?').run(z);
  // Obnova hesla pro neznámý e-mail (bez uživatele) nesmí projít ani s uhodnutým kódem
  if (ucel === 'heslo' && !r.uzivatel || !crypto.timingSafeEqual(Buffer.from(sha(z + String(b.kod ?? '').replace(/\D/g, ''))), Buffer.from(r.kod))) throw new Chyba('Kód nesedí. Zkontrolujte ho v e-mailu.');
  q('DELETE FROM kody WHERE zadost=?').run(z);
  return r;
}
const platnyMail = v => { const e = text(v, 200).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Chyba('Zadejte platný e-mail.'); return e; };
const noveHeslo = v => { const h = String(v ?? ''); if (h.length < 8 || h.length > 200) throw new Chyba('Heslo musí mít aspoň 8 znaků.'); return h; };
const jazykZ = b => b.jazyk === 'en' ? 'en' : 'cs';
function zalozUcet(email, heslo, jazyk) {
  if (najdiUcet(email)) throw new Chyba('Účet s tímto e-mailem už existuje. Přihlaste se.', 409);
  const r = q('INSERT OR IGNORE INTO uzivatele(email,heslo,vytvoren,jazyk) VALUES(?,?,?,?)').run(email, heslo, Date.now(), jazyk);
  if (!r.changes) throw new Chyba('Účet s tímto e-mailem už existuje. Přihlaste se.', 409);
  return Number(r.lastInsertRowid);
}

const verejne = {
  'GET adresa': ({ req, dotaz }) => {
    const overeno = !!overeni && dotaz.get('overeni') === overeni && tunelem(req);
    if (overeno) { overeni = null; zapamatujSvou(String(req.headers['cf-connecting-ip'])); }
    return { verejna: VEREJNE && VEREJNA_URL.startsWith('https:') ? VEREJNA_URL : null, overeno };
  },
  'POST registrace': async ({ b, req, res }) => {
    if (process.env.REGISTRACE === 'vypnuta') throw new Chyba('Registrace je na tomto serveru vypnutá.', 403);
    // Z internetu smí účet založit jen ten, kdo potvrdí e-mail
    // (na Cloudflare bez e-mailů projde jen první účet, tedy majitel)
    if (process.env.REGISTRACE !== 'volna' && (tunelem(req) || CLOUD && q('SELECT 1 FROM uzivatele LIMIT 1').get()) && !mailZapnuty) throw new Chyba('Registrace přes internet tu není možná, správce serveru nenastavil odesílání e-mailů.', 403);
    omez('reg:' + ip(req), 100, 36e5);
    const email = platnyMail(b.email), h = await hash(noveHeslo(b.heslo));
    // Účet vznikne, až když člověk kódem potvrdí, že e-mail je jeho
    if (najdiUcet(email)) throw new Chyba('Účet s tímto e-mailem už existuje. Přihlaste se.', 409);
    // Kód jde na adresu, kterou zadal kdokoli. Celkový strop chrání cizí schránky i účet, ze kterého se posílá:
    // Gmail pošle zhruba 500 zpráv denně a zbytek potřebují kódy pro přihlášení.
    if (mailZapnuty) { omez('reg-vse', 300, 36e5); omez('reg-vse-den', 400, 864e5); return dalsiKod({ email, heslo: h, jazyk: jazykZ(b) }); }
    prihlas(res, req, zalozUcet(email, h, jazykZ(b)));
    return { ok: true };
  },
  'POST prihlaseni': async ({ b, req, res }) => {
    const email = text(b.email, 200).toLowerCase(), heslo = String(b.heslo ?? '').slice(0, 200);
    omez('ip:' + ip(req), 30, 9e5); omez('mail:' + schranka(email), 10, 9e5);
    const u = najdiUcet(email);
    const ok = await hesloSedi(heslo, u?.heslo ?? await hash('x'));
    if (!u || !ok) throw new Chyba('E-mail nebo heslo nesedí.', 401);
    if (mailZapnuty && !jeDuveryhodne(req, u.id)) return dalsiKod({ email: u.email, uzivatel: u.id, jazyk: jazykZ(b) });
    prihlas(res, req, u.id);
    return { ok: true };
  },
  'POST kod': ({ b, req, res }) => {
    const r = overKod({ b, req }, 'vstup'), id = r.uzivatel ?? zalozUcet(r.email, r.heslo, r.jazyk);
    prihlas(res, req, id);
    if (b.duveruj) {
      const t = crypto.randomBytes(32).toString('base64url');
      q('INSERT INTO zarizeni VALUES(?,?,?)').run(sha(t), id, Date.now() + DUVERA);
      susenka(res, 'hcz', t, DUVERA);
    }
    return { ok: true };
  },
  'POST heslo/zapomenute': async ({ b, req }) => {
    if (!mailZapnuty) throw new Chyba('Obnova hesla zatím nefunguje, správce serveru nenastavil odesílání e-mailů.', 503);
    omez('zapomenute:' + ip(req), 10, 36e5);
    const email = platnyMail(b.email), u = najdiUcet(email);
    // Vracíme adresu, jak ji člověk napsal: z uložené by se poznalo, že účet existuje
    return { ...await dalsiKod({ ucel: 'heslo', email: u?.email ?? email, uzivatel: u?.id, jazyk: jazykZ(b) }), email };
  },
  'POST heslo/nove': async ({ b, req, res }) => {
    // Heslo kontrolujeme první, ať krátké heslo nestojí pokus ani kód
    const heslo = noveHeslo(b.heslo), r = overKod({ b, req }, 'heslo'), h = await hash(heslo);
    // Kdo by byl přihlášený starým heslem, toho odhlásíme a zapomeneme i důvěryhodná zařízení
    transakce(() => { q('UPDATE uzivatele SET heslo=? WHERE id=?').run(h, r.uzivatel); for (const t of ['relace', 'zarizeni', 'kody']) q(`DELETE FROM ${t} WHERE uzivatel=?`).run(r.uzivatel); });
    prihlas(res, req, r.uzivatel);
    return { ok: true };
  },
  'POST kod/znovu': ({ b }) => {
    const zadost = String(b.zadost ?? ''), r = q('SELECT * FROM kody WHERE zadost=? AND plati>?').get(sha(zadost), Date.now() - 36e5);
    if (!r) throw new Chyba('Přihlášení vypršelo. Zadejte e-mail a heslo znovu.', 410);
    if (Date.now() - r.poslano < 3e4) throw new Chyba('Nový kód pošleme nejdřív za půl minuty.', 429);
    return dalsiKod(r, zadost);
  },
};

const odKud = b => Math.max(0, Math.min(5000, Math.trunc(Number(b.od)) || 0));
const api = {
  'GET ja': ({ u }) => ({ email: u.email, mail: !!u.mail, jazyk: u.jazyk, klicPush, mailZapnuty, adresa: VEREJNE && VEREJNA_URL.startsWith('https:') ? VEREJNA_URL : undefined, neprectene: q('SELECT count(*) n FROM upozorneni WHERE uzivatel=? AND precteno=0').get(u.id).n }),
  'PATCH ja': ({ u, b }) => { q('UPDATE uzivatele SET mail=?, jazyk=? WHERE id=?').run('mail' in b ? +!!b.mail : u.mail, ['cs', 'en'].includes(b.jazyk) ? b.jazyk : u.jazyk, u.id); return { ok: true }; },
  'DELETE ja': async ({ u, b }) => {
    if (!await hesloSedi(String(b.heslo ?? '').slice(0, 200), u.heslo)) throw new Chyba('Heslo nesedí.', 403);
    transakce(() => { q('DELETE FROM uzivatele WHERE id=?').run(u.id); uklid(); });
    return { ok: true };
  },
  'POST odhlaseni': ({ res, token }) => {
    q('DELETE FROM relace WHERE token=?').run(token);
    res.setHeader('set-cookie', 'hc=; HttpOnly; Path=/; Max-Age=0');
    return { ok: true };
  },
  'GET hlidky': ({ u }) => q(HL + ' ORDER BY h.vytvoreno DESC').all(u.id).map(naVen),
  'POST hledani': ({ u, b }) => {
    omez('hledani:' + u.id, 3000, 36e5);
    return hledej(text(b.dotaz, 200), { od: odKud(b), filtr: b.filtr, razeni: String(b.razeni ?? ''), predem: !!b.predem });
  },
  'POST naseptavac': async ({ u, b }) => {
    omez('naseptavac:' + u.id, 3000, 36e5);
    const d = text(b.dotaz, 80);
    if (d.length < 2) return { vysledky: [], kategorie: [], celkem: 0 };
    const { vysledky, celkem, neuplne } = await hledej(d, { pocet: 6, filtr: b.filtr }); return { vysledky, celkem, neuplne: neuplne || undefined, kategorie: kategoriePro(d) };
  },
  // Při otevření aplikace zkontrolujeme hlídané zboží, které jsme neviděli víc než půl hodiny
  'POST hlidky/obnov': async ({ u }) => {
    omez('obnov:' + u.id, 30, 36e5);
    await Promise.all(q("SELECT * FROM polozky WHERE zdroj='srovnani' AND coalesce(zkontrolovano,0)<? AND id IN (SELECT polozka FROM hlidky WHERE uzivatel=?) ORDER BY zkontrolovano LIMIT 40").all(Date.now() - 30 * 60e3, u.id).map(zkontroluj));
    return q(HL + ' ORDER BY h.vytvoreno DESC').all(u.id).map(naVen);
  },
  'GET vitrina': () => vitrina(),
  'GET kategorie': () => kategorie(),
  'POST oddeleni': ({ u, b }) => {
    omez('hledani:' + u.id, 3000, 36e5);
    return vOddeleni(text(b.id, 20), { od: odKud(b), filtr: b.filtr, razeni: String(b.razeni ?? ''), strucne: !!b.strucne, predem: !!b.predem });
  },
  'POST vyrobek': async ({ u, b }) => {
    overSlug(b.slug, b.varianta);
    // Ceny karet v oddělení mají vlastní limit, jinak by procházení zablokovalo otevírání výrobků
    if (b.karta) { // jen stránky otevřené ještě ze starší verze, dnes se ptají na celou obrazovku najednou (ceny)
      omez('karta:' + u.id, 3000, 36e5); return cenaKarty(b.slug, b.varianta || null, !!b.presne);
    }
    // Varianta připravená dopředu, na kterou člověk ještě neklikl, čeká ve frontě za vším, co je na obrazovce
    omez((b.tise ? 'karta:' : 'vyrobek:') + u.id, b.tise ? 3000 : 1200, 36e5);
    const v = await vyrobek(b.slug, b.varianta || null, b.cerstve ? 6e4 : undefined, b.tise ? PREDNOST.overeni : undefined).catch(e => { throw e.neni ? new Chyba('Tenhle výrobek už se neprodává.', 404) : e; });
    if (!b.predem) videl(b.slug, b.varianta || null);
    // Odkazy do obchodů připravíme předem, aby po kliknutí byly hned
    if (b.odkazy) for (const n of v.nabidky.slice(0, ODKAZU_PREDEM)) odkaz(n).catch(e => console.error('Odkaz:', e.message));
    return { ...v, odd: jineOddeleni(v.kategorie), varianty: upresniVarianty(v.slug, v.varianty), url: adresa(v.slug, v.varianta) };
  },
  // Ceny karet na obrazovce najednou. Co se nestihne do chvilky, přijde příště: na jednu pomalou kartu nemají čekat ostatní.
  'POST ceny': async ({ u, b }) => {
    omez('ceny:' + u.id, 3000, 36e5);
    const l = (Array.isArray(b.karty) ? b.karty : []).slice(0, 24); for (const x of l) overSlug(x?.slug, x.varianta);
    // Co víme, pošleme brzy, zbytek si stránka vyžádá znovu
    let dost; const konec = new Promise(ok => { dost = ok; }), casy = [setTimeout(dost, 2500, { ceka: true })], prvni = () => { if (casy.length < 2) casy.push(setTimeout(dost, 900, { ceka: true })); };
    const ceny = await Promise.all(l.map(x => Promise.race([cenaKarty(x.slug, x.varianta || null, !!b.presne).catch(e => { if (!(e instanceof Chyba)) console.error('Cena karty:', e); return e.pauza ? { pauza: e.pauza } : { nejde: true }; }).finally(prvni), konec])));
    casy.forEach(clearTimeout);
    return { ceny };
  },
  'POST historie': async ({ u, b }) => {
    overSlug(b.slug, b.varianta);
    omez('historie:' + u.id, 1500, 36e5);
    return { historie: await vyvojCeny(b.slug, b.varianta || null, b.predem ? PREDNOST.karta : PREDNOST.clovek) };
  },
  // Obojí najednou chtějí jen stránky otevřené ještě ze starší verze
  'POST navic': ({ u, b }) => { overSlug(b.slug, b.varianta); omez('navic:' + u.id, 600, 36e5); return navic(b.slug, b.varianta || null); },
  'POST podobne': async ({ u, b }) => {
    overSlug(b.slug, b.varianta);
    omez('navic:' + u.id, 600, 36e5);
    const d = { podobne: await podobne(b.slug, b.varianta || null) };
    // Výrobek mohla stránka načíst předem. Teprve teď ho člověk opravdu otevřel, tak připravíme i odkazy do obchodů.
    if (b.otevreno) { videl(b.slug, b.varianta || null); vyrobek(b.slug, b.varianta || null).then(v => { for (const n of v.nabidky.slice(0, ODKAZU_PREDEM)) odkaz(n).catch(e => console.error('Odkaz:', e.message)); }).catch(() => {}); }
    return d;
  },
  'POST recenze': ({ u, b }) => {
    omez('recenze:' + u.id, 600, 36e5);
    return recenze(b.slug, { hvezdy: Math.min(5, Math.max(0, Math.round(Number(b.hvezdy) || 0))), klady: !!b.klady, zapory: !!b.zapory, fotky: !!b.fotky, varianta: b.varianta ? text(b.varianta, 120) : null, razeni: String(b.razeni ?? ''), od: odKud(b) });
  },
  'GET koupit': async ({ u, dotaz }) => {
    const slug = dotaz.get('slug'), varianta = dotaz.get('varianta') || null;
    overSlug(slug, varianta);
    omez('koupit:' + u.id, 120, 36e5);
    const n = (await vyrobek(slug, varianta)).nabidky.find(x => x.id === dotaz.get('n'));
    return { presmeruj: n && await odkazHned(n) || adresa(slug, varianta) };
  },
  'POST nahled': async ({ u, b }) => {
    omez('nahled:' + u.id, 40, 36e5);
    const v = zAdresy(overUrl(b.url).href);
    if (v) return cenaVyrobku(v.slug, v.varianta);
    const html = await stahni(b.url), r = vytahni(html);
    if (r) return r;
    throw new Chyba('Na stránce jsme cenu nerozpoznali. Napište ji níže tak, jak ji vidíte, a my si její místo zapamatujeme.', 422);
  },
  'POST hlidky': async ({ u, b }) => {
    omez('pridat:' + u.id, 60, 36e5);
    if (q('SELECT count(*) n FROM hlidky WHERE uzivatel=?').get(u.id).n >= MAX_HLIDEK) throw new Chyba(`Najednou lze sledovat nejvýš ${MAX_HLIDEK} položek.`);
    const typ = ['zbozi', 'sluzba'].includes(b.typ) ? b.typ : 'zbozi';
    const prah = prahZ(b.prah), cil = castka(b.cil, false), jmeno = text(b.nazev, 160);
    const zadana = castka(b.cena, false);
    let p, prvni;
    if (b.rucne) {
      const url = b.url ? overUrl(b.url).href : null;
      if (!jmeno) throw new Chyba('Vyplňte název.');
      p = { klic: `u${u.id}:${url ?? crypto.randomUUID()}`, zdroj: 'rucne', url, kotva: null, nazev: jmeno };
      prvni = { cena: castka(b.cena), mena: 'CZK' };
    } else if (b.slug || zAdresy(overUrl(b.url).href)) {
      const v = b.slug ? { slug: b.slug, varianta: b.varianta || null } : zAdresy(overUrl(b.url).href);
      overSlug(v.slug, v.varianta);
      prvni = await cenaVyrobku(v.slug, v.varianta);
      // Bez zvolené varianty ukazuje Zboží.cz výchozí, a ta se může změnit. Proto ji uložíme.
      const url = adresa(v.slug, v.varianta || prvni.varianta);
      p = { klic: url, zdroj: 'srovnani', url, kotva: null, nazev: prvni.nazev };
    } else {
      const url = overUrl(b.url).href;
      p = { klic: url, zdroj: 'web', url, kotva: null, nazev: jmeno || new URL(url).hostname };
      if (!q('SELECT id FROM polozky WHERE klic=?').get(url)) {
        const html = await stahni(url);
        prvni = vytahni(html);
        if (!prvni) {
          if (!zadana) throw new Chyba('Na stránce jsme cenu nerozpoznali. Napište ji tak, jak ji vidíte.', 422);
          const kotva = najdiKotvu(html, zadana);
          if (!kotva) throw new Chyba('Tuto cenu jsme na stránce nenašli. Zkontrolujte ji, nebo zvolte ruční zapisování.', 422);
          prvni = vytahni(html, kotva);
          p.klic = `u${u.id}:${url}`; p.kotva = JSON.stringify(kotva);
        }
        p.nazev = prvni.nazev || p.nazev;
      }
    }
    const now = Date.now();
    const id = transakce(() => {
      q('INSERT OR IGNORE INTO polozky(klic,zdroj,url,kotva,obchod,obrazek,nazev,mena,puvodni,min30,kod,sklad,zkontrolovano,dalsi) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(p.klic, p.zdroj, p.url, p.kotva, prvni?.obchod ?? null, prvni?.obrazek ?? null, p.nazev, prvni?.mena ?? 'CZK', prvni?.puvodni ?? null, prvni?.min30 ?? null, +!!prvni?.kod, prvni?.sklad == null ? null : +prvni.sklad,
          prvni ? now : null, p.zdroj === 'rucne' ? null : now + (prvni ? 6 : 1) * 36e5);
      const pid = q('SELECT id FROM polozky WHERE klic=?').get(p.klic).id;
      if (prvni && !historie(pid).length) q('INSERT INTO ceny VALUES(?,?,?)').run(pid, now, prvni.cena);
      const r = q('INSERT OR IGNORE INTO hlidky(uzivatel,polozka,typ,nazev,prah,cil,vytvoreno) VALUES(?,?,?,?,?,?,?)').run(u.id, pid, typ, jmeno || null, prah, cil, now);
      if (!r.changes) throw new Chyba('Tohle už sledujete.', 409);
      return Number(r.lastInsertRowid);
    });
    return naVen(hlidka(u.id, id));
  },
  'PATCH hlidky/:id': ({ u, b, id }) => {
    const w = hlidka(u.id, id);
    q('UPDATE hlidky SET prah=?, cil=?, nazev=? WHERE id=?').run('prah' in b ? prahZ(b.prah) : w.prah, 'cil' in b ? castka(b.cil, false) : w.cil, 'nazev' in b ? text(b.nazev, 160) || null : w.vlastni, w.id);
    return naVen(hlidka(u.id, id));
  },
  'DELETE hlidky/:id': ({ u, id }) => {
    const w = hlidka(u.id, id);
    transakce(() => { q('DELETE FROM hlidky WHERE id=?').run(w.id); uklid(); });
    return { ok: true };
  },
  'POST hlidky/:id/cena': async ({ u, b, id }) => {
    const w = hlidka(u.id, id);
    if (w.zdroj !== 'rucne') throw new Chyba('Cenu této položky zjišťujeme automaticky.');
    await zapisCenu(w.polozka, castka(b.cena), { rucne: true });
    q('UPDATE polozky SET zkontrolovano=? WHERE id=?').run(Date.now(), w.polozka);
    return naVen(hlidka(u.id, id));
  },
  'POST hlidky/:id/kontrola': async ({ u, id }) => {
    const w = hlidka(u.id, id);
    if (w.zdroj === 'rucne') throw new Chyba('Tuto cenu zapisujete ručně.');
    omez('kontrola:' + w.polozka, 3, 9e5);
    await zkontroluj(q('SELECT * FROM polozky WHERE id=?').get(w.polozka));
    return naVen(hlidka(u.id, id));
  },
  'GET upozorneni': ({ u }) => q('SELECT id,hlidka,cas,nadpis,text,precteno FROM upozorneni WHERE uzivatel=? ORDER BY cas DESC LIMIT 100').all(u.id),
  'POST upozorneni/prectena': ({ u }) => { q('UPDATE upozorneni SET precteno=1 WHERE uzivatel=?').run(u.id); return { ok: true }; },
  'POST push': ({ u, b }) => {
    let e; try { e = overUrl(b.endpoint); } catch { throw new Chyba('Neplatný odběr.'); }
    if (e.protocol !== 'https:' || !b.keys?.p256dh || !b.keys?.auth) throw new Chyba('Neplatný odběr.');
    q('INSERT INTO odbery VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET uzivatel=excluded.uzivatel, data=excluded.data')
      .run(b.endpoint, u.id, JSON.stringify({ endpoint: b.endpoint, keys: { p256dh: String(b.keys.p256dh), auth: String(b.keys.auth) } }));
    q('DELETE FROM odbery WHERE uzivatel=?1 AND rowid NOT IN (SELECT rowid FROM odbery WHERE uzivatel=?1 ORDER BY rowid DESC LIMIT 10)').run(u.id);
    return { ok: true };
  },
  'DELETE push': ({ u, b }) => { q('DELETE FROM odbery WHERE endpoint=? AND uzivatel=?').run(String(b.endpoint), u.id); return { ok: true }; },
  'POST push/zkouska': async ({ u }) => {
    omez('zkouska:' + u.id, 5, 6e5);
    if (!await push(u.id, { nadpis: 'Upozornění fungují', text: 'Takhle se ozveme, až cena skutečně klesne.', url: '/', tag: 'zkouska' })) throw new Chyba('Zkušební upozornění se nepodařilo odeslat.', 502);
    return { ok: true };
  },
};
// Položky, které už nikdo nesleduje, dál nestahujeme
function uklid() { q('DELETE FROM polozky WHERE id NOT IN (SELECT polozka FROM hlidky)').run(); }

async function telo(req) {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new Chyba('Očekáváme JSON.', 415);
  const k = []; let n = 0;
  for await (const d of req) { if ((n += d.length) > 1e5) throw new Chyba('Požadavek je příliš velký.', 413); k.push(d); }
  let b; try { b = JSON.parse(Buffer.concat(k).toString() || '{}'); } catch { throw new Chyba('Neplatný JSON.'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Chyba('Neplatný požadavek.');
  return b;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
// Texty posíláme zabalené a jen když se změnily; obrázky si prohlížeč den pamatuje
const zabalene = new Map();
// Cloudflare umí prohlížeči nařídit, ať si skripty a styly nechá i několik hodin, bez ohledu na naše hlavičky. Nová verze by se
// pak neukázala. Adresy souborů proto nesou značku verze: s novou verzí se změní adresa a stará kopie se nemá jak použít.
const TEXTY = CLOUD ? [] : fs.readdirSync(PUBLIC).filter(f => /^[a-z]+\.(js|css)$/.test(f)), CISLO = CLOUD ? '' : /'hc-(\d+)'/.exec(fs.readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8'))?.[1] ?? '0';
let znackaWebu = globalThis.ZNACKA_WEBU, otisk; // na Cloudflare ji spočítá scripts/cloudflare.js
function oznac() {
  const o = TEXTY.map(f => { const s = fs.statSync(path.join(PUBLIC, f)); return `${s.size}.${s.mtimeMs}`; }).join();
  if (o !== otisk) { const h = crypto.createHash('sha256'); for (const f of TEXTY) h.update(fs.readFileSync(path.join(PUBLIC, f))); znackaWebu = `${CISLO}-${h.digest('hex').slice(0, 8)}`; otisk = o; }
  return znackaWebu;
}
if (!CLOUD) oznac();
const baleni = req => { const a = req.headers['accept-encoding'] ?? ''; return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : null; };
/** Data, která stránka po otevření hned potřebuje. Prohlížeč o ně požádá souběžně se skripty, a ne až po jejich stažení. */
const PREDEM = '<link rel="preload" href="/api/ja" as="fetch" crossorigin="anonymous"><link rel="preload" href="/api/hlidky" as="fetch" crossorigin="anonymous"><link rel="preload" href="/api/vitrina" as="fetch" crossorigin="anonymous">\n';
async function obsah(f, typ, stranka, v, predem) {
  let d = await fs.promises.readFile(f);
  if (stranka) d = Buffer.from(d.toString().replace('<html lang="cs">', `<html lang="cs" data-verze="${CISLO}">`).replace(/((?:href|src)="[a-z]+\.(?:js|css))"/g, `$1?v=${v}"`).replace('<link rel="stylesheet"', x => (predem ? PREDEM : '') + x));
  else if (v && typ === '.js') d = Buffer.from(d.toString().replace(/'(\.\/[a-z]+\.js)'/g, `'$1?v=${v}'`));
  return d;
}
async function soubor(req, res, cesta, chce) {
  if (CLOUD) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nenalezeno'); return; }
  const f = path.join(PUBLIC, cesta === '/' ? 'index.html' : cesta), typ = path.extname(f);
  try {
    const stranka = f === path.join(PUBLIC, 'index.html'), predem = stranka && !!zeSusenky(req, 'hc'), v = stranka ? oznac() : typ === '.js' || typ === '.css' ? chce === znackaWebu && chce : '';
    if (!f.startsWith(PUBLIC + path.sep) || f.includes('\0')) throw 0;
    const { mtimeMs, size } = await fs.promises.stat(f), znacka = `W/"${size.toString(36)}-${Math.trunc(mtimeMs).toString(36)}${v ? '-' + v : ''}${predem ? '-p' : ''}"`;
    const h = { 'content-type': MIME[typ] ?? 'application/octet-stream', etag: znacka, vary: 'accept-encoding',
      'cache-control': typ === '.woff2' ? 'public, max-age=31536000, immutable' : /^\.(webp|avif|png)$/.test(typ) ? 'public, max-age=2592000' : v && !stranka && cesta !== '/sw.js' ? 'public, max-age=31536000, immutable' : 'no-cache' };
    // Podle téhle hlavičky pozná uložená kopie stránky, že soubor opravdu patří k verzi, o kterou žádala
    if (stranka || v) h['x-web'] = znackaWebu;
    if (req.headers['if-none-match'] === znacka) { res.writeHead(304, h).end(); return; }
    const druh = /^\.(html|js|css|svg|webmanifest)$/.test(typ) && baleni(req), k = `${druh} ${f}${v ? ' v' : ''}${predem ? ' p' : ''}`; let d;
    if (druh) {
      let z = zabalene.get(k);
      if (z?.znacka !== znacka) { d = await obsah(f, typ, stranka, v, predem); zabalene.set(k, z = { znacka, d: await (druh === 'br' ? brotli(d) : gzip(d)) }); }
      d = z.d; h['content-encoding'] = druh;
    } else d = await obsah(f, typ, stranka, v, predem);
    res.writeHead(200, { ...h, 'content-length': d.length }).end(d);
  } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nenalezeno'); }
}
/** Nejlepší zabalení velkého skriptu trvá i půl vteřiny. Uděláme ho hned po spuštění, ať na něj nečeká první návštěvník. */
async function zabalPredem() {
  const res = { writeHead: () => res, end: () => res };
  for (const cookie of ['', 'hc=x']) await soubor({ headers: { cookie, 'accept-encoding': 'br' } }, res, '/', null);
  for (const f of TEXTY.filter(f => f !== 'demo.js')) await soubor({ headers: { 'accept-encoding': 'br' } }, res, '/' + f, znackaWebu);
}
/** Odpověď aplikace. Větší zabalíme: domácí připojení posílá ven pomalu a seznam oddělení se tím zmenší čtyřikrát. */
async function odpovez(req, res, v) {
  let d = Buffer.from(JSON.stringify(v)); const h = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'accept-encoding' }, druh = !CLOUD && d.length > 1400 && baleni(req); // Cloudflare zabalí odpověď sám
  if (druh) { d = await (druh === 'br' ? brotli(d, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: d.length } }) : gzip(d, { level: 5 })); h['content-encoding'] = druh; }
  res.writeHead(200, { ...h, 'content-length': d.length }).end(d);
}

export const server = http.createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://*.sdn.cz; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const cela = new URL(req.url, 'http://x'), cesta = decodeURIComponent(cela.pathname);
    // Zapomenutý tunel nesmí zveřejnit aplikaci, kterou člověk spustil jen pro sebe
    if (DOMA && !VEREJNE && zCloudflare(req)) { res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Aplikace teď není zveřejněná.'); return; }
    if (tunelem(req)) {
      if (req.headers['x-forwarded-proto'] === 'http' && VEREJNA_URL.startsWith('https:')) { res.writeHead(301, { location: VEREJNA_URL + cela.pathname + cela.search }).end(); return; }
      res.setHeader('strict-transport-security', 'max-age=15552000');
    }
    if (CLOUD) zapamatujAdresu(req.headers['x-hc-adresa']);
    if (cesta === '/soukromi') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }).end(soukromi()); return; }
    if (!cesta.startsWith('/api/')) { await soubor(req, res, cesta, cela.searchParams.get('v')); return; }
    res.setHeader('x-web', znackaWebu);
    const casti = cesta.slice(5).split('/');
    const id = /^\d+$/.test(casti[1] ?? '') ? casti[1] : null;
    if (id) casti[1] = ':id';
    const k = `${req.method} ${casti.join('/')}`;
    const ctx = { req, res, id, dotaz: cela.searchParams, b: req.method === 'GET' ? {} : await telo(req) };
    let f = Object.hasOwn(verejne, k) && verejne[k];
    if (!f) {
      const t = zeSusenky(req, 'hc');
      ctx.token = t && sha(t);
      ctx.u = t && q('SELECT u.* FROM relace r JOIN uzivatele u ON u.id=r.uzivatel WHERE r.token=? AND r.plati>?').get(ctx.token, Date.now());
      if (!ctx.u && k === 'GET koupit') { res.writeHead(302, { location: '/', 'cache-control': 'no-store' }).end(); return; }
      if (!ctx.u) throw new Chyba('Přihlaste se.', 401);
      f = Object.hasOwn(api, k) && api[k];
    }
    if (!f) throw new Chyba('Nenalezeno.', 404);
    const v = await f(ctx);
    if (v.presmeruj) { res.writeHead(302, { location: v.presmeruj, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end(); return; }
    await odpovez(req, res, v);
  } catch (e) {
    const zname = e instanceof Chyba;
    if (!zname && !(e instanceof URIError)) console.error(e);
    if (!res.headersSent) res.writeHead(zname ? e.kod : e instanceof URIError ? 400 : 500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ chyba: zname ? e.message : 'Něco se pokazilo na serveru.' }));
  }
});

// Doma počkáme, až bude nové zboží přidané, ať ho první otevřená stránka už ukáže
if (DOMA && process.env.KATALOG !== '0') await naplnZaklad().catch(e => console.error('Základní výrobky:', e.message));
export { kolikZbozi };
const PORT = CLOUD ? 8080 : Number(process.env.PORT ?? 3000);
if (CLOUD) server.listen(PORT); else spustDoma();
function spustDoma() {
  server.keepAliveTimeout = 65e3; server.headersTimeout = 66e3; // tunel si spojení drží otevřená; kdybychom je po pěti vteřinách zavírali, navazoval by je pořád znovu
  server.listen(PORT, () => { console.log(`HlídačCen běží na portu ${server.address().port}, adresa ${VEREJNA_URL}`); zabalPredem().then(() => process.env.KATALOG !== '0' && pripravOddeleni()).catch(e => console.error('Příprava po spuštění:', e.message)); });
  if (NA_RAILWAY && !process.env.RAILWAY_VOLUME_MOUNT_PATH) console.error('POZOR: Není připojený disk (Volume). Účty a historie cen se při příštím nasazení smažou.');
  // Ceny přečtené v posledních vteřinách ještě čekají na uložení
  const dopis = () => { try { ulozZmeny(); } catch { /* databáze už je zavřená */ } };
  process.on('exit', dopis);
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { dopis(); db.close(); process.exit(0); });
  if (process.env.PLANOVAC !== '0') { spustPlanovac(); if (process.env.KATALOG !== '0') { hlidejKatalog(); ucSe(); } }
}

// ---------- běh na Cloudflare (cloudflare/worker.js)
/** Aplikace se probudila: načteme, co je v databázi, a zahodíme, co patřilo minulému běhu. */
export function probud(poprve) {
  if (!poprve) { pokusy.clear(); casPokusu = null; adresaUlozena = null; probudModuly(); }
  const cti = k => { try { return JSON.parse(q('SELECT hodnota FROM stav WHERE klic=?').get(k)?.hodnota ?? 'null'); } catch { return null; } };
  for (const [k, v] of cti('pokusy') ?? []) pokusy.set(k, v);
  const z = cti('pauza'); if (z) pauza.vrat(z);
  if (!process.env.VEREJNA_URL) { const a = q("SELECT hodnota FROM stav WHERE klic='adresa'").get()?.hodnota; if (a) nastavAdresu(adresaUlozena = a); }
}
let adresaUlozena = null;
/** Do e-mailů patří adresa, na které lidé web otevírají. Vlastní doména má přednost před tou od Cloudflare. */
function zapamatujAdresu(a) {
  if (process.env.VEREJNA_URL || !a || a === adresaUlozena || !/^https:/.test(a) || /\.workers\.dev$/.test(a) && adresaUlozena && !/\.workers\.dev$/.test(adresaUlozena)) return;
  nastavAdresu(adresaUlozena = a); q("INSERT INTO stav(klic,hodnota) VALUES('adresa',?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota").run(a);
}
export { naplnZOdkazu };
/** Práce na pozadí: zkontroluje hlídané zboží a obnoví část cen. Vrací, kdy se má aplikace probudit příště. „ziva“ = teď na ní někdo je. */
export async function pozadi(ziva) {
  uklidPokusy();
  try { await zkontrolujVcas(ziva ? 10 : 25); await ucSeChvili(ziva ? 12 : 20); } catch (e) { console.error('Práce na pozadí:', e); }
  try { ulozZmeny(); q("INSERT INTO stav(klic,hodnota) VALUES('pauza',?) ON CONFLICT(klic) DO UPDATE SET hodnota=excluded.hodnota WHERE hodnota<>excluded.hodnota").run(JSON.stringify(pauza.cti())); } catch (e) { console.error('Uložení:', e.message); }
  const t = Date.now(); return Math.max(t + 12e4, Math.min(t + (ziva ? 12e4 : 20 * 6e4), dalsiKontrola()));
}
