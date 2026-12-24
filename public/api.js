// Když mezitím na serveru naběhla nová verze, otevřená stránka se při nejbližším přechodu načte znovu
const MOJE = new URL(import.meta.url).searchParams.get('v'); let naServeru = MOJE;
export function zastarala() {
  if (!MOJE || !naServeru || naServeru === MOJE) return false;
  try { if (sessionStorage.getItem('hc-obnoveno') === naServeru) return false; sessionStorage.setItem('hc-obnoveno', naServeru); return true; } catch { return false; }
}
export async function api(metoda, cesta, telo) {
  let r;
  try {
    r = await fetch('/api/' + cesta, { method: metoda, headers: metoda === 'GET' ? {} : { 'content-type': 'application/json' }, body: metoda === 'GET' ? undefined : JSON.stringify(telo ?? {}) });
  } catch { throw Object.assign(new Error('Jste bez připojení. Zkuste to znovu, až budete online.'), { kod: 0 }); }
  naServeru = r.headers.get('x-web') ?? naServeru;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.chyba || 'Něco se pokazilo.'), { kod: r.status });
  return d;
}
