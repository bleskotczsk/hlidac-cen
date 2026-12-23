import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { db, q, historie, transakce } from './db.js';
import { stahni, overUrl, Chyba } from './stahni.js';
import { vytahni, najdiKotvu } from './extract.js';
import { hledej, vyrobek, cenaVyrobku, zAdresy, adresa, overSlug, upresniVarianty, hlidejKatalog, ucSe, vitrina, vOddeleni, navic, kategoriePro } from './katalog.js';
import { odkaz, odkazHned } from './obchody.js';
import { cenaLetenky, letenkyZapnute } from './letenky.js';
import { zapisCenu, zkontroluj, spustPlanovac } from './kontrola.js';
import { klicPush, mailZapnuty, push, VEREJNA_URL } from './oznam.js';

const PUBLIC = path.join(import.meta.dirname, '..', 'public');
const scrypt = promisify(crypto.scrypt), gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const ROK = 180 * 864e5, MAX_HLIDEK = 200;

async function hash(heslo, sul = crypto.randomBytes(16).toString('hex')) {
  return `${sul}:${(await scrypt(heslo, sul, 32)).toString('hex')}`;
}
async function hesloSedi(heslo, ulozene) {
  return crypto.timingSafeEqual(Buffer.from(await hash(heslo, ulozene.split(':')[0])), Buffer.from(ulozene));
}

const pokusy = new Map();
function omez(klic, max, okno) {
  const t = Date.now(), z = (pokusy.get(klic) ?? []).filter(x => x > t - okno);
  if (z.length >= max) throw new Chyba('Příliš mnoho pokusů. Zkuste to za chvíli.', 429);
  z.push(t); pokusy.set(klic, z);
  if (pokusy.size > 10000) for (const [k, v] of pokusy) if (v.at(-1) < t - 36e5) pokusy.delete(k);
}

// --- ověření vstupů
const castka = (v, povinne = true) => {
  if ((v === null || v === undefined || v === '') && !povinne) return null;
  const n = Math.round(Number(v) * 100) / 100;
  if (!(n > 0 && n < 1e9)) throw new Chyba('Zadejte cenu jako kladné číslo.');
  return n;
};
const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const prahZ = v => { const n = Number(v ?? 5); if (!(n >= 0 && n <= 90)) throw new Chyba('Neplatná citlivost.'); return n; };
const datum = (v, povinne) => {
  if (!v && !povinne) return null;
  if (!/^\d{4}-\d\d-\d\d$/.test(v) || isNaN(Date.parse(v))) throw new Chyba('Vyberte platné datum.');
  return v;
};
function letZ(l = {}) {
  const z = text(l.z, 3).toUpperCase(), kam = text(l.do, 3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(z) || !/^[A-Z]{3}$/.test(kam) || z === kam) throw new Chyba('Vyplňte dva různé třípísmenné kódy letišť, třeba PRG a BCN.');
  const tam = datum(l.tam, true), zpet = datum(l.zpet, false);
  if (tam < new Date().toISOString().slice(0, 10)) throw new Chyba('Datum odletu už minulo.');
  if (zpet && zpet < tam) throw new Chyba('Návrat nemůže být dřív než odlet.');
  return { z, do: kam, tam, zpet };
}

const naVen = w => ({
  id: w.id, typ: w.typ, nazev: w.vlastni || w.nazev, url: w.url, let: w.let && JSON.parse(w.let), zdroj: w.zdroj, mena: w.mena,
  puvodni: w.puvodni, min30: w.min30, obchod: w.obchod, obrazek: w.obrazek, kod: !!w.kod, sklad: w.sklad, prah: w.prah, cil: w.cil, chyba: w.chyba, overujeme: w.podezrela, zkontrolovano: w.zkontrolovano,
  historie: historie(w.polozka),
});
const HL = `SELECT h.id,h.typ,h.nazev vlastni,h.prah,h.cil,h.polozka,p.nazev,p.url,p.let,p.zdroj,p.mena,p.puvodni,p.min30,p.kod,p.obchod,p.obrazek,p.sklad,p.chyba,p.podezrela,p.zkontrolovano
  FROM hlidky h JOIN polozky p ON p.id=h.polozka WHERE h.uzivatel=?`;
