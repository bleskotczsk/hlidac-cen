import { DEN, kc } from './cena.js';
import { t as preklad, misto } from './jazyk.js';
const NS = 'http://www.w3.org/2000/svg';
const el = (rodic, tag, at, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; rodic.append(e); return e; };
const den = t => new Date(t).toLocaleDateString(misto(), { day: 'numeric', month: 'numeric' });

/** Schodový graf: cena platí až do další změny. „extremy“ označí nejnižší a nejvyšší cenu, prvních „poMesicich“ bodů jsou celé měsíce. */
export function graf(box, h, { mena, dni = 90, zaklad = null, maly = false, cil = null, extremy = false, poMesicich = 0, doKdy = 0, animuj = true }) {
  const kresli = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    box.replaceChildren();
    const svg = el(box, 'svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': preklad`Vývoj ceny, nyní ${kc(h.at(-1)[1], mena)}` });
    const now = doKdy || Date.now(), od = Math.max(h[0][0], now - dni * DEN), rozsah = Math.max(now - od, DEN / 24);
    let body = h.filter(p => p[0] > od);
    const pred = h.filter(p => p[0] <= od).at(-1);
    if (pred) body = [[od, pred[1]], ...body];
    const ceny = body.map(p => p[1]);
    if (!maly && cil) ceny.push(cil);
    if (!maly && zaklad) ceny.push(zaklad);
    let lo = Math.min(...ceny), hi = Math.max(...ceny);
    const okraj = (hi - lo) * .15 || hi * .08; lo -= okraj; hi += okraj;
    const m = maly ? { l: 2, r: 6, t: 4, b: 4 } : { l: 4, r: 10, t: 12 + 19 * ((zaklad ? 1 : 0) + (cil ? 1 : 0)) + (extremy ? 14 : 0), b: 26 + (extremy ? 18 : 0) };
    const x = t => m.l + (t - od) / rozsah * (W - m.l - m.r), y = c => m.t + (hi - c) / (hi - lo) * (H - m.t - m.b);
    if (!maly) {
      for (let i = 0; i < 4; i++) {
        const c = lo + (hi - lo) * (i + .5) / 4;
        el(svg, 'line', { x1: m.l, x2: W - m.r, y1: y(c), y2: y(c), class: 'g-mriz' });
      }
      const n = Math.max(2, Math.min(5, Math.floor(W / 130)));
      for (let i = 0; i < n; i++) el(svg, 'text', { x: m.l + (W - m.l - m.r) * i / (n - 1), y: H - 6, 'text-anchor': i ? i === n - 1 ? 'end' : 'middle' : 'start', class: 'g-popis' }, i === n - 1 ? Date.now() - now < DEN ? preklad('dnes') : den(now) : dni > 200 ? new Date(od + rozsah * i / (n - 1)).toLocaleDateString(misto(), { month: 'short', year: 'numeric' }) : den(od + rozsah * i / (n - 1)));
      // Legenda je nad grafem, aby popisky nikdy neležely na čáře ceny
      let radek = 14;
      const vodorovna = (c, t, tr) => {
        el(svg, 'line', { x1: m.l, x2: W - m.r, y1: y(c), y2: y(c), class: tr });
        el(svg, 'line', { x1: m.l, x2: m.l + 24, y1: radek - 4, y2: radek - 4, class: tr });
        el(svg, 'text', { x: m.l + 32, y: radek, class: 'g-popis g-silny' }, t);
        radek += 19;
      };
      if (zaklad) vodorovna(zaklad, preklad`Nejnižší za 30 dní před zlevněním: ${kc(zaklad, mena)}`, 'g-min');
      if (cil) vodorovna(cil, preklad`Váš cíl: ${kc(cil, mena)}`, 'g-cil');
    }
    const d = body.map(([t, c], i) => i ? `H${x(t)}V${y(c)}` : `M${x(t)} ${y(c)}`).join('') + `H${x(now)}`;
    if (!maly) { // jemná výplň pod čarou
      const id = 'g' + Math.random().toString(36).slice(2), g = el(el(svg, 'defs', {}), 'linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
      el(g, 'stop', { offset: 0, class: 'g-vypln' }); el(g, 'stop', { offset: 1, class: 'g-vypln', 'stop-opacity': 0 });
      el(svg, 'path', { d: `${d}V${H - m.b}H${x(body[0][0])}Z`, fill: `url(#${id})`, class: 'g-vypl' });
    }
    el(svg, 'path', { d, class: 'g-cara', pathLength: 1 });
    const k = el(svg, 'circle', { cx: x(now), cy: y(h.at(-1)[1]), r: maly ? 4 : 6, class: 'g-bod' });
    if (maly) return;
    if (extremy) {
      let a = 0, b = 0; body.forEach((p, i) => { if (p[1] <= body[a][1]) a = i; if (p[1] >= body[b][1]) b = i; });
      if (body[a][1] < body[b][1]) for (const [i, t, tr, dy] of [[a, 'nejlevnější', 'g-lo', 20], [b, 'nejdražší', 'g-hi', -12]]) {
        const kx = (x(body[i][0]) + x(body[i + 1]?.[0] ?? now)) / 2, ky = y(body[i][1]);
        el(svg, 'circle', { cx: kx, cy: ky, r: 6, class: tr });
        const s = el(svg, 'text', { x: kx, y: ky + dy, 'text-anchor': 'middle', class: 'g-popis g-silny g-obrys' }, `${preklad(t)} ${kc(body[i][1], mena)}`), pul = s.getComputedTextLength() / 2;
        s.setAttribute('x', Math.max(m.l + pul, Math.min(W - m.r - pul, kx)));
      }
    }
    const osa = el(svg, 'line', { y1: m.t, y2: H - m.b, class: 'g-osa', visibility: 'hidden' });
    const tip = document.createElement('div'); tip.className = 'g-tip'; tip.hidden = true; box.append(tip);
    const ukaz = e => {
      const px = Math.max(m.l, Math.min(W - m.r, e.clientX - box.getBoundingClientRect().left));
      const t = od + (px - m.l) / (W - m.l - m.r) * rozsah, p = body.filter(b => b[0] <= t).at(-1) ?? body[0];
      osa.setAttribute('x1', px); osa.setAttribute('x2', px); osa.setAttribute('visibility', 'visible');
      k.setAttribute('cx', px); k.setAttribute('cy', y(p[1]));
      tip.hidden = false; tip.textContent = `${p[0] < (h[poMesicich]?.[0] ?? Infinity) && poMesicich ? new Date(t).toLocaleDateString(misto(), MESIC) : den(t)}  ${kc(p[1], mena)}`;
      tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
    };
    svg.onpointermove = svg.onpointerdown = ukaz;
    svg.onpointerleave = () => { tip.hidden = true; osa.setAttribute('visibility', 'hidden'); k.setAttribute('cx', x(now)); k.setAttribute('cy', y(h.at(-1)[1])); };
  };
  const ro = new ResizeObserver(kresli); ro.observe(box);
  // Čára se nakreslí, až když je graf vidět, a jen jednou
  if (!maly && animuj && window.IntersectionObserver) { const io = new IntersectionObserver(l => { if (!l.at(-1).isIntersecting) return; io.disconnect(); box.classList.add('kresli'); setTimeout(() => box.classList.remove('kresli'), 600); }); io.observe(box); }
}

