// Skládání úvodní stránky a oddělení. Velké oddělení má sto tisíc výrobků, proto to dělá vlastní vlákno: celá aplikace mezitím odpovídá dál.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { ODDELENI, oddeleniPro, zaradDo, podleNazvu } from '../public/oddeleni.js';
import { vyfiltruj, pestre } from '../public/filtr.js';

/** Prohlížeč pozná oddělení podle názvu kategorie. Kde by se spletl, pošleme mu ho. */
export const jineOddeleni = kat => { const o = kat && oddeleniPro(kat); return o && podleNazvu(kat) !== o ? o.id : undefined; };
/** Oddělení, která z názvu kategorie nejdou poznat, máme zapsaná u kategorie. */
export const zaradKategorie = q => { for (const k of q('SELECT nazev,oddeleni FROM kategorie WHERE oddeleni IS NOT NULL').all()) zaradDo(k.nazev, k.oddeleni); };
/** Kolik prodávaného zboží má která kategorie. Čte se jen z indexu. */
const spocti = q => q('SELECT kat, count(*) n FROM vyrobky WHERE obchodu>0 AND kat IS NOT NULL GROUP BY kat ORDER BY n DESC').all().map(({ kat, n }) => ({ kat, n }));
/** Co je na úvodní stránce: oddělení s počty, zlevněné zboží a zboží, které prodává nejvíc obchodů. */
export function slozVyber(q) {
  const pocty = spocti(q), podle = new Map(), prvni = q('SELECT slug,kat,obchodu*min(1, coalesce(od, 1000)/1000.0) v FROM (SELECT slug,kat,od,obchodu,obrazek FROM vyrobky WHERE kat=? AND obchodu>0 ORDER BY obchodu DESC LIMIT 8) WHERE obrazek IS NOT NULL ORDER BY v DESC, slug LIMIT 1');
  for (const { kat, n } of pocty) {
    const o = oddeleniPro(kat); if (!o) continue;
    const s = podle.get(o.id) ?? podle.set(o.id, { id: o.id, pocet: 0, vzor: [] }).get(o.id);
    s.pocet += n;
    // Z každé kategorie nejvýš jeden, ať není celý výběr z telefonů. Vybíráme ze čtyřiceti největších.
    if ((s.kat = (s.kat ?? 0) + 1) <= 40) { const z = prvni.get(kat); if (z) s.vzor.push(z); }
  }
  for (const s of podle.values()) s.vzor = s.vzor.sort((a, b) => b.v - a.v || (a.slug < b.slug ? -1 : 1)).slice(0, 3);
  const l = ODDELENI.map(o => podle.get(o.id)).filter(Boolean);
  return {
    pocty, cas: Date.now(),
    oddeleni: l.map(s => ({ id: s.id, pocet: s.pocet })),
    slevy: q('SELECT slug,kat FROM vyrobky WHERE pokles>=5 AND obchodu>2 AND obrazek IS NOT NULL ORDER BY pokles DESC LIMIT 60').all().filter(z => oddeleniPro(z.kat)).slice(0, 20).map(z => z.slug),
    oblibene: [0, 1, 2].flatMap(i => l.map(s => s.vzor[i]).filter(Boolean)).slice(0, 36).map(z => z.slug),
  };
}

