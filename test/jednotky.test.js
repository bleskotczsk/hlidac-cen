import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyza, maUpozornit, DEN } from '../public/cena.js';
import { cislo, vytahni, najdiKotvu } from '../server/extract.js';
import { vyfiltruj, uprav, kolik, doAdresy, zAdresy, zDotazu } from '../public/filtr.js';
import { jeVnitrni, robotsZakazuje, overUrl } from '../server/stahni.js';

const N = 1e12, h = (...p) => p.map(([d, c]) => [N - d * DEN, c]);
const druh = (...p) => analyza(h(...p), { now: N }).druh;

test('vývoj ceny: omyly vynecháme, cenu platnou i dnes ne', async () => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-t-')); process.env.DATA_DIR ??= DATA;
  const { zTrendu } = await import('../server/katalog.js'), den = i => 1.7e9 + i * 86400;
  const body = [900, 900, 200, 200, 200].map((c, i) => ({ date: den(i), minPriceHa: c * 100, medianPriceHa: 90000 }));
  assert.deepEqual(zTrendu({ pricePoints: body }).body.map(x => x[1]), [900, 900]);
  assert.deepEqual(zTrendu({ pricePoints: body }, 200).body.map(x => x[1]), [900, 900, 200, 200, 200]);
});
test('hledání: doplňky až za výrobky', async () => {
  const { jeDoplnek } = await import('../public/varianty.js');
  assert.ok(jeDoplnek('obaly na gril', ['gril'])); assert.ok(jeDoplnek(' tablety do mycky ', ['myck']));
  assert.ok(!jeDoplnek('zahradni grily', ['gril'])); assert.ok(!jeDoplnek('obaly na gril', ['obal', 'gril'])); assert.ok(!jeDoplnek('mycky', ['myck']));
});
test('skutečná sleva proti 30dennímu minimu', () => {
  const a = analyza(h([60, 1000], [0, 800]), { now: N });
  assert.equal(a.druh, 'skutecna'); assert.equal(a.pokles, 20);
});
test('zdražit a zlevnit zpět není sleva', () => {
  assert.equal(druh([60, 1000], [15, 1400], [0, 1000]), 'navrat');
  assert.equal(maUpozornit(h([60, 1000], [15, 1400], [0, 1000]), {}, N), null);
});
test('stará nízká cena mimo 30 dní nevadí', () => assert.equal(druh([90, 700], [50, 1000], [0, 850]), 'skutecna'));
test('postupné zlevňování se sčítá a upozorní jednou', () => {
  assert.equal(druh([60, 100], [6, 97], [3, 95], [0, 93]), 'skutecna');
  const w = { prah: 5, posledniCena: 90, posledniCas: N - 2 * DEN };
  assert.equal(maUpozornit(h([60, 100], [2, 90], [0, 89]), w, N), null);
  assert.equal(maUpozornit(h([60, 100], [2, 90], [0, 80]), w, N), 'pokles');
});
test('ostatní verdikty', () => {
  assert.equal(druh([2, 100]), 'sbirame'); assert.equal(druh([20, 100]), 'stabilni');
  assert.equal(druh([60, 100], [0, 120]), 'zdrazeno'); assert.equal(druh([60, 100], [0, 98]), 'mala');
  assert.equal(druh([90, 100], [40, 50]), 'stabilni');
});
test('cílová cena se hlásí při překročení, i když jde o návrat', () => {
  const p = h([60, 1000], [15, 1400], [0, 1000]);
  assert.equal(maUpozornit(p, { prah: 0, cil: 1100 }, N), 'cil');
  assert.equal(maUpozornit(h([9, 1000], [0, 990]), { prah: 0, cil: 1100 }, N), null);
});
test('nafouknutá sleva', () => {
  assert.equal(analyza(h([40, 700]), { now: N, puvodni: 1000 }).nafouknuta, true);
  assert.equal(analyza(h([40, 1000], [0, 700]), { now: N, puvodni: 1000 }).nafouknuta, false);
});
test('česká čísla', () => {
  for (const [s, n] of [['12 990 Kč', 12990], ['12.990,-', 12990], ['1\u00a0299,50 Kč', 1299.5], ['12.990', 12990], ['1,299.90', 1299.9], ['1.299,90', 1299.9], ['49,90', 49.9], ['1.234.567', 1234567], ['zdarma', null], ['0', null]]) assert.equal(cislo(s), n, s);
});
test('JSON-LD: @graph, varianty, měna, vyprodané', () => {
  const ld = o => vytahni(`<title>x</title><script type="application/ld+json">${JSON.stringify(o)}</script>`);
  assert.equal(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'Product', name: 'A', offers: { price: '1299.000', priceCurrency: 'CZK' } }] }).cena, 1299);
  assert.equal(ld({ '@type': 'Product', offers: { '@type': 'AggregateOffer', lowPrice: 500, highPrice: 900, priceCurrency: 'EUR' } }).mena, 'EUR');
  assert.equal(ld({ '@type': 'Product', offers: [{ price: 100, availability: 'https://schema.org/OutOfStock' }, { price: 200, availability: 'InStock' }] }).cena, 200);
  assert.equal(ld({ '@type': 'ItemList', itemListElement: [{ '@type': 'Product', offers: { price: 5 } }] }), null);
});
test('meta a mikrodata', () => {
  assert.equal(vytahni('<meta property="product:price:amount" content="2490.00">').cena, 2490);
  assert.equal(vytahni('<span itemprop="price" content="349">349 Kč</span>').cena, 349);
  assert.equal(vytahni('<b itemprop="price">1 349 Kč</b>').cena, 1349);
  assert.equal(vytahni('<p>nic 100 Kč</p>'), null);
});
test('cena s kódem a 30denní minimum podle obchodu', () => {
  const s = '<meta property="product:price:amount" content="19912"><p>Nejnižší cena za posledních 30 dní: 19 990 Kč</p><b>Cena s kódem</b> 19 912 Kč';
  const r = vytahni(s); assert.equal(r.kod, true); assert.equal(r.min30, 19990);
  assert.equal(vytahni(s.replace('content="19912"', 'content="24890"')).kod, false);
});
test('kotva najde cenu po změně částky', () => {
  const s = c => `<p>Tarif Start 299 Kč</p><p>Tarif Neomezený <b>${c}</b>&nbsp;Kč měsíčně</p>`;
  const k = najdiKotvu(s('749'), 749);
  assert.equal(vytahni(s('699'), k).cena, 699);
  assert.equal(vytahni('<p>Jiná stránka 10 Kč</p>', k), null);
  assert.equal(najdiKotvu(s('749'), 5), null);
});
test('vnitřní adresy jsou zakázané', () => {
  for (const a of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.equal(jeVnitrni(a), true, a);
  assert.equal(jeVnitrni('77.75.79.222'), false); assert.equal(jeVnitrni('2a02:598::1'), false);
  for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'file:///etc/passwd', 'http://a.cz:22/']) assert.throws(() => overUrl(u), u);
  assert.equal(overUrl('https://a.cz/x?utm_source=q&id=1#k').href, 'https://a.cz/x?id=1');
});
test('robots.txt', () => {
  const r = 'User-agent: *\nDisallow: /kosik\nDisallow: /*?sort=\nAllow: /kosik/info\n\nUser-agent: Zly\nDisallow: /';
  assert.equal(robotsZakazuje(r, '/kosik/1'), true); assert.equal(robotsZakazuje(r, '/kosik/info'), false);
  assert.equal(robotsZakazuje(r, '/p?sort=a'), true); assert.equal(robotsZakazuje(r, '/p'), false);
});
test('rozpoznání použitého zboží', async () => {
  process.env.DATA_DIR ??= (await import('node:fs')).mkdtempSync('/tmp/hcj-');
  const { pouzite, rozeber } = await import('../server/katalog.js');
  for (const n of ['iPhone 16 - Stav A', 'Použitý iPhone', 'iPhone repasovaný', 'Rozbaleno: TV']) assert.equal(pouzite(n), true, n);
  for (const n of ['iPhone 17 Černý Nepoužitý', 'Pračka Bosch', 'Stavebnice ABC', 'AirPods - speciální nabídka']) assert.equal(pouzite(n), false, n);
  assert.throws(() => rozeber('<html></html>', 'x'));
});

