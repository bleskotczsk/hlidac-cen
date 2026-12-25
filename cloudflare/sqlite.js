// Náhrada za node:sqlite: stejné rozhraní, ale data leží v úložišti objektu na Cloudflare (Durable Object s SQLite).
// Úložiště je vždycky to právě běžící: objekt se po chvíli nečinnosti uspí a po probuzení dostane nové.
const sql = () => globalThis.ULOZISTE.sql;
// Tabulky, které jsou jen paměť přečtených dat. Když dojde denní limit zápisů zdarma, aplikace jede dál a jen si je nezapamatuje.
const JEN_PAMET = /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b[^(]*?\b(nabidky|trendy|zmeny|odkazy|obchody|kategorie|presuny)\b/i;
const jeLimit = e => /exceeded|limit|quota/i.test(e?.message ?? '') && !/SQLITE_CONSTRAINT/.test(e.message);
let nahlaseno = 0;

const ven = v => v instanceof ArrayBuffer ? new Uint8Array(v) : v;
const radek = r => { for (const k in r) if (r[k] instanceof ArrayBuffer) r[k] = ven(r[k]); return r; };
const dovnitr = v => v === undefined ? null : typeof v === 'boolean' ? +v : typeof v === 'bigint' ? Number(v) : v;

class Prikaz {
  constructor(s) { this.s = s; this.pamet = JEN_PAMET.test(s); }
  #pust(p) { return sql().exec(this.s, ...p.map(dovnitr)); }
  get(...p) { const r = this.#pust(p).next(); return r.done ? undefined : radek(r.value); }
  all(...p) { return this.#pust(p).toArray().map(radek); }
  *iterate(...p) { for (const r of this.#pust(p)) yield radek(r); }
  run(...p) {
    try { this.#pust(p).toArray(); } catch (e) {
      if (!this.pamet || !jeLimit(e)) throw e;
      if (nahlaseno < Date.now() - 36e5) { nahlaseno = Date.now(); console.error('Přečtené ceny se teď neukládají:', e.message); }
      return { changes: 0, lastInsertRowid: 0 };
    }
    const { c, r } = sql().exec('SELECT changes() c, last_insert_rowid() r').one(); return { changes: c, lastInsertRowid: r };
  }
}
export class DatabaseSync {
  exec(s) { sql().exec(s).toArray(); }
  prepare(s) { return new Prikaz(s); }
  transakce(f) { return globalThis.ULOZISTE.transactionSync(f); }
  close() {}
}
