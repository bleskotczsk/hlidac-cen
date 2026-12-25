// Připraví celý katalog (server/zaklad.json.br) pro statickou ukázku: public/velky.json (kategorie a počty) a public/vse-*.json (výrobky).
// Pouští se jen po změně katalogu nebo dat ukázky; „npm run ukazka“ pak soubory přibalí.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { ODDELENI, oddeleniPro, zaradDo } from '../public/oddeleni.js';
import { rozbal, slovaNazvu } from '../public/velky.js';
const P = new URL('../public/', import.meta.url).pathname, cti = f => JSON.parse(fs.readFileSync(P + f, 'utf8'));
// Třináct bitů do dvou tisknutelných znaků, čte to bajty() v public/velky.js
const ZN = [...Array(95).keys()].map(i => String.fromCharCode(i + 32)).filter(c => c !== '"' && c !== '\\').join('');
const usporne = b => { const o = []; let v = 0, n = 0; for (const x of b) { v |= x << n; n += 8; if (n >= 13) { const y = v & 8191; o.push(ZN[y / 93 | 0] + ZN[y % 93]); v >>= 13; n -= 13; } } if (n) o.push(n <= 6 ? ZN[v] : ZN[v / 93 | 0] + ZN[v % 93]); return o.join(''); };
const sbal = x => usporne(zlib.deflateRawSync(Buffer.from(JSON.stringify(x)), { level: 9 }));

const z = JSON.parse(zlib.brotliDecompressSync(fs.readFileSync(new URL('../server/zaklad.json.br', import.meta.url))));
z.oddeleni.forEach((o, i) => { if (o) zaradDo(z.kategorie[i], o); });
// Výrobky s fotkami a nabídkami už v ukázce jsou, stejně tak jejich varianty s vlastní stránkou
const mam = new Set(), pocty = new Map(); let sFotkou = 0;
for (const f of fs.readdirSync(P).filter(f => /^seznam-[a-z]+\.json$/.test(f))) {
  const d = await rozbal(cti(f)), id = f.slice(7, -5);
  for (const x of d.v) { sFotkou++; mam.add(x[0]); for (const y of x[14] ?? []) if (y[4]) mam.add(y[4]); const m = pocty.get(id) ?? pocty.set(id, new Map()).get(id), k = d.k[x[2]]; m.set(k, (m.get(k) ?? 0) + 1); }
}
// Napřed to, co prodává nejvíc obchodů, ať hledání dá dobré výsledky dřív, než dorazí všechno. Podobné názvy vedle sebe se líp balí.
// Jedna verze na claude.ai smí mít nejvýš 512 souborů a obrázky s nabídkami jich zaberou přes 450, proto jen dva stupně.
const STUPNE = [5, 0], VELIKOST = 40e3, podle = new Map();
for (const x of z.vyrobky) {
  const odvozena = slovaNazvu(x[1]).trim().replaceAll(' ', '-'), slug = x[0] || odvozena; if (mam.has(slug)) continue;
  const kat = z.kategorie[x[2]], id = oddeleniPro(kat)?.id ?? 'jine', o = podle.get(id) ?? podle.set(id, STUPNE.map(() => [])).get(id);
  o[STUPNE.findIndex(s => x[3] >= s)].push({ n: x[1].replace(/\s+/g, ' '), kat, ob: x[3], c: x[5], z: x[6], h: x[8] ?? 0, l: x[9] ?? 0, a: slug === odvozena ? 0 : slug });
  const m = pocty.get(id) ?? pocty.set(id, new Map()).get(id); m.set(kat, (m.get(kat) ?? 0) + 1);
}
for (const f of fs.readdirSync(P)) if (/^(vse-\d+|velky)\.json$/.test(f)) fs.unlinkSync(P + f);
let cislo = 0, celkem = sFotkou, bajtu = 0; const casti = Object.fromEntries([...podle.keys()].map(id => [id, []]));
for (let s = 0; s < STUPNE.length; s++) for (const [id, st] of podle) {
  const l = st[s].sort((a, b) => a.kat < b.kat ? -1 : a.kat > b.kat ? 1 : a.n < b.n ? -1 : 1), dilu = Math.ceil(l.length / VELIKOST);
  for (let d = 0; d < dilu; d++) {
    const v = l.slice(Math.round(l.length * d / dilu), Math.round(l.length * (d + 1) / dilu)), k = [], r = [], zn = [0], iz = new Map([[0, 0]]), a = {};
    v.forEach((x, i) => { if (k.at(-1) !== x.kat) { k.push(x.kat); r.push(0); } r[r.length - 1]++; if (!iz.has(x.z)) { iz.set(x.z, zn.length); zn.push(z.znacky[x.z - 1]); } if (x.a) a[i] = x.a; });
    const t = JSON.stringify(sbal({ k, r, z: zn, a, n: v.map(x => x.n).join('\n'), c: v.map(x => x.c), o: v.map(x => x.ob), b: v.map(x => iz.get(x.z)), h: v.map(x => x.h), l: v.map(x => x.l) }));
    fs.writeFileSync(`${P}vse-${++cislo}.json`, t); bajtu += t.length; celkem += v.length; casti[id].push([cislo, v.length, s, t.length]);
  }
}
const odd = ODDELENI.filter(o => pocty.has(o.id)).map(o => { const k = [...pocty.get(o.id)].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)); return [o.id, k.reduce((n, x) => n + x[1], 0), k, casti[o.id] ?? []]; });
fs.writeFileSync(P + 'velky.json', JSON.stringify(sbal({ cas: z.cas, pocet: celkem, sFotkou, odd })));
// Úvodní stránka ukáže u oddělení počty z celého katalogu
const v = cti('vitrina.json'); for (const o of v.oddeleni) o.pocet = odd.find(x => x[0] === o.id)?.[1] ?? o.pocet; v.pocet = celkem;
fs.writeFileSync(P + 'vitrina.json', JSON.stringify(v));
console.log(`${celkem.toLocaleString('cs')} výrobků, z toho ${sFotkou.toLocaleString('cs')} s fotkami; ${cislo} souborů, ${(bajtu / 1e6).toFixed(1)} MB, přehled ${(fs.statSync(P + 'velky.json').size / 1e3).toFixed(0)} kB`);
