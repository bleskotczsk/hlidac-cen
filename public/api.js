export async function api(metoda, cesta, telo) {
  let r;
  try {
    r = await fetch('/api/' + cesta, { method: metoda, headers: metoda === 'GET' ? {} : { 'content-type': 'application/json' }, body: metoda === 'GET' ? undefined : JSON.stringify(telo ?? {}) });
  } catch { throw Object.assign(new Error('Jste bez připojení. Zkuste to znovu, až budete online.'), { kod: 0 }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.chyba || 'Něco se pokazilo.'), { kod: r.status });
  return d;
}
