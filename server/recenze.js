// Recenze zákazníků ze Zboží.cz. Jedním dotazem přečteme až tisíc napsaných recenzí a vybíráme z nich sami, takže výběr na nic nečeká.
// Jména autorů nečteme ani neposíláme dál, k rozhodnutí o koupi nejsou potřeba.
import { stahniJson, Chyba, PREDNOST } from './stahni.js';
import { CLOUD, priProbuzeni } from './db.js';
import { odent } from './extract.js';
import { ZBOZI, kam, obrazek, overSlug } from './katalog.js';

const PLATI = 6 * 36e5, NAJEDNOU = 10, pamet = new Map(); priProbuzeni(() => pamet.clear());
const cisty = (s, n) => odent(String(s ?? '').replace(/<[^>]*>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, n);
/** Z odpovědi Zboží.cz nechá jen recenze, ve kterých je co číst nebo vidět. */
export const rozeberRecenze = r => (r?.experiences ?? []).map(x => ({
  id: Number(x.id) || 0, hv: Math.min(5, Math.max(0, Math.round(Number(x.stars) || 0))), cas: Number(x.createTime) * 1000 || null, overena: !!x.verified, varianta: cisty(x.variantName, 120) || null, libi: Number(x.likes) || 0,
  text: cisty(x.text, 3000), klady: cisty(x.positiveComments, 1500), zapory: cisty(x.negativeComments, 1500), fotky: (x.images ?? []).map(f => obrazek(f?.imageUrl, 1200)).filter(Boolean).slice(0, 8),
})).filter(x => x.hv && (x.text || x.klady || x.zapory || x.fotky.length));

async function nacti(slug) {
  const m = pamet.get(slug); if (m && m.cas > Date.now() - PLATI) return m.p;
  const zaklad = `${ZBOZI}/api/v3/product/${kam(slug)}/experience`, poradi = { p: PREDNOST.clovek };
  const p = Promise.all([
    stahniJson(`${zaklad}?limit=1000&onlyValidPositiveComments=true&onlyValidNegativeComments=true&onlyValidImages=true`, undefined, poradi).catch(e => { if (e.prazdne) return null; throw e; }), // jen hvězdičky, nikdo nic nenapsal
    stahniJson(`${zaklad}/histogram`, undefined, poradi).catch(() => null),
  ]).then(([r, h]) => {
    const hvezdy = [0, 0, 0, 0, 0]; for (const x of h?.histogram ?? []) if (x.stars >= 1 && x.stars <= 5) hvezdy[x.stars - 1] = Number(x.count) || 0;
    return { l: rozeberRecenze(r), hvezdy, hodnoceni: h?.rating > 0 ? h.rating : null, celkem: Number(r?.count) || 0 };
  });
  pamet.delete(slug); pamet.set(slug, { p, cas: Date.now() }); p.catch(() => pamet.delete(slug));
  while (pamet.size > (CLOUD ? 12 : 150)) pamet.delete(pamet.keys().next().value);
  return p;
}
const RAZENI = {
  nove: (a, b) => b.cas - a.cas, nejlepsi: (a, b) => b.hv - a.hv || b.cas - a.cas, nejhorsi: (a, b) => a.hv - b.hv || b.cas - a.cas,
  podrobne: (a, b) => delka(b) - delka(a) || b.cas - a.cas, uzitecne: (a, b) => b.libi - a.libi || b.cas - a.cas,
};
const delka = x => x.text.length + x.klady.length + x.zapory.length;
/** Vybere recenze podle hvězdiček, obsahu a varianty. U každé volby řekne, kolik recenzí po ní zbude. */
export function vyberRecenze(l, { hvezdy = 0, klady, zapory, fotky, varianta, razeni, od = 0 } = {}) {
  const podm = { hvezdy: x => !hvezdy || x.hv === hvezdy, klady: x => !klady || x.klady, zapory: x => !zapory || x.zapory, fotky: x => !fotky || x.fotky.length, varianta: x => !varianta || x.varianta === varianta };
  const bez = k => l.filter(x => Object.entries(podm).every(([n, f]) => n === k || f(x))), hv = bez('hvezdy'), v = new Map();
  for (const x of bez('varianta')) if (x.varianta) v.set(x.varianta, (v.get(x.varianta) ?? 0) + 1);
  if (varianta && !v.has(varianta)) v.set(varianta, 0);
  const s = bez(null).sort(RAZENI[Object.hasOwn(RAZENI, razeni ?? '') ? razeni : 'nove']);
  return { vse: s.length, recenze: s.slice(od, od + NAJEDNOU).map(({ libi, ...x }) => x), pocty: {
    hvezdy: [1, 2, 3, 4, 5].map(h => hv.filter(x => x.hv === h).length), vsechny: hv.length, klady: bez('klady').filter(x => x.klady).length, zapory: bez('zapory').filter(x => x.zapory).length, fotky: bez('fotky').filter(x => x.fotky.length).length },
    varianty: [...v].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([nazev, pocet]) => ({ nazev, pocet })) };
}
export async function recenze(slug, volby) {
  overSlug(slug);
  try {
    const r = await nacti(slug);
    return { ...vyberRecenze(r.l, volby), hodnoceni: r.hodnoceni, hvezdy: r.hvezdy, napsanych: r.l.length, celkem: Math.max(r.celkem, r.l.length), url: `${ZBOZI}/vyrobek/${kam(slug)}/vsechny-recenze/` };
  } catch (e) { if (e.neni) throw new Chyba('Recenze k tomuto výrobku nejsou.', 404); throw e; }
}
