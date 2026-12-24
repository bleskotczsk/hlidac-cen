// Varianty výrobku: z názvů typu „12/256 GB Titanium Black“ pozná paměť, barvu nebo velikost. Sdílí server i prohlížeč.
export const bezDia = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const PAMET = /(?:(\d+)\s*(?:GB)?\s*[/+]\s*)?(\d+)\s*(GB|TB)(?![a-z])/gi;
const VEL = /^(eu\s*)?[\d\s.,/x×]+(mm|cm|m|ml|l|kg|g|ks|"|”)?$|^(x{0,3}[sl]|m|\d?xl)$/i;
const KONF = /^(.{3,}?)\s+((?:x{0,3}s|m|x{0,3}l)(?:\/(?:x{0,3}s|m|x{0,3}l))?)$/i;
const SPOJ = /^(wi.?fi(?:\s*\+\s*(?:cellular|5g|lte|4g))?|5g|lte|4g|gps(?:\s*\+\s*cellular)?)(?=\s|$)\s*/i;
const BARVY = [['cern|inkoust|black|midnight|onyx|jetblack|obsidian|carbon', '#1b1b1d'], ['prirodni|natural|desert|pousst|piskov|bezov|beige|sand|cream|krem|latte', '#c9b79c'], ['vesmirne sed|graphite|grafit|sed|gr[ae]y|space|antracit', '#6d7075'], ['stribr|silver|platin|whitesilver', '#cfd3d6'],
  ['bil|white|starlight|hvezdn|porcelain', '#f6f5f0'], ['levandul|lavender|fialov|purple|violet|lilac', '#b7a3d9'], ['ultramarin', '#6f86e0'], ['modrozelen|teal|tyrkys|mint|aqua|ledove', '#6fb3ad'], ['modr|blue|navy|denim|ocean', '#3f6fae'], ['zelen|green|olive|khaki|salvej|sage', '#7f9f78'],
  ['ruzov|pink|rose|coral|korál', '#eeb4bf'], ['cerven|red|vinov|burgund', '#c62430'], ['oranz|orange|meden|copper', '#e0762d'], ['zlut|yellow|citrus|lemon', '#f0d75a'], ['zlat|gold|champagne', '#d8bd8a'], ['hned|brown|cokolad|mocha', '#7a5643']].map(([r, b]) => [new RegExp(r), b]);
/** Barva do puntíku u tlačítka; null, když název barvu neobsahuje. „modrý titan“ je modrý, samotný titan šedý. */
export const barva = s => { const t = bezDia(s); return BARVY.find(([r]) => r.test(t))?.[1] ?? (/titan/.test(t) ? '#8d8a84' : null); };

/** Číslo balíčku ukázky, ve kterém má výrobek nabídky a historii. Počítá se z adresy, takže ho nemusíme nikde hledat. */
export const balicek = (slug, kolik) => { let h = 2166136261; for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619); return (h >>> 0) % kolik + 1; };

export function rozeberVariantu(nazev) {
  let nej = null;
  for (const m of nazev.matchAll(PAMET)) { const gb = Number(m[2]) * (m[3].toUpperCase() === 'TB' ? 1024 : 1); if (!nej || gb > nej.gb) nej = { gb, text: `${m[2]} ${m[3].toUpperCase()}`, ram: m[1] ?? null, cele: m[0] }; }
  const zbytek = (nej ? nazev.replace(nej.cele, ' ') : nazev).replace(/^[\s,/+-]+|[\s,/+-]+$/g, '').replace(/\s+/g, ' ');
  return { gb: nej?.gb ?? null, pamet: nej?.text ?? null, ram: nej?.ram ?? null, zbytek };
}
/** „Obaly na gril“ jsou doplněk: hledané slovo stojí až za předložkou. Kategorie i kmeny slov jsou bez diakritiky a malými písmeny. */
export const jeDoplnek = (kategorie, kmeny) => {
  const m = /^\s*(.+?) (?:na|pro|k|ke|do) (.+)$/.exec(kategorie), ma = s => kmeny.some(w => (' ' + s).includes(' ' + w));
  return !!m && !ma(m[1]) && ma(m[2]);
};
export const cistyNazev = s => s.replace(/\s*\+\s*(zdarma|dárek).*$/i, '').replace(/\s+/g, ' ').trim();
/** Do hledání v obchodě jen podstatná část názvu: dlouhé dotazy obchody často nenajdou. */
export const dotazObchodu = s => cistyNazev(s).replace(/\([^)]*\)|(EU|CZ|svět)\s+distribuce/gi, ' ').split(/\s[-–/|]\s|, /)[0].split(/\s+/).filter(Boolean).slice(0, 8).join(' ') || cistyNazev(s);
/** Zpětné lomítko na začátku znamená u DuckDuckGo „otevři rovnou první výsledek“, takže člověk skončí na stránce zboží, ne na úvodu obchodu. */
export const prvniVysledek = (web, nazev) => `https://duckduckgo.com/?q=${encodeURIComponent(`\\site:${new URL(web).hostname.replace(/^www\./, '')} ${dotazObchodu(nazev)}`)}`;
// Kód výrobce v závorce nikomu nic neřekne, necháme ho jen tam, kde by se jinak dvě varianty nelišily
const kratce = s => s.replace(/\s*\([A-Z0-9/.-]{5,}\)/g, '').trim();
const nejlevnejsi = l => l.reduce((a, b) => (b.od ?? Infinity) < (a.od ?? Infinity) ? b : a);
const popisky = (l, f) => { const k = l.map(x => kratce(f(x))); return l.map((x, i) => k.filter(y => y === k[i]).length > 1 ? f(x) : k[i]); };
const druh = l => l.filter(x => barva(x)).length > l.length / 2 ? 'Barva' : l.filter(x => VEL.test(x)).length > l.length / 2 ? 'Velikost' : 'Provedení';

