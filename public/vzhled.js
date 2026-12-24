// Vzhled nastavíme dřív, než se stránka poprvé vykreslí, jinak by probliklo světlo.
// data-vzhled = co si člověk vybral, data-tema = co z toho vyšlo; styly se řídí jen druhým z nich.
(() => {
  const d = document.documentElement, tma = matchMedia('(prefers-color-scheme: dark)'), KLIC = 'hc-vzhled';
  const urci = () => { const v = d.dataset.vzhled || (/^(light|dark)$/.test(d.dataset.theme) ? d.dataset.theme : tma.matches ? 'dark' : 'light'); if (d.dataset.tema !== v) d.dataset.tema = v; };
  try {
    const v = localStorage.getItem(KLIC);
    if (v === 'light' || v === 'dark') d.dataset.vzhled = v;
    if (localStorage.getItem('hc-jazyk') === 'en') d.lang = 'en';
  } catch { /* bez úložiště */ }
  urci();
  // Pohyb: data-pohyb = 'ano' nebo 'ne'. Bez vlastní volby platí nastavení zařízení (Windows: Usnadnění, Vizuální efekty, Efekty animací).
  const klid = matchMedia('(prefers-reduced-motion: reduce)'), POHYB = 'hc-pohyb', volba = () => { try { const v = localStorage.getItem(POHYB); return v === 'ano' || v === 'ne' ? v : ''; } catch { return ''; } };
  let pohyb = volba();
  const urciPohyb = () => { d.dataset.pohyb = pohyb || (klid.matches ? 'ne' : 'ano'); };
  urciPohyb(); klid.addEventListener?.('change', urciPohyb);
  window.pohyb = { get volba() { return pohyb; }, get zarizeniNechce() { return klid.matches; }, nastav(v) { pohyb = v; try { if (v) localStorage.setItem(POHYB, v); else localStorage.removeItem(POHYB); } catch { /* bez úložiště */ } urciPohyb(); } };
  tma.addEventListener?.('change', urci);
  // Prohlížeč ukázek mění vzhled stránky za běhu; platí, jen když si člověk nevybral sám
  new MutationObserver(urci).observe(d, { attributeFilter: ['data-theme'] });
  // Volba se uloží hned, samotná výměna barev může počkat na přechod
  window.nastavVzhled = (v, prechod = f => f()) => {
    try { if (v) localStorage.setItem(KLIC, v); else localStorage.removeItem(KLIC); } catch { /* bez úložiště */ }
    prechod(() => { if (v) d.dataset.vzhled = v; else delete d.dataset.vzhled; urci(); });
  };
})();
