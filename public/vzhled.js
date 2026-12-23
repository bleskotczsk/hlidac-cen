// Zvolený vzhled nastavíme dřív, než se stránka poprvé vykreslí, jinak by probliklo světlo
try {
  const v = localStorage.getItem('hc-vzhled');
  if (v === 'light' || v === 'dark') document.documentElement.dataset.vzhled = v;
  if (localStorage.getItem('hc-jazyk') === 'en') document.documentElement.lang = 'en';
} catch { /* bez úložiště */ }
