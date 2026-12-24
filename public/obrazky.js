// Obrázky, které teprve dorazí. V balíčku ukázky je „k:…“ náhled na kartu, „n:…“ náhled barvy, „f:…“ velká fotka a „l:…“ logo obchodu;
// nasazená aplikace používá běžné adresy a tenhle soubor pro ni nic nedělá.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const obr = (src, alt = '', at = '') => /^[fkln]:/.test(src) ? `<img data-o="${esc(src)}" alt="${esc(alt)}" ${at}>` : `<img src="${esc(src)}" alt="${esc(alt)}" referrerpolicy="no-referrer" ${at}>`;
let nacti = null, hlidac = null, videnych = 0, dalsi = [];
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
  // Nejdřív fotky, které jsou vidět; ty těsně pod okrajem počkají, ať jim na pomalé síti neubírají rychlost
  const hned = i => { videnych++; vloz(i).finally(() => { if (!--videnych) for (const x of dalsi.splice(0)) vloz(x); }); };
  hlidac = 'IntersectionObserver' in window ? new IntersectionObserver(l => {
    const blizko = l.filter(z => z.isIntersecting), videt = blizko.filter(({ boundingClientRect: r }) => r.top < innerHeight && r.bottom > 0 && r.left < innerWidth && r.right > 0);
    for (const z of videt) { hlidac.unobserve(z.target); hned(z.target); }
    for (const z of blizko) if (!videt.includes(z)) { hlidac.unobserve(z.target); if (videnych) dalsi.push(z.target); else vloz(z.target); }
  }, { rootMargin: '500px 200px' }) : null;
}
