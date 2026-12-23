// Texty aplikace. Klíčem je česká věta; angličtina leží v en.js a stahuje se, jen když si ji člověk zapne. Sdílí server i prohlížeč.
let sl = null;
export const jazyk = () => sl ? 'en' : 'cs';
export const misto = () => sl ? 'en-GB' : 'cs-CZ';
/** t('Uloženo.') nebo t`Nalezeno: ${n}.` */
export function t(s, ...v) {
  const klic = typeof s === 'string' ? s : s.reduce((a, b, i) => `${a}{${i - 1}}${b}`), text = sl?.VETY[klic] ?? klic;
  return v.length ? text.replace(/\{(\d)\}/g, (_, i) => v[i]) : text;
}
export const sklon = (n, a, b, c) => `${n.toLocaleString(misto())} ${t(n === 1 ? a : n > 1 && n < 5 && !sl ? b : c)}`;
export const tKategorie = k => sl?.KATEGORIE[k] ?? k;
/** „kosmicky oranžový“ → „cosmic orange“; název s neznámým slovem necháme, jak je. */
export function tBarva(s) {
  if (!sl) return s;
  let zna = false;
  const r = s.replace(/\p{L}+/gu, w => { const p = w === 'S' || w === 'A' ? null : sl.BARVY[w.toLowerCase()]; if (p) zna = true; return p ?? w; });
  return zna && !/[^\x00-\x7f–−×\u00a0]/.test(r) ? r[0].toUpperCase() + r.slice(1) : s;
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Hotový český text (hláška serveru, uložené upozornění) přeloží po větách. */
export function preloz(s, d = sl) {
  if (!d || !s) return s;
  const cele = d.HLASKY[s] ?? d.VETY[s]; if (cele) return cele;
  d.vzory ??= Object.entries(d.HLASKY).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [new RegExp(esc(k).replace(/\\\{\d\\\}/g, '(.+?)').replace(/\\\.$/, '\\.(?=\\s|$)'), 'g'), v]);
  for (const [re, v] of d.vzory) s = s.replace(re, (...m) => v.replace(/\{(\d)\}/g, (_, i) => m[Number(i) + 1]));
  return s.replace(/(\d{1,3}(?:[\u00a0\u202f]?\d{3})*)(?:,(\d+))?(?=\s?(?:Kč|€))/g, (_, a, b) => a.replace(/\D/g, '').replace(/\B(?=(\d{3})+$)/g, ',') + (b ? '.' + b : '')).replace(/(\d)\s%/g, '$1%');
}

// Anglický dotaz přeložíme na česká slova, katalog je celý česky
const kmen = w => w.replace(/ies$/, 'y').replace(/(ch|sh|x|ss)es$/, '$1').replace(/([^s])s$/, '$1'), klic = l => l.map(kmen).join(' ');
export function naCesky(dotaz) {
  if (!sl) return dotaz;
  sl.hledej ??= new Map([...Object.entries(sl.KATEGORIE).map(([cs, en]) => [en, cs]), ...Object.entries(sl.HLEDANI)].map(([en, cs]) => [klic(en.toLowerCase().match(/[a-z0-9-]+/g) ?? []), cs.toLowerCase()]));
  const w = dotaz.trim().split(/\s+/), out = [];
  for (let i = 0; i < w.length;) {
    let n = Math.min(5, w.length - i), nasel;
    for (; n > 0 && !(nasel = sl.hledej.get(klic(w.slice(i, i + n).map(x => x.toLowerCase())))); n--);
    out.push(nasel ?? w[i]); i += n || 1;
  }
  return out.join(' ');
}

export const nactiSlovnik = () => import('./en.js');
export async function nastavJazyk(j) { sl = j === 'en' ? { ...await nactiSlovnik() } : null; if (typeof document !== 'undefined') document.documentElement.lang = jazyk(); }
const KL = 'hc-jazyk';
export const ulozenyJazyk = () => { try { return localStorage.getItem(KL); } catch { return null; } };
export const ulozJazyk = j => { try { localStorage.setItem(KL, j); } catch { /* bez úložiště */ } };
// Bez připojení se slovník nemusí stáhnout, pak zůstane čeština
if (typeof document !== 'undefined' && ulozenyJazyk() === 'en') await nastavJazyk('en').catch(() => {});