test('varianty: paměť, barva, velikost', async () => {
  const { skupiny, pameti, podleDotazu, rozeberVariantu, nazevVarianty } = await import('../public/varianty.js');
  const v = [['128 GB modrý', 14841], ['256 GB růžový', 14490], ['128 GB černý', 14900], ['512 GB černý', 15740], ['256 GB modrý', 20858]].map(([nazev, od]) => ({ kod: nazev.toLowerCase().replaceAll(' ', '-'), nazev, od }));
  const [p, b] = skupiny(v, '128-gb-modrý');
  assert.deepEqual([p.nazev, p.volby.map(x => x.text)], ['Paměť', ['128 GB', '256 GB', '512 GB']]);
  assert.equal(p.volby[1].kod, '256-gb-modrý', 'změna paměti drží barvu');
  assert.equal(p.volby[1].od, 14490); assert.equal(p.volby[2].kod, '512-gb-černý');
  assert.deepEqual([b.nazev, b.volby.map(x => x.text)], ['Barva', ['modrý', 'černý']]);
  assert.deepEqual(rozeberVariantu('12 GB/1 TB Titanium Gray'), { gb: 1024, pamet: '1 TB', ram: '12', zbytek: 'Titanium Gray' });
  assert.deepEqual(rozeberVariantu('12/256 GB Navy').zbytek, 'Navy');
  assert.deepEqual(skupiny([{ kod: 'a', nazev: '8/256 GB Black' }, { kod: 'b', nazev: '12/256 GB Black' }], 'a')[0].volby.map(x => x.text), ['8 GB + 256 GB', '12 GB + 256 GB']);
  assert.deepEqual(skupiny([{ kod: '44', nazev: '44' }, { kod: '38-5', nazev: '38,5' }], '44').map(g => [g.nazev, g.volby.map(x => x.text)]), [['Velikost', ['38,5', '44']]]);
  const ip = skupiny(['128 GB Wi-Fi modrý (MD4A4HC/A)', '128 GB Wi-Fi růžový', '256 GB Wi-Fi modrý', '128 GB Wi-Fi + Cellular modrý'].map((nazev, i) => ({ kod: 'k' + i, nazev })), 'k0');
  assert.deepEqual(ip.map(g => [g.nazev, g.volby.map(x => x.text + ':' + x.kod)]), [['Paměť', ['128 GB:k0', '256 GB:k2']], ['Připojení', ['Wi-Fi:k0', 'Wi-Fi + Cellular:k3']], ['Barva', ['modrý:k0', 'růžový:k1']]]);
  assert.equal(skupiny([{ kod: 'a', nazev: 'jedna' }], 'a').length, 0);
  assert.deepEqual(pameti(v), ['128 GB', '256 GB', '512 GB']);
  assert.equal(podleDotazu('iphone 15 256gb', v).kod, '256-gb-růžový'); assert.equal(podleDotazu('iphone 15 256 GB modrá', v).kod, '256-gb-modrý');
  assert.equal(podleDotazu('iphone 15', v), null);
  assert.equal(nazevVarianty('Apple iPhone 15 Plus, 128 GB zelený', '128 GB zelený'), 'Apple iPhone 15 Plus, 128 GB zelený');
  assert.equal(nazevVarianty('Kingston NV3 SSD 500 GB NVMe (SNV3S/500G)', '1 TB'), 'Kingston NV3 SSD 1 TB NVMe');
  assert.equal(nazevVarianty('Samsung 43" LED (UE43U8072HUXXH)', '55"'), 'Samsung 55" LED');
  assert.equal(nazevVarianty('Apple iPhone 17', '512 GB černý'), 'Apple iPhone 17, 512 GB černý');
});

