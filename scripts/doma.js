// Spuštění na domácím počítači dvojklikem: doinstaluje, co chybí, načte nastaveni.txt a otevře prohlížeč.
// S parametrem „nastaveni“ jen otevře soubor s nastavením.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { vypniNaPortu } from './proces.js';

const [hlavni, vedlejsi] = process.versions.node.split('.').map(Number);
if (hlavni < 22 || hlavni === 22 && vedlejsi < 13) {
  console.log(`\nMáte starší Node.js (${process.versions.node}). Nainstalujte novější z https://nodejs.org a spusťte aplikaci znovu.\n`);
  process.exit(1);
}
const KOREN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), WIN = process.platform === 'win32', MAC = process.platform === 'darwin', domu = os.homedir();
process.chdir(KOREN);
process.removeAllListeners('warning'); // Node hlásí, že jeho databáze je novinka; uživateli to nic neřekne
// Účet, ceny i nastavení jsou mimo složku aplikace. Novou verzi pak stačí rozbalit kamkoli a nic se neztratí.
const DOM = process.env.HLIDAC_SLOZKA || path.join(WIN ? process.env.LOCALAPPDATA || path.join(domu, 'AppData', 'Local') : MAC ? path.join(domu, 'Library', 'Application Support') : process.env.XDG_DATA_HOME || path.join(domu, '.local', 'share'), 'HlidacCen');
const DATA = process.env.DATA_DIR ??= path.join(DOM, 'data'), NASTAVENI = path.join(DOM, 'nastaveni.txt'), DB = path.join(DATA, 'hlidac.db');
fs.mkdirSync(DATA, { recursive: true });
const pust = (p, a) => { if (process.env.OTEVRIT !== '0') spawn(p, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); };
const vyplnene = f => { try { return /^[ \t]*(POSTA_HESLO|SMTP_URL|BREVO_KLIC)[ \t]*=[ \t]*[^\s]/m.test(fs.readFileSync(f, 'utf8')); } catch { return false; } };

/** Dřív byly účet a nastavení ve složce aplikace. Najdeme je v okolních složkách a zkopírujeme, původní soubory zůstanou. */
async function prevezmi() {
  const slozky = new Set([KOREN]), pridej = (misto, i = 0) => {
    let l = []; try { l = fs.readdirSync(misto, { withFileTypes: true }); } catch { /* nejde číst */ }
    for (const x of l) if (x.isDirectory()) { const s = path.join(misto, x.name); if (fs.existsSync(path.join(s, 'server', 'katalog.js'))) slozky.add(s); else if (!i && /hl[ií]da[cč]/i.test(x.name)) pridej(s, 1); }
  };
  for (const m of [path.join(KOREN, '..'), path.join(KOREN, '..', '..'), ...WIN ? ['Downloads', 'Desktop', 'Documents', 'OneDrive/Desktop', 'OneDrive/Plocha', 'OneDrive/Documents', 'OneDrive/Dokumenty'].map(x => path.join(domu, x)).concat('C:\\') : []]) pridej(m);
  const cas = f => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  if (!fs.existsSync(NASTAVENI)) {
    const [f] = [...slozky].map(s => path.join(s, 'nastaveni.txt')).filter(vyplnene).sort((a, b) => cas(b) - cas(a));
    if (f) { fs.copyFileSync(f, NASTAVENI); console.log(`Nastavení převzato z ${f}`); }
  }
  if (!fs.existsSync(DB)) {
    const { DatabaseSync } = await import('node:sqlite');
    // Vybereme databázi, kde někdo opravdu něco hlídá; prázdná vznikne už pouhým spuštěním v nové složce
    const [z] = [...slozky].map(s => path.join(s, 'data', 'hlidac.db')).filter(f => fs.existsSync(f)).map(f => {
      let d; try { d = new DatabaseSync(f, { readOnly: true }); const n = t => d.prepare(`SELECT count(*) n FROM ${t}`).get().n; return { f, hlidky: n('hlidky'), ucty: n('uzivatele'), cas: cas(f) }; } catch { return { ucty: 0 }; } finally { d?.close(); }
    }).filter(x => x.ucty).sort((a, b) => b.hlidky - a.hlidky || b.cas - a.cas);
    if (z) {
      const d = new DatabaseSync(z.f, { readOnly: true }); try { d.prepare('VACUUM INTO ?').run(DB + '.novy'); } finally { d.close(); }
      for (const x of ['vapid.json', 'katalog.db']) { const f = path.join(path.dirname(z.f), x); if (fs.existsSync(f)) fs.copyFileSync(f, path.join(DATA, x)); }
      fs.renameSync(DB + '.novy', DB);
      console.log(`Účet a hlídané zboží převzaty z ${path.dirname(z.f)}`);
    }
  }
}
const zalozNastaveni = () => { if (!fs.existsSync(NASTAVENI)) fs.copyFileSync('nastaveni.priklad.txt', NASTAVENI); };
if (process.argv[2] === 'nastaveni') {
  await prevezmi(); zalozNastaveni();
  console.log(`\nOtevírám ${NASTAVENI}\nPo úpravě soubor uložte, okno HlídačCen zavřete a znovu spusťte.\n`);
  pust(...WIN ? ['notepad', [NASTAVENI]] : MAC ? ['open', ['-e', NASTAVENI]] : ['xdg-open', [NASTAVENI]]);
  process.exit(0);
}

