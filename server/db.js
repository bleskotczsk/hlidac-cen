import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/** Běží aplikace na Cloudflare? Tam jí databázi podstrčí cloudflare/sqlite.js a souborů se nedotýká. */
export const CLOUD = process.env.CLOUDFLARE === '1';
export const DATA = CLOUD ? '/tmp' : process.env.DATA_DIR || path.join(import.meta.dirname, '..', 'data');
if (!CLOUD) fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(path.join(DATA, 'hlidac.db'));
// Na Cloudflare se aplikace po chvíli klidu uspí. Po probuzení v téže paměti zůstanou rozdělané věci z minula, které už nikdy neskončí; každý modul je tu zahodí.
const uklidy = [];
export const priProbuzeni = f => { uklidy.push(f); };
export const probud = () => { for (const f of uklidy) f(); };
if (!CLOUD) db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-32000; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000');
db.exec(`
CREATE TABLE IF NOT EXISTS uzivatele(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, heslo TEXT NOT NULL, mail INTEGER NOT NULL DEFAULT 1, vytvoren INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS relace(token TEXT PRIMARY KEY, uzivatel INTEGER NOT NULL REFERENCES uzivatele ON DELETE CASCADE, plati INTEGER NOT NULL);
-- Položka je sdílená: stejný odkaz se stahuje jednou pro všechny. Ručně zapisované a kotvené jsou soukromé (klic obsahuje uživatele).
CREATE TABLE IF NOT EXISTS polozky(id INTEGER PRIMARY KEY, klic TEXT UNIQUE NOT NULL, zdroj TEXT NOT NULL, url TEXT, let TEXT, kotva TEXT, obchod TEXT, obrazek TEXT,
  nazev TEXT NOT NULL, mena TEXT NOT NULL DEFAULT 'CZK', puvodni REAL, sklad INTEGER, min30 REAL, kod INTEGER NOT NULL DEFAULT 0, podezrela REAL,
  zkontrolovano INTEGER, dalsi INTEGER, chyba TEXT, chyb INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS i_dalsi ON polozky(dalsi);
CREATE TABLE IF NOT EXISTS ceny(polozka INTEGER NOT NULL REFERENCES polozky ON DELETE CASCADE, cas INTEGER NOT NULL, cena REAL NOT NULL, PRIMARY KEY(polozka,cas)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS hlidky(id INTEGER PRIMARY KEY, uzivatel INTEGER NOT NULL REFERENCES uzivatele ON DELETE CASCADE, polozka INTEGER NOT NULL REFERENCES polozky,
  typ TEXT NOT NULL, nazev TEXT, prah REAL NOT NULL DEFAULT 5, cil REAL, posledni_cena REAL, posledni_cas INTEGER NOT NULL DEFAULT 0, vytvoreno INTEGER NOT NULL, UNIQUE(uzivatel,polozka));
CREATE TABLE IF NOT EXISTS upozorneni(id INTEGER PRIMARY KEY, uzivatel INTEGER NOT NULL REFERENCES uzivatele ON DELETE CASCADE, hlidka INTEGER REFERENCES hlidky ON DELETE SET NULL,
  cas INTEGER NOT NULL, nadpis TEXT NOT NULL, text TEXT NOT NULL, precteno INTEGER NOT NULL DEFAULT 0);
-- Zboží: balik = základ v úsporné podobě (balik.js), zmeny = přečtené ceny po kategoriích, nove = výrobky, které v základu nejsou, kat_navic = jejich kategorie
CREATE TABLE IF NOT EXISTS balik(id INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS zmeny(kat INTEGER PRIMARY KEY, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS nove(id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, kat INTEGER NOT NULL, slova TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS kat_navic(id INTEGER PRIMARY KEY, nazev TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS obchody(klic TEXT PRIMARY KEY, web TEXT, hledani TEXT, cas INTEGER NOT NULL);
-- Naposledy přečtené nabídky výrobků (zabalené), ať se po spuštění ukážou hned a jen se obnoví. videno = kdy je naposledy otevřel člověk
CREATE TABLE IF NOT EXISTS trendy(id INTEGER PRIMARY KEY, cas INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS nabidky(klic TEXT PRIMARY KEY, cas INTEGER NOT NULL, od REAL, obchodu INTEGER, videno INTEGER, data BLOB NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS i_nabidky ON nabidky(cas);
-- Kategorie a pár jejich výrobků (vzory): přes ně jeden dotaz obnoví ceny až 300 nejprodávanějších kusů kategorie
CREATE TABLE IF NOT EXISTS kategorie(nazev TEXT PRIMARY KEY, vzory TEXT NOT NULL, cas INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS i_kategorie ON kategorie(cas);
CREATE TABLE IF NOT EXISTS stav(klic TEXT PRIMARY KEY, hodnota TEXT) WITHOUT ROWID;
-- Výrobky, které Zboží.cz přejmenovalo
CREATE TABLE IF NOT EXISTS presuny(slug TEXT PRIMARY KEY, na TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS odkazy(klic TEXT PRIMARY KEY, url TEXT NOT NULL, druh TEXT NOT NULL, cas INTEGER NOT NULL);
-- Rozdělané přihlášení, registrace nebo obnova hesla (ucel), které čekají na kód z e-mailu. Žádost i kód jsou uložené jen jako otisk.
CREATE TABLE IF NOT EXISTS kody(zadost TEXT PRIMARY KEY, ucel TEXT NOT NULL, email TEXT NOT NULL, heslo TEXT, uzivatel INTEGER REFERENCES uzivatele ON DELETE CASCADE, jazyk TEXT NOT NULL,
  kod TEXT NOT NULL, plati INTEGER NOT NULL, poslano INTEGER NOT NULL, pokusu INTEGER NOT NULL DEFAULT 0);
-- Zařízení, na kterých se 30 dní na kód neptáme
CREATE TABLE IF NOT EXISTS zarizeni(token TEXT PRIMARY KEY, uzivatel INTEGER NOT NULL REFERENCES uzivatele ON DELETE CASCADE, plati INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS odbery(endpoint TEXT PRIMARY KEY, uzivatel INTEGER NOT NULL REFERENCES uzivatele ON DELETE CASCADE, data TEXT NOT NULL);
`);
// Doplnění sloupců do databází ze starší verze
const sloupce = new Set(db.prepare('PRAGMA table_info(polozky)').all().map(s => s.name));
for (const [s, typ] of [['min30', 'REAL'], ['kod', 'INTEGER NOT NULL DEFAULT 0'], ['obchod', 'TEXT'], ['obrazek', 'TEXT']]) if (!sloupce.has(s)) db.exec(`ALTER TABLE polozky ADD COLUMN ${s} ${typ}`);
if (!db.prepare('PRAGMA table_info(uzivatele)').all().some(s => s.name === 'jazyk')) db.exec("ALTER TABLE uzivatele ADD COLUMN jazyk TEXT NOT NULL DEFAULT 'cs'");
if (!db.prepare('PRAGMA table_info(kategorie)').all().some(s => s.name === 'oddeleni')) db.exec('ALTER TABLE kategorie ADD COLUMN oddeleni TEXT');
const st = new Map();
export const q = sql => { let s = st.get(sql); if (!s) st.set(sql, s = db.prepare(sql)); return s; };
export function transakce(f) {
  if (db.transakce) return db.transakce(f);
  db.exec('BEGIN IMMEDIATE');
  try { const r = f(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const historie = id => q('SELECT cas,cena FROM ceny WHERE polozka=? ORDER BY cas').all(id).map(r => [r.cas, r.cena]);