test('filtr počítá volby a drží si adresu', () => {
  const l = [{ kategorie: 'A', znacka: 'X', od: 100, obchodu: 12, hod: 95, hlasu: 40, pokles: 20 }, { kategorie: 'A', znacka: 'Y', od: 900, obchodu: 3, hod: 85, hlasu: 5 }, { kategorie: 'B', znacka: 'X', od: 5000, obchodu: 30, minrok: true }, { kategorie: 'B', znacka: null, od: null, obchodu: 0 }].map((x, i) => ({ ...x, i }));
  const f = (filtr, razeni) => vyfiltruj(l, filtr, razeni), i = (filtr, razeni) => f(filtr, razeni).l.map(x => x.i);
  assert.deepEqual([i({}), i({ znacky: ['X'] }), i({ do: 900 }), i({ od: 900, do: 100 }), i({ hodnoceni: 90 }), i({ sleva: true }), i({ minrok: true }), i({ obchodu: 10 }), i(null)], [[0, 1, 2, 3], [0, 2], [0, 1], [0, 1], [0], [0], [2], [0, 2], [0, 1, 2, 3]]);
  assert.deepEqual([i({}, 'nejlevnejsi'), i({}, 'nejdrazsi'), i({}, 'slevy')[0], i({}, 'hodnoceni')[0], i({}, 'obchody')], [[0, 1, 2, 3], [2, 1, 0, 3], 0, 0, [2, 0, 1, 3]]);
  // počty u voleb se počítají bez vlastní skupiny, ale s ostatními filtry; zvolená volba z nabídky nezmizí
  const m = f({ znacky: ['X'], kategorie: ['A'] }).moznosti;
  assert.deepEqual([m.kategorie, m.znacky, m.cena.min], [[{ nazev: 'A', pocet: 1 }, { nazev: 'B', pocet: 1 }], [{ nazev: 'X', pocet: 1 }, { nazev: 'Y', pocet: 1 }], 100]);
  assert.deepEqual(f({ znacky: ['Z'] }).moznosti.znacky.at(-1), { nazev: 'Z', pocet: 0 });
  assert.equal(f({}).moznosti.cena.sloupce.reduce((a, b) => a + b, 0), 3);
  const plny = uprav({ kategorie: ['Pračky & sušičky'], znacky: ['A', 'B'], od: 5, do: 10, hodnoceni: 90, obchodu: 3, sleva: true, minrok: true });
  assert.deepEqual(zAdresy(doAdresy(plny, 'slevy', 'obchody', 'x y')), { q: 'x y', razeni: 'slevy', filtr: plny }); assert.equal(kolik(plny), 8);
  assert.deepEqual([doAdresy(uprav({}), 'obchody', 'obchody'), uprav({ od: -5, hodnoceni: 12, znacky: 'x' })], ['', uprav({})]);
});
test('cena a sleva napsané do hledání', () => {
  const z = q => { const r = zDotazu(q); return [r.q, r.filtr]; };
  assert.deepEqual(z('notebook do 15 000'), ['notebook', { do: 15000 }]); assert.deepEqual(z('televize od 5000 do 10.000 Kč'), ['televize', { od: 5000, do: 10000 }]);
  assert.deepEqual(z('iphone pod 20 tis'), ['iphone', { do: 20000 }]); assert.deepEqual(z('vysavač ve slevě'), ['vysavač', { sleva: true }]); assert.deepEqual(z('lego do 500kč'), ['lego', { do: 500 }]);
  for (const q of ['monitor do 27"', 'kabel do 5 m', 'boty od 38', 'pneu 205/55 r16', 'sleva', 'do 500 Kč']) assert.deepEqual(z(q), [q, null], q);
});