/** Skupiny tlačítek: [{nazev, volby: [{text, kod, od, vybrana, barva}]}]. Změna paměti drží barvu, když v ní existuje. */
export function skupiny(varianty, vybrana) {
  if (varianty.length < 2) return [];
  const v = varianty.map(x => ({ ...x, ...rozeberVariantu(x.nazev) })), ted = v.find(x => x.kod === vybrana) ?? v[0];
  const vypis = l => { const t = popisky(l, x => x.zbytek || x.nazev); return l.map((x, i) => ({ text: t[i] || x.nazev, kod: x.kod, od: x.od, vybrana: x.kod === ted.kod, barva: barva(t[i]) })); };
  if (v.filter(x => x.pamet).length <= v.length / 2) {
    // „černý řemínek S/M“: barva a velikost zvlášť, aby se jedna barva neopakovala
    for (const x of v) [, x.bez, x.vel] = KONF.exec(x.nazev) ?? [, x.nazev, ''];
    if (v.filter(x => x.vel && barva(x.bez)).length > v.length / 2) {
      const rada = (nazev, l, klic, drzi) => ({ nazev, volby: [...new Set(l.map(x => x[klic]))].map(t => { const k = l.filter(x => x[klic] === t); return { text: t || 'Univerzální', kod: (k.includes(ted) ? ted : k.find(x => x[drzi] === ted[drzi]) ?? nejlevnejsi(k)).kod, od: nejlevnejsi(k).od, vybrana: k.includes(ted), barva: klic === 'bez' ? barva(t) : null }; }) });
      const l = v.filter(x => x.bez === ted.bez), g = [rada('Barva', v, 'bez', 'vel')];
      if (l.length > 1) g.push(rada('Velikost', l, 'vel', 'bez'));
      return g;
    }
    const l = vypis(v), n = druh(l.map(x => x.text)), cislo = x => parseFloat(x.text.replace(/^eu\s*/i, '').replace(',', '.'));
    if (n === 'Velikost' && l.every(x => cislo(x) > 0)) l.sort((a, b) => cislo(a) - cislo(b));
    return [{ nazev: n, volby: l }];
  }
  // Různá operační paměť u stejného úložiště: 8/256 GB a 12/256 GB jsou dvě volby
  const vicRam = v.some(x => v.some(y => x.gb === y.gb && x.ram && y.ram && x.ram !== y.ram));
  for (const x of v) {
    x.stitek = !x.pamet ? 'Ostatní' : vicRam && x.ram ? `${x.ram} GB + ${x.pamet}` : x.pamet;
    x.spoj = SPOJ.exec(x.zbytek)?.[1].replace(/\u2011/g, '-') ?? '';
    if (x.spoj) x.zbytek = x.zbytek.replace(SPOJ, '');
  }
  const stejne = x => bezDia(kratce(x.zbytek)) === bezDia(kratce(ted.zbytek));
  // Volba v řadě vede na variantu, která se od zobrazené liší co nejméně
  const rada = (nazev, l, klic) => {
    const m = new Map();
    for (const x of l) m.has(x[klic]) ? m.get(x[klic]).push(x) : m.set(x[klic], [x]);
    return { nazev, volby: [...m].map(([text, k]) => ({ text: text || 'Základní', kod: (k.includes(ted) ? ted : k.find(x => stejne(x) && x.spoj === ted.spoj) ?? k.find(stejne) ?? nejlevnejsi(k)).kod, od: nejlevnejsi(k).od, vybrana: k.includes(ted), barva: null })) };
  };
  const g = [rada('Paměť', [...v].sort((a, b) => (a.gb ?? 1e9) - (b.gb ?? 1e9) || (a.ram ?? 0) - (b.ram ?? 0)), 'stitek')];
  let l = v.filter(x => x.stitek === ted.stitek);
  if (new Set(l.map(x => x.spoj)).size > 1) { g.push(rada('Připojení', l, 'spoj')); l = l.filter(x => x.spoj === ted.spoj); }
  if (l.length > 1 || l[0].zbytek) { const o = vypis(l); g.push({ nazev: druh(o.map(x => x.text)), volby: o }); }
  return g;
}
/** Paměti na kartu ve výsledcích: ['128 GB', '256 GB'] */
export const pameti = varianty => [...new Map(varianty.map(x => rozeberVariantu(x.nazev)).filter(x => x.pamet).sort((a, b) => a.gb - b.gb).map(x => [x.pamet, 1])).keys()];

