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
export const VEREJNA_URL = (process.env.VEREJNA_URL || (RAILWAY_PUBLIC_DOMAIN ? `https://${RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:3000')).replace(/\/$/, '');
webpush.setVapidDetails(process.env.KONTAKT || (VEREJNA_URL.startsWith('https:') ? VEREJNA_URL : 'mailto:spravce@example.com'), vapid.publicKey, vapid.privateKey);
export const klicPush = vapid.publicKey;
const posta = process.env.SMTP_URL ? nodemailer.createTransport(process.env.SMTP_URL) : null;
export const mailZapnuty = !!posta;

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
    posta && u.mail && posta.sendMail({ from: process.env.MAIL_OD || 'HlídačCen <hlidac@localhost>', to: u.email, subject: vJazyce(u, nadpis), text: `${vJazyce(u, text)}\n\n${VEREJNA_URL}/#w-${hlidka}` })
      .catch(e => console.error('E-mail selhal:', e.message)),
  ]);
}