test('nový server pozná zboží hned po spuštění, ale staré ceny neukazuje', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-zaklad-'));
  try {
    // Ze základu stačí každý čtyřicátý výrobek a pár kategorií celých
    const [hlava, telo] = zlib.brotliDecompressSync(fs.readFileSync(new URL('../server/zaklad.json.br', import.meta.url))).toString().split('"vyrobky":[\n'), radky = telo.slice(0, telo.lastIndexOf('\n]')).split(',\n').filter((x, i) => i % 40 === 0 || /pračka|kávovar/i.test(x));
    const napis = (nazev, cas) => { const f = path.join(data, nazev); fs.writeFileSync(f, zlib.brotliCompressSync(hlava.replace(/"cas":\d+/, `"cas":${cas}`) + '"vyrobky":[\n' + radky.join(',\n') + '\n]}\n' + ' '.repeat(cas % 7), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 3 } })); return JSON.stringify(f); };
    const stary = napis('z.json.br', Date.now() - 30 * 864e5), cerstvy = napis('z2.json.br', Date.now() - 36e5);
    const kod = `const k = await import(${JSON.stringify(new URL('../server/katalog.js', import.meta.url).href)});
      const n = await k.naplnZaklad(${stary}), h = await k.hledej('pračka bosch'), v = k.vitrina();
      const d = (await k.hledej('kávovar delonghi')).vysledky[0].kategorie;
      console.log(JSON.stringify({ n, d, podruhe: await k.naplnZaklad(${stary}), prvni: h.vysledky[0], oddeleni: v.oddeleni.length, vyber: v.oblibene, slevy: v.slevy.length, radit: (await k.vOddeleni('domacnost', { razeni: 'nejlevnejsi' })).vysledky.length, cerstve: (await k.naplnZaklad(${cerstvy}), (await k.hledej('pračka bosch')).vysledky[0]) }));`;
    const r = JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', kod], { env: { ...process.env, DATA_DIR: data }, encoding: 'utf8' }));
    assert.ok(r.n > 2000); assert.equal(r.podruhe, 0);
    assert.equal(r.prvni.kategorie, 'Pračky'); assert.match(r.d, /ávovar/);
    assert.deepEqual([r.oddeleni, r.slevy, r.radit], [18, 0, 24]);
    // obchodu: null znamená „zatím nevíme“, prohlížeč si o cenu řekne sám
    assert.ok(r.vyber.length === 36 && [r.prvni, ...r.vyber].every(x => x.od === null && x.obchodu === null));
    assert.ok(r.cerstve.od > 1000 && r.cerstve.obchodu >= 1); assert.deepEqual([r.cerstve.odhad, r.cerstve.presne], [true, false]);
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});

