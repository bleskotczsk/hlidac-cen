// Vytažení ceny z HTML: JSON-LD → meta značky → mikrodata → text zapamatovaný podle ceny od uživatele.
export function cislo(s) {
  if (typeof s === 'number') return s > 0 && isFinite(s) ? s : null;
  if (s == null) return null;
  let t = String(s).replace(/&nbsp;|&#160;|[\s\u00a0\u202f]/g, '').replace(/,[-–—]+/g, '').match(/\d[\d.,]*/)?.[0];
  if (!t) return null;
  t = t.replace(/[.,]+$/, '');
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0 || d >= 0) {
    const z = c >= 0 ? ',' : '.', casti = t.split(z);
    // "12.990" i "12,990" jsou v Česku tisíce; "12,9" a "12.90" haléře
    t = casti.length > 2 || casti.at(-1).length === 3 ? casti.join('') : casti.join('.');
  }
  const n = Number(t);
  return n > 0 && isFinite(n) ? Math.round(n * 100) / 100 : null;
}
// Strojová hodnota ("1299.000") má vždy tečku jako desetinnou
const strojove = v => /^\s*\d+(\.\d+)?\s*$/.test(String(v)) ? cislo(Number(v)) : cislo(v);

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', deg: '°', times: '×', reg: '®', trade: '™', euro: '€', bdquo: '„', ldquo: '“', rdquo: '”', sup2: '²', frac12: '½' };
export const odent = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const k = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return k > 0 && k <= 0x10ffff ? String.fromCodePoint(k) : m;
});
const attr = (tag, a) => {
  const m = tag.match(new RegExp(`\\s${a}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? odent(m[1] ?? m[2] ?? m[3]) : null;
};
const pole = x => x == null ? [] : Array.isArray(x) ? x : [x];
const jeTyp = (o, re) => pole(o?.['@type']).some(t => re.test(t));

function* projdi(o, hloubka = 0) {
  if (!o || typeof o !== 'object' || hloubka > 8) return;
  if (Array.isArray(o)) { for (const x of o) yield* projdi(x, hloubka + 1); return; }
  if (jeTyp(o, /(^|\/)(Product|ProductGroup|Service|Trip|Flight|Event|TouristTrip|HotelRoom|SoftwareApplication)$/i)) { yield o; return; }
  for (const [k, v] of Object.entries(o)) {
    // Související zboží na stránce nesmí přebít to hlavní
    if (/^(isRelatedTo|isSimilarTo|itemListElement|review)$/.test(k)) continue;
    yield* projdi(v, hloubka + 1);
  }
}

function zNabidek(p) {
  const nab = [];
  for (const v of [p, ...pole(p.hasVariant)]) for (const o of pole(v.offers)) {
    const vnitrni = o.lowPrice ?? o.price;
    const specs = pole(o.priceSpecification);
    const prodejni = specs.find(s => !/ListPrice|StrikethroughPrice/i.test(s.priceType ?? '') && s.price != null);
    const cena = strojove(vnitrni ?? prodejni?.price ?? pole(o.offers).map(x => strojove(x.price)).filter(Boolean).sort((a, b) => a - b)[0]);
    if (!cena) continue;
    const list = specs.find(s => /ListPrice|StrikethroughPrice/i.test(s.priceType ?? ''));
    nab.push({ cena, mena: o.priceCurrency ?? prodejni?.priceCurrency, puvodni: strojove(list?.price), sklad: o.availability ? !/OutOfStock|SoldOut|Discontinued/i.test(o.availability) : null });
  }
  const naSklade = nab.filter(x => x.sklad !== false);
  return (naSklade.length ? naSklade : nab).sort((a, b) => a.cena - b.cena)[0];
}

export const naText = html => odent(html
  .replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')).replace(/[\s\u00a0\u202f]+/g, ' ');

const CENA_RE = /(\d{1,3}(?:[ .]\d{3})+|\d+)(?:,(\d{1,2}|[-–—]+))?\s*(Kč|CZK|€|EUR)/gi;
const cenyVTextu = text => [...text.matchAll(CENA_RE)].map(m => ({
  cena: cislo(m[1] + (m[2] ? ',' + m[2] : '')), mena: /€|EUR/i.test(m[3]) ? 'EUR' : 'CZK', i: m.index,
}));
const klic = s => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');

/** Zapamatuje si text před cenou, kterou uživatel na stránce vidí. */
export function najdiKotvu(html, cena) {
  const text = naText(html);
  const m = cenyVTextu(text).find(x => x.cena === cena);
  if (!m) return null;
  const pred = klic(text.slice(Math.max(0, m.i - 40), m.i));
  const poradi = cenyVTextu(text).filter(x => x.i <= m.i && klic(text.slice(Math.max(0, x.i - 40), x.i)) === pred).length - 1;
  return { pred, poradi };
}

/** Co obchod o ceně říká v textu: zda platí jen s kódem a jaké 30denní minimum ze zákona uvádí. */
function doplnky(html, cena) {
  const text = naText(html);
  const po = re => { const m = re.exec(text); return m && cenyVTextu(text.slice(m.index + m[0].length, m.index + m[0].length + 60))[0]?.cena; };
  return {
    kod: po(/cena s k[óo]dem:?/i) === cena,
    min30: po(/nejnižší cena (?:za|v) posledních 30 dn(?:í|ech|ů)/i) ?? null,
  };
}

export function vytahni(html, kotva = null) {
  const r = najdiCenu(html, kotva);
  return r && { ...r, ...doplnky(html, r.cena) };
}

function najdiCenu(html, kotva) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  const meta = (...jmena) => {
    for (const j of jmena) for (const t of metas)
      if ((attr(t, 'property') ?? attr(t, 'name') ?? attr(t, 'itemprop')) === j && attr(t, 'content')) return attr(t, 'content');
    return null;
  };
  let nazev = meta('og:title') ?? odent(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '');
  nazev = nazev.replace(/\s+/g, ' ').trim().slice(0, 160);
  const vysl = (r, zpusob) => ({ nazev, mena: 'CZK', puvodni: null, sklad: null, ...r, mena: (r.mena || 'CZK').toUpperCase(), zpusob });

  if (kotva) {
    const text = naText(html);
    const m = cenyVTextu(text).filter(x => klic(text.slice(Math.max(0, x.i - 40), x.i)) === kotva.pred)[kotva.poradi];
    return m ? vysl({ cena: m.cena, mena: m.mena }, 'text') : null;
  }

  for (const [, json] of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(json.trim().replace(/^<!\[CDATA\[|\]\]>$/g, '').replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; }
    for (const p of projdi(data)) {
      const n = zNabidek(p);
      if (n) return vysl({ ...n, nazev: typeof p.name === 'string' ? odent(p.name).slice(0, 160) : nazev }, 'json-ld');
    }
  }
  const mc = strojove(meta('product:sale_price:amount', 'product:price:amount', 'og:price:amount'));
  if (mc) {
    const orig = strojove(meta('product:original_price:amount', 'product:price:amount'));
    return vysl({ cena: mc, puvodni: orig > mc ? orig : null, mena: meta('product:sale_price:currency', 'product:price:currency', 'og:price:currency') }, 'meta');
  }
  for (const m of html.matchAll(/<(\w+)\b[^>]*itemprop\s*=\s*["']?(?:price|lowPrice)["'\s>][^>]*>?([^<]*)/gi)) {
    const obs = attr(m[0], 'content');
    const cena = obs ? strojove(obs) : cislo(m[2]);
    if (cena) {
      const mt = html.match(/<\w+\b[^>]*itemprop\s*=\s*["']?priceCurrency["'\s>][^>]*/i)?.[0];
      return vysl({ cena, mena: mt && attr(mt, 'content') }, 'mikrodata');
    }
  }
  return null;
}