const hlidka = (u, id) => {
  const w = q(HL + ' AND h.id=?').get(u, Number(id));
  if (!w) throw new Chyba('Hlídka neexistuje.', 404);
  return w;
};

function prihlas(res, req, uzivatel) {
  const t = crypto.randomBytes(32).toString('base64url');
  q('INSERT INTO relace VALUES(?,?,?)').run(sha(t), uzivatel, Date.now() + ROK);
  const s = VEREJNA_URL.startsWith('https:') ? '; Secure' : '';
  res.setHeader('set-cookie', `hc=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ROK / 1000}${s}`);
}
// Railway hlavičku X-Real-IP vždy přepisuje, jinde by si ji mohl návštěvník vymyslet
const NA_RAILWAY = !!process.env.RAILWAY_PROJECT_ID;
const ip = req => process.env.ZA_PROXY === '1' ? String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()
  : NA_RAILWAY && req.headers['x-real-ip'] || req.socket.remoteAddress;

const verejne = {
  'POST registrace': async ({ b, req, res }) => {
    if (process.env.REGISTRACE === 'vypnuta') throw new Chyba('Registrace je na tomto serveru vypnutá.', 403);
    omez('reg:' + ip(req), 10, 36e5);
    const email = text(b.email, 200).toLowerCase(), heslo = String(b.heslo ?? '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Chyba('Zadejte platný e-mail.');
    if (heslo.length < 8 || heslo.length > 200) throw new Chyba('Heslo musí mít aspoň 8 znaků.');
    const h = await hash(heslo);
    const r = q('INSERT OR IGNORE INTO uzivatele(email,heslo,vytvoren) VALUES(?,?,?)').run(email, h, Date.now());
    if (!r.changes) throw new Chyba('Účet s tímto e-mailem už existuje. Přihlaste se.', 409);
    prihlas(res, req, Number(r.lastInsertRowid));
    return { ok: true };
  },
  'POST prihlaseni': async ({ b, req, res }) => {
    const email = text(b.email, 200).toLowerCase(), heslo = String(b.heslo ?? '').slice(0, 200);
    omez('ip:' + ip(req), 30, 9e5); omez('mail:' + email, 10, 9e5);
    const u = q('SELECT id,heslo FROM uzivatele WHERE email=?').get(email);
    const ok = await hesloSedi(heslo, u?.heslo ?? await hash('x'));
    if (!u || !ok) throw new Chyba('E-mail nebo heslo nesedí.', 401);
    prihlas(res, req, u.id);
    return { ok: true };
  },
};

const api = {
  'GET ja': ({ u }) => ({ email: u.email, mail: !!u.mail, jazyk: u.jazyk, klicPush, mailZapnuty, letenky: letenkyZapnute(), neprectene: q('SELECT count(*) n FROM upozorneni WHERE uzivatel=? AND precteno=0').get(u.id).n }),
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
    omez('hledani:' + u.id, 300, 36e5);
    return hledej(text(b.dotaz, 200), Math.max(0, Math.min(600, Math.trunc(Number(b.od)) || 0)));
  },
  'POST naseptavac': ({ u, b }) => {
    omez('naseptavac:' + u.id, 1500, 36e5);
    const d = text(b.dotaz, 80);
    return d.length < 2 ? { vysledky: [], kategorie: [] } : { vysledky: hledej(d, 0, 6).vysledky, kategorie: kategoriePro(d) };
  },
  'GET vitrina': () => vitrina(),
  'POST oddeleni': ({ u, b }) => {
    omez('hledani:' + u.id, 300, 36e5);
    return vOddeleni(text(b.id, 20), { kategorie: b.kategorie ? text(b.kategorie, 80) : null, razeni: String(b.razeni ?? ''), od: Math.max(0, Math.min(5000, Math.trunc(Number(b.od)) || 0)) });
  },
  'POST vyrobek': async ({ u, b }) => {
    overSlug(b.slug, b.varianta);
    // Ceny karet v oddělení mají vlastní limit, jinak by procházení zablokovalo otevírání výrobků
    if (b.karta) omez('karta:' + u.id, 2000, 36e5); else omez('vyrobek:' + u.id, 600, 36e5);
    const v = await vyrobek(b.slug, b.varianta || null, b.cerstve ? 6e4 : undefined);
    // Odkazy do obchodů připravíme předem, aby po kliknutí byly hned
    if (b.odkazy) for (const n of v.nabidky) odkaz(n).catch(e => console.error('Odkaz:', e.message));
    return { ...v, varianty: upresniVarianty(b.slug, v.varianty), url: adresa(b.slug, b.varianta || v.varianta) };
  },
  'POST navic': ({ u, b }) => {
    overSlug(b.slug, b.varianta);
    omez('navic:' + u.id, 600, 36e5);
    return navic(b.slug, b.varianta || null);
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
    if (b.let) return { ...await cenaLetenky(letZ(b.let)) };
    const v = zAdresy(overUrl(b.url).href);
    if (v) return cenaVyrobku(v.slug, v.varianta);
    const html = await stahni(b.url), r = vytahni(html);
    if (r) return r;
    throw new Chyba('Na stránce jsme cenu nerozpoznali. Napište ji níže tak, jak ji vidíte, a my si její místo zapamatujeme.', 422);
  },
  'POST hlidky': async ({ u, b }) => {
    omez('pridat:' + u.id, 60, 36e5);
    if (q('SELECT count(*) n FROM hlidky WHERE uzivatel=?').get(u.id).n >= MAX_HLIDEK) throw new Chyba(`Najednou lze sledovat nejvýš ${MAX_HLIDEK} položek.`);
    const typ = ['zbozi', 'letenka', 'sluzba'].includes(b.typ) ? b.typ : 'zbozi';
    const prah = prahZ(b.prah), cil = castka(b.cil, false), jmeno = text(b.nazev, 160);
    const zadana = castka(b.cena, false);
    let p, prvni;
    if (typ === 'letenka') {
      const l = letZ(b.let), rucne = !letenkyZapnute();
      const k = `let:${l.z}-${l.do}:${l.tam}:${l.zpet ?? ''}`;
      p = { klic: rucne ? `u${u.id}:${k}` : k, zdroj: rucne ? 'rucne' : 'let', url: null, let: JSON.stringify(l), kotva: null, nazev: `${l.z} → ${l.do}` };
      if (rucne) prvni = { cena: castka(b.cena), mena: 'CZK' };
      else prvni = q('SELECT id FROM polozky WHERE klic=?').get(p.klic) ? null : await cenaLetenky(l).catch(e => { if (e.kod === 502) throw e; return null; });
    } else if (b.rucne) {
      const url = b.url ? overUrl(b.url).href : null;
      if (!jmeno) throw new Chyba('Vyplňte název.');
      p = { klic: `u${u.id}:${url ?? crypto.randomUUID()}`, zdroj: 'rucne', url, let: null, kotva: null, nazev: jmeno };
      prvni = { cena: castka(b.cena), mena: 'CZK' };
    } else if (b.slug || zAdresy(overUrl(b.url).href)) {
      const v = b.slug ? { slug: b.slug, varianta: b.varianta || null } : zAdresy(overUrl(b.url).href);
      overSlug(v.slug, v.varianta);
      prvni = await cenaVyrobku(v.slug, v.varianta);
      // Bez zvolené varianty ukazuje Zboží.cz výchozí, a ta se může změnit. Proto ji uložíme.
      const url = adresa(v.slug, v.varianta || prvni.varianta);
      p = { klic: url, zdroj: 'srovnani', url, let: null, kotva: null, nazev: prvni.nazev };
    } else {
      const url = overUrl(b.url).href;
      p = { klic: url, zdroj: 'web', url, let: null, kotva: null, nazev: jmeno || new URL(url).hostname };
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
      q('INSERT OR IGNORE INTO polozky(klic,zdroj,url,let,kotva,obchod,obrazek,nazev,mena,puvodni,min30,kod,sklad,zkontrolovano,dalsi) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(p.klic, p.zdroj, p.url, p.let, p.kotva, prvni?.obchod ?? null, prvni?.obrazek ?? null, p.nazev, prvni?.mena ?? 'CZK', prvni?.puvodni ?? null, prvni?.min30 ?? null, +!!prvni?.kod, prvni?.sklad == null ? null : +prvni.sklad,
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

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
// Texty posíláme zabalené a jen když se změnily; obrázky si prohlížeč den pamatuje
const zabalene = new Map();
async function soubor(req, res, cesta) {
  const f = path.join(PUBLIC, cesta === '/' ? 'index.html' : cesta), typ = path.extname(f);
  try {
    if (!f.startsWith(PUBLIC + path.sep) || f.includes('\0')) throw 0;
    const { mtimeMs, size } = await fs.promises.stat(f), znacka = `W/"${size.toString(36)}-${Math.trunc(mtimeMs).toString(36)}"`;
    const h = { 'content-type': MIME[typ] ?? 'application/octet-stream', 'cache-control': /^\.(webp|png)$/.test(typ) ? 'public, max-age=86400' : 'no-cache', etag: znacka, vary: 'accept-encoding' };
    if (req.headers['if-none-match'] === znacka) { res.writeHead(304, h).end(); return; }
    let d = await fs.promises.readFile(f);
    const druh = /^\.(html|js|css|svg|webmanifest)$/.test(typ) && /\b(br|gzip)\b/.exec(req.headers['accept-encoding'] ?? '') && (/\bbr\b/.test(req.headers['accept-encoding']) ? 'br' : 'gzip');
    if (druh) {
      const k = `${druh} ${f}`, z = zabalene.get(k);
      if (z?.znacka === znacka) d = z.d;
      else { d = await (druh === 'br' ? brotli(d) : gzip(d)); zabalene.set(k, { znacka, d }); }
      h['content-encoding'] = druh;
    }
    res.writeHead(200, { ...h, 'content-length': d.length }).end(d);
  } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nenalezeno'); }
}

export const server = http.createServer(async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  res.setHeader('content-security-policy', "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://*.sdn.cz; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const cela = new URL(req.url, 'http://x'), cesta = decodeURIComponent(cela.pathname);
    if (!cesta.startsWith('/api/')) { await soubor(req, res, cesta); return; }
    const casti = cesta.slice(5).split('/');
    const id = /^\d+$/.test(casti[1] ?? '') ? casti[1] : null;
    if (id) casti[1] = ':id';
    const k = `${req.method} ${casti.join('/')}`;
    const ctx = { req, res, id, dotaz: cela.searchParams, b: req.method === 'GET' ? {} : await telo(req) };
    let f = Object.hasOwn(verejne, k) && verejne[k];
    if (!f) {
      const t = /(?:^|;\s*)hc=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
      ctx.token = t && sha(t);
      ctx.u = t && q('SELECT u.* FROM relace r JOIN uzivatele u ON u.id=r.uzivatel WHERE r.token=? AND r.plati>?').get(ctx.token, Date.now());
      if (!ctx.u && k === 'GET koupit') { res.writeHead(302, { location: '/', 'cache-control': 'no-store' }).end(); return; }
      if (!ctx.u) throw new Chyba('Přihlaste se.', 401);
      f = Object.hasOwn(api, k) && api[k];
    }
    if (!f) throw new Chyba('Nenalezeno.', 404);
    const v = await f(ctx);
    if (v.presmeruj) { res.writeHead(302, { location: v.presmeruj, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end(); return; }
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(v));
  } catch (e) {
    const zname = e instanceof Chyba;
    if (!zname && !(e instanceof URIError)) console.error(e);
    if (!res.headersSent) res.writeHead(zname ? e.kod : e instanceof URIError ? 400 : 500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ chyba: zname ? e.message : 'Něco se pokazilo na serveru.' }));
  }
});

const PORT = Number(process.env.PORT ?? 3000);
server.listen(PORT, () => console.log(`HlídačCen běží na portu ${server.address().port}, adresa ${VEREJNA_URL}`));
if (NA_RAILWAY && !process.env.RAILWAY_VOLUME_MOUNT_PATH) console.error('POZOR: Není připojený disk (Volume). Účty a historie cen se při příštím nasazení smažou.');
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { db.close(); process.exit(0); });
if (process.env.PLANOVAC !== '0') { spustPlanovac(); if (process.env.KATALOG !== '0') { hlidejKatalog(); ucSe(); } }