test('nový základ přidá zboží, ale přečtené ceny a výrobky navíc zůstanou i po výměně a restartu', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-radky-')), soubor = path.join(data, 'z.json'), url = f => JSON.stringify(new URL(f, import.meta.url).href);
  const pust = kod => JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `const k = await import(${url('../server/katalog.js')}), s = await import(${url('../server/zbozi.js')}), { db } = await import(${url('../server/db.js')}), Z = ${JSON.stringify(soubor)}; ${kod}`], { env: { ...process.env, DATA_DIR: data }, encoding: 'utf8' }));
  try {
    // 1 200 výrobků na vlastních řádcích, takže se čtou na tři kousky; „Šupiny“ podle názvu nikam nepatří
    const radek = i => JSON.stringify([i === 8 ? 0 : `vec-${i}`, i % 2 ? `Zubatka žlutá ${i}` : `Bosch pračka ${i}`, i % 2, 3, 'd48.sdn.cz/x.jpg', 100 + i, i % 2 ? 0 : 1, 5000 + i]);
    const zapis = (kolik, od = 0) => fs.writeFileSync(soubor, `{"cas":${Date.now()},\n"kategorie":["Pračky","Šupiny"],\n"oddeleni":[0,"dilna"],\n"vzory":[[1],[2]],\n"znacky":["Bosch"],\n"vyrobky":[\n${Array.from({ length: kolik }, (_, i) => radek(i + od)).join(',\n')}\n]}\n`);
    // Databáze z verze 27 měla celý katalog po řádcích; co server nikdy nečetl (cas 0), se nepřenáší
    zapis(1200);
    const r = pust(`db.exec("CREATE TABLE vyrobky(slug TEXT PRIMARY KEY, nazev TEXT NOT NULL, obrazek TEXT, od REAL, obchodu INTEGER NOT NULL DEFAULT 0, hledani TEXT NOT NULL, kategorie TEXT NOT NULL DEFAULT '', cas INTEGER NOT NULL, precteno INTEGER, kat TEXT, pokles REAL, minrok INTEGER, znacka TEXT, hod REAL, hlasu INTEGER, odhad REAL, cislo INTEGER) WITHOUT ROWID");
      const v = db.prepare('INSERT INTO vyrobky(slug,nazev,hledani,kat,od,obchodu,cas,precteno,pokles) VALUES(?,?,?,?,?,?,?,?,?)'); v.run('vec-7', 'Zubatka žlutá 7', '', 'Šupiny', 55.5, 9, 5, 5, 30); v.run('moje-vec', 'Moje věc', '', 'Jiná', 77, 4, 6, null, null); v.run('stary-odhad', 'Starý odhad', '', 'Jiná', null, 4, 0, null, null);
      const n = await k.naplnZaklad(Z), h = (await k.hledej('zubatka 1199')).vysledky[0], mimo = (await k.hledej('pračka 1198')).vysledky[0], tabulka = db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='vyrobky'").get().n;
      console.log(JSON.stringify({ n, tabulka, h, mimo, z: s.podleAdresy('vec-7'), moje: s.podleAdresy('moje-vec'), stary: s.podleAdresy('stary-odhad'), slevy: s.zlevnene().map(s.adresaMista), nulty: s.podleAdresy('bosch-pracka-8').cislo, kat: k.kategorie(), nas: ['supin', 'supinami', 'xyz'].map(d => k.kategoriePro(d).map(x => x.nazev + ' ' + x.oddeleni)), odd: [k.jineOddeleni('Šupiny'), k.jineOddeleni('Pračky')], filtr: (await k.vOddeleni('dilna', { filtr: { kategorie: ['Šupiny'] } })).celkem }));`);
    assert.deepEqual([r.n, r.tabulka, r.stary, r.nulty, r.slevy], [1201, 0, null, 5008, ['vec-7']]);
    assert.deepEqual([r.z.od, r.z.obchodu, r.z.odhad, r.z.precteno, r.z.pokles, r.z.kat], [55.5, 9, 107, 5, 30, 'Šupiny']); assert.deepEqual([r.moje.od, r.moje.nazev, r.moje.kat], [77, 'Moje věc', 'Jiná']);
    assert.deepEqual([r.h.slug, r.h.odd, r.h.odhad, r.mimo.slug, r.mimo.odd, r.mimo.obrazek], ['vec-1199', 'dilna', true, 'vec-1198', undefined, 'https://d48.sdn.cz/x.jpg?fl=res%2C350%2C350%2C1%7Cwebp%2C80']);
    assert.deepEqual(r.kat, { oddeleni: [{ id: 'domacnost', pocet: 600, kategorie: [['Pračky', 600]] }, { id: 'dilna', pocet: 600, kategorie: [['Šupiny', 600]] }] });
    assert.deepEqual(r.odd, ['dilna', null]); assert.deepEqual(r.nas, [['Šupiny dilna'], [], []]); assert.equal(r.filtr, 600);
    // Po restartu je všechno na místě a nový základ čísla míst posune: ceny musí zůstat u svých výrobků
    const p = pust(`const pred = [k.kolikZbozi(), s.podleAdresy('vec-7').od, (await k.hledej('moje věc')).vysledky[0]?.slug]; s.zmen(s.najdi('vec-9'), { od: 9, obchodu: 200, cas: 9 }); s.pridej({ slug: 'vec-1300', nazev: 'Zubatka nová', kat: 'Úplně nová', od: 13, obchodu: 1, cas: 13 }); s.ulozZmeny(); console.log(JSON.stringify({ pred, znovu: await k.naplnZaklad(Z) }));`);
    assert.deepEqual(p, { pred: [1201, 55.5, 'moje-vec'], znovu: 0 });
    zapis(1400, 5);
    const d = pust(`const n = await k.naplnZaklad(Z), x = a => { const z = s.podleAdresy(a); return z && [z.nazev, z.od, z.obchodu, z.cas]; }; console.log(JSON.stringify({ n, l: ['vec-7', 'vec-9', 'vec-1300', 'moje-vec', 'vec-3'].map(x), novych: db.prepare('SELECT count(*) n FROM nove').get().n, balik: db.prepare('SELECT count(DISTINCT id/10000000) n FROM balik').get().n, prvni: (await k.vOddeleni('dilna', { razeni: 'obchody' })).vysledky[0].slug }));`);
    assert.deepEqual(d, { n: 199, l: [['Zubatka žlutá 7', 55.5, 9, 5], ['Zubatka žlutá 9', 9, 200, 9], ['Bosch pračka 1300', 13, 1, 13], ['Moje věc', 77, 4, 6], null], novych: 1, balik: 1, prvni: 'vec-9' });
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});

