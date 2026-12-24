// Přihlášení kódem z e-mailu: místo Breva odpovídá zkušební server, který si zprávy pamatuje
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const zpravy = []; let vypadek = false;
const posta = http.createServer((q, r) => {
  let s = ''; q.on('data', d => s += d).on('end', () => {
    if (vypadek) { r.statusCode = 500; return r.end('{}'); }
    zpravy.push({ cesta: q.url, klic: q.headers['api-key'], ...JSON.parse(s) }); r.statusCode = 201; r.end('{"messageId":"1"}');
  });
});
await new Promise(r => posta.listen(0, '127.0.0.1', r));
Object.assign(process.env, { DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'hc-')), PORT: '0', PLANOVAC: '0', BREVO_KLIC: 'tajny', BREVO_URL: `http://127.0.0.1:${posta.address().port}`, MAIL_OD: 'HlídačCen <hlidac@example.com>' });
const { server } = await import('../server/index.js'), { db } = await import('../server/db.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const klient = () => {
  const c = {};
  return async (m, p, b) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/${p}`, { method: m, headers: { cookie: Object.entries(c).map(x => x.join('=')).join('; '), 'content-type': 'application/json' }, body: m === 'GET' ? undefined : JSON.stringify(b ?? {}) });
    for (const s of r.headers.getSetCookie()) { const [, k, v] = /^(\w+)=([^;]*)/.exec(s); c[k] = v; }
    return { s: r.status, d: await r.json(), c };
  };
};
const kod = () => /\b\d{6}\b/.exec(zpravy.at(-1).textContent)[0], jiny = k => String((Number(k) + 1) % 1e6).padStart(6, '0');
const uplynulo = ms => db.exec(`UPDATE kody SET plati=plati-${ms}, poslano=poslano-${ms}`);
const UCET = { email: 'a@b.cz', heslo: 'dlouheheslo' };
test.after(() => { server.close(); posta.close(); server.closeAllConnections(); posta.closeAllConnections(); });

test('registrace: účet vznikne až po zadání kódu', async () => {
  const A = klient(), r = await A('POST', 'registrace', { ...UCET, jazyk: 'en' });
  assert.equal(r.s, 200); assert.ok(r.d.zadost); assert.deepEqual(r.c, {});
  const z = zpravy.at(-1);
  assert.equal(z.cesta, '/v3/smtp/email'); assert.equal(z.klic, 'tajny'); assert.deepEqual(z.sender, { name: 'HlídačCen', email: 'hlidac@example.com' }); assert.deepEqual(z.to, [{ email: 'a@b.cz' }]);
  assert.match(z.subject, /^\d{6} is your/);
  assert.equal((await A('GET', 'ja')).s, 401);
  assert.equal(db.prepare('SELECT count(*) n FROM uzivatele').get().n, 0);
  assert.equal((await A('POST', 'prihlaseni', UCET)).s, 401);
  const uloz = db.prepare('SELECT * FROM kody').get();
  assert.ok(!JSON.stringify(uloz).includes(kod()) && !JSON.stringify(uloz).includes(r.d.zadost), 'v databázi je jen otisk');
  assert.equal((await A('POST', 'kod', { zadost: r.d.zadost, kod: jiny(kod()) })).s, 400);
  assert.equal((await A('POST', 'kod', { zadost: 'cizi', kod: kod() })).s, 410);
  const k = kod();
  assert.equal((await A('POST', 'kod', { zadost: r.d.zadost, kod: `${k.slice(0, 3)} ${k.slice(3)}` })).s, 200);
  const ja = (await A('GET', 'ja')).d; assert.equal(ja.email, 'a@b.cz'); assert.equal(ja.jazyk, 'en');
  assert.equal((await A('POST', 'kod', { zadost: r.d.zadost, kod: k })).s, 410, 'kód platí jen jednou');
  assert.equal((await klient()('POST', 'registrace', UCET)).s, 409);
});
test('přihlášení: heslo nestačí, důvěryhodné zařízení kód nechce', async () => {
  const B = klient(), n = zpravy.length;
  assert.equal((await B('POST', 'prihlaseni', { ...UCET, heslo: 'spatneheslo' })).s, 401); assert.equal(zpravy.length, n, 'špatné heslo kód nepošle');
  let r = await B('POST', 'prihlaseni', UCET);
  assert.ok(r.d.zadost); assert.equal((await B('GET', 'ja')).s, 401); assert.match(zpravy.at(-1).subject, /je váš kód/);
  assert.equal((await B('POST', 'kod', { zadost: r.d.zadost, kod: kod(), duveruj: true })).s, 200);
  assert.equal((await B('GET', 'ja')).s, 200);
  await B('POST', 'odhlaseni'); assert.equal((await B('GET', 'ja')).s, 401);
  r = await B('POST', 'prihlaseni', UCET); assert.equal(r.d.zadost, undefined); assert.equal((await B('GET', 'ja')).s, 200);
  assert.ok((await klient()('POST', 'prihlaseni', UCET)).d.zadost, 'jiné zařízení kód chce');
  db.exec('UPDATE zarizeni SET plati=0'); assert.ok((await B('POST', 'prihlaseni', UCET)).d.zadost, 'po 30 dnech kód zase chce');
});
test('kód vyprší, po pěti pokusech přestane platit a dá se poslat znovu', async () => {
  const C = klient(), U = { email: 'c@b.cz', heslo: 'dlouheheslo' };
  const { zadost } = (await C('POST', 'registrace', U)).d;
  for (let i = 0; i < 5; i++) assert.equal((await C('POST', 'kod', { zadost, kod: jiny(kod()) })).s, 400);
  assert.equal((await C('POST', 'kod', { zadost, kod: kod() })).s, 410, 'po pěti pokusech ani správný kód');
  assert.equal((await C('POST', 'kod/znovu', { zadost })).s, 429);
  uplynulo(11 * 6e4);
  const stary = kod(); assert.equal((await C('POST', 'kod/znovu', { zadost })).s, 200); assert.notEqual(kod(), stary);
  uplynulo(11 * 6e4); assert.equal((await C('POST', 'kod', { zadost, kod: kod() })).s, 410, 'vypršel');
  uplynulo(36e5); assert.equal((await C('POST', 'kod/znovu', { zadost })).s, 410);
  assert.equal((await C('POST', 'kod/znovu', { zadost: 'cizi' })).s, 410);
  for (let i = 0; i < 4; i++) assert.equal((await C('POST', 'registrace', U)).s, 200);
  assert.equal((await C('POST', 'registrace', U)).s, 429, 'nejvýš šest kódů za hodinu');
});
test('výpadek pošty: srozumitelná chyba a žádný účet', async () => {
  vypadek = true;
  const r = await klient()('POST', 'registrace', { email: 'd@b.cz', heslo: 'dlouheheslo' });
  vypadek = false;
  assert.equal(r.s, 502); assert.match(r.d.chyba, /nepodařilo odeslat/);
  assert.equal(db.prepare('SELECT count(*) n FROM uzivatele WHERE email=?').get('d@b.cz').n, 0);
});