const otevri = url => pust(...WIN ? ['cmd', ['/c', 'start', '', url]] : [MAC ? 'open' : 'xdg-open', [url]]);
const kdoBezi = port => fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(3000) }).then(async r => (await r.text()).includes('HlídačCen') ? 'my' : 'jiny', e => e.cause?.code === 'ECONNREFUSED' || e.cause?.errors?.every(x => x.code === 'ECONNREFUSED') ? null : 'jiny');
const cislo = s => Number(/'hc-(\d+)'/.exec(s)?.[1] ?? 0), VERZE = cislo(fs.readFileSync('public/sw.js', 'utf8'));
let port = Number(process.env.PORT || 3000);
for (let k; (k = await kdoBezi(port)); port++) if (k === 'my') {
  const jeho = cislo(await fetch(`http://localhost:${port}/sw.js`, { signal: AbortSignal.timeout(3000) }).then(r => r.text(), () => ''));
  if (jeho >= VERZE) { console.log('\nHlídačCen už běží v jiném okně, jen otevírám prohlížeč.\n'); otevri(`http://localhost:${port}`); process.exit(0); }
  console.log('\nV jiném okně běží starší verze HlídačCen. Vypínám ji a spouštím novou.');
  const spi = ms => new Promise(r => setTimeout(r, ms)); vypniNaPortu(port);
  for (let i = 0; await kdoBezi(port) === 'my'; i++) { if (i === 8) console.log('\nPROSÍM ZAVŘETE STARÉ ČERNÉ OKNO HlídačCen. Nová verze se pak spustí sama.\n'); await spi(500); }
  break;
}
process.env.PORT = String(port); process.env.DOMA = '1';
await prevezmi(); zalozNastaveni();
if (!fs.existsSync('node_modules/web-push') || !fs.existsSync('node_modules/nodemailer')) {
  console.log('První spuštění: stahuji potřebné součásti, chvilku to potrvá.');
  if (spawnSync('npm install --omit=dev --no-audit --no-fund', { shell: true, stdio: 'inherit' }).status) { console.log('\nSoučásti se nepodařilo stáhnout. Zkontrolujte připojení k internetu a zkuste to znovu.\n'); process.exit(1); }
}

// Vlastní čtení místo .env: heslo může obsahovat # i uvozovky a Poznámkový blok přidává na začátek neviditelný znak
for (const r of fs.readFileSync(NASTAVENI, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(r);
  if (m?.[2]) process.env[m[1]] ??= m[2];
}
const NAST_KLIK = MAC ? 'Nastaveni-Mac.command' : 'Nastaveni-Windows.bat';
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
    await t.verify().then(() => console.log(`E-maily se posílají z ${mail}.`), e => console.log(`\nPOZOR: Do schránky ${mail} se nepodařilo přihlásit (${e.message}).\nBez toho nepřijde kód a nepřihlásíte se. Opravte POSTA_HESLO (dvojklik na ${NAST_KLIK}), nebo ho nechte prázdné.\n`));
    t.close();
  }
}

const wifi = Object.entries(os.networkInterfaces()).filter(([n]) => !/docker|veth|vbox|virtual|vmware|wsl|hyper|tailscale|utun/i.test(n)).flatMap(([, x]) => x).find(x => x.family === 'IPv4' && !x.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(x.address))?.address;
process.env.VEREJNA_URL ??= `http://${wifi ?? 'localhost'}:${port}`; // odkazy v e-mailech pak otevře i telefon na domácí síti

if (!process.env.SMTP_URL && !process.env.BREVO_KLIC) console.log(`E-maily jsou vypnuté, k přihlášení stačí heslo a obnova hesla nefunguje. Zapnete je dvojklikem na ${NAST_KLIK}.`);
console.log('Připravuji zboží, při prvním spuštění nové verze to chvilku trvá…');
const { kolikZbozi } = await import('../server/index.js');
for (let i = 0; i < 40 && await kdoBezi(port) !== 'my'; i++) await new Promise(r => setTimeout(r, 250));
console.log(`\nHlídačCen běží, verze ${VERZE}, na výběr je ${kolikZbozi().toLocaleString('cs')} výrobků.\nToto okno nechte otevřené, zavřením aplikaci vypnete.\n\n  Na tomto počítači:         http://localhost:${port}${wifi ? `\n  V telefonu na stejné Wi-Fi: http://${wifi}:${port}` : ''}\n`);
otevri(`http://localhost:${port}`);