test('oddělení počítané ze sloupců vychází stejně jako filtr v prohlížeči', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-oddil-')), url = f => JSON.stringify(new URL(f, import.meta.url).href), S = ['nejlevnejsi', 'nejdrazsi', 'obchody', 'slevy', 'hodnoceni'];
  const pust = kod => JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `const k = await import(${url('../server/katalog.js')}), s = await import(${url('../server/zbozi.js')}), F = await import(${url('../public/filtr.js')}); ${kod}`], { env: { ...process.env, DATA_DIR: data }, encoding: 'utf8' }));
  try {
    const r = pust(`const K = ['Pračky', 'Vysavače', 'Žehličky'], ted = Date.now(), vse = [];
      for (let i = 0; i < 900; i++) { const x = { slug: 'stroj-' + i, kategorie: K[i % 3], znacka: ['Bosch', 'LG', 'AEG'][i % 5 % 3], od: 1000 + i * 37 % 991 * 10, obchodu: 1 + i * 7 % 40, hod: 60 + i % 40, hlasu: i % 60, pokles: i % 9 ? null : 5 + i % 30, minrok: false }; vse.push(x); s.pridej({ ...x, nazev: 'Stroj ' + i, kat: x.kategorie, minrok: i % 7 ? 0 : 1, cas: ted }); x.minrok = !(i % 7); }
      const o = await k.vOddeleni('domacnost'), shoda = [];
      for (const filtr of [null, { kategorie: ['Pračky'] }, { kategorie: ['Vysavače', 'Neznámá'] }, { znacky: ['lg'], od: 3000 }, { od: 2000, do: 6000, hodnoceni: 80, obchodu: 10 }, { sleva: true, minrok: true }]) for (const razeni of ${JSON.stringify(S)}) for (const od of [0, 24]) {
        const poradi = F.pestre(vse.slice().sort((a, b) => b.obchodu - a.obchodu || (a.slug < b.slug ? -1 : 1))), v = F.vyfiltruj(poradi, filtr, razeni), o = await k.vOddeleni('domacnost', { filtr, razeni, od });
        const cena = l => l.map(x => [x.od, x.obchodu, x.hod, x.pokles ?? 0][{ nejlevnejsi: 0, nejdrazsi: 0, obchody: 1, hodnoceni: 2, slevy: 3 }[razeni]]);
        shoda.push(o.celkem === v.l.length && o.vse === 900 && JSON.stringify(cena(o.vysledky)) === JSON.stringify(cena(v.l.slice(od, od + 24))) && JSON.stringify(o.moznosti) === JSON.stringify(v.moznosti)); }
      const nez = (await k.vOddeleni('domacnost', { filtr: { kategorie: ['Neznámá'] } })).moznosti.kategorie, strucne = await k.vOddeleni('domacnost', { strucne: true });
      let chyba = ''; try { await k.vOddeleni('nesmysl'); } catch (e) { chyba = e.message; }
      console.log(JSON.stringify({ shoda, vse: o.vse, prvni: o.vysledky.length, nez, strucne: Object.keys(strucne), chyba }));`);
    assert.ok(r.shoda.length === 60 && r.shoda.every(Boolean), JSON.stringify(r.shoda)); assert.deepEqual([r.vse, r.prvni], [900, 24]);
    // Zvolená kategorie, která v oddělení není, musí ve filtru zůstat, jinak by nešla odškrtnout
    assert.deepEqual(r.nez.map(x => [x.nazev, x.pocet]).sort(), [['Neznámá', 0], ['Pračky', 300], ['Vysavače', 300], ['Žehličky', 300]]);
    assert.deepEqual(r.strucne, ['vysledky']); assert.match(r.chyba, /nemáme/);
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});

