// Obrázky, které teprve dorazí. V balíčku ukázky je „k:…“ náhled na kartu, „n:…“ náhled barvy, „f:…“ velká fotka a „l:…“ logo obchodu;
// nasazená aplikace používá běžné adresy a tenhle soubor pro ni nic nedělá.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const obr = (src, alt = '', at = '') => /^[fkln]:/.test(src) ? `<img data-o="${esc(src)}" alt="${esc(alt)}" ${at}>` : `<img src="${esc(src)}" alt="${esc(alt)}" referrerpolicy="no-referrer" ${at}>`;
let nacti = null, hlidac = null;
const vloz = async i => {
  const k = i.dataset.o; if (!k) return;
  i.removeAttribute('data-o');
  try { i.src = await nacti(k); } catch { i.dispatchEvent(new Event('error')); }
};
/** Najde nové obrázky na stránce a načte ty, ke kterým se člověk blíží. Fotky v galerii bereme hned všechny. */
export function dohledejObrazky(koren = document) {
  if (!nacti) return;
  for (const i of koren.querySelectorAll('img[data-o]')) { if (i.closest('.galerie') || !hlidac) vloz(i); else hlidac.observe(i); }
}
export function zapniObrazky(funkce) {
  if (!funkce) return;
  nacti = funkce;
  hlidac = 'IntersectionObserver' in window ? new IntersectionObserver(l => { for (const z of l) if (z.isIntersecting) { hlidac.unobserve(z.target); vloz(z.target); } }, { rootMargin: '500px 200px' }) : null;
}
