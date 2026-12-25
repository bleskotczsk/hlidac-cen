// Připraví soubory pro Cloudflare: web do cloudflare/web (se značkou verze v adresách) a zboží do cloudflare/web/balik. Spouští ho sám wrangler (wrangler.jsonc).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { znakSouboru, zapisBalik } from '../server/balik.js';

const K = path.join(import.meta.dirname, '..'), PUBLIC = path.join(K, 'public'), CIL = path.join(K, 'cloudflare', 'web'), BALIK = path.join(CIL, 'balik'), ZAKLAD = path.join(K, 'server', 'zaklad.json.br');
const cti = f => fs.readFileSync(path.join(PUBLIC, f)), TEXTY = fs.readdirSync(PUBLIC).filter(f => /^[a-z]+\.(js|css)$/.test(f) && !['demo.js', 'velky.js'].includes(f));
const cislo = /'hc-(\d+)'/.exec(cti('sw.js'))[1], h = crypto.createHash('sha256'); for (const f of [...TEXTY, 'index.html']) h.update(cti(f));
const v = `${cislo}-${h.digest('hex').slice(0, 8)}`;

fs.mkdirSync(CIL, { recursive: true });
for (const f of fs.readdirSync(CIL)) if (f !== 'balik') fs.rmSync(path.join(CIL, f), { recursive: true });
for (const f of fs.readdirSync(PUBLIC)) if (/\.(png|svg|woff2|webmanifest|txt)$/.test(f)) fs.copyFileSync(path.join(PUBLIC, f), path.join(CIL, f));
for (const d of ['regal', 'oddeleni']) fs.cpSync(path.join(PUBLIC, d), path.join(CIL, d), { recursive: true });
fs.writeFileSync(path.join(CIL, 'index.html'), cti('index.html').toString().replace('<html lang="cs">', `<html lang="cs" data-verze="${cislo}">`).replace(/((?:href|src)="[a-z]+\.(?:js|css))"/g, `$1?v=${v}"`));
for (const f of TEXTY) fs.writeFileSync(path.join(CIL, f), f.endsWith('.js') ? cti(f).toString().replace(/'(\.\/[a-z]+\.js)'/g, `'$1?v=${v}'`) : cti(f));
// Kdo tu už byl přihlášený, tomu si prohlížeč o data řekne souběžně se skripty (domácí server to pozná podle cookie, tady stačí uložená úvodní stránka)
fs.appendFileSync(path.join(CIL, 'vzhled.js'), "\ntry { if (localStorage.getItem('hc-domu')) for (const c of ['ja', 'hlidky', 'vitrina']) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'fetch', crossOrigin: 'anonymous', href: '/api/' + c })); } catch { /* bez úložiště */ }\n");
const csp = /'content-security-policy', "([^"]+)"/.exec(fs.readFileSync(path.join(K, 'server', 'index.js'), 'utf8'))[1], rok = 'public, max-age=31536000, immutable';
fs.writeFileSync(path.join(CIL, '_headers'), `/*
  x-content-type-options: nosniff
  referrer-policy: same-origin
  content-security-policy: ${csp}
  strict-transport-security: max-age=15552000
  x-web: ${v}
${[...TEXTY.filter(f => f !== 'sw.js').map(f => [f, rok]), ['*.woff2', rok], ['regal/*', 'public, max-age=2592000'], ['oddeleni/*', 'public, max-age=2592000'], ['ikona-*', 'public, max-age=2592000']].map(([f, c]) => `/${f}\n  cache-control: ${c}\n`).join('')}`);

let stav = null; try { stav = JSON.parse(fs.readFileSync(path.join(BALIK, 'verze.json'), 'utf8')); } catch { /* ještě není */ }
if (stav?.znak !== znakSouboru(ZAKLAD)) { console.log('Připravuji zboží, trvá to asi půl minuty…'); fs.rmSync(BALIK, { recursive: true, force: true }); await zapisBalik(ZAKLAD, BALIK); stav = JSON.parse(fs.readFileSync(path.join(BALIK, 'verze.json'), 'utf8')); }
fs.writeFileSync(path.join(K, 'cloudflare', 'verze.js'), `// Vytvořil scripts/cloudflare.js, neupravujte.\nexport const WEB = ${JSON.stringify(v)}, BALIK = ${JSON.stringify(stav)};\n`);
console.log(`Připraveno pro Cloudflare: web ${v}, zboží v ${stav.soubory.length} souborech.`);
