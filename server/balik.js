// Balík: všechno základní zboží v úsporné podobě. Milion a čtvrt výrobků se tak vejde do zhruba 100 MB, v paměti z něj leží jen pár čísel
// na výrobek a zbytek se čte po malých dílcích, až když je potřeba. Doma i na Cloudflare je balík v databázi v tabulce „balik“.
// Výrobky jsou seřazené podle kategorií a v kategorii od nejprodávanějšího; „místo“ výrobku je jeho pořadí v balíku.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { ODDELENI, oddeleniPro, zaradDo } from '../public/oddeleni.js';

/** Zvýšit při každé změně podoby balíku, ať si ho servery postaví znovu. */
const TVAR = 1;
export const V_TEXTU = 256, OTISKU = 1024, KUS = 1 << 20;
/** Čísla dílků: hlavička, sloupce, otisky adres, rejstřík slov a texty. */
export const CISLA = { hlavicka: 0, sloupce: 1e3, otisky: 1e4, slova: 1e5, texty: 1e6 };
/** Sloupce v pořadí, v jakém leží za sebou: značka, cena v haléřích, počet obchodů, hodnocení, hlasů, slova názvu. */
export const SLOUPCE = [['OD', Uint32Array], ['ZN', Uint16Array], ['HL', Uint16Array], ['OB', Uint8Array], ['HO', Uint8Array], ['SL', Uint8Array]];

export const bezDia = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slova2 = s => (bezDia(s).match(/[a-z0-9]+/g) ?? []).join(' ');
/** Adresa výrobku je skoro vždycky jeho název bez diakritiky, v základu proto bývá jen nula. Kde je zapsaná, liší se od názvu. */
export const adresaZNazvu = nazev => slova2(nazev).replaceAll(' ', '-');
export const DOPLNKY = new Set('pro kryt kryty obal pouzdro sklo folie nahradni baterie nabijecka kabel drzak redukce adapter remen reminek filtr hadice sacky sada dil nalepka samolepka hracka detska compatible kompatibilni ochranne ochranna tvrzene case cover'.split(' '));

/** Otisk adresy: číslo dílku a dvě čísla uvnitř něj. Dohromady 50 bitů, takže se dva výrobky prakticky nespletou. */
export function otiskAdresy(s) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) + c | 0; }
  a = Math.imul(a ^ a >>> 15, 0x2c1b3c6d); a ^= a >>> 13; b = Math.imul(b ^ b >>> 16, 0x45d9f3b); b ^= b >>> 15;
  return [a >>> 22, ((a & 0x3fffff) << 10 | b >>> 22) >>> 0, b & 0xff];
}
/** Adresy fotek začínají skoro všechny stejně. */
const FOTKA = 'd25-a.sdn.cz/d_25/';
export const zkratFotku = f => !f ? '' : f.startsWith(FOTKA + 'c_img_') ? f.slice(FOTKA.length + 6) : f.startsWith(FOTKA) ? '/' + f.slice(FOTKA.length) : '//' + f;
export const celaFotka = f => !f ? null : 'https://' + (f.startsWith('//') ? f.slice(2) : f[0] === '/' ? FOTKA + f.slice(1) : FOTKA + 'c_img_' + f);

/** Základ po kouscích: napřed hlavička, pak vždy pár set výrobků. Nikdy není v paměti celý. */
export async function* kusyZakladu(soubor) {
  const cti = fs.createReadStream(soubor, { highWaterMark: 1 << 18 }), proud = soubor.endsWith('.br') ? cti.pipe(zlib.createBrotliDecompress({ chunkSize: 1 << 17 })) : cti, ZACATEK = '"vyrobky":[\n';
  if (proud !== cti) cti.on('error', e => proud.destroy(e));
  const d = new TextDecoder(); let zbytek = '', hlavicka = false;
  for await (const k of proud) {
    zbytek += d.decode(k, { stream: true });
    if (!hlavicka) { const i = zbytek.indexOf(ZACATEK); if (i < 0) continue; hlavicka = true; yield JSON.parse(zbytek.slice(0, i) + '"vyrobky":[]}'); zbytek = zbytek.slice(i + ZACATEK.length); }
    // Každý výrobek je na vlastním řádku; nedočtený poslední počká na další kousek
    const n = zbytek.lastIndexOf('],\n'); if (n > 0) { yield JSON.parse('[' + zbytek.slice(0, n + 1) + ']'); zbytek = zbytek.slice(n + 3); }
  }
  const n = zbytek.lastIndexOf('\n]'); if (!hlavicka || n < 0) throw new Error('Soubor se základním zbožím není celý.');
  if (n > 0) yield JSON.parse('[' + zbytek.slice(0, n) + ']');
}
/** Podle čeho se pozná, že je balík postavený z tohohle souboru. */
export const znakSouboru = soubor => `${TVAR}.${fs.statSync(soubor).size}`;

