// Celý průchod proti místnímu zkušebnímu obchodu
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';

// Stejné testy pouští i cloud.test.js v podobě pro Cloudflare. Tam soubory posílá i balí Cloudflare sám a mapy webů se nestahují.
const CLOUD = process.env.CLOUDFLARE === '1', jenDoma = { skip: CLOUD && 'na Cloudflare tohle server nedělá' };
let nabidkyPomaleho = 0; const strankyKategorie = [];
let cena = 1000, nej = 5000, vypadek = 0, odmita = 0, dotazuOdmitnuto = 0;
const vyrobekApi = { product: { id: 7, displayName: 'Pračka Bosch', vendor: { displayName: 'Bosch' }, category: { displayName: 'Pračky' }, images: ['https://d25-a.sdn.cz/a.png'], minPrice: 300000, medianPrice: 500000, maxPrice: 700000, rating: 91, votes: 12, description: 'Pere <b>tiše</b>.', parameterGroups: [{ groupName: 'Typ', parameters: [{ displayName: 'kapacita', displayValue: '9', displayAbbreviation: 'kg' }, { displayName: 'sušička', displayValue: 'ne' }] }], cheapestOffers: { offers: [
  { id: 'd', price: 700000, displayName: 'Pračka', shop: { id: 1, displayName: 'Drahý', rating: 97, overallRatingCount: 5 }, availability: 'in_stock', delivery: { count: 1, minPrice: 0 } },
  { id: 'l', get price() { return nej * 100; }, displayName: 'Pračka', shop: { id: 2, displayName: 'Levný' }, availability: 'in_stock', delivery: { count: 0 } },
  { id: 'b', price: 300000, displayName: 'Pračka použitá', shop: { id: 3, displayName: 'Bazar' }, availability: 'in_stock' }] } } };
const podobneApi = { products: [{ displayName: 'Pračka LG', normalizedName: 'lg-abc', minPrice: 100000, shopCount: 3, images: [{ imageUrl: 'javascript:1' }] }, { displayName: 'sama sebe', normalizedName: 'bosch-wan-28' }] };
const den = d => Math.floor(Date.now() / 1000) - d * 86400;
// 690 je pouzdro omylem přiřazené k výrobku, do vývoje ceny nepatří
const trendApi = { pricePoints: [[300, 6000, 6500], [270, 6200, 6500], [40, 6500, 6600], [39, 690, 6600], [38, 6400, 6600], [1, 6400, 6600]].map(([d, a, b]) => ({ date: den(d), minPriceHa: a * 100, medianPriceHa: b * 100, maxPriceHa: 9e5 })) };
let dotazuRecenzi = 0;
const recenzeApi = [
  ...Array.from({ length: 11 }, (_, i) => ({ id: 100 + i, stars: 5, createTime: 1700000000 + i, verified: true, authorDisplayName: 'Jan Tajný', positiveComments: 'Dobrá ' + i, variantName: 'černá' })),
  { id: 1, stars: 1, createTime: 1700000100, text: '<b>Hrůza</b> &amp; zklamání', negativeComments: 'Hluk', variantName: 'bílá', images: [{ imageUrl: '//d25-a.sdn.cz/d_25/x.jpeg' }] },
  { id: 2, stars: 5, createTime: 1700000200, verified: true },
];
const obchod = http.createServer((q, r) => {
  if (q.headers.host?.startsWith('localhost')) { // zkušební obchod
    const L = `http://localhost:${obchod.address().port}`;
    if (q.url === '/robots.txt') return r.end(`User-agent: *\nDisallow: /hledat\nSitemap: ${L}/mapa.xml`);
    if (q.url === '/mapa.xml') return r.end(`<sitemapindex><loc>${L}/blog.xml</loc><loc>${L}/produkty.xml</loc><loc>http://169.254.169.254/x</loc></sitemapindex>`);
    if (q.url === '/produkty.xml') return r.end(['pracka-bosch-wan-28-cerna', 'pracka-bosch-wan-28-bila', 'pracka-bosch-wan-29-bila'].map(x => `<loc>${L}/${x}/</loc>`).join(''));
    if (q.url.startsWith('/pracka')) return r.end('<meta property="product:price:amount" content="5000">');
    return r.end('<form action="/hledat" method="get"><input type="hidden" name="k" value="1"><input type="search" name="string"></form>');
  }
  if (q.url === '/robots.txt') return r.end('User-agent: *\nDisallow: /tajne');
  if (odmita && q.url.startsWith('/api/')) { dotazuOdmitnuto++; r.statusCode = odmita; return r.end(); }
  if (q.url === '/sitemap/index.xml') return r.end(`<loc>${O}/sitemap/d0000.xml.gz</loc><loc>${O}/sitemap/w0000.xml.gz</loc>`);
  if (q.url === '/sitemap/d0000.xml.gz') return r.end(zlib.gzipSync(['bosch-wan-28', 'bosch-wan-28', 'kryt-pro-bosch-wan-28', 'lego-75192'].map(x => `<loc>${O}/vyrobek/${x}/</loc>`).join('')));
  if (q.url.startsWith('/api/v3/product/neni')) { r.statusCode = 404; return r.end(); }
  // Přejmenovaný výrobek a zrušená varianta: kód 301 bez hlavičky, nová adresa v těle
  const presun = u => { r.statusCode = 301; r.end(JSON.stringify({ status: 301, url: u })); };
  if (q.url.startsWith('/api/v3/product/stare-jmeno/')) return presun('/vyrobek/nove-jmeno/');
  if (q.url.startsWith('/api/v3/product/s-variantou/')) {
    if (q.url.includes('productVariant=zrusena')) return presun('/vyrobek/s-variantou/?varianta=modra');
    return r.end(JSON.stringify({ product: { ...vyrobekApi.product, normalizedNameExt: 'modra', variants: [{ normalizedName: 'modra', displayName: 'modrá', shopCount: 2, minPrice: 500000 }] } }));
  }
  if (q.url.startsWith('/api/v3/product/jen-hvezdy/experience/histogram')) return r.end(JSON.stringify({ histogram: [{ stars: 5, count: 1 }], rating: 100 }));
  if (q.url.startsWith('/api/v3/product/jen-hvezdy/experience')) { r.statusCode = 204; return r.end(); }
  if (q.url.startsWith('/api/v3/product/s-recenzemi/experience/histogram')) return r.end(JSON.stringify({ histogram: [{ stars: 5, count: 7 }, { stars: 1, count: 3 }], rating: 80 }));
  if (q.url.startsWith('/api/v3/product/s-recenzemi/experience')) { dotazuRecenzi++; return r.end(JSON.stringify({ count: 20, experiences: recenzeApi })); }
  if (q.url.startsWith('/api/v3/product/pomaly')) return setTimeout(() => { nabidkyPomaleho = 1; r.end(JSON.stringify(vyrobekApi)); }, 900);
  if (q.url.startsWith('/api/v3/product/')) return r.end(vypadek ? '<html></html>' : JSON.stringify(vyrobekApi));
  if (q.url.startsWith('/api/v3/pricetrend/product-v3/7')) { let t = ''; q.on('data', d => t += d); q.on('end', () => r.end(q.method === 'POST' && JSON.parse(t).monthsBack === 13 && !vypadek ? JSON.stringify(trendApi) : '{}')); return; }
  if (q.url.startsWith('/api/v1/product/404/')) { r.statusCode = 404; return r.end(); }
  if (q.url.startsWith('/api/v1/product/8/similar?limit=300')) return r.end(JSON.stringify({ products: [['susicka-bosch-nova', 'Bosch sušička Nova', 8000], ['presny', 'Přesný', 1], ['zlevnil', 'Zlevnil', 800], ['zdrazil', 'Zdražil', 1000]].map(([s, n, c], i) => ({ productId: 21 + i, displayName: n, normalizedName: s, minPrice: c * 100, shopCount: 12, rating: 95, reviewsCount: 4, images: [{ imageUrl: '//d25-a.sdn.cz/a.png' }] })) }));
  if (q.url.startsWith('/api/v1/product/99/similar')) { // vyřazený výrobek: celá kategorie po stránkách
    strankyKategorie.push(q.url.split('?')[1]); const od = Number(/offset=(\d+)/.exec(q.url)?.[1] ?? 0);
    return r.end(JSON.stringify({ products: Array.from({ length: od ? 20 : 300 }, (_, i) => ({ productId: 5000 + od + i, displayName: `Celek ${od + i}`, normalizedName: od && !i ? 'celek-0' : `celek-${od + i}`, minPrice: od && !i ? 100 : 1000 * (1 + od + i), shopCount: 2, images: [] })) }));
  }
  if (q.url.startsWith('/api/v1/product/7/similar')) return r.end(vypadek ? 'x' : JSON.stringify(podobneApi));
  if (q.url === '/blok') { r.statusCode = 403; return r.end(); }
  r.setHeader('content-type', 'text/html; charset=utf-8');
  if (q.url === '/tarif') return r.end(`<title>Tarif</title><p>Měsíčně ${cena} Kč</p>`);
  if (q.url === '/presmeruj') { r.writeHead(302, { location: '/p' }); return r.end(); }
  r.end(`<title>P</title><script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Konvice', offers: { price: cena, priceCurrency: 'CZK' } })}</script>`);
});
await new Promise(r => obchod.listen(0, '127.0.0.1', r));
const O = `http://127.0.0.1:${obchod.address().port}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-'));
Object.assign(process.env, { DATA_DIR: DATA, PORT: '0', PLANOVAC: '0', POVOLIT_VNITRNI: '1', ROZESTUP_MS: '0', PAUZA_MS: '300', ZBOZI_URL: O });
const { server } = await import('../server/index.js');
const { db } = await import('../server/db.js');
if (!server.listening) await new Promise(r => server.once('listening', r));
const Z = `http://127.0.0.1:${server.address().port}`;
const klient = () => { let c = ''; return async (m, p, b) => { const r = await fetch(`${Z}/api/${p}`, { method: m, headers: { cookie: c, 'content-type': 'application/json' }, body: m === 'GET' ? undefined : JSON.stringify(b ?? {}), redirect: 'manual' }); c = r.headers.get('set-cookie')?.split(';')[0] ?? c; return { s: r.status, d: await r.json().catch(() => null) }; }; };
const A = klient(), B = klient();
const starsi = dni => db.exec(`UPDATE ceny SET cas=cas-${dni * 864e5}`);
test.after(() => { server.close(); obchod.close(); server.closeAllConnections(); obchod.closeAllConnections(); });