export const slovaDotazu = s => [...new Set(bezDia(s).replace(/(\d+)\s*(gb|tb)(?![a-z])/g, '$1$2').match(/[a-z0-9]+/g) ?? [])];
/** Varianta, kterou člověk nejspíš myslel: „iphone 17 512gb modrý“ */
export function podleDotazu(dotaz, varianty) {
  const sl = slovaDotazu(dotaz).filter(w => w.length > 1), kmen = w => /\d/.test(w) || w.length < 5 ? w : w.slice(0, -1);
  let nej = null, nejB = 0;
  for (const v of varianty) {
    const t = slovaDotazu(v.nazev), b = sl.reduce((n, w) => n + (t.some(x => /\d/.test(w) ? x === w : x.startsWith(kmen(w))) ? /\d(gb|tb)$/.test(w) ? 3 : 1 : 0), 0);
    if (b > nejB || (b && b === nejB && (v.od ?? Infinity) < (nej.od ?? Infinity))) { nej = v; nejB = b; }
  }
  return nej;
}
/** Název s variantou. Když je paměť nebo úhlopříčka už v názvu („SSD 500 GB“), vymění se, místo aby se opakovala. */
export function nazevVarianty(nazev, varianta) {
  if (!varianta) return nazev;
  const v = rozeberVariantu(varianta), n = rozeberVariantu(nazev), palce = /^\d+(?=\s?["”]$)/.exec(varianta)?.[0];
  const bezKodu = s => s.replace(/\s*\([A-Z0-9/.-]{4,}\)/g, '');
  if (palce && /\d+(?=\s?["”])/.test(nazev)) return new RegExp(`\\b${palce}\\s?["”]`).test(nazev) ? nazev : bezKodu(nazev).replace(/\d+(?=\s?["”])/, palce);
  if (v.pamet && n.pamet) { if (v.gb !== n.gb) nazev = bezKodu(nazev).replace(/\d+\s*(GB|TB)/i, v.pamet); varianta = v.zbytek; }
  varianta = kratce(varianta);
  return varianta && !bezDia(nazev).includes(bezDia(varianta)) ? `${nazev}, ${varianta}` : nazev;
}

/** Jak lidé píšou a jak se zboží jmenuje v katalogu */
export const JINAK = { __proto__: null, lednicka: ['lednic'], chladnicka: ['lednic'], mikrovlnka: ['mikrovln'], pneumatiky: ['pneu'], pneumatika: ['pneu'], topeni: ['primotop', 'konvektor'], panev: ['panv'], hrnec: ['hrnc'], granule: ['krmivo'], notas: ['notebook'], ntb: ['notebook'], telka: ['televiz'], tv: ['televiz'], boty: ['tenisk', 'obuv'], kolo: ['kola'], tuzky: ['pastel', 'pera'], tuzka: ['pastel', 'pera'], prani: ['praci'], delonghi: ['longhi'], horkovzdusna: ['fritez'], airfryer: ['fritez'], repro: ['reproduktor'], vune: ['parfem'], hracky: ['hrack', 'stavebnic', 'panenk'], mobil: ['mobiln'], zidle: ['zidl'], leky: ['vitamin'], plinky: ['pleny'], ifone: ['iphone'], ajfon: ['iphone'], iphon: ['iphone'], plejstejsn: ['playstation'], televise: ['televiz'], ledka: ['zarovk'] };
const ZKRATKY = [[/\bgta ?(6|vi)\b/, 'grand theft auto vi'], [/\bgta ?(5|v)\b/, 'grand theft auto v'], [/\bgta\b/, 'grand theft auto'], [/\bcod\b/, 'call of duty'], [/\brdr ?2\b/, 'red dead redemption 2'], [/\brdr\b/, 'red dead redemption'], [/\bnfs\b/, 'need for speed'], [/\blotr\b/, 'lord of the rings'], [/\bplaystation ?([345])\b/, 'ps$1']];
/** Dotaz s rozepsanými zkratkami („gta 6“ je Grand Theft Auto VI), nebo null, když v něm žádná není. */
export const rozepis = dotaz => { const d = bezDia(dotaz); let s = d; for (const [a, b] of ZKRATKY) s = s.replace(a, b); return s === d ? null : s; };
