import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { t, sklon, preloz, naCesky, tKategorie, tBarva, nastavJazyk, nactiSlovnik } from '../public/jazyk.js';
import { kc, pct, analyza, verdikt } from '../public/cena.js';
import { vety } from './vety.js';
import { mrtveVyrazy } from './retezce.js';

test('každá věta aplikace má anglický překlad se stejnými místy k doplnění', async () => {
  const { VETY } = await nactiSlovnik(), v = vety();
  assert.ok(v.length > 250, 'vypisování vět se rozbilo');
  assert.deepEqual(v.filter(x => !(x in VETY)), []);
  const mista = s => (s.match(/\{\d\}/g) ?? []).sort().join();
  assert.deepEqual(Object.entries(VETY).filter(([a, b]) => mista(a) !== mista(b)), []);
  assert.deepEqual(Object.values(VETY).filter(x => /[ěščřžýůďťň]/i.test(x.replaceAll('Zboží.cz', '').replaceAll('Kč', ''))), []);
  for (const f of fs.readdirSync('public').filter(x => x.endsWith('.js'))) assert.deepEqual(mrtveVyrazy(fs.readFileSync('public/' + f, 'utf8')), [], f + ': výraz v obyčejných uvozovkách se nevyhodnotí');
});
test('hlášky serveru mají překlad', async () => {
  const { HLASKY, VETY } = await nactiSlovnik(), chybi = [];
  for (const f of ['index', 'stahni', 'katalog', 'kontrola', 'recenze']) for (const m of fs.readFileSync(`server/${f}.js`, 'utf8').matchAll(/Chyba\((?:[^'`)]*\? )?'([^']+)'(?: : '([^']+)')?/g)) for (const x of [m[1], m[2]]) if (x && !HLASKY[x] && !VETY[x]) chybi.push(x);
  for (const [, x] of fs.readFileSync('cloudflare/worker.js', 'utf8').matchAll(/json\(503, '([^']+)'\)/g)) if (!HLASKY[x]) chybi.push(x);
  assert.deepEqual(chybi, []);
});
test('angličtina: ceny, počty, upozornění a hledání', async () => {
  assert.equal(kc(23990), '23\u00a0990\u00a0Kč'); assert.equal(sklon(2, 'výrobek', 'výrobky', 'výrobků'), '2 výrobky');
  await nastavJazyk('en');
  try {
    assert.equal(kc(23990), '23,990\u00a0Kč'); assert.equal(kc(12.5, 'EUR'), '12.50\u00a0€'); assert.equal(pct(12.4), '12%');
    assert.equal(sklon(1, 'výrobek', 'výrobky', 'výrobků'), '1 product'); assert.equal(sklon(1234, 'výrobek', 'výrobky', 'výrobků'), '1,234 products');
    assert.equal(t`Výsledky pro „${'a {1} b'}“`, 'Results for “a {1} b”');
    assert.equal(preloz('LEGO 75410: 1\u00a0375\u00a0Kč'), 'LEGO 75410: 1,375\u00a0Kč');
    assert.equal(preloz('Cena skutečně klesla. 18 % pod nejnižší cenou za 30 dní před zlevněním (1\u00a0455,50\u00a0Kč). Nejlevněji v obchodě Alza.cz.'), 'The price has really dropped. 18% below the lowest price in the 30 days before the discount (1,455.50\u00a0Kč). Cheapest at Alza.cz.');
    assert.equal(preloz('Web vrátil chybu 503.'), 'The website returned error 503.'); assert.equal(preloz('Něco úplně jiného'), 'Něco úplně jiného');
    assert.equal(naCesky('Bosch washing machines'), 'Bosch pračka'); assert.equal(naCesky('iPhone 17 256GB'), 'iPhone 17 256GB'); assert.equal(naCesky('hedge trimmer'), 'nůžky na živý plot');
    assert.equal(tKategorie('Pračky'), 'Washing machines'); assert.equal(tBarva('256 GB vesmírně černá'), '256 GB space black'); assert.equal(tBarva('Sada křížových bitů'), 'Sada křížových bitů'); assert.equal(tBarva('M'), 'M');
    assert.equal(verdikt(analyza([[1, 100], [2, 80]], { now: 3 }), 'CZK')[0], 'Really −20%');
  } finally { await nastavJazyk('cs'); }
  assert.equal(t('Uložit'), 'Uložit');
});
test('překladovou funkci t nezakrývá žádná místní proměnná', () => {
  const s = fs.readFileSync('public/app.js', 'utf8');
  assert.deepEqual(s.match(/\b(?:const|let|of) t\b|\[t, |\(t\) =>|\bt =>|\(t, \w+\) =>|, t = /g) ?? [], []);
});