// ---------- vlákno
if (!isMainThread && workerData?.oddily) {
  const d = new DatabaseSync(workerData.oddily, { readOnly: true }), st = new Map(), q = sql => { let s = st.get(sql); if (!s) st.set(sql, s = d.prepare(sql)); return s; };
  d.exec('PRAGMA busy_timeout=5000; PRAGMA cache_size=-48000'); zaradKategorie(q);
  const oddily = new Map(); let pocty = null;
  const kategorie = () => (pocty?.cas > Date.now() - 10 * 60e3 ? pocty : pocty = { cas: Date.now(), l: spocti(q) }).l;
  const cti = q('SELECT slug,znacka,coalesce(od,odhad) od,obchodu,hod,hlasu,pokles,minrok FROM vyrobky WHERE kat=? AND obchodu>0 ORDER BY obchodu DESC, slug'), foto = q('SELECT obrazek FROM vyrobky WHERE kat=? AND obchodu>0 AND obrazek IS NOT NULL ORDER BY obchodu DESC, slug LIMIT 1');
  // Databáze vrací objekty, se kterými se počítá pomalu; vlastní se stejnou podobou se řadí a filtrují několikrát rychleji
  const zbozi = kat => cti.all(kat).map(x => ({ slug: x.slug, kategorie: kat, znacka: x.znacka, od: x.od, obchodu: x.obchodu, hod: x.hod, hlasu: x.hlasu, pokles: x.pokles, minrok: x.minrok }));
  const sloz = id => {
    const l = [], ukazky = [];
    for (const { kat } of kategorie()) {
      if (oddeleniPro(kat)?.id !== id) continue;
      const k = zbozi(kat); if (!k.length) continue;
      // Dlaždice kategorií: nejprodávanější výrobek každé z nich
      if (ukazky.length < 18) ukazky.push({ nazev: kat, odd: jineOddeleni(kat), pocet: k.length, obrazek: foto.get(kat)?.obrazek ?? null });
      for (const x of k) l.push(x);
    }
    const o = { l: pestre(l), cas: Date.now(), ukazky, vybery: new Map() }; oddily.delete(id); oddily.set(id, o);
    // V paměti držíme nejvýš čtvrt milionu výrobků, nejdéle neotevřené oddělení pustíme
    let n = 0; for (const [k, x] of [...oddily].reverse()) if ((n += x.l.length) > 25e4 && k !== id) oddily.delete(k);
    return o;
  };
  /** Vybrané kategorie se dají přečíst samy, bez čekání na celé oddělení. Pořadí i počty vyjdou stejně, jen počty ostatních kategorií doplní volající. */
  const jenKategorie = (odd, filtr, razeni, od, pocet) => {
    const v = vyfiltruj(pestre([...new Set(filtr.kategorie)].filter(k => oddeleniPro(k)?.id === odd).flatMap(zbozi)), filtr, razeni);
    return { castecne: true, celkem: v.l.length, slugy: v.l.slice(od, od + pocet).map(x => x.slug), moznosti: v.moznosti };
  };
  const oddil = id => { const o = oddily.get(id); if (!o || o.cas < Date.now() - 10 * 60e3) return sloz(id); oddily.delete(id); oddily.set(id, o); return o; };
  const PRACE = {
    vyber: () => slozVyber(q),
    priprav: ({ odd }) => { oddil(odd); },
    zapomen: () => { oddily.clear(); pocty = null; zaradKategorie(q); },
    /** Oddělení bez filtru i se začátky všech řazení */
    zaklad: ({ odd, pocet, razeni }) => {
      const o = oddil(odd), v = vyfiltruj(o.l, null, ''), zac = l => l.slice(0, pocet).map(x => x.slug);
      return { cas: o.cas, vse: o.l.length, slugy: zac(v.l), razene: Object.fromEntries(razeni.map(r => [r, zac(vyfiltruj(o.l, null, r).l)])), moznosti: v.moznosti, ukazky: o.ukazky };
    },
    stranka: ({ odd, filtr, razeni, od, pocet, samaKategorie }) => {
      if (samaKategorie && !oddily.has(odd)) return jenKategorie(odd, filtr, razeni, od, pocet);
      // Další strana se ptá na totéž, co ta první
      const o = oddil(odd), klic = JSON.stringify([filtr, razeni]); let v = o.vybery.get(klic);
      if (!v) { v = vyfiltruj(o.l, filtr, razeni); if (o.vybery.size >= 6) o.vybery.delete(o.vybery.keys().next().value); o.vybery.set(klic, v); }
      return { cas: o.cas, vse: o.l.length, celkem: v.l.length, slugy: v.l.slice(od, od + pocet).map(x => x.slug), moznosti: v.moznosti, ukazky: o.ukazky };
    },
  };
  parentPort.on('message', ({ id, prace, ...x }) => { try { parentPort.postMessage({ id, r: PRACE[prace](x) }); } catch (e) { parentPort.postMessage({ id, chyba: e.message }); } });
}

/** Volání do vlákna. Spustí se, až když je potřeba, a po deseti minutách bez práce se zavře a vrátí paměť. */
export function vlaknoOddeleni(soubor) {
  const ceka = new Map(); let w = null, cislo = 0, konec = null;
  const zavri = () => { const x = w; w = null; clearTimeout(konec); return x?.terminate(); };
  const pust = () => {
    const x = w = new Worker(new URL(import.meta.url), { workerData: { oddily: soubor }, execArgv: ['--disable-warning=ExperimentalWarning'] }), selhalo = e => { if (w === x) w = null; for (const [k, c] of ceka) if (c.w === x) { ceka.delete(k); c.ko(e); } };
    x.on('message', ({ id, r, chyba }) => { const c = ceka.get(id); ceka.delete(id); if (!ceka.size) x.unref(); if (chyba) c?.ko(new Error(chyba)); else c?.ok(r); });
    x.on('error', e => { console.error('Oddělení:', e.message); selhalo(e); }); x.on('exit', () => selhalo(new Error('Vlákno skončilo.')));
    return x;
  };
  return {
    zavri, volne: () => !ceka.size,
    zapomen: () => { if (w) w.postMessage({ id: 0, prace: 'zapomen' }); },
    udelej: (prace, x = {}) => new Promise((ok, ko) => {
      const v = w ?? pust(), id = ++cislo; clearTimeout(konec); konec = setTimeout(() => { if (!ceka.size) zavri(); }, 10 * 60e3); konec.unref();
      ceka.set(id, { ok, ko, w: v }); v.ref(); v.postMessage({ id, prace, ...x });
    }),
  };
}
