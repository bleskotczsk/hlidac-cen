// Zveřejnění domácí aplikace na internetu přes Cloudflare Tunnel: spojení vychází z počítače ven, na routeru se nic nenastavuje
// a adresa domácnosti zůstane návštěvníkům skrytá. Bez klíče dostane aplikace dočasnou adresu, s klíčem běží na vlastní doméně.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin', VYDANI = 'https://github.com/cloudflare/cloudflared/releases/latest';
/** Klíč tunelu. Cloudflare ho ukazuje uvnitř celého příkazu, tak ho z něj umíme vyzobnout. */
export const tokenZ = s => /eyJ[\w+/=-]{40,}/.exec(s ?? '')?.[0] ?? null;
/** „hlidac.example.cz/“ i „https://hlidac.example.cz“ je tatáž adresa. */
export function adresaZ(s) {
  s = (s ?? '').trim(); if (!s) return null;
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); return u.origin; } catch { return null; }
}
export const docasnaZ = s => /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(s)?.[0] ?? null;
export function souborPro(platforma = process.platform, arch = process.arch) {
  if (platforma === 'win32') return `cloudflared-windows-${arch === 'ia32' ? '386' : 'amd64'}.exe`;
  if (platforma === 'darwin') return `cloudflared-darwin-${arch === 'arm64' ? 'arm64' : 'amd64'}.tgz`;
  return `cloudflared-linux-${{ x64: 'amd64', arm64: 'arm64', arm: 'armhf', ia32: '386' }[arch] ?? 'amd64'}`;
}
const jde = p => spawnSync(p, ['--version'], { stdio: 'ignore', timeout: 2e4 }).status === 0;

/** Program cloudflared: vlastní z PATH, dřív stažený, nebo ho stáhneme z oficiálního vydání Cloudflare na GitHubu a ověříme otisk. */
export async function najdiCloudflared(slozka, rekni = () => {}) {
  if (process.env.CLOUDFLARED) return process.env.CLOUDFLARED;
  const cil = path.join(slozka, WIN ? 'cloudflared.exe' : 'cloudflared'), stary = () => Date.now() - fs.statSync(cil).mtimeMs > 60 * 864e5, mam = fs.existsSync(cil);
  if (mam && !stary() && jde(cil)) return cil;
  if (!mam && jde('cloudflared')) return 'cloudflared';
  try {
    rekni(mam ? 'Stahuji novější verzi programu Cloudflare Tunnel…' : 'Stahuji program Cloudflare Tunnel (asi 55 MB), stačí to jednou…');
    const jmeno = souborPro(), r = await fetch(`${VYDANI}/download/${jmeno}`, { signal: AbortSignal.timeout(6e5) }); if (!r.ok) throw new Error(`stažení odpovědělo ${r.status}`);
    const d = Buffer.from(await r.arrayBuffer()), otisk = await otiskZGitHubu(jmeno);
    if (otisk && crypto.createHash('sha256').update(d).digest('hex') !== otisk) throw new Error('stažený soubor nesouhlasí s otiskem od Cloudflare');
    const novy = cil + '.novy';
    if (MAC) { fs.writeFileSync(cil + '.tgz', d); const t = spawnSync('tar', ['-xzf', cil + '.tgz', '-C', slozka]); fs.rmSync(cil + '.tgz', { force: true }); if (t.status) throw new Error('soubor nejde rozbalit'); fs.chmodSync(cil, 0o755); const ted = new Date(); fs.utimesSync(cil, ted, ted); }
    else { fs.writeFileSync(novy, d, { mode: 0o755 }); fs.renameSync(novy, cil); }
    if (!jde(cil)) throw new Error('stažený program nejde spustit, možná ho blokuje antivirus');
    return cil;
  } catch (e) { if (mam && jde(cil)) return cil; throw e; }
}
async function otiskZGitHubu(jmeno) {
  try {
    const r = await fetch('https://api.github.com/repos/cloudflare/cloudflared/releases/latest', { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15e3) });
    return /^sha256:([0-9a-f]{64})$/.exec((await r.json()).assets?.find(a => a.name === jmeno)?.digest ?? '')?.[1] ?? null;
  } catch { return null; } // GitHub otisk neposlal; soubor i tak přišel šifrovaně z oficiální adresy
}

const spi = ms => new Promise(r => setTimeout(r, ms).unref());
/** Spustí tunel a drží ho při životě. „venku(url, overeno)“ zavolá pokaždé, když aplikace dostane adresu. */
export function otevriTunel({ program, port, token, adresa, over, rekni, venku, cekani = 5e3, kontrola = 3e5 }) {
  let dite = null, konec = false, padu = 0, radky = [];
  const zavri = () => { konec = true; dite?.kill(); };
  process.on('exit', zavri);
  process.on('SIGHUP', () => process.exit(0)); // zavřené okno ve Windows; bez toho by tunel mohl běžet dál
  const spust = () => {
    if (konec) return;
    const d = dite = spawn(program, token ? ['tunnel', '--no-autoupdate', 'run'] : ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port}`], { stdio: ['ignore', 'pipe', 'pipe'], env: token ? { ...process.env, TUNNEL_TOKEN: token } : process.env });
    let url = token ? adresa : null, pripojeno = false, ohlaseno = false, zbytek = '';
    const cti = b => {
      const l = (zbytek + b).split('\n'); zbytek = l.pop().slice(-2000);
      for (const r of l) { url ??= docasnaZ(r); if (/Registered tunnel connection/.test(r)) pripojeno = true; if (/\b(ERR|FTL)\b/.test(r)) radky = [...radky.slice(-2), r.replace(/^\S+\s+/, '').slice(0, 220)]; }
      if (url && pripojeno && !ohlaseno) { ohlaseno = true; ohlas(d, url); }
    };
    d.stdout.on('data', cti); d.stderr.on('data', cti);
    let po = false; const skoncil = e => {
      if (po || konec) return; po = true; if (dite === d) dite = null; if (e) radky.push(e.message);
      const za = Math.min(3e5, cekani * 2 ** padu++);
      rekni(`Spojení s Cloudflare se přerušilo${radky.length ? ` (${radky.at(-1)})` : ''}. Zkusím to znovu za ${Math.max(1, Math.round(za / 1e3))} s, doma aplikace běží dál.`);
      setTimeout(spust, za).unref();
    };
    d.on('error', skoncil); d.on('exit', () => skoncil());
  };
  async function ohlas(d, url) {
    let ok = false; const zije = () => !konec && dite === d;
    // Nová adresa se na internetu rozkřikne za pár vteřin. Kdybychom se zeptali hned, počítač by si pamatoval, že neexistuje.
    for (let i = 0; i < 8 && zije() && !ok; i++) { await spi(cekani); ok = await over(url); }
    if (!zije()) return;
    if (ok) { padu = 0; radky = []; }
    venku(url, ok);
    // Po delším výpadku internetu může dočasná adresa zaniknout, i když program běží dál
    for (let chyb = 0; zije();) { await spi(kontrola); if (!zije()) return; if (await over(url)) { chyb = 0; padu = 0; if (!ok) { ok = true; rekni(`Adresa ${url} už odpovídá.`); } } else if (++chyb >= 3) { d.kill(); return; } }
  }
  spust();
  return { zavri, get pid() { return dite?.pid; } };
}