test('vlastní obrázky mají úspornou i náhradní podobu', () => {
  const kde = new URL('../public/', import.meta.url), je = f => fs.existsSync(new URL(f, kde));
  for (const s of ['regal', 'oddeleni']) { const l = fs.readdirSync(new URL(s, kde)), n = new Set(l.map(f => f.replace(/\.\w+$/, ''))); assert.ok(n.size >= 18); for (const x of n) assert.ok(je(`${s}/${x}.avif`) && je(`${s}/${x}.webp`), `${s}/${x}`); }
});

test('filtr bere „Asus“ a „ASUS“ jako jednu značku', () => {
  const l = [{ znacka: 'ASUS', od: 10, obchodu: 1 }, { znacka: 'Asus', od: 20, obchodu: 1 }, { znacka: 'ASUS', od: 30, obchodu: 1 }, { znacka: 'HP', od: 5, obchodu: 1 }];
  assert.deepEqual(vyfiltruj(l, {}).moznosti.znacky, [{ nazev: 'ASUS', pocet: 3 }, { nazev: 'HP', pocet: 1 }]);
  const r = vyfiltruj(l, { znacky: ['Asus'] });
  assert.equal(r.l.length, 3);
  // Zápis z adresy zůstane, aby volba v panelu byla zaškrtnutá
  assert.deepEqual(r.moznosti.znacky.map(x => x.nazev), ['Asus', 'HP']);
});

