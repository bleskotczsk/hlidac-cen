// Spuštění na domácím počítači dvojklikem: doinstaluje, co chybí, načte nastaveni.txt a otevře prohlížeč.
// S parametrem „nastaveni“ jen otevře soubor s nastavením, s parametrem „verejne“ aplikaci navíc zveřejní na internetu (tunel.js).
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { vypniNaPortu } from './proces.js';
import { najdiCloudflared, otevriTunel, tokenZ, adresaZ } from './tunel.js';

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
  if (fs.existsSync(NASTAVENI) && fs.existsSync(DB)) return; // není co hledat, a procházet složky na OneDrivu umí trvat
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
/** Do nastavení ze starší verze doplní části, které v něm ještě nejsou. Co člověk vyplnil, zůstane. */
function zalozNastaveni() {
  const vzor = fs.readFileSync('nastaveni.priklad.txt', 'utf8'); if (!fs.existsSync(NASTAVENI)) { fs.writeFileSync(NASTAVENI, vzor); return; }
  const je = fs.readFileSync(NASTAVENI, 'utf8'), ma = k => new RegExp(`^[ \\t]*${k}[ \\t]*=`, 'm').test(je);
  const chybi = vzor.trimEnd().split(/\n\s*\n/).slice(1).map(c => c.split('\n').filter(r => !ma(/^([A-Z_]+)=/.exec(r)?.[1] ?? '-')).join('\n')).filter(c => /^[A-Z_]+=/m.test(c));
  if (chybi.length) fs.appendFileSync(NASTAVENI, '\n\n' + chybi.join('\n\n') + '\n');
}
const VEREJNE = process.argv[2] === 'verejne';
if (process.argv[2] === 'nastaveni') {
  await prevezmi(); zalozNastaveni();
  console.log(`\nOtevírám ${NASTAVENI}\nPo úpravě soubor uložte, okno HlídačCen zavřete a znovu spusťte.\n`);
  pust(...WIN ? ['notepad', [NASTAVENI]] : MAC ? ['open', ['-e', NASTAVENI]] : ['xdg-open', [NASTAVENI]]);
  process.exit(0);
}

const otevri = url => pust(...WIN ? ['cmd', ['/c', 'start', '', url]] : [MAC ? 'open' : 'xdg-open', [url]]);
/** Volný port poznáme tak, že si ho zkusíme vzít. Ptát se na něj přes síť trvá ve Windows kolem dvou vteřin. */
const zkusPort = (port, host) => new Promise(ok => { const s = net.createServer(); s.once('error', e => ok(/^(EADDRINUSE|EACCES)$/.test(e.code) ? e.code : null)); s.listen({ port, host, exclusive: true }, () => s.close(() => ok(null))); });
async function kdoBezi(port) {
  let duvod = null; for (const h of ['::', '0.0.0.0', '127.0.0.1', '::1']) if ((duvod = await zkusPort(port, h))) break;
  return !duvod ? null : duvod === 'EACCES' ? 'jiny' : kdoOdpovida(port); // EACCES: port má vyhrazený systém
}
const kdoOdpovida = port => fetch(`http://localhost:${port}/`, { signal: AbortSignal.timeout(3000) }).then(async r => (await r.text()).includes('HlídačCen') ? 'my' : 'jiny', e => e.cause?.code === 'ECONNREFUSED' || e.cause?.errors?.every(x => x.code === 'ECONNREFUSED') ? null : 'jiny');
const cislo = s => Number(/'hc-(\d+)'/.exec(s)?.[1] ?? 0), VERZE = cislo(fs.readFileSync('public/sw.js', 'utf8'));
let port = Number(process.env.PORT || 3000);
const jeVerejna = () => fetch(`http://localhost:${port}/api/adresa`, { signal: AbortSignal.timeout(3000) }).then(r => r.json()).then(r => r.verejna ?? null, () => null);
for (let k; (k = await kdoBezi(port)); port++) if (k === 'my') {
  const jeho = cislo(await fetch(`http://localhost:${port}/sw.js`, { signal: AbortSignal.timeout(3000) }).then(r => r.text(), () => ''));
  const venku = await jeVerejna();
  if (jeho >= VERZE && (venku || !VEREJNE)) { console.log(`\nHlídačCen už běží v jiném okně, jen otevírám prohlížeč.\n${venku ? `Na internetu je na adrese ${venku}\n${VEREJNE ? '' : 'Když ji chcete mít zase jen doma, zavřete to druhé okno a spusťte tento soubor znovu.\n'}` : ''}`); otevri(`http://localhost:${port}`); process.exit(0); }
  console.log(jeho >= VERZE ? '\nHlídačCen už běží jen pro vás. Vypínám ho a spouštím znovu, tentokrát veřejně.' : '\nV jiném okně běží starší verze HlídačCen. Vypínám ji a spouštím novou.');
  if (venku && !VEREJNE) console.log('Předtím byla aplikace na internetu, teď poběží jen doma. Znovu ji zveřejníte souborem Zverejnit.');
  const spi = ms => new Promise(r => setTimeout(r, ms)); vypniNaPortu(port);
  for (let i = 0; await kdoBezi(port) === 'my'; i++) { if (i === 8) console.log('\nPROSÍM ZAVŘETE STARÉ ČERNÉ OKNO HlídačCen. Nová verze se pak spustí sama.\n'); await spi(500); }
  break;
}
process.env.PORT = String(port); process.env.DOMA = '1'; if (VEREJNE) process.env.VEREJNE = '1'; else delete process.env.VEREJNE;
await prevezmi(); zalozNastaveni();
if (!fs.existsSync('node_modules/web-push') || !fs.existsSync('node_modules/nodemailer')) {
  console.log('První spuštění: stahuji potřebné součásti, chvilku to potrvá.');
  if (spawnSync('npm install --omit=dev --no-audit --no-fund', { shell: true, stdio: 'inherit' }).status) { console.log('\nSoučásti se nepodařilo stáhnout. Zkontrolujte připojení k internetu a zkuste to znovu.\n'); process.exit(1); }
}

