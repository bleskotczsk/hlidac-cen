// HlídačCen na Cloudflare. Soubory webu posílá přímo Cloudflare, tady se vyřizuje jen /api a stránka /soukromi.
// Celý server běží v jediném objektu (Durable Object), který má vlastní databázi SQLite. Když je klid, uspí se a budí ho budík nebo další návštěva.
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import { WEB, BALIK } from './verze.js';
import { posliPostou } from './posta.js';

const json = (kod, chyba) => new Response(JSON.stringify({ chyba }), { status: kod, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-web': WEB } });
const BEZ_ZBOZI = /^\/(soukromi|api\/(ja|adresa|registrace|prihlaseni|kod|heslo|odhlaseni|hlidky|upozorneni|push)\b)/;
let nacteno = false;

export class HlidacCen extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    Object.assign(globalThis, { ULOZISTE: ctx.storage, ZNACKA_WEBU: WEB, POSLI_POSTOU: posliPostou });
    ctx.blockConcurrencyWhile(async () => {
      this.app = await import('../server/index.js'); this.app.probud(!nacteno); nacteno = true;
      this.budik = await ctx.storage.getAlarm();
    });
  }
  /** Nové zboží načítáme na pozadí. Jen úplně poprvé, když v databázi ještě nic není, na něj návštěva počká. */
  zbozi() {
    return this.plni ??= this.app.naplnZOdkazu(BALIK, async f => { const r = await this.env.ASSETS.fetch('https://web/balik/' + f); if (!r.ok) throw new Error(`Chybí soubor se zbožím ${f} (${r.status}).`); return new Uint8Array(await r.arrayBuffer()); })
      .catch(e => { console.error('Základní zboží:', e); this.plni = null; });
  }
  async probud(kdy) { if (this.budik && this.budik > Date.now() - 6e4 && this.budik <= kdy) return; this.budik = kdy; await this.ctx.storage.setAlarm(kdy); }
  async fetch(req) {
    this.posledni = Date.now(); const cesta = new URL(req.url).pathname;
    const plni = this.zbozi(); if (!this.app.kolikZbozi() && !BEZ_ZBOZI.test(cesta)) await plni;
    this.probud(Date.now() + 12e4).catch(e => console.error('Budík:', e.message));
    return handleAsNodeRequest(8080, req);
  }
  async alarm() {
    this.budik = null; let kdy = Date.now() + 20 * 6e4;
    try { await this.zbozi(); kdy = await this.app.pozadi(this.posledni > Date.now() - 3e5); } catch (e) { console.error('Budík:', e); }
    await this.probud(kdy);
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), doma = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.protocol === 'http:' && !doma) { u.protocol = 'https:'; return Response.redirect(u.href, 301); }
    if (!u.pathname.startsWith('/api/') && u.pathname !== '/soukromi') return new Response('Nenalezeno', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    // Adresu webu serveru říkáme my; co by do téhle hlavičky napsal návštěvník, se zahodí
    const headers = new Headers(req.headers); headers.set('x-hc-adresa', u.origin);
    try { return await env.HLIDAC.get(env.HLIDAC.idFromName('hlavni'), { locationHint: 'eeur' }).fetch(new Request(req, { headers })); } catch (e) {
      console.error('Server:', e);
      return /exceeded|free tier|quota/i.test(e.message) ? json(503, 'Dnešní bezplatný limit webu je vyčerpaný. Zkuste to zase zítra.') : json(503, 'Server se právě restartuje. Zkuste to za pár vteřin.');
    }
  },
};
