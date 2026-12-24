import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import * as webpush from 'web-push';
import nodemailer from 'nodemailer';
import { lookup } from './stahni.js';
import { DATA, q } from './db.js';
import { nactiSlovnik, preloz } from '../public/jazyk.js';

const soubor = path.join(DATA, 'vapid.json');
let vapid;
try { vapid = JSON.parse(fs.readFileSync(soubor, 'utf8')); } catch {
  vapid = webpush.generateVAPIDKeys();
  fs.writeFileSync(soubor, JSON.stringify(vapid), { mode: 0o600 });
}
const { RAILWAY_PUBLIC_DOMAIN } = process.env;
export let VEREJNA_URL;
/** Adresa aplikace do odkazů v e-mailech. Při zveřejnění z domácího počítače se zjistí až za běhu, dočasná se navíc může změnit. */
export function nastavAdresu(url) {
  VEREJNA_URL = url.replace(/\/$/, '');
  const { KONTAKT } = process.env, kontakt = /^[^\s:]+@[^\s@]+$/.test(KONTAKT ?? '') ? 'mailto:' + KONTAKT : KONTAKT;
  webpush.setVapidDetails(kontakt || (VEREJNA_URL.startsWith('https:') ? VEREJNA_URL : 'mailto:spravce@example.com'), vapid.publicKey, vapid.privateKey);
}
nastavAdresu(process.env.VEREJNA_URL || (RAILWAY_PUBLIC_DOMAIN ? `https://${RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:3000'));
export const klicPush = vapid.publicKey;
// Brevo posílá poštu přes HTTPS, takže funguje i u hostitelů, kteří blokují SMTP (Railway Hobby)
const { SMTP_URL, BREVO_KLIC, MAIL_OD } = process.env, od = /^\s*(.*?)\s*<?([^\s<>]+@[^\s<>]+)>?\s*$/.exec(MAIL_OD ?? '');
if (BREVO_KLIC && !od) console.error('POZOR: K BREVO_KLIC chybí MAIL_OD, e-maily se posílat nebudou.');
const posta = !BREVO_KLIC && SMTP_URL ? nodemailer.createTransport(SMTP_URL) : null;
export const mailZapnuty = !!posta || !!(BREVO_KLIC && od);
async function posli(komu, predmet, text) {
  if (posta) return posta.sendMail({ from: MAIL_OD || 'HlídačCen <hlidac@localhost>', to: komu, subject: predmet, text });
  const r = await fetch(`${process.env.BREVO_URL || 'https://api.brevo.com'}/v3/smtp/email`, {
    method: 'POST', headers: { 'api-key': BREVO_KLIC, 'content-type': 'application/json', accept: 'application/json' }, signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ sender: { name: od[1] || 'HlídačCen', email: od[2] }, to: [{ email: komu }], subject: predmet, textContent: text }),
  });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
}
/** Kód je i v předmětu, aby byl vidět hned v oznámení telefonu. */
export async function posliKod(komu, jazyk, kod, ucel) {
  const [predmet, text] = ucel === 'heslo' ? jazyk === 'en'
    ? [`${kod} is your HlídačCen password reset code`, `Code to set a new HlídačCen password: ${kod}\n\nIt is valid for 10 minutes. We will never ask you for it by phone or message.\n\nIf you did not request a new password, ignore this email. Your password stays the same.`]
    : [`${kod} je kód pro nové heslo do HlídačCen`, `Kód pro nastavení nového hesla do HlídačCen: ${kod}\n\nPlatí 10 minut. Telefonem ani zprávou ho po vás nikdy chtít nebudeme.\n\nPokud jste o nové heslo nežádali, e-mailu si nevšímejte. Heslo zůstává stejné.`]
    : jazyk === 'en' ? [`${kod} is your HlídačCen code`, `Your HlídačCen sign-in code: ${kod}\n\nIt is valid for 10 minutes. We will never ask you for it by phone or message.\n\nIf you did not request it, ignore this email and do not share the code with anyone.`]
    : [`${kod} je váš kód do HlídačCen`, `Kód pro přihlášení do HlídačCen: ${kod}\n\nPlatí 10 minut. Telefonem ani zprávou ho po vás nikdy chtít nebudeme.\n\nPokud jste o něj nežádali, e-mailu si nevšímejte a kód nikomu neposílejte.`];
  let cas;
  const pozde = new Promise((_, ne) => { cas = setTimeout(() => ne(new Error('Poštovní server neodpověděl včas.')), 20000); });
  try { await Promise.race([posli(komu, predmet, text), pozde]); } finally { clearTimeout(cas); }
}

// Adresu odběru posílá prohlížeč, takže i pro ni platí zákaz vnitřní sítě
const agent = new https.Agent({ lookup });

const slovnik = { ...await nactiSlovnik() };
/** Upozornění ukládáme česky, na telefon a do e-mailu jde v jazyce, který si člověk zvolil. */
const vJazyce = (u, s) => u?.jazyk === 'en' ? preloz(s, slovnik) : s;

export async function push(uzivatel, zprava) {
  let ok = 0;
  const u = q('SELECT jazyk FROM uzivatele WHERE id=?').get(uzivatel);
  zprava = { ...zprava, nadpis: vJazyce(u, zprava.nadpis), text: vJazyce(u, zprava.text) };
  await Promise.all(q('SELECT endpoint,data FROM odbery WHERE uzivatel=?').all(uzivatel).map(async o => {
    try { await webpush.sendNotification(JSON.parse(o.data), JSON.stringify(zprava), { TTL: 86400, timeout: 15000, agent }); ok++; } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) q('DELETE FROM odbery WHERE endpoint=?').run(o.endpoint);
      else console.error('Push selhal:', e.statusCode ?? e.message);
    }
  }));
  return ok;
}

export async function oznam(uzivatel, hlidka, nadpis, text) {
  q('INSERT INTO upozorneni(uzivatel,hlidka,cas,nadpis,text) VALUES(?,?,?,?,?)').run(uzivatel, hlidka, Date.now(), nadpis, text);
  const u = q('SELECT email,mail,jazyk FROM uzivatele WHERE id=?').get(uzivatel);
  await Promise.all([
    push(uzivatel, { nadpis, text, url: `/#w-${hlidka}`, tag: `w-${hlidka}` }),
    mailZapnuty && u.mail && posli(u.email, vJazyce(u, nadpis), `${vJazyce(u, text)}\n\n${VEREJNA_URL}/#w-${hlidka}`)
      .catch(e => console.error('E-mail selhal:', e.message)),
  ]);
}
