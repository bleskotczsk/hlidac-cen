// Když mezitím na serveru naběhla nová verze, otevřená stránka se při nejbližším přechodu načte znovu
const MOJE = new URL(import.meta.url).searchParams.get('v'); let naServeru = MOJE;
export function zastarala() {
  if (!MOJE || !naServeru || naServeru === MOJE) return false;
  try { if (sessionStorage.getItem('hc-obnoveno') === naServeru) return false; sessionStorage.setItem('hc-obnoveno', naServeru); return true; } catch { return false; }
}
/** Uloženou kopii úvodní stránky zahodíme, ať se po novém načtení ukáže už nová verze. */
export async function obnovStranku() {
  try { for (const k of await caches.keys()) await (await caches.open(k)).delete('/'); } catch { /* bez uložené kopie */ }
  location.reload();
}
const VYPNUTO = 'Aplikace teď neodpovídá. Zkuste to za chvíli.';
// Co jen čte, zkusíme při výpadku spojení nebo restartu serveru ještě jednou. Co něco zakládá nebo maže, nikdy.
const CTENI = /^(hledani|naseptavac|oddeleni|vyrobek|ceny|historie|navic|podobne|recenze)$/;
export async function api(metoda, cesta, telo) {
  try { return await posli(metoda, cesta, telo); } catch (e) {
    if (!e.zkusZnovu || metoda !== 'GET' && !CTENI.test(cesta)) throw e;
    await new Promise(ok => setTimeout(ok, 700)); return posli(metoda, cesta, telo);
  }
}
async function posli(metoda, cesta, telo) {
  let r;
  try {
    r = await fetch('/api/' + cesta, { method: metoda, headers: metoda === 'GET' ? {} : { 'content-type': 'application/json' }, body: metoda === 'GET' ? undefined : JSON.stringify(telo ?? {}) });
  } catch { throw Object.assign(new Error(navigator.onLine === false ? 'Jste bez připojení. Zkuste to znovu, až budete online.' : VYPNUTO), { kod: 0, zkusZnovu: navigator.onLine !== false }); }
  naServeru = r.headers.get('x-web') ?? naServeru;
  const d = await r.json().catch(() => ({}));
  // Chybu bez vysvětlení posílá Cloudflare: server se restartuje, nebo (u domácího provozu) je vypnutý počítač
  if (!r.ok && !d.chyba && r.status > 500) d.chyba = VYPNUTO;
  if (!r.ok) throw Object.assign(new Error(d.chyba || 'Něco se pokazilo.'), { kod: r.status, zkusZnovu: r.status === 502 || r.status === 503 && !/limit/.test(d.chyba) });
  return d;
}
