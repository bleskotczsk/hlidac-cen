import { q, historie, transakce, priProbuzeni } from './db.js';
import { stahni, Chyba } from './stahni.js';
import { vytahni } from './extract.js';
import { cenaVyrobku, zAdresy } from './katalog.js';
import { oznam } from './oznam.js';
import { analyza, maUpozornit, kc, pct } from '../public/cena.js';

const HOD = 36e5;
// Srovnání čteme z API určeného pro stroje, cizí obchody zatěžujeme méně
const intervalPro = p => Number(process.env.INTERVAL_HODIN || (p.zdroj === 'srovnani' ? 2 : 6)) * HOD;
const rozptyl = x => Math.round(x * (0.9 + Math.random() * 0.2));

export async function zjisti(p) {
  if (p.zdroj === 'srovnani') { const v = zAdresy(p.url); return cenaVyrobku(v.slug, v.varianta); }
  const r = vytahni(await stahni(p.url), p.kotva ? JSON.parse(p.kotva) : null);
  if (!r) throw new Chyba(p.kotva ? 'Stránka se změnila a cenu na ní už nenacházíme.' : 'Na stránce jsme nenašli cenu.');
  return r;
}

/** Zapíše cenu a rozešle upozornění. Vrací 'stejna' | 'overujeme' | 'zmena'. */
export async function zapisCenu(id, cena, { rucne = false, now = Date.now() } = {}) {
  const stav = transakce(() => {
    const posl = q('SELECT cas,cena FROM ceny WHERE polozka=? ORDER BY cas DESC LIMIT 1').get(id);
    if (posl?.cena === cena) { q('UPDATE polozky SET podezrela=NULL WHERE id=?').run(id); return 'stejna'; }
    // Pád o více než polovinu bývá chyba stránky: nejdřív ho ověříme druhým čtením
    if (!rucne && posl && cena < posl.cena / 2 && q('SELECT podezrela FROM polozky WHERE id=?').get(id).podezrela !== cena) {
      q('UPDATE polozky SET podezrela=?, dalsi=? WHERE id=?').run(cena, now + 15 * 60e3, id);
      return 'overujeme';
    }
    q('INSERT INTO ceny(polozka,cas,cena) VALUES(?,?,?)').run(id, Math.max(now, (posl?.cas ?? 0) + 1), cena);
    q('UPDATE polozky SET podezrela=NULL WHERE id=?').run(id);
    return 'zmena';
  });
  if (stav !== 'zmena') return stav;

  const h = historie(id), p = q('SELECT nazev,mena,kod,obchod FROM polozky WHERE id=?').get(id), cas = h.at(-1)[0];
  for (const w of q('SELECT * FROM hlidky WHERE polozka=?').all(id)) {
    const duvod = maUpozornit(h, { prah: w.prah, cil: w.cil, posledniCena: w.posledni_cena, posledniCas: w.posledni_cas }, cas);
    if (!duvod) continue;
    q('UPDATE hlidky SET posledni_cena=?, posledni_cas=? WHERE id=?').run(cena, cas, w.id);
    const a = analyza(h, { now: cas, prah: w.prah }), nazev = w.nazev || p.nazev;
    const srovnani = a.pokles > 0
      ? `${pct(a.pokles)} pod nejnižší cenou za 30 dní před zlevněním (${kc(a.zaklad, p.mena)}).`
      : `Pozor: v posledních 30 dnech už to stálo ${kc(a.zaklad, p.mena)}.`;
    await oznam(w.uzivatel, w.id, `${nazev}: ${kc(cena, p.mena)}`,
      (duvod === 'cil' ? `Cena klesla na váš cíl ${kc(w.cil, p.mena)}. ` : 'Cena skutečně klesla. ') + srovnani
      + (p.obchod ? ` Nejlevněji v obchodě ${p.obchod}.` : '')
      + (p.kod ? ' Cena platí jen se slevovým kódem.' : '')
      + (a.kratka ? ' Sledujeme ji ale teprve krátce.' : ''));
  }
  return stav;
}

const bezi = new Map(); priProbuzeni(() => bezi.clear());
export function zkontroluj(p) {
  if (!bezi.has(p.id)) bezi.set(p.id, proved(p).finally(() => bezi.delete(p.id)));
  return bezi.get(p.id);
}
async function proved(p) {
  const now = Date.now();
  try {
    const r = await zjisti(p);
    if (r.mena !== p.mena) throw new Chyba(`Stránka teď ukazuje cenu v jiné měně (${r.mena}).`);
    q('UPDATE polozky SET obrazek=coalesce(?,obrazek), obchod=?, puvodni=?, min30=?, kod=?, sklad=?, zkontrolovano=?, dalsi=?, chyba=NULL, chyb=0 WHERE id=?')
      .run(r.obrazek ?? null, r.obchod ?? null, r.puvodni, r.min30 ?? null, +!!r.kod, r.sklad == null ? null : +r.sklad, now, now + rozptyl(intervalPro(p)), p.id);
    await zapisCenu(p.id, r.cena);
  } catch (e) {
    if (!(e instanceof Chyba)) console.error(`Položka ${p.id}:`, e);
    q('UPDATE polozky SET zkontrolovano=?, dalsi=?, chyba=?, chyb=chyb+1 WHERE id=?')
      .run(now, now + rozptyl(Math.min(intervalPro(p) * 2 ** Math.min(p.chyb, 4), 72 * HOD)), e instanceof Chyba ? e.message : 'Kontrola selhala.', p.id);
  }
}

export function spustPlanovac() {
  // Verze 20 doma omylem odmítala všechny adresy a kontroly kvůli tomu odkládala až o dny. Takové položky zkontrolujeme hned.
  q("UPDATE polozky SET dalsi=?, chyba=NULL, chyb=0 WHERE chyba='Tuhle adresu nelze sledovat.' AND dalsi IS NOT NULL").run(Date.now());
  let zaneprazdnen = false;
  const kolo = async () => { if (zaneprazdnen) return; zaneprazdnen = true; try { await zkontrolujVcas(); } catch (e) { console.error('Plánovač:', e); } finally { zaneprazdnen = false; } };
  setInterval(kolo, 60e3).unref();
  kolo();
}
/** Zkontroluje hlídané položky, na které přišel čas. */
export async function zkontrolujVcas(nejvic = 100) {
  for (const t of ['relace', 'zarizeni', 'kody']) q(`DELETE FROM ${t} WHERE plati<?`).run(Date.now() - (t === 'kody' ? HOD : 0));
  await Promise.all(q("SELECT * FROM polozky WHERE dalsi<=? AND zdroj<>'let' ORDER BY dalsi LIMIT ?").all(Date.now(), nejvic).map(zkontroluj));
}
/** Kdy přijde na řadu další hlídaná položka. */
export const dalsiKontrola = () => q('SELECT min(dalsi) d FROM polozky WHERE dalsi IS NOT NULL').get().d ?? Infinity;