/** Bajty za sebou v jednom poli, které samo roste. */
function zapisnik(velikost = 1 << 16) {
  let b = Buffer.allocUnsafe(velikost), n = 0;
  const misto = k => { if (n + k > b.length) { const v = Buffer.allocUnsafe(Math.max(b.length * 2, n + k)); b.copy(v, 0, 0, n); b = v; } };
  return {
    get delka() { return n; },
    cislo(x) { misto(5); while (x > 127) { b[n++] = x & 127 | 128; x >>>= 7; } b[n++] = x; },
    text(s) { misto(s.length); n += b.latin1Write(s, n); },
    pridej(z) { const x = z.hotovo(); misto(x.length); x.copy(b, n); n += x.length; },
    hotovo: () => b.subarray(0, n), znovu: () => { n = 0; },
  };
}

/** Postaví balík ze souboru se základem a vydává jeho dílky [číslo, bajty]. Hlavička jde nakonec: kdo ji má, má celý balík. */
export async function* postavBalik(soubor) {
  let z = null; const nazvy = [], adresy = [], fotky = [], kat = [], ob = [], od = [], zn = [], cis = [], ho = [], hl = [];
  for await (const kus of kusyZakladu(soubor)) {
    if (!z) { z = kus; continue; }
    for (const [slug, nazev, k, obchodu, foto, odhad, znacka, cislo, hodnoceni, hlasu] of kus) {
      nazvy.push(nazev.replace(/[\t\n\r]+/g, ' ')); adresy.push(slug || 0); fotky.push(zkratFotku(foto)); kat.push(k); ob.push(Math.min(255, obchodu || 0)); od.push(odhad || 0); zn.push(znacka || 0); cis.push(cislo || 0); ho.push(hodnoceni || 0); hl.push(hlasu || 0);
    }
  }
  if (!z) throw new Error('Soubor se základním zbožím je prázdný.');
  const n = nazvy.length, slug = i => adresy[i] || adresaZNazvu(nazvy[i]), K = z.kategorie.length;
  if (z.znacky.length > 65535 || n > 1 << 24) throw new Error('Základní zboží se do balíku nevejde.');
  z.kategorie.forEach((k, i) => { if (z.oddeleni?.[i]) zaradDo(k, z.oddeleni[i]); });

  // Pořadí: kategorie, v ní počet obchodů a název. Základ je podle adresy už seřazený, stačí tedy stabilní řazení podle čísla.
  const klic = Float64Array.from({ length: n }, (_, i) => (kat[i] * 256 + 255 - ob[i]) * 16777216 + i).sort(), poradi = Uint32Array.from(klic, x => x % 16777216);
  const zacatky = new Array(K + 1).fill(0); for (let i = 0; i < n; i++) zacatky[kat[i] + 1]++; for (let k = 0; k < K; k++) zacatky[k + 1] += zacatky[k];

  // Texty a zároveň slova pro rejstřík a otisky adres
  const S = { OD: new Uint32Array(n), ZN: new Uint16Array(n), HL: new Uint16Array(n), OB: new Uint8Array(n), HO: new Uint8Array(n), SL: new Uint8Array(n) };
  const cisloSlova = new Map(); let vyskyty = 0, ktere = new Uint32Array(n * 8 + 1024), kde = new Uint32Array(n * 8 + 1024);
  const otisky = Array.from({ length: OTISKU }, () => []);
  for (let od_ = 0, dil = 0; od_ < n; od_ += V_TEXTU, dil++) {
    const radky = [];
    for (let m = od_; m < Math.min(n, od_ + V_TEXTU); m++) {
      const i = poradi[m], s = slug(i), t = s.split('-');
      radky.push(`${nazvy[i]}\t${adresy[i] || ''}\t${fotky[i]}\t${cis[i] || ''}`);
      S.OD[m] = od[i] * 100; S.ZN[m] = zn[i]; S.HL[m] = Math.min(65535, hl[i]); S.OB[m] = ob[i]; S.HO[m] = ho[i];
      let doplnku = 0; for (const w of t) if (DOPLNKY.has(w)) doplnku++; S.SL[m] = Math.min(31, t.length) | Math.min(7, doplnku) << 5;
      const [d, a, b] = otiskAdresy(s); otisky[d].push(a * 1024 + b, m);
      const jsou = new Set(); if (adresy[i]) for (const w of slova2(nazvy[i]).split(' ')) t.push(w);
      for (let j = 0; j < t.length; j++) {
        const w = t[j]; if (!w || jsou.has(w)) continue; jsou.add(w);
        let c = cisloSlova.get(w); if (c === undefined) cisloSlova.set(w, c = cisloSlova.size);
        if (vyskyty === ktere.length) { const vetsi = x => { const y = new Uint32Array(x.length * 1.5 | 0); y.set(x); return y; }; ktere = vetsi(ktere); kde = vetsi(kde); }
        ktere[vyskyty] = c; kde[vyskyty++] = m * 2 + (j < 2 ? 1 : 0);
      }
    }
    yield [CISLA.texty + dil, zlib.deflateRawSync(radky.join('\n'), { level: 7 })];
  }
  nazvy.length = adresy.length = fotky.length = 0;
  for (let d = 0; d < OTISKU; d++) {
    const x = otisky[d], l = Array.from({ length: x.length / 2 }, (_, i) => i).sort((p, r) => x[p * 2] - x[r * 2]), u = new Uint32Array(x.length); otisky[d] = null;
    l.forEach((p, i) => { u[i * 2] = Math.floor(x[p * 2] / 1024); u[i * 2 + 1] = (x[p * 2] % 1024) * 16777216 + x[p * 2 + 1]; });
    if (u.length) yield [CISLA.otisky + d, new Uint8Array(u.buffer)];
  }

  // Rejstřík: slova podle abecedy, u každého vzestupně místa, kde je. Místo je zapsané jako krok od předchozího, nejnižší bit říká, že slovo je v názvu mezi prvními dvěma.
  const slova = [...cisloSlova.keys()], abeceda = Uint32Array.from(slova.keys()).sort((a, b) => slova[a] < slova[b] ? -1 : 1), zac = new Uint32Array(slova.length + 1);
  for (let i = 0; i < vyskyty; i++) zac[ktere[i] + 1]++; for (let i = 0; i < slova.length; i++) zac[i + 1] += zac[i];
  const mista = new Uint32Array(vyskyty), kam = zac.slice(); for (let i = 0; i < vyskyty; i++) mista[kam[ktere[i]]++] = kde[i];
  const w = zapisnik(), jedno = zapisnik(), prvni = []; let pred = '', dilek = 0;
  for (const c of abeceda) {
    const s = slova[c].slice(0, 200); if (w.delka > 32768) { yield [CISLA.slova + dilek++, Uint8Array.from(w.hotovo())]; w.znovu(); }
    if (!w.delka) { prvni.push(s); pred = ''; }
    let stejne = 0; while (stejne < pred.length && stejne < s.length && pred[stejne] === s[stejne]) stejne++;
    jedno.znovu(); let min = 0; for (let i = zac[c]; i < zac[c + 1]; i++) { const m = mista[i] >>> 1; jedno.cislo((m - min) * 2 + (mista[i] & 1)); min = m; }
    w.cislo(stejne); w.cislo(s.length - stejne); w.text(s.slice(stejne)); w.cislo(jedno.delka); w.pridej(jedno); pred = s;
  }
  if (w.delka) yield [CISLA.slova + dilek++, Uint8Array.from(w.hotovo())];

  const vse = Buffer.concat(SLOUPCE.map(([k]) => Buffer.from(S[k].buffer))); for (let i = 0; i * KUS < vse.length; i++) yield [CISLA.sloupce + i, vse.subarray(i * KUS, (i + 1) * KUS)];
  yield [CISLA.hlavicka, zlib.deflateRawSync(JSON.stringify({
    znak: znakSouboru(soubor), n, cas: z.cas ?? 0, kategorie: z.kategorie, zacatky, vzory: z.vzory ?? [], znacky: z.znacky, prvni,
    // Do kterého oddělení kategorie patří, se pozná podle desítek výrazů. Tady je to spočítané, server pak naběhne hned.
    oddeleni: z.kategorie.map(k => ODDELENI.indexOf(oddeleniPro(k))),
  }))];
}