// Vlastní čtení místo .env: heslo může obsahovat # i uvozovky a Poznámkový blok přidává na začátek neviditelný znak
const NASTAV = {};
for (const r of fs.readFileSync(NASTAVENI, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
  const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(r);
  if (m?.[2]) { NASTAV[m[1]] = m[2]; process.env[m[1]] ??= m[2]; }
}
const NAST_KLIK = MAC ? 'Nastaveni-Mac.command' : 'Nastaveni-Windows.bat';
const { POSTA_EMAIL: mail, POSTA_HESLO: heslo } = process.env, POSTY = { 'gmail.com': 'smtp.gmail.com', 'googlemail.com': 'smtp.gmail.com', 'seznam.cz': 'smtp.seznam.cz', 'email.cz': 'smtp.seznam.cz', 'post.cz': 'smtp.seznam.cz' };
let posta = null;
if (mail && heslo && !process.env.SMTP_URL && !process.env.BREVO_KLIC) {
  const smtp = POSTY[mail.split('@')[1]?.toLowerCase()];
  if (!smtp) console.log(`Pro adresu ${mail} neznám poštovní server. E-maily fungují s Gmailem a Seznamem, jinak vyplňte SMTP_URL.`);
  else {
    // Google ukazuje heslo aplikace po čtyřech znacích s mezerami, mezery k němu nepatří
    process.env.SMTP_URL = process.env.POSTA_SMTP ?? `smtps://${encodeURIComponent(mail)}:${encodeURIComponent(smtp.endsWith('gmail.com') ? heslo.replace(/\s/g, '') : heslo)}@${smtp}`;
    process.env.MAIL_OD ??= `HlídačCen <${mail}>`;
    const { default: nodemailer } = await import('nodemailer');
    // Na odpověď pošty spuštění nečeká, výsledek dopíšeme pod hlášku, že aplikace běží
    const t = nodemailer.createTransport(process.env.SMTP_URL, { connectionTimeout: 1e4 });
    posta = t.verify().then(() => () => console.log(`E-maily se posílají z ${mail}.`), e => () => console.log(`\nPOZOR: Do schránky ${mail} se nepodařilo přihlásit (${e.message}).\nBez toho nepřijde kód a nepřihlásíte se. Opravte POSTA_HESLO (dvojklik na ${NAST_KLIK}), nebo ho nechte prázdné.\n`)).finally(() => t.close());
  }
}

const wifi = Object.entries(os.networkInterfaces()).filter(([n]) => !/docker|veth|vbox|virtual|vmware|wsl|hyper|tailscale|utun/i.test(n)).flatMap(([, x]) => x).find(x => x.family === 'IPv4' && !x.internal && /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(x.address))?.address;
if (VEREJNE && process.env.TUNEL_TOKEN && !tokenZ(process.env.TUNEL_TOKEN)) console.log(`\nPOZOR: TUNEL_TOKEN v nastavení nevypadá jako klíč z Cloudflare (začíná na eyJ), použiju proto dočasnou adresu. Opravíte ho dvojklikem na ${NAST_KLIK}.\n`);
const token = VEREJNE ? tokenZ(process.env.TUNEL_TOKEN) : null, vlastni = adresaZ(process.env.VEREJNA_URL), domaci = `http://${wifi ?? 'localhost'}:${port}`;
delete process.env.TUNEL_TOKEN; // klíč k tunelu aplikace nepotřebuje
if (VEREJNE && token && !vlastni) { console.log(`\nK TUNEL_TOKEN chybí VEREJNA_URL, tedy adresa webu (třeba https://hlidac.example.cz). Doplňte ji dvojklikem na ${NAST_KLIK}.\n`); process.exit(1); }
// Odkazy v e-mailech pak otevře i telefon na domácí síti. Dočasná veřejná adresa je známá, až se otevře tunel.
process.env.VEREJNA_URL = VEREJNE ? token ? vlastni : domaci : vlastni && !tokenZ(NASTAV.TUNEL_TOKEN) ? vlastni : domaci;

if (!process.env.SMTP_URL && !process.env.BREVO_KLIC) console.log(`E-maily jsou vypnuté, k přihlášení stačí heslo a obnova hesla nefunguje. Zapnete je dvojklikem na ${NAST_KLIK}.`);
console.log('Připravuji zboží, při prvním spuštění nové verze to chvilku trvá…');
const { kolikZbozi, nastavAdresu, overAdresu } = await import('../server/index.js');
for (let i = 0; i < 40 && await kdoOdpovida(port) !== 'my'; i++) await new Promise(r => setTimeout(r, 250));
console.log(`\nHlídačCen běží, verze ${VERZE}, na výběr je ${kolikZbozi().toLocaleString('cs')} výrobků.\nToto okno nechte otevřené, zavřením aplikaci vypnete.\n\n  Na tomto počítači:         http://localhost:${port}${wifi ? `\n  V telefonu na stejné Wi-Fi: http://${wifi}:${port}` : ''}\n`);
otevri(`http://localhost:${port}`); posta?.then(rekni => rekni());

if (VEREJNE) {
  const mailJde = !!(process.env.SMTP_URL || process.env.BREVO_KLIC), zavrena = process.env.REGISTRACE === 'vypnuta';
  console.log('Zveřejňuji na internetu přes Cloudflare…');
  let program; try { program = await najdiCloudflared(DOM, console.log); } catch (e) { console.log(`\nZveřejnit se nepodařilo: ${e.message}\nDoma aplikace běží dál. Zkontrolujte připojení, okno zavřete a zkuste to znovu.\n`); }
  let naposledy = null;
  if (program) otevriTunel({
    program, port, token, adresa: vlastni, over: overAdresu, rekni: console.log,
    venku(url, overeno) {
      nastavAdresu(url); if (url === naposledy) return;
      console.log(`\n  ${naposledy ? 'Nová adresa na internetu' : 'Na internetu'}:              ${url}\n\n${overeno ? '' : `Adresa ještě neodpovídá, první minuty je to běžné. Zkuste ji za chvíli.${token ? ` Když se nerozběhne, zkontrolujte, že je v Cloudflare u tunelu jako služba http://localhost:${port}` : ''}\n`}${token ? '' : 'Adresa je dočasná: po každém novém spuštění bude jiná. Stálou nastavíte podle SPUSTENI.md, část „Vlastní adresa“.\n'}${
        zavrena ? 'Registrace je vypnutá, dovnitř se dostane jen ten, kdo už účet má.' : mailJde ? 'Účet si může založit kdokoli, kdo potvrdí svůj e-mail. Vypnete to v nastavení řádkem REGISTRACE=vypnuta.' : `Nové účty z internetu založit nejde, protože nejsou zapnuté e-maily. Zapnete je dvojklikem na ${NAST_KLIK}.`}${
        !zavrena && !process.env.KONTAKT ? `\nNež adresu dáte ostatním, vyplňte v nastavení PROVOZOVATEL a KONTAKT, ukážou se na stránce ${url}/soukromi.` : ''}\nWeb funguje, jen když je tento počítač zapnutý a nespí. Zavřením okna ho vypnete.\n`);
      naposledy = url;
    },
  });
}
