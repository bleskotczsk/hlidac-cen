// Stejné testy serveru ještě jednou v podobě, v jaké běží na Cloudflare: s náhradou za node:sqlite a s cestami „CLOUD“
import { DatabaseSync } from 'node:sqlite';
import { register } from 'node:module';
import net from 'node:net';
import { Duplex } from 'node:stream';
import test from 'node:test';
import assert from 'node:assert/strict';

const nahrada = new URL('../cloudflare/sqlite.js', import.meta.url).href, d = new DatabaseSync(':memory:');
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, k, dal) => s === 'node:sqlite' ? { url: ${JSON.stringify(nahrada)}, shortCircuit: true }
  : s === 'cloudflare:sockets' ? { url: 'data:text/javascript,export const connect = (...a) => globalThis.PRIPOJ(...a)', shortCircuit: true } : dal(s, k);`));

// Úložiště objektu se chová jako na Cloudflare: bloby vrací jako ArrayBuffer a transakce ani nastavení databáze přes příkazy nedovolí
const ven = r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.length) : v]));
function exec(sql, ...p) {
  if (/^\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|ATTACH|VACUUM|PRAGMA\s+(journal|sync|cache|mmap))/i.test(sql)) throw new Error('not authorized: SQLITE_AUTH');
  for (const x of p) if (x !== null && !['string', 'number'].includes(typeof x) && !ArrayBuffer.isView(x) && !(x instanceof ArrayBuffer)) throw new Error('Nepovolený typ hodnoty: ' + typeof x);
  if (!p.length && /;\s*\S/.test(sql)) { d.exec(sql); return kurzor([]); }
  return kurzor(d.prepare(sql).all(...p).map(ven));
}
const kurzor = l => { const it = l[Symbol.iterator](); return { next: () => it.next(), toArray: () => [...it], one: () => { if (l.length !== 1) throw new Error('Čekal se jeden řádek'); return l[0]; }, [Symbol.iterator]: () => it }; };
const transactionSync = f => { d.exec('BEGIN'); try { const r = f(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; } };
Object.assign(globalThis, { ULOZISTE: { sql: { exec }, transactionSync }, ZNACKA_WEBU: 'zkouska' });
Object.assign(process.env, { CLOUDFLARE: '1', REGISTRACE: 'volna' });

test('e-mail z Cloudflare: přihlásí se ke schránce, pošle háčky i čárky a na chybu serveru nezůstane viset', async () => {
  const prislo = []; let odmitni = false;
  const smtp = net.createServer(s => { let b = '', telo = false; s.on('error', () => {}); s.write('220 a\r\n'); s.on('data', x => { b += x; for (;;) {
    const i = b.indexOf(telo ? '\r\n.\r\n' : '\r\n'); if (i < 0) return; const r = b.slice(0, i); b = b.slice(i + (telo ? 5 : 2)); prislo.push(r);
    s.write(telo ? '250 ok\r\n' : /^EHLO/.test(r) ? '250-a\r\n250 AUTH PLAIN\r\n' : /^AUTH/.test(r) ? odmitni ? '535 spatne heslo\r\n' : '235 ok\r\n' : r === 'DATA' ? '354 pis\r\n' : '250 ok\r\n'); telo = r === 'DATA';
  } }); }).listen(0, '127.0.0.1'); await new Promise(ok => smtp.once('listening', ok));
  globalThis.PRIPOJ = a => { const s = net.connect(a.port, a.hostname); s.on('error', () => {}); return { ...Duplex.toWeb(s), close: async () => { s.destroy(); } }; };
  const { posliPostou } = await import('../cloudflare/posta.js'), url = `smtp://ja%40example.cz:tajne@127.0.0.1:${smtp.address().port}`, z = { from: 'HlídačCen <ja@example.cz>', to: 'ty@example.cz\r\nBcc: x@y.cz', subject: '123456 je váš kód', text: 'Příliš žluťoučký kůň' };
  await posliPostou(url, { ...z, to: 'ty@example.cz' });
  const [, auth, od, komu, , dopis] = prislo;
  assert.deepEqual([Buffer.from(auth.split(' ')[2], 'base64').toString(), od, komu], ['\0ja@example.cz\0tajne', 'MAIL FROM:<ja@example.cz>', 'RCPT TO:<ty@example.cz>']);
  const [hlava, telo] = dopis.split('\r\n\r\n'), slovo = x => x.replace(/\r\n /g, '').replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, b) => Buffer.from(b, 'base64'));
  assert.match(slovo(hlava), /^Subject: 123456 je váš kód$/m); assert.match(slovo(hlava), /^From: HlídačCen <ja@example\.cz>$/m); assert.equal(Buffer.from(telo, 'base64').toString(), z.text);
  odmitni = true; await assert.rejects(posliPostou(url, z), /535/); assert.ok(!prislo.some(x => /^Bcc/m.test(x))); smtp.close();
});
await import('./server.test.js');