const MESIC = { month: 'long', year: 'numeric' }, DATUM = { day: 'numeric', month: 'numeric', year: 'numeric' };
/** Kdy cena platila: u starších dat známe jen měsíc, u posledních týdnů i dny. */
export function obdobi(body, poMesicich, i) {
  const c = body[i][1]; let a = i, b = i;
  while (body[a - 1]?.[1] === c) a--;
  while (body[b + 1]?.[1] === c) b++;
  const f = k => new Date(body[k][0]).toLocaleDateString(misto(), k < poMesicich ? MESIC : DATUM), od = f(a), doo = f(b);
  return od === doo ? od : preklad`${od} až ${b === body.length - 1 ? preklad('dnes') : doo}`;
}
/** Shrnutí roku: kdy bylo zboží nejlevnější a nejdražší. Při shodě vybírá naposledy. */
export function rok({ body, poMesicich }, dnes, now = Date.now()) {
  const h = body.map(b => [...b]);
  if (dnes && h.at(-1)[1] !== dnes) h.push([Math.max(now - 6e4, h.at(-1)[0] + 1), dnes]);
  let lo = 0, hi = 0;
  h.forEach((b, i) => { if (b[1] <= h[lo][1]) lo = i; if (b[1] >= h[hi][1]) hi = i; });
  const mesice = new Map();
  for (const [t, c] of h) { const k = new Date(t).toLocaleDateString(misto(), MESIC), m = mesice.get(k) ?? mesice.set(k, [c, c]).get(k); m[0] = Math.min(m[0], c); m[1] = Math.max(m[1], c); }
  return { h, poMesicich, lo, hi, min: h[lo][1], max: h[hi][1], ted: h.at(-1)[1], kdyMin: obdobi(h, poMesicich, lo), kdyMax: obdobi(h, poMesicich, hi), od: h[0][0], mesice: [...mesice] };
}
