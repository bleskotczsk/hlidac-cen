// Spuštění na domácím počítači dvojklikem: doinstaluje, co chybí, načte nastaveni.txt a otevře prohlížeč.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [hlavni, vedlejsi] = process.versions.node.split('.').map(Number);
if (hlavni < 22 || hlavni === 22 && vedlejsi < 13) {
  console.log(`\nMáte starší Node.js (${process.versions.node}). Nainstalujte novější z https://nodejs.org a spusťte aplikaci znovu.\n`);
  process.exit(1);
}
const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), NASTAVENI = path.join(KOREN, 'nastaveni.txt');
process.chdir(KOREN);
if (!fs.existsSync('node_modules/web-push') || !fs.existsSync('node_modules/nodemailer')) {
  console.log('První spuštění: stahuji potřebné součásti, chvilku to potrvá.');
  if (spawnSync('npm install --omit=dev --no-audit --no-fund', { shell: true, stdio: 'inherit' }).status) { console.log('\nSoučásti se nepodařilo stáhnout. Zkontrolujte připojení k internetu a zkuste to znovu.\n'); process.exit(1); }
}

if (!fs.existsSync(NASTAVENI)) fs.copyFileSync('nastaveni.priklad.txt', NASTAVENI);
// Vlastní čtení místo .env: heslo může obsahovat # i uvozovky a Poznámkový blok přidává na začátek neviditelný znak
for (const r of fs.readFileSync(NASTAVENI, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(r);
  if (m?.[2]) process.env[m[1]] ??= m[2];
}
const { POSTA_EMAIL: mail, POSTA_HESLO: heslo } = process.env, POSTY = { 'gmail.com': 'smtp.gmail.com', 'googlemail.com': 'smtp.gmail.com', 'seznam.cz': 'smtp.seznam.cz', 'email.cz': 'smtp.seznam.cz', 'post.cz': 'smtp.seznam.cz' };
if (mail && heslo && !process.env.SMTP_URL && !process.env.BREVO_KLIC) {
  const smtp = POSTY[mail.split('@')[1]?.toLowerCase()];
  if (!smtp) console.log(`Pro adresu ${mail} neznám poštovní server. E-maily fungují s Gmailem a Seznamem, jinak vyplňte SMTP_URL.`);
  else {
    // Google ukazuje heslo aplikace po čtyřech znacích s mezerami, mezery k němu nepatří
    process.env.SMTP_URL = process.env.POSTA_SMTP ?? `smtps://${encodeURIComponent(mail)}:${encodeURIComponent(smtp.endsWith('gmail.com') ? heslo.replace(/\s/g, '') : heslo)}@${smtp}`;
    process.env.MAIL_OD ??= `HlídačCen <${mail}>`;
    const { default: nodemailer } = await import('nodemailer');
    const t = nodemailer.createTransport(process.env.SMTP_URL, { connectionTimeout: 1e4 });
    await t.verify().then(() => console.log(`E-maily se posílají z ${mail}.`), e => console.log(`\nPOZOR: Do schránky ${mail} se nepodařilo přihlásit (${e.message}).\nBez toho nepřijde kód a nepřihlásíte se. Opravte POSTA_HESLO v souboru nastaveni.txt, nebo ho nechte prázdné.\n`));
    t.close();
  }
}

const otevri = url => {
  if (process.env.OTEVRIT === '0') return;
  const [p, ...a] = process.platform === 'win32' ? ['cmd', '/c', 'start', '', url] : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(p, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};
const kdoBezi = port => fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(3000) }).then(async r => (await r.text()).includes('HlídačCen') ? 'my' : 'jiny', e => e.cause?.code === 'ECONNREFUSED' || e.cause?.errors?.every(x => x.code === 'ECONNREFUSED') ? null : 'jiny');
let port = Number(process.env.PORT || 3000);
for (let k; (k = await kdoBezi(port)); port++) if (k === 'my') { console.log('\nHlídačCen už běží v jiném okně, jen otevírám prohlížeč.\n'); otevri(`http://localhost:${port}`); process.exit(0); }
process.env.PORT = String(port); process.env.DOMA = '1';
const wifi = Object.entries(os.networkInterfaces()).filter(([n]) => !/docker|veth|vbox|virtual|vmware|wsl|hyper|tailscale|utun/i.test(n)).flatMap(([, x]) => x).find(x => x.family === 'IPv4' && !x.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(x.address))?.address;
process.env.VEREJNA_URL ??= `http://${wifi ?? 'localhost'}:${port}`; // odkazy v e-mailech pak otevře i telefon na domácí síti

process.removeAllListeners('warning'); // Node hlásí, že jeho databáze je novinka; uživateli to nic neřekne
await import('../server/index.js');
for (let i = 0; i < 40 && await kdoBezi(port) !== 'my'; i++) await new Promise(r => setTimeout(r, 250));
console.log(`\nHlídačCen běží. Toto okno nechte otevřené, zavřením aplikaci vypnete.\n\n  Na tomto počítači:         http://localhost:${port}${wifi ? `\n  V telefonu na stejné Wi-Fi: http://${wifi}:${port}` : ''}\n`);
otevri(`http://localhost:${port}`);
