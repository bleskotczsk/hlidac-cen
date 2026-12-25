// Odesílání e-mailů z Cloudflare: malý klient SMTP přes šifrované spojení (port 465). Běžné knihovny tu narážejí na to, že se ptají na adresu serveru samy.
import { connect } from 'cloudflare:sockets';

const b64 = s => Buffer.from(s, 'utf8').toString('base64');
const hlavicka = s => /^[\x20-\x7e]*$/.test(s) ? s : (s.match(/[\s\S]{1,14}/gu) ?? []).map(k => `=?UTF-8?B?${b64(k)}?=`).join('\r\n ');
const bezZlomu = s => String(s ?? '').replace(/[\r\n]+/g, ' ');
/** „HlídačCen <a@b.cz>“ → [jméno, adresa] */
const adresa = s => { const m = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(s); return m ? [m[1].replace(/^"|"$/g, ''), m[2]] : ['', s.trim()]; };

export function dopis({ from, to, subject, text }) {
  const [jmeno, od] = adresa(bezZlomu(from)), [, komu] = adresa(bezZlomu(to));
  return [`From: ${jmeno ? hlavicka(jmeno) + ' ' : ''}<${od}>`, `To: <${komu}>`, `Subject: ${hlavicka(bezZlomu(subject))}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${od.split('@')[1]}>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', ...(b64(text).match(/.{1,76}/g) ?? ['']), ''].join('\r\n');
}
/** Pošle jeden e-mail. „url“ je smtps://jmeno:heslo@server[:port]; smtp:// (bez šifrování) slouží jen ke zkouškám. */
export async function posliPostou(url, zprava) {
  const u = new URL(url.replace(/^smtp/, 'http')), tls = url.startsWith('smtps:'), [jmeno, heslo] = [u.username, u.password].map(decodeURIComponent);
  const s = connect({ hostname: u.hostname, port: Number(u.port) || (tls ? 465 : 25) }, { secureTransport: tls ? 'on' : 'off', allowHalfOpen: false });
  const cas = setTimeout(() => s.close().catch(() => {}), 25000); // mlčící server nesmí držet člověka u čekání na kód
  const pis = s.writable.getWriter(), cti = s.readable.getReader(), dek = new TextDecoder(), kod = new TextEncoder(); let zbytek = '';
  /** Přečte celou odpověď (i na víc řádků) a ověří, že je to ta, na kterou čekáme. */
  const odpoved = async cekame => {
    for (;;) {
      const m = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\r?\n/.exec(zbytek);
      if (m) { zbytek = zbytek.slice(m[0].length); if (!m[1].startsWith(cekame)) throw new Error(`Poštovní server odpověděl: ${m[0].trim().slice(0, 200)}`); return m[0]; }
      const { value, done } = await cti.read(); if (done) throw new Error('Poštovní server ukončil spojení.'); zbytek += dek.decode(value, { stream: true });
    }
  };
  const rekni = async (co, cekame) => { await pis.write(kod.encode(co + '\r\n')); return odpoved(cekame); };
  try {
    await odpoved('2'); await rekni('EHLO hlidac-cen', '2');
    if (jmeno) await rekni(`AUTH PLAIN ${b64(`\0${jmeno}\0${heslo}`)}`, '2');
    await rekni(`MAIL FROM:<${adresa(zprava.from)[1]}>`, '2'); await rekni(`RCPT TO:<${adresa(bezZlomu(zprava.to))[1]}>`, '2'); await rekni('DATA', '3');
    // Řádek začínající tečkou by server vzal za konec zprávy; tělo je v base64, takže se to týká jen hlavičky
    const r = await rekni(dopis(zprava).replace(/^\./gm, '..') + '.', '2'); await pis.write(kod.encode('QUIT\r\n')).catch(() => {}); return r;
  } finally { clearTimeout(cas); s.close().catch(() => {}); }
}