test('účty', async () => {
  assert.equal((await A('GET', 'hlidky')).s, 401);
  assert.equal((await A('POST', 'registrace', { email: 'a@b.cz', heslo: 'krátké' })).s, 400);
  assert.equal((await A('POST', 'registrace', { email: 'a@b.cz', heslo: 'dlouheheslo' })).s, 200);
  assert.equal((await B('POST', 'registrace', { email: 'A@b.cz', heslo: 'dlouheheslo' })).s, 409);
  assert.equal((await B('POST', 'prihlaseni', { email: 'a@b.cz', heslo: 'spatneheslo' })).s, 401);
  assert.equal((await B('POST', 'registrace', { email: 'b@b.cz', heslo: 'dlouheheslo' })).s, 200);
  assert.equal((await klient()('POST', 'heslo/zapomenute', { email: 'a@b.cz' })).s, 503, 'bez pošty to řekneme rovnou');
});
let id;
test('jazyk účtu', async () => {
  const jazyk = async () => (await A('GET', 'ja')).d.jazyk;
  assert.equal(await jazyk(), 'cs');
  await A('PATCH', 'ja', { jazyk: 'en' }); assert.equal(await jazyk(), 'en');
  await A('PATCH', 'ja', { jazyk: 'xx' }); await A('PATCH', 'ja', { mail: true }); assert.equal(await jazyk(), 'en');
  await A('PATCH', 'ja', { jazyk: 'cs' }); assert.equal(await jazyk(), 'cs');
});
test('přidání, pokles a upozornění', async () => {
  const r = await A('POST', 'hlidky', { url: O + '/p', typ: 'zbozi' });
  assert.equal(r.s, 200, r.d.chyba); id = r.d.id; assert.equal(r.d.nazev, 'Konvice');
  assert.equal((await A('POST', 'hlidky', { url: O + '/p' })).s, 409);
  assert.equal((await B('POST', 'hlidky', { url: O + '/p', prah: 50 })).s, 200);
  starsi(40); cena = 800;
  const k = await A('POST', `hlidky/${id}/kontrola`); assert.equal(k.d.historie.at(-1)[1], 800, k.d.chyba);
  const u = (await A('GET', 'upozorneni')).d; assert.equal(u.length, 1); assert.match(u[0].text, /20 %/);
  assert.equal((await B('GET', 'upozorneni')).d.length, 0);
});
test('cizí hlídka je nedostupná', async () => {
  for (const m of ['PATCH', 'DELETE']) assert.equal((await B(m, 'hlidky/' + id)).s, 404);
});
test('podezřelý pád se nejdřív ověří', async () => {
  starsi(1); cena = 100;
  let k = (await A('POST', `hlidky/${id}/kontrola`)).d; assert.equal(k.historie.at(-1)[1], 800); assert.equal(k.overujeme, 100);
  k = (await A('POST', `hlidky/${id}/kontrola`)).d; assert.equal(k.historie.at(-1)[1], 100);
  assert.equal((await A('GET', 'upozorneni')).d.length, 2);
  assert.equal((await A('POST', `hlidky/${id}/kontrola`)).s, 429);
});
test('kotva, přesměrování, zákazy', async () => {
  cena = 749;
  assert.equal((await A('POST', 'nahled', { url: O + '/tarif' })).s, 422);
  const r = await A('POST', 'hlidky', { url: O + '/tarif', cena: 749, typ: 'sluzba' }); assert.equal(r.s, 200, r.d.chyba);
  starsi(40); cena = 599;
  assert.equal((await A('POST', `hlidky/${r.d.id}/kontrola`)).d.historie.at(-1)[1], 599);
  assert.equal((await A('POST', 'nahled', { url: O + '/presmeruj' })).d.cena, 599);
  assert.match((await A('POST', 'nahled', { url: O + '/blok' })).d.chyba, /blokuje/);
  assert.match((await A('POST', 'nahled', { url: O + '/tajne/x' })).d.chyba, /robots/);
});
test('letenky už aplikace nezná', async () => {
  const n = (await A('GET', 'hlidky')).d.length;
  assert.equal((await A('POST', 'hlidky', { typ: 'letenka', let: { z: 'PRG', do: 'BCN', tam: '2099-03-01' } })).s, 400);
  assert.equal((await A('GET', 'hlidky')).d.length, n);
});
test('ruční zápis', async () => {
  const r = await A('POST', 'hlidky', { rucne: true, nazev: 'Fitness', cena: 1190, typ: 'sluzba' });
  assert.equal((await A('POST', `hlidky/${r.d.id}/cena`, { cena: 990 })).d.historie.length, 2);
  assert.equal((await A('POST', `hlidky/${r.d.id}/cena`, { cena: -1 })).s, 400);
});
test('hledání a nejlevnější obchod', async () => {
  const { postavKatalog } = await import('../server/katalog.js'); let r;
  if (!CLOUD) {
    await postavKatalog();
    // Na malém disku se katalog staví jinde a starý se nahradí; výsledek musí být stejný a nic po něm nezbude
    await postavKatalog({ malo: true });
    assert.deepEqual(fs.readdirSync(DATA).filter(x => x.startsWith('katalog')), ['katalog.db']);
    assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(x => x.startsWith('hc-katalog-')), []);
    r = (await A('POST', 'hledani', { dotaz: 'Bósch WAN' })).d;
    assert.deepEqual(r.vysledky.map(v => v.slug), ['bosch-wan-28', 'kryt-pro-bosch-wan-28']);
    assert.equal((await A('POST', 'hledani', { dotaz: 'bosch neexistuje' })).d.vysledky[0].slug, 'bosch-wan-28');
  }
  for (const d of ['" OR *', '%', "'; DROP"]) assert.ok([200, 400].includes((await A('POST', 'hledani', { dotaz: d })).s), d);
  const v = (await A('POST', 'vyrobek', { slug: 'bosch-wan-28' })).d;
  assert.deepEqual(v.nabidky.map(n => [n.obchod, n.cena, n.pouzite]), [['Bazar', 3000, true], ['Levný', 5000, false], ['Drahý', 7000, false]]);
  assert.equal(v.od, 5000); assert.equal(v.nabidky[1].doprava, null); assert.equal(v.nabidky[2].hodnoceni, 97); assert.equal(v.popis, 'Pere tiše .'); assert.deepEqual(v.parametry, [['kapacita', '9 kg']]);
  assert.equal((await A('POST', 'vyrobek', { slug: 'neni' })).s, 404, 'zrušený výrobek stránka pozná podle kódu');
  const n = (await A('POST', 'navic', { slug: 'bosch-wan-28' })).d;
  assert.deepEqual([n.podobne.map(x => [x.slug, x.obrazek]), n.historie.body.map(x => x[1]), n.historie.poMesicich], [[['lg-abc', null]], [6000, 6200, 6500, 6400, 6400], 2]);
  r = (await A('POST', 'hledani', { dotaz: 'pračky' })).d;
  assert.deepEqual(r.vysledky.map(x => x.slug).sort(), ['bosch-wan-28', 'lg-abc']);
  assert.equal((await A('POST', 'vyrobek', { slug: '../x' })).s, 404);
  assert.equal((await A('POST', 'navic', { slug: '../x' })).s, 404);
  const nas = (await A('POST', 'naseptavac', { dotaz: 'prack' })).d;
  assert.deepEqual([nas.kategorie, nas.vysledky.map(x => x.slug).sort()], [[{ nazev: 'Pračky', oddeleni: 'domacnost' }], ['bosch-wan-28', 'lg-abc']]);
  assert.deepEqual((await A('POST', 'naseptavac', { dotaz: 'p' })).d.vysledky, []);
  const w = await A('POST', 'hlidky', { typ: 'zbozi', slug: 'bosch-wan-28' });
  assert.equal(w.s, 200, w.d.chyba); assert.equal(w.d.historie[0][1], 5000); assert.equal(w.d.obchod, 'Levný');
  assert.equal((await A('POST', 'hlidky', { url: O + '/vyrobek/bosch-wan-28/' })).s, 409);
});
test('úvodní výběr a oddělení', async () => {
  const v = (await A('GET', 'vitrina')).d;
  assert.ok(v.regal.length > 5 && v.regal.every(x => x.nazev && x.od === null));
  assert.deepEqual([v.oddeleni.map(x => x.id), v.oblibene.map(x => x.slug)], [['domacnost'], ['bosch-wan-28']]);
  assert.deepEqual(v.slevy.map(x => [x.slug, x.pokles, x.minrok]), [['bosch-wan-28', 22, true]]);
  const o = (await A('POST', 'oddeleni', { id: 'domacnost' })).d;
  assert.deepEqual([o.celkem, o.moznosti.kategorie, o.vysledky[0].slug, o.ukazky.map(x => [x.nazev, x.pocet])], [2, [{ nazev: 'Pračky', pocet: 2 }], 'bosch-wan-28', [['Pračky', 2]]]);
  assert.equal((await A('POST', 'oddeleni', { id: 'domacnost', razeni: 'nejlevnejsi' })).d.vysledky[0].slug, 'lg-abc');
  assert.equal((await A('POST', 'oddeleni', { id: 'domacnost', filtr: { kategorie: ["x' OR 1"] } })).d.celkem, 0);
  const f = async filtr => (await A('POST', 'oddeleni', { id: 'domacnost', filtr })).d.vysledky.map(x => x.slug);
  assert.deepEqual([await f({ sleva: true }), await f({ od: 4500 }), await f({ do: 4500 }), await f({ znacky: ['Bosch'] })], [['bosch-wan-28'], ['bosch-wan-28'], ['lg-abc'], ['bosch-wan-28']]);
  assert.equal((await A('POST', 'oddeleni', { id: 'domacnost', filtr: 'nesmysl' })).d.celkem, 2);
  assert.deepEqual((await A('POST', 'hledani', { dotaz: 'pračky', filtr: { do: 4500 } })).d.vysledky.map(x => x.slug), ['lg-abc']);
  assert.equal((await A('POST', 'oddeleni', { id: 'domacnost', od: 30 })).d.vysledky.length, 0);
  assert.equal((await A('POST', 'oddeleni', { id: 'nic' })).s, 404);
});
test('galerie varianty drží zvolenou barvu', async () => {
  const { rozeber } = await import('../server/katalog.js'), f = n => `https://d25-a.sdn.cz/${n}.png`, v = (kod, nazev, i) => ({ normalizedName: kod, displayName: nazev, shopCount: 1, minPrice: 1e5, image: i, url: `/vyrobek/x/?varianta=${kod}` });
  const product = { displayName: 'X', images: ['m1', 'm2', 'm3', 'm4', 'cizi'].map(f), normalizedNameExt: 'modra', variants: [v('modra', 'modrá', f('m1')), v('cerna', 'černá', f('c1'))] };
  const r = rozeber({ product }, 'x');
  assert.deepEqual(r.galerie.map(x => /(\w+)\.png/.exec(x)[1]), ['m1', 'm2', 'm3', 'm4']);
  assert.ok(r.varianty.every(x => x.obrazek)); assert.notEqual(r.varianty[0].obrazek, r.varianty[1].obrazek);
});
test('výpadek: starší ceny zůstanou a doplňky neshodí stránku', async () => {
  const { vyrobek, navic } = await import('../server/katalog.js');
  vypadek = 1;
  try {
    assert.equal((await vyrobek('bosch-wan-28')).od, nej);
    await assert.rejects(vyrobek('bosch-wan-28', null, 0), /nečitelná/);
    assert.equal((await vyrobek('bosch-wan-28')).od, nej);
    assert.equal((await A('POST', 'vyrobek', { slug: 'lego-75192' })).s, 502);
  } finally { vypadek = 0; }
  assert.equal((await A('POST', 'vyrobek', { slug: 'lego-75192' })).s, 200);
  assert.ok((await navic('lego-75192')).podobne.length);
});
test('nabídky: příslušenství vydávané za výrobek se nepočítá', async () => {
  const { bezOmylu, pouzite } = await import('../server/katalog.js'), n = (...c) => c.map(cena => ({ cena }));
  assert.deepEqual(bezOmylu(n(690, 8193, 8385, 9099)).map(o => o.cena), [8193, 8385, 9099]);
  assert.equal(bezOmylu(n(500, 900, 1000)).length, 3);
  assert.equal(bezOmylu(n(90, 1205)).length, 2);
  for (const x of ['Apple iPhone 17 Pro 256GB Kosmicky oranžová - A', 'Redmi 17 Black (A)', 'iPhone 13 modrá, bazar - jakost AB']) assert.equal(pouzite(x), true, x);
  for (const x of ['DeLonghi ECAM 21.117 B', 'Zubní kartáček Oral B']) assert.equal(pouzite(x), false, x);
  assert.equal(bezOmylu([{ cena: 3000, pouzite: true }, ...n(9000, 9100, 9200)]).length, 4);
});
test('varianty: barva a velikost řemínku zvlášť', async () => {
  const { skupiny } = await import('../public/varianty.js');
  const v = ['bílý řemínek M/L', 'bílý řemínek S/M', 'černý řemínek S/M'].map((nazev, i) => ({ kod: 'k' + i, nazev, od: 100 + i })), g = skupiny(v, 'k1');
  assert.deepEqual(g.map(x => [x.nazev, x.volby.map(o => o.text)]), [['Barva', ['bílý řemínek', 'černý řemínek']], ['Velikost', ['M/L', 'S/M']]]);
  assert.deepEqual([g[0].volby.find(o => o.vybrana).text, g[0].volby[1].kod, g[1].volby[0].kod], ['bílý řemínek', 'k2', 'k0']);
});
test('oddělení: kategorie patří tam, kam mají', async () => {
  const { oddeleniPro } = await import('../public/oddeleni.js'), o = k => oddeleniPro(k)?.id ?? null;
  assert.deepEqual(['Tablety do myčky', 'Elektrické hoblíky', 'Micelární vody', 'Čerpadla', 'Nabíječky autobaterií', 'Nůžky na plech', 'Dámské ponožky'].map(o), ['domacnost', 'dilna', 'krasa', 'dilna', 'auto', 'dilna', 'moda']);
  assert.deepEqual(['Mobilní telefony', 'Chytré hodinky', 'Robotické sekačky', 'Robotické vysavače', 'Kávovary a espressa', 'Sportovní kamery', 'Chlapecké tenisky', 'Dětské vlhčené ubrousky', 'Kojenecká výživa', 'Cosi neznámého', null].map(o),
    ['telefony', 'hodinky', 'dilna', 'domacnost', 'kuchyne', 'foto', 'moda', 'deti', 'deti', null, null]);
});
test('texty ze zdroje: značky a entity se nedostanou do aplikace', async () => {
  const { rozeber } = await import('../server/katalog.js');
  const r = rozeber({ product: { displayName: 'Hrnec &amp; poklice', description: 'Průměr&nbsp;24&ndash;26 cm, <b>Ra &gt;80</b>', images: [], cheapestOffers: { offers: [{ id: 1, price: 10000, displayName: 'Hrnec &quot;0&quot;', shop: { id: 1, displayName: 'A' } }] } } }, 'hrnec');
  assert.deepEqual([r.nazev, r.popis, r.nabidky[0].nazev], ['Hrnec & poklice', 'Průměr 24–26 cm, Ra >80', 'Hrnec "0"']);
});
test('varianty: vlastní stránka i varianta téže stránky', async () => {
  const { rozeber, hledej } = await import('../server/katalog.js');
  const product = { displayName: 'TV 43"', images: [], variants: [
    { normalizedName: '43', displayName: '43"', shopCount: 3, minPrice: 500000, url: '/vyrobek/tv-43/' }, { normalizedName: '55', displayName: '55"', shopCount: 2, minPrice: 700000, image: 'https://d25-a.sdn.cz/b.png', url: '/vyrobek/tv-55/' },
    { normalizedName: 'bila', displayName: 'bílá', shopCount: 1, minPrice: 510000, url: '/vyrobek/tv-43/?varianta=bila' }, { normalizedName: 'bila', displayName: 'bílá', shopCount: 4, minPrice: 900000, url: '/vyrobek/tv-43/?varianta=bila' }, { normalizedName: 'x', displayName: 'x', shopCount: 0, url: '' }] };
  const r = rozeber({ product }, 'tv-43');
  assert.deepEqual(r.varianty.map(v => [v.kod, v.slug, v.od, v.obchodu, v.obrazek?.split('?')[0]]), [['43', undefined, 5000, 3, undefined], ['55', 'tv-55', 7000, 2, 'https://d25-a.sdn.cz/b.png'], ['bila', undefined, 5100, 1, undefined]]);
  await assert.doesNotReject(hledej('512 gb'));
});
test('odkaz přímo na výrobek v obchodě', jenDoma, async () => {
  const { najdiVyrobek, sablonaHledani, domenaZJmena, moznaDomena, dotaz, shoda, znaky } = await import('../server/obchody.js');
  const L = `http://localhost:${obchod.address().port}`;
  assert.equal(await najdiVyrobek(L, { nazev: 'Pračka Bosch WAN 28 bílá + ZDARMA prášek', cena: 5100 }), L + '/pracka-bosch-wan-28-bila/');
  assert.equal(await najdiVyrobek(L, { nazev: 'Pračka Bosch WAN 28 bílá', cena: 9000 }), null, 'jiná cena = jiný výrobek');
  assert.equal(await najdiVyrobek(L, { nazev: 'Pračka Bosch WAN 30 bílá', cena: 5000 }), null);
  assert.equal(sablonaHledani('<form action="/hledat"><input type="hidden" name="k" value="1"><input type="search" name="string"></form>', 'https://a.cz'), 'https://a.cz/hledat?k=1&string=%DOTAZ%');
  assert.equal(sablonaHledani('{"target":"https:\\/\\/www.a.cz\\/s?q={search_term_string}"}', 'https://a.cz'), 'https://www.a.cz/s?q=%DOTAZ%');
  assert.equal(sablonaHledani('{"target":"https://zly.cz/s?q={x}"}', 'https://a.cz'), null);
  assert.equal(sablonaHledani('<script src="https://cdn.myshoptet.com/a.js">', 'https://a.cz'), 'https://a.cz/vyhledavani/?string=%DOTAZ%');
  assert.equal(sablonaHledani('<form action="/Search.aspx"><input type="text" name="exps"></form>', 'https://a.cz'), 'https://a.cz/Search.aspx?exps=%DOTAZ%');
  assert.equal(sablonaHledani('<form method="post"><input name="q"></form><a href="/vyhledavani/?query=vitam%C3%ADn&amp;strana=2">vitamín</a>', 'https://a.cz/'), 'https://a.cz/vyhledavani/?query=%DOTAZ%');
  assert.equal(sablonaHledani('<a href="https://zly.cz/search?q=x">x</a>', 'https://a.cz'), null);
  assert.equal(sablonaHledani('url: "index.php?route=product/live"', 'https://a.cz'), 'https://a.cz/index.php?route=product/search&search=%DOTAZ%');
  assert.equal(shoda(znaky('Niceboy Titan 4 Barva: Černá'), 'https://a.cz/niceboy-airsport-4-cerna-sluchatka/'), 0);
  assert.equal(shoda(znaky('Xiaomi Watch 6 šedé'), 'https://a.cz/bazar/xiaomi-watch-6-sede/'), 0);
  assert.equal(domenaZJmena('PLANEO'), 'planeo.cz');
  assert.equal(dotaz('Apple iPhone 16 128GB Černá (E-SIM) - Stav telefonu: A + ZDARMA obal'), 'Apple iPhone 16 128GB Černá');
  assert.equal(domenaZJmena('MAXmobil MAX-shop.cz'), 'max-shop.cz'); assert.equal(domenaZJmena('PENTA CZ s.r.o.'), 'penta.cz'); assert.equal(domenaZJmena('OnlineShop s.r.o.'), null);
  assert.deepEqual(moznaDomena('ABS MOBIL s.r.o.'), ['absmobil.cz', 'abs-mobil.cz']); assert.deepEqual(moznaDomena('QuikSet – prodej a servis'), ['quikset.cz']);
  const r = await A('GET', 'koupit?slug=bosch-wan-28&n=neexistuje');
  assert.equal(r.s, 302);
});
test('tlačítko do obchodu: výrobek ve výsledcích hledání, jinak první výsledek vyhledávače, nikdy úvodní stránka', async () => {
  const { vysledkyHledani, znaky, nahradni, dotaz, prvniVysledek } = await import('../server/obchody.js');
  const html = '<a href="/">Domů</a><a href="/kosik">Bosch WAN 28 košík</a><a href="/p/1?a=1&amp;b=2" title="Pračka Bosch WAN 28 černá"><img></a><a href="/p/2"><b>Pračka Bosch</b> <i>WAN 29</i> bílá</a><a href="https://jinde.cz/p/1">Pračka Bosch WAN 28 černá</a>';
  const v = vysledkyHledani(html, 'https://obchod.cz/hledani?q=x', znaky('Pračka Bosch WAN 28 černá')).sort((a, b) => b[0] - a[0]);
  assert.equal(v[0][1], 'https://obchod.cz/p/1?a=1&b=2');
  assert.ok(v.every(x => new URL(x[1]).hostname === 'obchod.cz' && !/kosik|p\/2/.test(x[1])));
  assert.equal(prvniVysledek('https://www.obchod.cz', 'Pračka Bosch WAN 28 + dárek zdarma'), 'https://duckduckgo.com/?q=%5Csite%3Aobchod.cz%20Pra%C4%8Dka%20Bosch%20WAN%2028');
  assert.equal(dotaz('Apple iPhone 17 256 GB (MG6A4CZ/A), černý'), 'Apple iPhone 17 256 GB');
  const n = { nazev: 'Pračka Bosch WAN 28' };
  assert.deepEqual(nahradni({ web: 'https://a.cz', hledani: 'https://a.cz/h?q=%DOTAZ%' }, n), { url: prvniVysledek('https://a.cz', n.nazev), druh: 'prvni' });
  assert.deepEqual(nahradni({ web: 'https://allegro.cz', hledani: 'https://allegro.cz/h?q=%DOTAZ%' }, n), { url: 'https://allegro.cz/h?q=Pra%C4%8Dka%20Bosch%20WAN%2028', druh: 'hledani' });
  assert.equal(nahradni({ web: 'https://a.cz' }, n).druh, 'prvni');
});
test('karta drží cenu výchozí varianty a přesně načtené údaje', async () => {
  const { podleAdresy: z, zmen, najdi } = await import('../server/zbozi.js');
  const { vyrobek, navic } = await import('../server/katalog.js'), puvodni = nej;
  nej = 5000; await vyrobek('zkouska-karty');
  assert.equal(z('zkouska-karty').od, 5000);
  nej = 4200; assert.equal((await vyrobek('zkouska-karty', 'velka')).od, 4200);
  assert.equal(z('zkouska-karty').od, 5000, 'cena varianty nesmí přepsat kartu');
  nej = 5000; await vyrobek('lg-abc', null, 0); zmen(najdi('lg-abc'), { kat: 'Sušičky' });
  await navic('zkouska-karty');
  assert.equal(z('lg-abc').od, 5000, 'seznam podobných nesmí přepsat přečtenou cenu'); assert.equal(z('lg-abc').kat, 'Sušičky');
  nej = puvodni;
});
test('ceny karet najednou: co víme hned, na zbytek stránka nečeká, a jeden špatný výrobek ostatní nezdrží', async () => {
  const { zapomenVse } = await import('../server/katalog.js'); zapomenVse?.();
  const c = async karty => (await A('POST', 'ceny', { karty })).d.ceny, zac = Date.now();
  const [zna, pomaly, neni] = await c([{ slug: 'bosch-wan-28' }, { slug: 'pomaly-na-karte' }, { slug: 'neni-na-karte' }]);
  assert.ok(Date.now() - zac < 2600); assert.equal(zna.od, nej); assert.ok(pomaly.od === nej || pomaly.ceka); assert.deepEqual(neni, { nejde: true });
  await new Promise(ok => setTimeout(ok, 1000)); assert.equal((await c([{ slug: 'pomaly-na-karte' }]))[0].od, nej);
  assert.equal((await A('POST', 'ceny', { karty: [{ slug: '../x' }] })).s, 404); assert.deepEqual(await c('nesmysl'), []);
  assert.equal((await c(Array.from({ length: 40 }, () => ({ slug: 'bosch-wan-28' })))).length, 24);
});
test('registrace: z jedné adresy jich za hodinu projde víc než deset', async () => {
  const l = await Promise.all(Array.from({ length: 15 }, (_, i) => klient()('POST', 'registrace', { email: `hromada${i}@example.cz`, heslo: 'dlouheheslo' })));
  assert.deepEqual([...new Set(l.map(r => r.s))], [200]);
  for (let i = 0; i < 15; i++) db.prepare('DELETE FROM uzivatele WHERE email=?').run(`hromada${i}@example.cz`);
});
test('recenze: výběr podle hvězdiček, záporů a varianty, bez jmen autorů', async () => {
  const R = async v => (await A('POST', 'recenze', { slug: 's-recenzemi', ...v })).d, vse = await R();
  assert.deepEqual([vse.vse, vse.recenze.length, vse.napsanych, vse.celkem, vse.hodnoceni, vse.hvezdy], [12, 10, 12, 20, 80, [3, 0, 0, 0, 7]], 'recenze bez textu a fotek se nepočítá');
  assert.deepEqual([vse.recenze[0].id, vse.recenze[0].text, vse.recenze[0].zapory, vse.recenze[0].overena], [1, 'Hrůza & zklamání', 'Hluk', false]);
  assert.match(vse.recenze[0].fotky[0], /^https:\/\/d25-a\.sdn\.cz\/.*1200/);
  assert.doesNotMatch(JSON.stringify(vse), /Tajný/);
  assert.deepEqual((await R({ od: 10 })).recenze.map(x => x.id), [101, 100]);
  const jedna = await R({ hvezdy: 1 });
  assert.deepEqual([jedna.vse, jedna.pocty.hvezdy, jedna.pocty.klady, jedna.varianty], [1, [1, 0, 0, 0, 11], 0, [{ nazev: 'bílá', pocet: 1 }]]);
  assert.equal((await R({ zapory: true })).vse, 1); assert.equal((await R({ fotky: true, hvezdy: 5 })).vse, 0); assert.equal((await R({ varianta: 'černá', klady: true })).vse, 11);
  assert.equal((await R({ razeni: 'nejhorsi' })).recenze[0].hv, 1); assert.equal((await R({ razeni: 'constructor' })).vse, 12);
  assert.equal(dotazuRecenzi, 1, 'výběr se Zboží.cz znovu neptá');
  assert.equal((await A('POST', 'recenze', { slug: '../x' })).s, 404); assert.equal((await A('POST', 'recenze', { slug: 'neni' })).s, 404);
  assert.equal((await klient()('POST', 'recenze', { slug: 's-recenzemi' })).s, 401);
});
test('recenze: výrobek jen s hvězdičkami není chyba', async () => {
  const r = await A('POST', 'recenze', { slug: 'jen-hvezdy' });
  assert.deepEqual([r.s, r.d.napsanych, r.d.recenze, r.d.hvezdy, r.d.hodnoceni], [200, 0, [], [0, 0, 0, 0, 1], 100]);
});
test('vývoj ceny: nečeká na podobné zboží, přežije výpadek i restart a neplete si varianty', async () => {
  const { vyvojCeny } = await import('../server/katalog.js');
  const r = await A('POST', 'historie', { slug: 'bosch-wan-28' }); assert.equal(r.s, 200); assert.ok(r.d.historie.body.length > 1);
  assert.equal(r.d.podobne, undefined);
  assert.ok(JSON.parse(db.prepare('SELECT data FROM trendy WHERE id=7').get().data).length > 1, 'historie je na disku');
  db.prepare('UPDATE trendy SET cas=? WHERE id=7').run(Date.now() - 864e5 * 2); vypadek = 1;
  try { assert.deepEqual((await vyvojCeny('bosch-wan-28')).body, r.d.historie.body); } finally { vypadek = 0; }
  assert.equal((await A('POST', 'historie', { slug: '../x' })).s, 404); assert.equal((await klient()('POST', 'historie', { slug: 'bosch-wan-28' })).s, 401);
});
test('vývoj ceny: zboží bez variant má graf dřív než nabídky, zboží s variantami počká na tu správnou', async () => {
  const { vyvojCeny } = await import('../server/katalog.js'), { pridej } = await import('../server/zbozi.js');
  for (const [slug, cislo] of [['pomaly-jeden', 7], ['pomaly-varianty', -999], ['pomaly-omyl', 999]]) pridej({ slug, nazev: slug, cislo, cas: 1 });
  nabidkyPomaleho = 0; assert.ok((await vyvojCeny('pomaly-jeden')).body.length > 1); assert.equal(nabidkyPomaleho, 0, 'na nabídky se nečeká');
  nabidkyPomaleho = 0; assert.ok((await vyvojCeny('pomaly-varianty')).body.length > 1); assert.equal(nabidkyPomaleho, 1, 'číslo ze seznamu může patřit jiné variantě');
  nabidkyPomaleho = 0; assert.ok((await vyvojCeny('pomaly-omyl')).body.length > 1, 'když číslo nesedí, graf dodá výrobek sám');
});
test('obnova kategorie přes vyřazený výrobek projde všechny stránky, kvůli kartě jen první', async () => {
  const { obnovKategorii } = await import('../server/katalog.js'), { PREDNOST } = await import('../server/stahni.js'), sklad = await import('../server/zbozi.js');
  db.prepare("INSERT INTO kategorie(nazev,vzory) VALUES('Celky','[-99,8]')").run();
  assert.equal(await obnovKategorii('Celky'), 319); assert.deepEqual(strankyKategorie.splice(0), ['limit=300', 'limit=300&offset=300']);
  assert.equal(sklad.vKategorii(sklad.cisloKategorie('Celky')).nove.length, 319);
  assert.equal(sklad.podleAdresy('celek-0').od, 10, 'opakovaná varianta cenu nepřepíše');
  assert.deepEqual(JSON.parse(db.prepare("SELECT vzory FROM kategorie WHERE nazev='Celky'").get().vzory), [-99, 5000, 5001, 5002]);
  assert.equal(await obnovKategorii('Celky', PREDNOST.karta), 300); assert.deepEqual(strankyKategorie.splice(0), ['limit=300']);
  for (const i of sklad.vKategorii(sklad.cisloKategorie('Celky')).nove) sklad.zmen(i, { obchodu: 0, od: null }); db.exec("DELETE FROM kategorie WHERE nazev='Celky'");
});
test('přejmenovaný výrobek a zrušená varianta se načtou, hlídka ale cizí cenu nevezme', async () => {
  const { vyrobek, cenaVyrobku } = await import('../server/katalog.js');
  const r = await vyrobek('stare-jmeno');
  assert.deepEqual([r.slug, r.od], ['nove-jmeno', nej]);
  assert.equal(db.prepare('SELECT na FROM presuny WHERE slug=?').get('stare-jmeno').na, 'nove-jmeno');
  assert.equal((await import('../server/zbozi.js')).podleAdresy('nove-jmeno').od, nej);
  const v = await A('POST', 'vyrobek', { slug: 's-variantou', varianta: 'zrusena' });
  assert.deepEqual([v.s, v.d.varianta, v.d.url], [200, 'modra', O + '/vyrobek/s-variantou/?varianta=modra']);
  await assert.rejects(cenaVyrobku('s-variantou', 'zrusena'), /neprodává/);
  assert.equal((await cenaVyrobku('s-variantou', 'modra')).cena, nej);
});
test('ceny přežijí restart, starší se ukážou hned a na pozadí se ověří', async () => {
  const { vyrobek, cenaKarty } = await import('../server/katalog.js'), puvodni = nej, cas = h => Date.now() - h * 36e5;
  nej = 5100; await vyrobek('trvanlivy');
  const z = db.prepare('SELECT klic,cas,od,data FROM nabidky WHERE klic LIKE ?').get('%|trvanlivy?');
  assert.equal(z.od, 5100);
  // Jako po restartu: záznam je jen na disku, a pět hodin starý
  const stary = zlib.gzipSync(JSON.stringify({ ...JSON.parse(zlib.gunzipSync(z.data)), slug: 'z-disku', cas: cas(5) })), uloz = db.prepare('INSERT OR REPLACE INTO nabidky(klic,cas,od,obchodu,data) VALUES(?,?,?,?,?)');
  uloz.run('1|z-disku?', cas(5), 5100, 2, stary); nej = 4900;
  const hned = await vyrobek('z-disku'); assert.deepEqual([hned.od, hned.stare], [5100, true]);
  const potom = await vyrobek('z-disku', null, 6e4); assert.deepEqual([potom.od, potom.stare], [4900, undefined]);
  // Karta s příliš starou cenou se nespokojí a počká na dnešní
  uloz.run('1|z-disku-karta?', cas(5), 5100, 2, stary);
  const k = await cenaKarty('z-disku-karta', null); assert.equal(k.od, 4900); assert.ok(k.cas > cas(.01)); assert.ok(k.presne && !('nabidky' in k));
  nej = puvodni;
});
test('sleva spočítaná ze staré ceny po zdražení zmizí', async () => {
  const { vyrobek } = await import('../server/katalog.js'), sklad = await import('../server/zbozi.js'), puvodni = nej;
  nej = 4000; await vyrobek('zdrazi'); const i = sklad.najdi('zdrazi'); sklad.zmen(i, { pokles: 30, minrok: 1 }); assert.ok(sklad.zlevnene().includes(i));
  nej = 5000; await vyrobek('zdrazi', null, 0);
  const { od, pokles, minrok } = sklad.zaznam(i); assert.deepEqual({ od, pokles, minrok }, { od: 5000, pokles: 0, minrok: 0 }); assert.ok(!sklad.zlevnene().includes(i));
  nej = puvodni;
});
test('zrušený výrobek zmizí ze seznamů', async () => {
  const { vyrobek } = await import('../server/katalog.js'), { pridej, podleAdresy } = await import('../server/zbozi.js');
  pridej({ slug: 'neni-uz', nazev: 'X', od: 100, obchodu: 5, cas: 1 });
  await assert.rejects(vyrobek('neni-uz'), /neexistuje/);
  assert.equal(podleAdresy('neni-uz').obchodu, 0);
});
test('hlídané zboží se při otevření aplikace ověří', async () => {
  const puvodni = nej; nej = 5000;
  const w = (await A('POST', 'hlidky', { typ: 'zbozi', slug: 'hlidany-obnov', prah: 5 })).d;
  db.prepare("UPDATE polozky SET zkontrolovano=? WHERE url LIKE '%hlidany-obnov%'").run(Date.now() - 36e5);
  db.prepare("UPDATE nabidky SET cas=1").run();
  const { vyrobek } = await import('../server/katalog.js'); nej = 4700; await vyrobek('hlidany-obnov', null, 0);
  const l = (await A('POST', 'hlidky/obnov')).d.find(x => x.id === w.id);
  assert.equal(l.historie.at(-1)[1], 4700); assert.ok(l.zkontrolovano > Date.now() - 1e4);
  assert.equal((await A('DELETE', 'hlidky/' + w.id)).s, 200); nej = puvodni;
});
test('kategorie: jeden dotaz obnoví ceny celého seznamu a přidá nové zboží', async () => {
  const { obnovKategorii, vyrobek, hledej } = await import('../server/katalog.js'), { podleAdresy: z, pridej } = await import('../server/zbozi.js'), puvodni = nej;
  db.prepare("INSERT INTO kategorie(nazev,vzory) VALUES('Sušičky','[404,8]')").run();
  nej = 5000; await vyrobek('presny', null, 0); for (const [slug, nazev] of [['zlevnil', 'Zlevnil'], ['zdrazil', 'Zdražil']]) pridej({ slug, nazev, od: 900, obchodu: 3, cas: 1, precteno: 1, pokles: 20 });
  assert.equal(await obnovKategorii('Sušičky'), 4);
  const n = z('susicka-bosch-nova'); assert.deepEqual([n.od, n.obchodu, n.kat, n.znacka, n.hod], [8000, 12, 'Sušičky', 'Bosch', 95]);
  assert.equal(z('presny').od, 5000, 'přesně přečtenou cenu seznam nepřepíše');
  assert.deepEqual([z('zlevnil').od, z('zlevnil').pokles, z('zdrazil').od, z('zdrazil').pokles], [800, 20, 1000, 0]);
  assert.deepEqual(JSON.parse(db.prepare("SELECT vzory FROM kategorie WHERE nazev='Sušičky'").get().vzory), [21, 22, 23]);
  const h = (await hledej('sušička nova')).vysledky.find(x => x.slug === 'susicka-bosch-nova'); assert.deepEqual([h.od, h.presne], [8000, false]);
  nej = puvodni;
});
test('když Zboží.cz řekne dost, karty počkají a výrobek dostane srozumitelnou hlášku', async () => {
  const { cenaKarty } = await import('../server/katalog.js'), { stahniJson, PREDNOST } = await import('../server/stahni.js');
  odmita = 429; dotazuOdmitnuto = 0;
  try {
    assert.ok((await cenaKarty('pauza-1')).pauza > 0);
    assert.ok((await cenaKarty('pauza-2')).pauza > 0); // na druhý dotaz se už Zboží.cz neptáme
    await assert.rejects(stahniJson(`${O}/api/v3/product/pauza-3/`, undefined, { p: PREDNOST.clovek }), e => e.kod === 503 && /chvilku klidu/.test(e.message));
    assert.equal(dotazuOdmitnuto, 1);
  } finally { odmita = 0; }
  await new Promise(ok => setTimeout(ok, 320));
  assert.equal((await cenaKarty('pauza-1')).od, nej);
});
test('hledání: zkratka se rozepíše a neprodávané zboží nepřekáží', async () => {
  const { hledej } = await import('../server/katalog.js'), sklad = await import('../server/zbozi.js'), vloz = (slug, nazev, obchodu, kat = 'Hry') => sklad.pridej({ slug, nazev, od: 100, obchodu, kat, cas: 1 });
  vloz('grand-theft-auto-vi-ps5', 'Grand Theft Auto VI PS5', 5); vloz('grand-theft-auto-v-ps5', 'Grand Theft Auto V PS5', 9); vloz('stihl-gta-26', 'Stihl GTA 26', 9, 'Pily');
  assert.deepEqual((await hledej('gta')).vysledky.map(x => x.slug).slice(0, 3), ['grand-theft-auto-v-ps5', 'grand-theft-auto-vi-ps5', 'stihl-gta-26']);
  assert.equal((await hledej('GTA 6')).vysledky[0].slug, 'grand-theft-auto-vi-ps5');
  for (let i = 0; i < 14; i++) vloz('lampa-model-' + i, 'Lampa ' + i, i < 13 ? 3 : 0, 'Lampy');
  assert.equal((await hledej('lampa')).vse, 13);
  for (const s of ['grand-theft-auto-vi-ps5', 'grand-theft-auto-v-ps5', 'stihl-gta-26', ...Array.from({ length: 14 }, (_, i) => 'lampa-model-' + i)]) sklad.zmen(sklad.najdi(s), { obchodu: 0, od: null });
});
test('fronta: otevřený výrobek předběhne ceny karet', async () => {
  const { stahniJson, PREDNOST } = await import('../server/stahni.js'), poradi = [], c = (n, p) => stahniJson(`${O}/api/v3/product/f${n}/`, undefined, { p }).then(() => poradi.push(n));
  const karty = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => c(n, PREDNOST.karta)); const v = c('X', PREDNOST.clovek);
  await Promise.all([...karty, v]); assert.ok(poradi.indexOf('X') < 9, poradi.join());
});
test('soubory webu: komprese, nezměněné znovu neposíláme', jenDoma, async () => {
  const r = await fetch(Z + '/app.js', { headers: { 'accept-encoding': 'br' } });
  assert.equal(r.headers.get('content-encoding'), 'br'); assert.ok(Number(r.headers.get('content-length')) < fs.statSync('public/app.js').size / 2);
  assert.equal(await r.text(), fs.readFileSync('public/app.js', 'utf8'));
  assert.equal((await fetch(Z + '/app.js', { headers: { 'accept-encoding': 'br', 'if-none-match': r.headers.get('etag') } })).status, 304);
  assert.equal((await fetch(Z + '/neni%00.js')).status, 404);
  const k = await fetch(Z + '/api/koupit?slug=bosch-wan-28', { redirect: 'manual' });
  assert.deepEqual([k.status, k.headers.get('location')], [302, '/'], 'bez přihlášení vede Koupit na přihlášení');
});
test('nová verze se ukáže hned: soubory nesou značku verze, i když si je prohlížeč nebo Cloudflare schová', jenDoma, async () => {
  const h = await (await fetch(Z + '/')).text(), odkazy = [...h.matchAll(/(?:href|src)="([^"]+\.(?:js|css)[^"]*)"/g)].map(x => x[1]), v = /style\.css\?v=(\d+-[0-9a-f]{8})"/.exec(h)?.[1];
  const cislo = /'hc-(\d+)'/.exec(fs.readFileSync('public/sw.js', 'utf8'))[1];
  assert.ok(v?.startsWith(cislo + '-')); assert.ok(h.includes(`data-verze="${cislo}"`)); assert.ok(odkazy.length > 9 && odkazy.every(o => o.endsWith('?v=' + v)), odkazy.join());
  // Od stránky se dá dojít ke všem modulům a žádný odkaz nevede na adresu bez značky
  const videno = new Set(), jdi = async o => { if (videno.has(o)) return; videno.add(o); const r = await fetch(`${Z}/${o}`), d = await r.text(); assert.equal(r.status, 200, o); assert.match(r.headers.get('cache-control'), /immutable/, o); assert.ok(o.startsWith('demo.js') || !/'\.\/[a-z]+\.js'/.test(d), o); for (const m of d.matchAll(/'\.\/([a-z]+\.js\?v=[^']+)'/g)) await jdi(m[1]); };
  for (const o of odkazy) await jdi(o); assert.ok(videno.has('en.js?v=' + v));
  for (const x of ['/', '/app.js', '/app.js?v=1-00000000', '/sw.js?v=' + v]) assert.equal((await fetch(Z + x)).headers.get('cache-control'), 'no-cache', x);
  assert.equal((await fetch(Z + '/api/ja')).headers.get('x-web'), v);
});
test('odpovědi aplikace: větší se balí, malé ne, a přihlášenému stránka předem řekne, co bude chtít', jenDoma, async () => {
  const r = await fetch(Z + '/api/registrace', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'baleni@example.cz', heslo: 'dlouheheslo' }) }); assert.equal(r.status, 200); const cookie = r.headers.get('set-cookie').split(';')[0];
  const cti = (c, kod, dalsi = {}) => fetch(Z + c, { headers: { 'accept-encoding': kod, ...dalsi } });
  const v = await cti('/api/vitrina', 'br', { cookie }), z = await cti('/api/vitrina', 'gzip', { cookie }), n = await cti('/api/vitrina', 'identity', { cookie });
  assert.deepEqual([v, z, n].map(r => r.headers.get('content-encoding')), ['br', 'gzip', null]); assert.equal(v.headers.get('cache-control'), 'no-store');
  const [a, b, c] = await Promise.all([v, z, n].map(r => r.json())); assert.deepEqual(a.oddeleni, c.oddeleni); assert.deepEqual(b.oddeleni, c.oddeleni);
  assert.equal((await cti('/api/ja', 'br', { cookie })).headers.get('content-encoding'), null);
  const host = await cti('/', 'br'), muj = await cti('/', 'br', { cookie }), h = await host.text(), m = await muj.text();
  assert.ok(!h.includes('/api/') && ['ja', 'hlidky', 'vitrina'].every(x => m.includes(`href="/api/${x}" as="fetch"`))); assert.notEqual(host.headers.get('etag'), muj.headers.get('etag'));
  assert.equal((await cti('/', 'br', { cookie, 'if-none-match': muj.headers.get('etag') })).status, 304); assert.equal((await cti('/', 'br', { 'if-none-match': muj.headers.get('etag') })).status, 200);
  const o = await cti('/oddeleni/auto.avif', 'br'); assert.deepEqual([o.headers.get('content-type'), o.headers.get('cache-control')], ['image/avif', 'public, max-age=2592000']);
});
test('uložená kopie stránky: všechny soubory, které si schovává, existují a nesou značku verze', jenDoma, async () => {
  const sw = fs.readFileSync('public/sw.js', 'utf8'), seznam = j => [...new RegExp(j + ' = \\[([^\\]]+)\\]').exec(sw)[1].matchAll(/'([^']+)'/g)].map(x => x[1]), v = (await fetch(Z + '/api/ja')).headers.get('x-web');
  assert.ok(seznam('TEXTY').length > 9); for (const u of seznam('TEXTY')) { const r = await fetch(`${Z}${u}?v=${v}`); assert.deepEqual([r.status, r.headers.get('x-web')], [200, v], u); }
  for (const u of seznam('STALE')) assert.equal((await fetch(Z + u)).status, 200, u);
  // Soubor z jiné verze se pozná, aby se neuložil pod cizí značkou
  assert.notEqual((await fetch(`${Z}/app.js?v=1-00000000`)).headers.get('x-web'), '1-00000000');
});
test('práce na pozadí se nezacyklí, když se cena výrobku po restartu nestihla zapsat na kartu', async () => {
  const { ucSeChvili, vitrina, vyrobek } = await import('../server/katalog.js'), { najdi, zmen, zaznam } = await import('../server/zbozi.js');
  const slug = vitrina().oblibene[0].slug, i = najdi(slug), r = await vyrobek(slug, null, 0); zmen(i, { cas: Date.now() - 9 * 864e5 });
  const hotovo = await Promise.race([ucSeChvili(300).then(() => true), new Promise(ok => setTimeout(ok, 20000, false))]);
  assert.ok(hotovo); assert.equal(zaznam(i).cas, r.cas); assert.equal(zaznam(i).od, r.od);
  odmita = 429; try { await ucSeChvili(5); await ucSeChvili(5); } finally { odmita = 0; await new Promise(ok => setTimeout(ok, 700)); }
});
test('únik ze složky, zrušení účtu a úklid', async () => {
  assert.equal((await fetch(Z + '/..%2f..%2fpackage.json')).status, 404);
  assert.equal((await A('DELETE', 'ja', { heslo: 'x' })).s, 403);
  assert.equal((await A('DELETE', 'ja', { heslo: 'dlouheheslo' })).s, 200);
  assert.equal((await A('GET', 'ja')).s, 401);
  assert.equal(db.prepare('SELECT count(*) n FROM polozky').get().n, 1);
});
