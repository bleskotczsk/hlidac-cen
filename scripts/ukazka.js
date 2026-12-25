// Sestaví statickou ukázku bez serveru do složky dist/
import fs from 'node:fs';
const K = new URL('../', import.meta.url).pathname;
if (!fs.existsSync(K + 'public/velky.json')) { console.error('Chybí celý katalog ukázky, vytvoří ho: node scripts/velky-katalog.js'); process.exit(1); }
if (!fs.existsSync(K + 'public/sklad.json')) { console.error('Chybí data ukázky (public/sklad.json, vitrina.json, obchody.json, seznam-*.json, karty-*.json, barvy-*.json, zbozi-*.json, fotky-*.json, loga-*.json). Nejsou součástí zdrojového kódu.'); process.exit(1); }
fs.rmSync(K + 'dist', { recursive: true, force: true }); fs.mkdirSync(K + 'dist');
for (const f of ['style.css', 'app.js', 'demo.js', 'cena.js', 'graf.js', 'obrazky.js', 'varianty.js', 'oddeleni.js', 'jazyk.js', 'en.js', 'vzhled.js', 'filtr.js', 'velky.js', 'velky.json', 'sklad.json', 'vitrina.json', 'obchody.json', ...fs.readdirSync(K + 'public').filter(f => /^((fotky|zbozi|karty|barvy|loga)-\d+|vse-\d+|seznam-[a-z]+)\.json$/.test(f)), 'ikona.svg', 'archivo-latin.woff2', 'archivo-latin-ext.woff2', 'archivo-licence.txt']) fs.copyFileSync(K + 'public/' + f, K + 'dist/' + f);
fs.writeFileSync(K + 'dist/index.html', fs.readFileSync(K + 'public/index.html', 'utf8').replace('<html lang="cs">', '<html lang="cs" data-ukazka>').replace('</head>', '<link rel="modulepreload" href="demo.js">\n<link rel="modulepreload" href="velky.js">\n<link rel="preload" href="vitrina.json" as="fetch" crossorigin>\n<link rel="preload" href="sklad.json" as="fetch" crossorigin>\n</head>').replace(/<link rel="(manifest|apple-touch-icon|preconnect)".*\n|<link rel="modulepreload" href="api.js">\n/g, ''));
for (const d of ['regal', 'oddeleni']) fs.cpSync(K + 'public/' + d, K + 'dist/' + d, { recursive: true, filter: f => !f.endsWith('.avif') });
console.log('Hotovo: dist/');
