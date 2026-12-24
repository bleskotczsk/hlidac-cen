// Zveřejnění z domácího počítače: co projde tunelem Cloudflare a co ne
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tokenZ, adresaZ, docasnaZ, souborPro, najdiCloudflared, otevriTunel } from '../scripts/tunel.js';

const SLOZKA = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-v-'));
Object.assign(process.env, { DATA_DIR: SLOZKA, PORT: '0', PLANOVAC: '0', KATALOG: '0', DOMA: '1', VEREJNE: '1', VEREJNA_URL: 'http://192.168.0.5:3000' });
for (const k of ['SMTP_URL', 'BREVO_KLIC', 'REGISTRACE', 'ZA_PROXY']) delete process.env[k];
const { server, nastavAdresu, overAdresu } = await import('../server/index.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const Z = `http://127.0.0.1:${server.address().port}`, ADRESA = 'https://pokus-jedna-dve.trycloudflare.com';
const zvenku = (ip = '8.8.4.4', dal = {}) => ({ 'cf-connecting-ip': ip, 'cf-ray': 'abc', 'x-forwarded-proto': 'https', ...dal });
const posli = (cesta, b, hlavicky = {}) => fetch(`${Z}/api/${cesta}`, { method: 'POST', headers: { 'content-type': 'application/json', ...hlavicky }, body: JSON.stringify(b) });
test.after(() => { server.close(); server.closeAllConnections(); });

test('adresa a klíč: co se opíše z Cloudflare', () => {
  const T = 'eyJ' + 'hbGciOi'.repeat(12) + '==';
  assert.equal(tokenZ(T), T); assert.equal(tokenZ(`cloudflared.exe service install ${T}`), T); assert.equal(tokenZ('heslo'), null); assert.equal(tokenZ(undefined), null);
  assert.equal(adresaZ('hlidac.example.cz/'), 'https://hlidac.example.cz'); assert.equal(adresaZ('https://hlidac.example.cz/#prehled'), 'https://hlidac.example.cz'); assert.equal(adresaZ('http://pc:3000'), 'http://pc:3000'); assert.equal(adresaZ(' '), null); assert.equal(adresaZ('http://'), null);
  assert.equal(docasnaZ(`2026-01-01T00:00:00Z INF |  ${ADRESA}   |`), ADRESA); assert.equal(docasnaZ('dial https://api.trycloudflare.com/tunnel'), null);
  assert.equal(souborPro('win32', 'x64'), 'cloudflared-windows-amd64.exe'); assert.equal(souborPro('win32', 'arm64'), 'cloudflared-windows-amd64.exe'); assert.equal(souborPro('darwin', 'arm64'), 'cloudflared-darwin-arm64.tgz');
});
test('registrace: z internetu jen s potvrzeným e-mailem, doma bez něj', async () => {
  const r = await posli('registrace', { email: 'cizi@b.cz', heslo: 'dlouheheslo' }, zvenku());
  assert.equal(r.status, 403); assert.match((await r.json()).chyba, /přes internet/);
  const d = await posli('registrace', { email: 'doma@b.cz', heslo: 'dlouheheslo' });
  assert.equal(d.status, 200); assert.doesNotMatch(d.headers.getSetCookie()[0], /Secure/);
});
test('přihlášení: přes tunel je cookie zabezpečená, doma funguje i bez HTTPS', async () => {
  const U = { email: 'doma@b.cz', heslo: 'dlouheheslo' }, v = await posli('prihlaseni', U, zvenku()), d = await posli('prihlaseni', U);
  assert.equal(v.status, 200); assert.match(v.headers.getSetCookie()[0], /; Secure/); assert.match(v.headers.get('strict-transport-security'), /max-age/);
  assert.equal(d.status, 200); assert.doesNotMatch(d.headers.getSetCookie()[0], /Secure/); assert.equal(d.headers.get('strict-transport-security'), null);
});
test('limit pokusů: každý návštěvník má svůj, domácnost s IPv6 jeden', async () => {
  const zkus = (ip, i) => posli('prihlaseni', { email: `nikdo${i}@b.cz`, heslo: 'spatneheslo' }, zvenku(ip)).then(r => r.status);
  let i = 0; const l = []; for (; i < 31; i++) l.push(await zkus(`2a00:1028:1:2::${(i + 1).toString(16)}`, i));
  assert.equal(l[29], 401); assert.equal(l[30], 429, 'jiná adresa ze stejné sítě limit neobejde');
  assert.equal(await zkus('2a00:1028:1:3::1', i++), 401); assert.equal(await zkus('8.8.8.8', i++), 401);
});
test('ověření adresy: uzná jen vlastní odpověď přes tunel a domácí síť pak nikomu nepřečte', async () => {
  const puvodni = globalThis.fetch, { overUrl } = await import('../server/stahni.js');
  overUrl('http://93.184.216.34/');
  try {
    // Cloudflare tu zastupuje přesměrování dotazu na místní server s hlavičkami, které doplňuje
    let hlavicky = zvenku('93.184.216.34'); globalThis.fetch = (u, o) => puvodni(String(u).replace(ADRESA, Z), String(u).startsWith(ADRESA) ? { ...o, headers: hlavicky } : o);
    assert.equal(await overAdresu(ADRESA), true);
    assert.throws(() => overUrl('http://93.184.216.34/'), /nelze sledovat/); overUrl('http://93.184.216.35/');
    hlavicky = {}; assert.equal(await overAdresu(ADRESA), false, 'bez tunelu to není důkaz');
  } finally { globalThis.fetch = puvodni; }
  assert.equal((await (await fetch(`${Z}/api/adresa?overeni=hadam`, { headers: zvenku('1.1.1.1') })).json()).overeno, false);
});
test('domácí síť jako ve Windows: internet zůstane dostupný, vlastní síť ne', async () => {
  const { jeDomaci, lookup, overUrl, zapamatujSvou } = await import('../server/stahni.js'), { default: dns } = await import('node:dns'), puvodni = [os.networkInterfaces, dns.lookup];
  const a = (address, p) => ({ address, family: address.includes(':') ? 'IPv6' : 'IPv4', cidr: p == null ? null : `${address}/${p}` });
  // Smyčka ::1, místní adresa se jménem karty, IPv6 od poskytovatele, VPN s nesmyslným rozsahem a adresa bez masky
  os.networkInterfaces = () => ({ 'Wi-Fi': [a('fe80::1c2b:3a4d:5e6f:7788%12', 64), a('192.168.0.206', 24), a('2a00:1028:83a0:1::5', 64), a('2a00:1028:83a0:1::77', 128)], 'Loopback Pseudo-Interface 1': [a('::1', 128), a('127.0.0.1', 8)], VPN: [a('10.8.0.2', 0), a('25.1.2.3', 0), a('fd00::1', 8)], Teredo: [a('2001:0:1::1', 32)], jina: [a('81.2.69.160')] });
  const dotaz = ip => new Promise(r => { dns.lookup = (h, o, cb) => cb(null, [{ address: ip, family: ip.includes(':') ? 6 : 4 }]); lookup('www.zbozi.cz', {}, (e, adresa) => r(e ? e.message : adresa)); });
  try {
    zapamatujSvou('93.184.216.34'); // seznam domácích adres se sestaví znovu
    for (const ip of ['77.75.77.222', '8.8.8.8', '25.9.9.9', '2a02:598:a::79:222', '2606:4700::1111', '2a00:1028:83a0:2::5']) { assert.equal(jeDomaci(ip), false, ip); assert.equal(await dotaz(ip), ip); }
    for (const ip of ['93.184.216.34', '25.1.2.3', '81.2.69.160', '2a00:1028:83a0:1::9', '192.168.0.1', '10.8.0.1', '127.0.0.1', '::1', 'fe80::1', 'fd00::2', '::ffff:93.184.216.34']) assert.match(await dotaz(ip), /nelze sledovat/, ip);
    overUrl('https://www.zbozi.cz/vyrobek/apple-macbook-pro/'); overUrl('http://77.75.77.222/');
  } finally { [os.networkInterfaces, dns.lookup] = puvodni; zapamatujSvou('93.184.216.34'); }
});
test('plánovač: kontroly odložené chybou verze 20 proběhnou hned', async () => {
  const { db } = await import('../server/db.js'), { spustPlanovac } = await import('../server/kontrola.js'), pozdeji = Date.now() + 3 * 864e5;
  const vloz = (klic, dalsi, chyba) => db.prepare("INSERT INTO polozky(klic,zdroj,url,nazev,dalsi,chyba,chyb) VALUES(?,'let','https://www.example.com/',?,?,?,3)").run(klic, klic, dalsi, chyba);
  vloz('p1', pozdeji, 'Tuhle adresu nelze sledovat.'); vloz('p2', pozdeji, 'Stránka už neexistuje.'); vloz('p3', null, 'Tuhle adresu nelze sledovat.');
  spustPlanovac(); const p = k => db.prepare('SELECT dalsi,chyba,chyb FROM polozky WHERE klic=?').get(k);
  assert.ok(p('p1').dalsi <= Date.now() && p('p1').chyba === null && p('p1').chyb === 0); assert.equal(p('p2').dalsi, pozdeji); assert.equal(p('p3').dalsi, null);
});
test('veřejná adresa: aplikace ji zná, http převede na https, údaje a robots jsou dostupné', async () => {
  assert.equal((await (await fetch(Z + '/api/adresa')).json()).verejna, null);
  nastavAdresu(ADRESA + '/'); assert.equal((await (await fetch(Z + '/api/adresa')).json()).verejna, ADRESA);
  const r = await fetch(Z + '/soukromi?a=1', { headers: zvenku('8.8.8.8', { 'x-forwarded-proto': 'http' }), redirect: 'manual' });
  assert.equal(r.status, 301); assert.equal(r.headers.get('location'), ADRESA + '/soukromi?a=1');
  Object.assign(process.env, { PROVOZOVATEL: 'Jan <b>Novák</b>', KONTAKT: 'jan@example.cz' });
  const s = await fetch(Z + '/soukromi', { headers: zvenku() }), h = await s.text();
  assert.equal(s.status, 200); assert.match(s.headers.get('content-type'), /html/); assert.match(s.headers.get('content-security-policy'), /default-src/); assert.ok(h.includes('mailto:jan@example.cz') && !h.includes('<b>Novák'));
  const b = await fetch(Z + '/robots.txt'); assert.match(b.headers.get('content-type'), /text\/plain/); assert.match(await b.text(), /Disallow: \/api\//);
});

// Místo cloudflared běží skript, který vypisuje totéž co on
const napodob = (jmeno, telo) => { const p = path.join(SLOZKA, jmeno); fs.writeFileSync(p, `#!${process.execPath}\n${telo}`, { mode: 0o755 }); return p; };
const dokud = async (f, ms = 8000) => { for (const do_ = Date.now() + ms; !f();) { if (Date.now() > do_) throw new Error('nedočkali jsme se'); await new Promise(r => setTimeout(r, 20)); } };
const zije = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
test('tunel: přečte adresu, po pádu se obnoví a s aplikací skončí', { skip: process.platform === 'win32' }, async () => {
  const pocet = path.join(SLOZKA, 'pocet'), program = napodob('tunel1', `const fs=require('fs');fs.appendFileSync(${JSON.stringify(pocet)},'x');const n=fs.readFileSync(${JSON.stringify(pocet)},'utf8').length;
    if(process.argv[2]==='--version')process.exit(0);console.error('2026-01-01T00:00:00Z INF args '+process.argv.slice(2).join(' '));
    console.error('2026-01-01T00:00:00Z INF |  https://adresa-cislo-'+n+'.trycloudf');setTimeout(()=>console.error('lare.com  |'),1);`.replace(`trycloudf');setTimeout(()=>console.error('lare.com  |'),1);`, `trycloudflare.com  |');`) + `
    console.error('2026-01-01T00:00:00Z INF Registered tunnel connection connIndex=0');if(n===1)setTimeout(()=>{console.error('2026-01-01T00:00:00Z ERR spojení spadlo');process.exit(1)},300);else setInterval(()=>{},1e3);`);
  const adresy = [], hlasky = [];
  const t = otevriTunel({ program, port: 3000, token: null, over: async () => true, rekni: x => hlasky.push(x), venku: (u, ok) => adresy.push([u, ok]), cekani: 30, kontrola: 5e3 });
  await dokud(() => adresy.length === 2);
  assert.deepEqual(adresy, [['https://adresa-cislo-1.trycloudflare.com', true], ['https://adresa-cislo-2.trycloudflare.com', true]]); assert.match(hlasky[0], /přerušilo \(ERR spojení spadlo\)/);
  const { pid } = t; assert.ok(zije(pid)); t.zavri(); await dokud(() => !zije(pid)); assert.equal(hlasky.length, 1, 'zavření není porucha');
});
test('tunel s klíčem: klíč jde jen přes prostředí, adresa je z nastavení', { skip: process.platform === 'win32' }, async () => {
  const zapis = path.join(SLOZKA, 'zapis'), program = napodob('tunel2', `require('fs').writeFileSync(${JSON.stringify(zapis)},JSON.stringify([process.argv.slice(2),process.env.TUNNEL_TOKEN]));console.error('INF Registered tunnel connection');setInterval(()=>{},1e3);`);
  const adresy = [], t = otevriTunel({ program, port: 3000, token: 'eyJtajne', adresa: 'https://hlidac.example.cz', over: async () => false, rekni() {}, venku: (u, ok) => adresy.push([u, ok]), cekani: 10, kontrola: 5e3 });
  await dokud(() => adresy.length); t.zavri();
  assert.deepEqual(adresy, [['https://hlidac.example.cz', false]]); const [a, k] = JSON.parse(fs.readFileSync(zapis)); assert.equal(k, 'eyJtajne'); assert.ok(!a.join(' ').includes('eyJ')); assert.equal(a.at(-1), 'run');
});
test('stažení programu: soubor s jiným otiskem se nespustí', { skip: process.platform !== 'linux' }, async () => {
  const puvodni = globalThis.fetch, slozka = fs.mkdtempSync(path.join(SLOZKA, 'p-')), PATH = process.env.PATH; process.env.PATH = '/nikde';
  const obsah = Buffer.from(`#!${process.execPath}\n`), { createHash } = await import('node:crypto'); let otisk = '0'.repeat(64);
  globalThis.fetch = async u => String(u).includes('api.github') ? Response.json({ assets: [{ name: souborPro(), digest: 'sha256:' + otisk }] }) : new Response(obsah);
  try {
    await assert.rejects(najdiCloudflared(slozka), /nesouhlasí/); assert.deepEqual(fs.readdirSync(slozka), []);
    otisk = createHash('sha256').update(obsah).digest('hex'); assert.equal(await najdiCloudflared(slozka), path.join(slozka, 'cloudflared'));
    globalThis.fetch = () => { throw new Error('podruhé se nestahuje'); }; assert.equal(await najdiCloudflared(slozka), path.join(slozka, 'cloudflared'));
  } finally { globalThis.fetch = puvodni; process.env.PATH = PATH; }
});