// ---------- balík v souborech: dílky za sebou, před každým jeho číslo a délka
export function* rozlozSoubor(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i < b.byteLength;) { const n = v.getUint32(i + 4, true); yield [v.getUint32(i, true), b.subarray(i + 8, i + 8 + n)]; i += 8 + n; }
}
/** Postaví balík do složky: soubory nejvýš po čtyřech megabajtech a verze.json, který říká, co je v nich. */
export async function zapisBalik(soubor, slozka) {
  fs.rmSync(slozka, { recursive: true, force: true }); fs.mkdirSync(slozka, { recursive: true });
  const soubory = []; let l = [], n = 0, dilku = 0;
  const uloz = () => { if (!n) return; const jmeno = `${String(soubory.length).padStart(3, '0')}.bin`; fs.writeFileSync(`${slozka}/${jmeno}`, Buffer.concat(l)); soubory.push(jmeno); l = []; n = 0; };
  for await (const [k, d] of postavBalik(soubor)) { if (n + d.length > 4e6) uloz(); const h = Buffer.alloc(8); h.writeUInt32LE(k, 0); h.writeUInt32LE(d.length, 4); l.push(h, d); n += d.length + 8; dilku++; }
  uloz(); fs.writeFileSync(`${slozka}/verze.json`, JSON.stringify({ znak: znakSouboru(soubor), soubory }));
  return { soubory: soubory.length, dilku };
}