test('balíček výrobku jde spočítat z jeho adresy a výrobky se rozdělí rovnoměrně', async () => {
  const { balicek } = await import('../public/varianty.js'), po = Array(20).fill(0);
  for (let i = 0; i < 4000; i++) { const b = balicek(`vyrobek-${i}`, 20); assert.ok(b >= 1 && b <= 20); po[b - 1]++; }
  assert.equal(balicek('apple-iphone-17', 42), balicek('apple-iphone-17', 42));
  assert.ok(Math.min(...po) > 130 && Math.max(...po) < 280, po.join());
});

test('oddělení známé ze seznamu se nehledá znovu a neznámé kategorie zůstanou bez oddělení', async () => {
  const { oddeleniPro, zaradDo } = await import('../public/oddeleni.js');
  zaradDo('Zkušební kategorie', 'tv'); assert.equal(oddeleniPro('Zkušební kategorie').id, 'tv');
  zaradDo('Cosi jiného', 'neexistuje'); assert.equal(oddeleniPro('Cosi jiného'), null);
  assert.equal(oddeleniPro('Mobilní telefony').id, 'telefony'); assert.equal(oddeleniPro(''), null); assert.equal(oddeleniPro(undefined), null);
});

test('starší verzi na portu najdeme i v českém výpisu Windows', async () => {
  const { pidZNetstatu } = await import('../scripts/proces.js');
  const v = ['', 'Aktivní připojení', '', '  Proto  Místní adresa          Cizí adresa            Stav            PID', '  TCP    0.0.0.0:135            0.0.0.0:0              NASLOUCHÁNÍ     1204', '  TCP    127.0.0.1:50110        127.0.0.1:3000         NAVÁZÁNO        9001',
    '  TCP    127.0.0.1:3000         127.0.0.1:50110        NAVÁZÁNO        7777', '  TCP    [::]:3000              [::]:0                 NASLOUCHÁNÍ     4242', '  UDP    0.0.0.0:3000           *:*                                    55'].join('\r\n');
  assert.equal(pidZNetstatu(v, 3000), 4242); assert.equal(pidZNetstatu(v, 135), 1204); assert.equal(pidZNetstatu(v, 3001), null);
});

test('čtení se při výpadku spojení zopakuje jednou, zakládání nikdy', async () => {
  const { api } = await import('../public/api.js'), puvodni = globalThis.fetch; let n = 0, odpovedi = [];
  globalThis.fetch = async () => { n++; const o = odpovedi.shift(); if (!o) throw new TypeError('spojení'); return new Response(JSON.stringify(o[1]), { status: o[0] }); };
  try {
    odpovedi = [null, [200, { vse: 3 }]]; assert.deepEqual(await api('POST', 'hledani', {}), { vse: 3 }); assert.equal(n, 2);
    n = 0; odpovedi = [[503, { chyba: 'Server se právě restartuje.' }], [200, { ok: 1 }]]; assert.deepEqual(await api('GET', 'hlidky'), { ok: 1 }); assert.equal(n, 2);
    n = 0; odpovedi = []; await assert.rejects(api('POST', 'vyrobek', {}), { kod: 0 }); assert.equal(n, 2);
    n = 0; odpovedi = [null, [200, {}]]; await assert.rejects(api('POST', 'hlidky', {}), { kod: 0 }); assert.equal(n, 1);
    n = 0; odpovedi = [[503, { chyba: 'Dnešní bezplatný limit webu je vyčerpaný.' }]]; await assert.rejects(api('GET', 'vitrina'), { kod: 503 }); assert.equal(n, 1);
    n = 0; odpovedi = [[404, { chyba: 'Nenalezeno.' }]]; await assert.rejects(api('POST', 'vyrobek', {}), { kod: 404 }); assert.equal(n, 1);
  } finally { globalThis.fetch = puvodni; }
});
