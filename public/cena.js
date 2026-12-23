// Rozhodování, zda cena SKUTEČNĚ klesla. Sdílí server i prohlížeč.
// Historie = seřazené pole změn [[čas v ms, cena], …]; cena platí až do další změny.
import { t, jazyk } from './jazyk.js';
export const DEN = 864e5;
const OKNO = 30 * DEN;

export function median(h, od, doo) {
  const casti = h
    .map(([t, c], i) => [c, Math.min(h[i + 1]?.[0] ?? doo, doo) - Math.max(t, od)])
    .filter(([, d]) => d > 0)
    .sort((a, b) => a[0] - b[0]);
  const pul = casti.reduce((s, [, d]) => s + d, 0) / 2;
  let s = 0;
  for (const [c, d] of casti) if ((s += d) >= pul) return c;
  return h.at(-1)?.[1] ?? null;
}

/**
 * Základ srovnání je nejnižší cena za 30 dní PŘED začátkem zlevňování (stejný
 * princip jako směrnice Omnibus). Postupné zlevňování se bere jako jedna sleva.
 */
export function analyza(h, { now = Date.now(), prah = 5, puvodni = null } = {}) {
  if (!h.length) return { druh: 'bezceny', cena: null, pokles: 0, dni: 0 };
  const n = h.length;
  const [tCena, cena] = h[n - 1];
  let i = n - 1;
  while (i > 0 && h[i - 1][1] > h[i][1] && tCena - h[i][0] <= OKNO) i--;
  const klesa = i < n - 1;
  const zacatek = klesa ? h[i + 1][0] : tCena;
  const pred = h.filter((_, k) => k < n - 1 && k <= i && h[k + 1][0] > zacatek - OKNO).map(p => p[1]);
  const zaklad = pred.length ? Math.min(...pred) : cena;
  const pokles = ((zaklad - cena) / zaklad) * 100;
  const dni = (now - h[0][0]) / DEN;
  const cerstva = now - tCena <= OKNO;

  let druh;
  if (n === 1) druh = dni < 7 ? 'sbirame' : 'stabilni';
  else if (!cerstva) druh = 'stabilni';
  else if (!klesa) druh = 'zdrazeno';
  else if (pokles <= 0) druh = 'navrat';
  else druh = pokles >= (prah || 5) ? 'skutecna' : 'mala';

  const tvrzena = puvodni > cena ? ((puvodni - cena) / puvodni) * 100 : null;
  return {
    druh, cena, zaklad, pokles, zacatek, dni, tvrzena,
    predchozi: n > 1 ? h[n - 2][1] : null,
    minimum: Math.min(...h.map(p => p[1])),
    obvykla: median(h, now - 90 * DEN, now),
    kratka: (zacatek - h[0][0]) / DEN < 7,
    nafouknuta: tvrzena !== null && dni >= 14 && tvrzena - Math.max(0, pokles) >= 5,
  };
}

/** Vrátí 'cil' | 'pokles' | null. Volá se jen ve chvíli, kdy se cena změnila. */
export function maUpozornit(h, { prah = 5, cil = null, posledniCena = null, posledniCas = 0 }, now = Date.now()) {
  const a = analyza(h, { now, prah });
  if (h.length < 2) return null;
  if (cil && a.cena <= cil && a.predchozi > cil) return 'cil';
  if (!prah || a.druh !== 'skutecna') return null;
  const uzVi = posledniCas >= a.zacatek && a.cena > posledniCena * (1 - prah / 100);
  return uzVi ? null : 'pokles';
}

const formaty = new Map();
export const kc = (c, mena = 'CZK') => {
  if (c == null) return '–';
  const en = jazyk() === 'en', mist = Number.isInteger(c) ? 0 : 2, k = `${en}${mena}${mist}`;
  if (!formaty.has(k)) formaty.set(k, new Intl.NumberFormat(en ? 'en-GB' : 'cs-CZ', { ...(en ? {} : { style: 'currency', currency: mena }), minimumFractionDigits: mist, maximumFractionDigits: 2 }));
  // Korunu píšeme za číslo i anglicky, tak ji cizinci znají z českých obchodů
  return formaty.get(k).format(c) + (en ? `\u00a0${{ CZK: 'Kč', EUR: '€' }[mena] ?? mena}` : '');
};
export const pct = x => `${Math.round(x)}${jazyk() === 'en' ? '' : ' '}%`;

export function verdikt(a, mena) {
  const k = c => kc(c, mena);
  return {
    bezceny: [t('Čeká na cenu'), t('Cenu se zatím nepodařilo načíst.')],
    sbirame: [t('Sbíráme historii'), t('Sledujeme krátce. Pokles poznáme hned, spolehlivé srovnání bude po týdnu.')],
    stabilni: [t('Beze změny'), t('Cena se posledních 30 dní nezměnila.')],
    zdrazeno: [t('Zdraženo'), t`Naposledy stoupla z ${k(a.predchozi)} na ${k(a.cena)}.`],
    navrat: [t('Jen návrat po zdražení'), t`Cena sice klesla, ale v předchozích 30 dnech už stála ${k(a.zaklad)}.`],
    mala: [t('Drobný pokles'), t`O ${k(a.zaklad - a.cena)} méně než 30denní minimum. Na upozornění je to málo.`],
    skutecna: [t`Skutečně −${pct(a.pokles)}`, t`O ${k(a.zaklad - a.cena)} méně než nejnižší cena za 30 dní před zlevněním (${k(a.zaklad)}).`
      + (a.kratka ? ' ' + t('Historie před poklesem je ale kratší než týden.') : '')],
  }[a.druh];
}
