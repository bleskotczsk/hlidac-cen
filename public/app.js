import { analyza, verdikt, kc, pct } from './cena.js';
import { graf, rok } from './graf.js';
import { obr, dohledejObrazky, zapniObrazky, vel, sada as sadaMala, sadaVelka, predfotka, SIRKA } from './obrazky.js';
import { ODDELENI, REGAL, oddeleniPro, zaradDo } from './oddeleni.js';
import { skupiny, pameti, podleDotazu, nazevVarianty } from './varianty.js';
import { PRAZDNY, HODNOCENI, OBCHODU, kolik, doAdresy, zAdresy, zDotazu } from './filtr.js';
import { t, sklon, misto, jazyk, nastavJazyk, ulozJazyk, ulozenyJazyk, preloz, naCesky, tKategorie, tBarva } from './jazyk.js';

const UKAZKA = document.documentElement.dataset.ukazka !== undefined, VERZE = document.documentElement.dataset.verze;
const { api: zdroj, obrazek, zastarala, obnovStranku } = await import(UKAZKA ? './demo.js' : './api.js');
// Kam patří kategorie, poznáme podle názvu. Kde by to nesedělo, pošle oddělení server spolu s výrobkem.
const zarad = d => { if (d?.odd) zaradDo(d.kategorie ?? d.nazev, d.odd); };
const api = (...a) => zdroj(...a).then(d => { zarad(d); for (const l of Object.values(d ?? {})) if (Array.isArray(l)) l.forEach(zarad); return d; }, e => { e.message = preloz(e.message); throw e; });
zapniObrazky(obrazek);
const $ = (s, v = document) => v?.querySelector(s) ?? null, app = $('#app'), dlg = $('#pridat');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TYPY = { zbozi: 'Zboží', sluzba: 'Služby' };
let ja, hlidky = [], filtr = 'vse', dniGrafu = 90, verze = 0;
try { filtr = sessionStorage.getItem('filtr') || 'vse'; } catch { /* bez úložiště */ }

const obchod = w => w.url ? new URL(w.url).hostname.replace(/^www\./, '') : t(TYPY[w.typ]);
const kdy = cas => {
  if (!cas) return t('zatím ne');
  const m = Math.round((Date.now() - cas) / 6e4);
  return m < 1 ? t('právě teď') : m < 60 ? t`před ${m} min` : m < 1440 ? t`před ${Math.round(m / 60)} h` : new Date(cas).toLocaleDateString(misto());
};
// Ukázka má ceny k jednomu dni, proto je hodnotí k němu, a ne k dnešku
const keDni = w => UKAZKA ? w.zkontrolovano : undefined;
const rozbor = w => analyza(w.historie, { now: keDni(w), prah: w.prah, puvodni: w.puvodni });
let casovac;
function rekni(t, spatne) { const h = $('#hlaska'); h.textContent = t; h.className = 'vidno' + (spatne ? ' spatne' : ''); clearTimeout(casovac); casovac = setTimeout(() => h.className = '', 5000); }
async function zkus(f, tlacitko) {
  if (tlacitko) tlacitko.disabled = true;
  try { return await f(); } catch (e) { if (e.kod === 401 && ja) { ja = null; ukaz(); } rekni(e.message, true); } finally { if (tlacitko) tlacitko.disabled = false; }
}

// ---------- kostra
const IKONY = {
  dum: '<path d="M4 11.500 12 5l8 6.500V20h-5.500v-5.500h-5V20H4z"/>', zvon: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 21h4"/>', volby: '<path d="M4 7.500h8M18 7.500h2M4 16.500h2M12 16.500h8"/><circle cx="15" cy="7.500" r="2.500"/><circle cx="9" cy="16.500" r="2.500"/>',
  lupa: '<circle cx="11" cy="11" r="6"/><path d="m15.500 15.500 4.500 4.500"/>', ven: '<path d="M7 17 17 7M9 7h8v8"/>', plus: '<path d="M12 5v14M5 12h14"/>', ano: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', dal: '<path d="m9 5 7 7-7 7"/>', stop: '<path d="M9 6v12M15 6v12"/>', hraj: '<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>', graf: '<path d="M4 17l5-6 4 3 7-9"/>', filtr: '<path d="M4 6h16M7 12h10M10 18h4"/>', krizek: '<path d="m6 6 12 12M18 6 6 18"/>', hodiny: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>', obchod: '<path d="M5 10v9h14v-9M4 10l1.500-5h13L20 10a2.700 2.700 0 0 1-5.300 0 2.700 2.700 0 0 1-5.400 0A2.700 2.700 0 0 1 4 10z"/>', kos: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', hvezda: '<path d="m12 4 2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z" fill="currentColor"/>',
};
const ikona = k => `<svg class="ik" viewBox="0 0 24 24" aria-hidden="true">${IKONY[k]}</svg>`;
const ZNAK = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 9a4 4 0 0 1 4-4h24a4 4 0 0 1 4 4v22a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#141311"/><path d="M10 14h7v6h6v6h7" fill="none" stroke="#ffcf1a" stroke-width="3.600" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="26" r="3.200" fill="#ff4b3a"/></svg>';
const hlavicka = (stranka, hledat = true) => `<header class="pas lista"><a class="znacka" href="#prehled">${ZNAK}HlídačCen</a>${hledat ? `<form id="rychle" class="male" role="search">${poleHledani()}</form>` : ''}<nav aria-label="${t`Hlavní`}">
  ${[['prehled', 'Domů', 'dum'], ['upozorneni', 'Upozornění', 'zvon'], ['nastaveni', 'Nastavení', 'volby']].map(([k, n, i]) => `<a href="#${k}"${stranka === k ? ' aria-current="page"' : ''}>${ikona(i)}<span>${t(n)}</span>${k === 'upozorneni' && ja.neprectene ? `<b class="pocet" aria-label="${t`${ja.neprectene} nepřečtených`}">${ja.neprectene}</b>` : ''}</a>`).join('')}</nav></header>`;
const lista = stranka => `<div class="zluty pr">${hlavicka(stranka)}</div>`;
const paticka = () => `<footer><div class="pas"><span class="znacka">${ZNAK.replace('fill="#141311"', 'fill="#ffcf1a"').replace('stroke="#ffcf1a"', 'stroke="#141311"')}HlídačCen</span><p>${UKAZKA ? t('Tohle je ukázka. Zboží, fotky a nabídky pocházejí ze Zboží.cz a jsou uložené k jednomu dni. Změny zůstávají jen ve vašem prohlížeči.') : `${t('Nabídky a fotky zboží pocházejí ze Zboží.cz. Před objednávkou si cenu ověřte v obchodě.')} <a href="/soukromi">${t`Osobní údaje`}</a>`}</p></div></footer>`;
// „19 990 Kč“ s menší měnou
const cena = (n, mena) => esc(kc(n, mena)).replace(/([\s\u00a0])(Kč|€|[A-Z]{3})$/, '<small>$1$2</small>');
const ton = v => { const d = (oddeleniPro(v.kategorie) ?? (v.obrazek ? null : oddeleniPro(v.nazev)))?.ton; return v.obrazek ? d ? `color-mix(in srgb,${d} 38%,#f6f4ef)` : '#f4f2ed' : v.typ === 'sluzba' ? '#e4deff' : d ?? '#dcefe0'; };

const kartaHlidky = (w, a) => {
  const v = verdikt(a, w.mena);
  return `<a class="karta ${a.druh}" href="#w-${w.id}">${fotka(w, `<i class="stitek">${v[0]}</i>`)}<strong>${esc(w.nazev)}</strong><small>${a.nafouknuta && a.druh !== 'skutecna' ? t`obchod tvrdí −${pct(a.tvrzena)}` : w.chyba ? t('cenu teď nejde načíst') : esc(w.obchod ?? obchod(w))}</small>
  <span class="radek"><span class="cena">${cena(a.cena, w.mena)}</span><span class="jiskra" data-graf="${w.id}"></span></span></a>`;
};
/** Regál s výřezy výrobků; ceny se doplní, jakmile je známe. */
// Vlastní obrázky jsou v AVIF, který má polovinu velikosti. Prohlížeč, který ho neumí, dostane WebP (viz posluchač chyb dole).
// Ukázka má jen WebP: stránku se soubory AVIF claude.ai nedovolí ukázat lidem mimo účet majitele.
let format = UKAZKA ? 'webp' : 'avif';
const regal = (l, odkazy = true) => `<div class="regal" ${odkazy ? 'role="group" aria-label="' + t('Vystavené zboží, posouvejte do stran') + '" tabindex="0"' : 'aria-hidden="true"'}>${l.map((r, i) => { const el = odkazy ? 'a' : 'span'; return `<${el} class="kus" style="--i:${i}"${odkazy ? ` href="#v-${klicKarty(r)}" data-k="${klicKarty(r)}"` : ''}><span class="stoji"><img src="regal/${r.slug}.${format}" alt="" style="--v:${r.velikost}"></span><span class="etiketa"><b>${esc(r.nazev)}</b>${odkazy ? cenaRegalu(r) : r.od ? cenaRegalu(r) : '<small></small>'}</span></${el}>`; }).join('')}</div>`;
const tipy = () => ['iPhone 17', 'PlayStation 5', t('Fritéza'), 'Lego', 'Dyson', 'Nike'];
let vyloha = null, vylohaCas = 0, nesuVylohu = null;
// Minulý stav úvodní stránky zůstává v prohlížeči. Po otevření ho ukážeme hned a čerstvá data do něj jen dopíšeme.
const DOMU = 'hc-domu', zahodDomu = () => { try { localStorage.removeItem(DOMU); } catch { /* bez úložiště */ } };
const ulozDomu = () => { if (UKAZKA || !ja) return; try { localStorage.setItem(DOMU, JSON.stringify({ verze: VERZE, cas: Date.now(), ja, hlidky, vyloha }, (k, v) => ['pta', 'nejde', 'cekalo', 'zmena'].includes(k) ? undefined : v)); } catch { zahodDomu(); } };
const minule = () => { try { const d = JSON.parse(localStorage.getItem(DOMU)); return d?.verze === VERZE && d.ja && Array.isArray(d.hlidky) && d.cas > Date.now() - 14 * 864e5 ? d : null; } catch { return null; } };
const SEZNAMY = ['regal', 'slevy', 'oblibene'], tvarVylohy = v => JSON.stringify([v.oddeleni, ...SEZNAMY.map(s => (v[s] ?? []).map(x => [x.slug, x.varianta, x.pokles >= 5 && Math.round(x.pokles), !!x.minrok, x.obrazek]))]);
/** Načte zboží na úvodní stránku. Když je stejné jako to, co už ukazujeme, dopíše jen změněné ceny a vrátí false: překreslovat není co. */
const novaVyloha = () => nesuVylohu ??= api('GET', 'vitrina').then(v => {
  const stara = vyloha; vylohaCas = Date.now();
  if (!stara || tvarVylohy(stara) !== tvarVylohy(v)) { vyloha = v; return true; }
  for (const s of SEZNAMY) (v[s] ?? []).forEach((n, i) => {
    const x = stara[s][i]; if ((x.cas ?? 0) > (n.cas ?? 0)) return; // tuhle cenu jsme mezitím ověřili sami
    const jina = x.od !== n.od || x.obchodu !== n.obchodu || !!x.odhad !== !!n.odhad; Object.assign(x, { odhad: undefined, presne: undefined }, n); if (jina) prepisCenu(x);
  });
  return false;
}).finally(() => { nesuVylohu = null; });
/** Řada karet do stran. Šipka vlevo se objeví, až je kam se vracet, šipka vpravo zmizí na konci. */
const rada = () => `<div class="rada"><div class="mriz posuv"></div><button type="button" class="sipka vlevo" data-posun="-1" aria-label="${t`Předchozí zboží`}" hidden>${ikona('dal')}</button><button type="button" class="sipka" data-posun="1" aria-label="${t`Další zboží`}" hidden>${ikona('dal')}</button></div>`;
function napojRadu(r) {
  const p = $('.posuv', r), [zpet, dal] = r.querySelectorAll('.sipka');
  const obnov = () => {
    const x = p.scrollLeft, max = p.scrollWidth - p.clientWidth, kde = document.activeElement;
    zpet.hidden = x < 8; dal.hidden = x > max - 8;
    if (kde === zpet && zpet.hidden) dal.focus(); else if (kde === dal && dal.hidden) zpet.focus();
  };
  // O tolik karet, kolik je jich celých vidět, ať žádnou nepřeskočíme
  const krokem = d => { const k = $('.karta,.kat', p), sirka = k ? k.getBoundingClientRect().width + parseFloat(getComputedStyle(p).columnGap) : 200, videt = p.clientWidth - 2 * parseFloat(getComputedStyle(p).paddingLeft); p.scrollBy({ left: d * Math.max(1, Math.floor((videt + 18) / sirka)) * sirka, behavior: klidne.matches ? 'auto' : 'smooth' }); };
  for (const b of [zpet, dal]) b.onclick = () => krokem(Number(b.dataset.posun));
  p.addEventListener('scroll', obnov, { passive: true }); new ResizeObserver(obnov).observe(p); obnov();
  // Další kus řady, z konce zpátky na začátek
  return () => p.scrollLeft > p.scrollWidth - p.clientWidth - 8 ? p.scrollTo({ left: 0, behavior: klidne.matches ? 'auto' : 'smooth' }) : krokem(1);
}

// ---------- zboží na úvodní stránce se samo střídá
const SADA = 8, PO = 8000;
let sada = 0, stoji = false;
const pauza = ms => new Promise(ok => setTimeout(ok, ms));
const zbozi = () => vyloha?.regal ?? REGAL, sad = () => Math.floor(zbozi().length / SADA), vSade = i => zbozi().slice(i * SADA, i * SADA + SADA);
const tlBeh = () => `<button type="button" class="beh" data-beh></button>`;
/** Jedno tlačítko zastaví a pustí střídání v celé stránce. */
const oznacBeh = () => { for (const b of app.querySelectorAll('[data-beh]')) { b.innerHTML = ikona(stoji ? 'hraj' : 'stop'); b.setAttribute('aria-label', stoji ? t`Spustit střídání zboží` : t`Zastavit střídání zboží`); } };
/** Každých osm sekund zavolá „dal“. Čas běží, jen když je zboží na obrazovce; po vlastním posunutí nebo dotyku začne znovu. */
function samo(el, dal, ukazatel) {
  let ubehlo = 0, pred = performance.now(), mys = 0, meni = false;
  const znovu = () => { ubehlo = 0; };
  for (const u of ['pointerdown', 'touchmove', 'wheel', 'keydown']) el.addEventListener(u, znovu, { passive: true });
  // Myš, která se nad zbožím zrovna hýbe, nejspíš míří na některé z nich. Stojící myš střídání nebrání.
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') mys = performance.now() + 1000; }, { passive: true });
  // Jestli je zboží na obrazovce, hlásí prohlížeč sám. Měřit to při každém tiku by ho nutilo znovu a znovu počítat rozložení stránky.
  let videt = false; const oko = new IntersectionObserver(l => { videt = l.at(-1).isIntersecting; }, { rootMargin: '-60px 0px' }); oko.observe(el);
  const hodiny = setInterval(async () => {
    if (!el.isConnected) { clearInterval(hodiny); oko.disconnect(); return; }
    const ted = performance.now(), dt = Math.min(ted - pred, 1000); pred = ted;
    if (stoji || meni || dlg.open || !videt || document.hidden) return;
    ubehlo += dt; ukazatel?.style.setProperty('--p', Math.min(1, ubehlo / PO).toFixed(3));
    if (ubehlo < PO || ted < mys || $(':focus-visible', el)) return;
    meni = true; try { await dal(); } finally { meni = false; ubehlo = 0; ukazatel?.style.setProperty('--p', 0); }
  }, 200);
  return znovu;
}
function stridej() {
  const v = $('#vystaveno'); if (!v) return;
  const ovladani = $('.stridani', v.parentElement); let cislo = 0;
  const obrazky = i => Promise.all(vSade(i).map(r => { const o = new Image(); o.src = `regal/${r.slug}.${format}`; return o.decode().catch(() => {}); }));
  ovladani.innerHTML = tlBeh() + Array.from({ length: sad() }, (_, i) => `<button type="button" data-sada="${i}" aria-label="${t`Zboží na regálu, sada ${i + 1} z ${sad()}`}" aria-pressed="${i === sada}"><i></i></button>`).join('');
  ovladani.hidden = sad() < 2; if (ovladani.hidden) return;
  // Čekání na fotky i na pohyb má strop, ať střídání nikdy neuvázne
  const ukazSadu = async i => {
    const c = ++cislo; await Promise.race([obrazky(i), pauza(2500)]);
    if (!v.isConnected || c !== cislo) return;
    const r = $('.regal', v), x = r?.scrollLeft ?? 0, mel = r?.contains(document.activeElement);
    if (r && !klidne.matches) { r.classList.add('odjede'); await pauza(430); if (!v.isConnected || c !== cislo) return; }
    sada = i; v.innerHTML = regal(vSade(i)); const n = $('.regal', v); n.classList.add('prijede'); n.scrollLeft = x; if (mel) n.focus({ preventScroll: true }); dohledejCeny();
    ovladani.querySelectorAll('[data-sada]').forEach(b => b.setAttribute('aria-pressed', Number(b.dataset.sada) === sada));
  };
  const znovu = samo(v, () => ukazSadu((sada + 1) % sad()), ovladani);
  ovladani.addEventListener('click', e => { const b = e.target.closest('[data-sada]'); if (b) { znovu(); ukazSadu(Number(b.dataset.sada)); } });
}
/** Mřížka, která po osmi sekundách vymění všechno zboží za další. */
function stridejMriz(m, zbozi, ukazatel) {
  let od = 0, vyska = 0, sirka = 0;
  const kolik = () => { const s = getComputedStyle(m).gridTemplateColumns.split(' ').length; return Math.min(zbozi.length, s * (s < 3 ? 3 : 2)); };
  const kresli = () => { m.innerHTML = Array.from({ length: kolik() }, (_, i) => kartaVyrobku(zbozi[(od + i) % zbozi.length])).join(''); dohledejObrazky(m); dohledejCeny(); };
  // Výška se drží podle nejvyšší sady, ať stránka pod mřížkou neposkakuje
  const drzVysku = () => { m.style.minHeight = ''; if (sirka !== m.clientWidth) { sirka = m.clientWidth; vyska = 0; } vyska = Math.max(vyska, m.offsetHeight); m.style.minHeight = vyska + 'px'; };
  kresli(); drzVysku();
  new ResizeObserver(() => { if (sirka !== m.clientWidth) { if (m.childElementCount !== kolik()) kresli(); drzVysku(); } }).observe(m);
  samo(m, async () => {
    const n = m.childElementCount;
    if (n >= zbozi.length) return;
    if (!klidne.matches) { await Promise.race([Promise.all([...m.children].map((k, i) => k.animate([{}, { opacity: 0, translate: '0 -14px' }], { duration: 200, delay: i * 25, fill: 'forwards', easing: 'ease-in' }).finished.catch(() => {}))), pauza(700)]); if (!m.isConnected) return; }
    od = (od + n) % zbozi.length; kresli(); drzVysku();
  }, ukazatel);
}

function prehled() {
  const vse = hlidky.map(w => [w, rozbor(w)]);
  const slevy = vse.filter(([, a]) => a.druh === 'skutecna').sort((x, y) => y[1].pokles - x[1].pokles);
  const falesne = vse.filter(([, a]) => a.druh === 'navrat' || (a.nafouknuta && a.druh !== 'skutecna')).length;
  if (!vse.some(([w]) => w.typ === filtr)) filtr = 'vse';
  const poradi = { skutecna: 0, mala: 1, navrat: 2, zdrazeno: 3, sbirame: 4, stabilni: 5, bezceny: 6 };
  const [hv, ha] = slevy[0] ?? [];
  const nadpis = !vse.length ? t('Zatím nic nehlídáte') : slevy.length ? sklon(slevy.length, 'cena skutečně klesla', 'ceny skutečně klesly', 'cen skutečně kleslo') : t('Zatím nic skutečně nezlevnilo');
  app.innerHTML = `<div class="zluty uvodni">${hlavicka('prehled', false)}
    <div class="pas uvod"><h1>${t`Kde to dnes mají nejlevněji?`}</h1><div><p>${t`Porovnáme obchody a ohlídáme, až cena opravdu klesne.`} <b id="kolik">${kolikZbozi()}</b></p>
      <form id="rychle" role="search">${poleHledani()}</form><p class="tipy">${tipy().map(x => `<button type="button" data-tip="${x}">${x}</button>`).join('')}</p></div></div>
    <div class="stridani" role="group" aria-label="${t`Střídání zboží na regálu`}"></div><div id="vystaveno">${regal(vSade(sada))}</div></div>
  <main class="navrch"><section class="pas"><div class="nadpis"><div><h2>${nadpis}</h2><p>${!vse.length ? t('Otevřete výrobek a klepněte na Hlídat cenu. Ozveme se, až bude nižší než nejnižší cena za posledních 30 dní.') : t`Hlídáme ${sklon(vse.length, 'položku', 'položky', 'položek')}.` + (falesne ? ' ' + (falesne === 1 ? t('U jedné sleva neodpovídá skutečnosti.') : t`U ${falesne} sleva neodpovídá skutečnosti.`) : '')}</p></div>
      <button class="druhy" id="bez-odkazu">${ikona('plus')}${t`Přidat vlastní položku`}</button></div>
      ${hv ? `<a class="hlavni" href="#w-${hv.id}">${fotka(hv, `<i class="stitek">${verdikt(ha, hv.mena)[0]}</i>`)}<span class="popis"><strong>${esc(hv.nazev)}</strong><small>${esc(obchod(hv))}</small><span class="cena velka">${cena(ha.cena, hv.mena)}</span></span><span class="graf" data-velky="${hv.id}"></span></a>` : ''}
      ${vse.length ? `<div class="filtr" role="group" aria-label="${t`Typ položek`}">${[['vse', 'Vše'], ...Object.entries(TYPY).filter(([k]) => vse.some(([w]) => w.typ === k))].map(([k, n]) => `<button data-filtr="${k}">${t(n)} <span>${k === 'vse' ? vse.length : vse.filter(([w]) => w.typ === k).length}</span></button>`).join('')}</div><div class="mriz" id="hlidane"></div>` : ''}</section>
    <section class="pas prechod" id="slev" hidden><div class="nadpis"><div><h2>${t`Tohle opravdu zlevnilo`}</h2><p>${t`Dnešní cena je nižší než nejnižší cena za 30 dní před zlevněním.`}</p></div>${tlBeh()}</div>${rada()}</section>
    <section class="pas" id="odd" hidden><div class="nadpis"><h2>${t`Vyberte si oddělení`}</h2><a class="vsechno" href="#kategorie">${t`Všechny kategorie`}${ikona('dal')}</a></div><div class="oddeleni"></div></section>
    <section class="pas" id="obl" hidden><div class="nadpis"><div><h2>${t`Tady se porovnávání vyplatí`}</h2><p>${t`Zboží, které prodává nejvíc obchodů.`}</p></div>${tlBeh()}</div><div class="mriz"></div></section>
    <section class="pas" id="nedavne" hidden><h2>${t`Naposledy jste si prohlíželi`}</h2>${rada()}</section>
    <div class="rady" id="rady"></div>
    <section class="cerny"><div class="pas"><h2>${t`Slevu poznáme podle historie, ne podle přeškrtnuté ceny`}</h2><ol class="kroky"><li><b>${t`Najdete zboží`}</b>${t`Ukážeme, který obchod ho má nejlevněji. Vložit můžete i odkaz z obchodu.`}</li><li><b>${t`Cenu kontrolujeme sami`}</b>${t`Několikrát denně a každou změnu uložíme do historie.`}</li><li><b>${t`Ozveme se jen při skutečném poklesu`}</b>${t`Zdražit a pak „zlevnit“ na původní cenu nestačí.`}</li></ol></div></section></main>${paticka()}`;
  const kresliHlidane = () => {
    if (!$('#hlidane')) return;
    app.querySelectorAll('[data-filtr]').forEach(b => b.setAttribute('aria-pressed', b.dataset.filtr === filtr));
    const seznam = vse.filter(([w]) => filtr === 'vse' ? w !== hv || vse.length === 1 : w.typ === filtr).sort((x, y) => poradi[x[1].druh] - poradi[y[1].druh] || y[1].pokles - x[1].pokles);
    $('#hlidane').innerHTML = seznam.map(([w, a]) => kartaHlidky(w, a)).join('') || `<p class="prazdno">${t`V této skupině zatím nic nehlídáte.`}</p>`;
    for (const [w] of seznam) if (w.historie.length) graf($(`[data-graf="${w.id}"]`), w.historie, { mena: w.mena, maly: true, doKdy: keDni(w) });
  };
  kresliHlidane();
  if (hv) graf($('[data-velky]'), hv.historie, { mena: hv.mena, zaklad: ha.zaklad, doKdy: keDni(hv) });
  app.querySelectorAll('[data-filtr]').forEach(b => b.onclick = () => { filtr = b.dataset.filtr; try { sessionStorage.setItem('filtr', filtr); } catch { /* nic */ } kresliHlidane(); });
  app.querySelectorAll('[data-tip]').forEach(b => b.onclick = () => { $('#odkaz').value = b.dataset.tip; $('#rychle').requestSubmit(); });
  napojHledani();
  $('#bez-odkazu').onclick = () => otevri();
  stridej(); oznacBeh();
  app.querySelectorAll('[data-beh]').forEach(b => b.onclick = () => { stoji = !stoji; oznacBeh(); });
  const kresliVylohu = () => {
    if (!vyloha || !$('#odd')) return;
    const x = $('.regal').scrollLeft; $('#vystaveno').innerHTML = regal(vSade(sada)); $('.regal').scrollLeft = x;
    $('#odd').hidden = !vyloha.oddeleni.length; $('#obl').hidden = !vyloha.oblibene.length;
    $('#odd .oddeleni').innerHTML = vyloha.oddeleni.map(o => { const d = ODDELENI.find(x => x.id === o.id); return `<a href="#k-${o.id}" style="--t:${d.ton}"><b>${t(d.nazev)}</b><small>${sklon(o.pocet, 'výrobek', 'výrobky', 'výrobků')}</small><img src="oddeleni/${o.id}.${format}" alt="" loading="lazy"></a>`; }).join('');
    if (vyloha.oblibene.length) stridejMriz($('#obl .mriz'), vyloha.oblibene, $('#obl .beh'));
    $('#slev').hidden = !(vyloha.slevy?.length > 2); $('#slev .mriz').innerHTML = (vyloha.slevy ?? []).map(kartaVyrobku).join(''); samo($('#slev .posuv'), napojRadu($('#slev .rada')), $('#slev .beh'));
    $('#kolik').textContent = kolikZbozi(); kresliRady($('#rady'));
    dohledejObrazky(app); dohledejCeny();
  };
  const ned = nedavne(); $('#nedavne').hidden = !ned.length; $('#nedavne .mriz').innerHTML = ned.map(kartaVyrobku).join(''); napojRadu($('#nedavne .rada')); dohledejObrazky(app); dohledejCeny();
  if (vyloha) kresliVylohu();
  if (!vyloha || vylohaCas < Date.now() - 10 * 60e3) novaVyloha().catch(() => novaVyloha()).then(jina => { if (jina || !$('#odd')?.querySelector('a')) kresliVylohu(); }).catch(() => {});
}
const kolikZbozi = () => { const n = vyloha?.oddeleni.reduce((s, o) => s + o.pocet, 0); return n ? t`Na výběr je ${n.toLocaleString(misto())} výrobků.` : ''; };
/** Pod oddělením je z každého řada zboží. Načte se, až když se k ní člověk blíží. */
const radyOdd = new Map();
function kresliRady(box) {
  if (box.childElementCount) return;
  box.innerHTML = vyloha.oddeleni.filter(o => o.pocet > 5).map(o => `<section class="pas" data-odd="${o.id}"><div class="nadpis"><h2>${t(ODDELENI.find(x => x.id === o.id).nazev)}</h2><a class="vsechno" href="#k-${o.id}">${t`Zobrazit všech ${o.pocet.toLocaleString(misto())} výrobků`}${ikona('dal')}</a></div>${rada()}</section>`).join('');
  const napln = (s, l) => { $('.posuv', s).innerHTML = l.map(kartaVyrobku).join(''); napojRadu($('.rada', s)); dohledejObrazky(s); dohledejCeny(); };
  const pozor = new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting) {
    const s = x.target, id = s.dataset.odd; pozor.unobserve(s);
    api('POST', 'oddeleni', { id, strucne: true }).then(r => { radyOdd.set(id, { l: r.vysledky.slice(0, 16), cas: Date.now() }); if (s.isConnected) napln(s, radyOdd.get(id).l); }, () => s.remove());
  } }, { rootMargin: '700px 0px' });
  for (const s of box.children) { const z = radyOdd.get(s.dataset.odd); if (z?.cas > Date.now() - 10 * 60e3) napln(s, z.l); else { $('.posuv', s).innerHTML = KOSTRY; pozor.observe(s); } }
}

// ---------- hledání zboží a srovnání obchodů
let kolo = 0, odkud = '';
const kdeJsme = () => location.hash.split('?')[0], parametry = () => zAdresy(location.hash.split('?')[1] ?? '');
/** Výsledky hledání mají dotaz i filtry v adrese, takže funguje tlačítko zpět i uložená záložka. */
const adresaHledani = (q, filtr) => '#hledat' + doAdresy({ ...PRAZDNY, ...filtr }, null, null, q);
const HLEDANE = 'hc-hledane', hledane = () => { try { return (JSON.parse(localStorage.getItem(HLEDANE)) ?? []).filter(x => typeof x === 'string'); } catch { return []; } };
const zapisHledane = l => { try { localStorage.setItem(HLEDANE, JSON.stringify(l.slice(0, 6))); } catch { /* bez úložiště */ } };
const poleHledani = () => `<label for="odkaz" class="skryte">${t`Název zboží nebo odkaz z obchodu`}</label><div class="pole">${ikona('lupa')}<input id="odkaz" type="search" enterkeyhint="search" maxlength="2000" placeholder="${t`Název nebo odkaz`}" value="${esc(kdeJsme() === '#hledat' ? parametry().q : '')}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="napoveda" aria-autocomplete="list"><button>${t`Hledat`}</button></div><div id="napoveda" role="listbox" aria-label="${t`Návrhy`}" hidden></div>`;
function napojHledani() {
  $('#rychle').onsubmit = e => {
    e.preventDefault();
    const q = $('#odkaz').value.trim();
    if (/^(https?:\/\/|www\.)\S+$/i.test(q)) { otevri({ url: q.replace(/^www/i, 'https://www') }); return; }
    if (q.length < 2) { rekni(t('Napište, co hledáte.'), true); return; }
    zapisHledane([q, ...hledane().filter(x => x.toLowerCase() !== q.toLowerCase())]);
    // „notebook do 15 000“ je hledání „notebook“ s filtrem ceny
    const z = zDotazu(q), kam = adresaHledani(z.q, z.filtr);
    if (location.hash === kam) { vypisy.delete(kam); scrollTo(0, 0); ukaz(); } else location.hash = kam;
  };
  napojNapovedu();
}
// Našeptávač: návrhy hned při psaní, šipkami i myší. Co už jednou přišlo, na to se podruhé neptáme.
const navrhy = new Map();
function napojNapovedu() {
  const pole = $('#odkaz'), box = $('#napoveda'); let cas, casVypisu, k = 0, ix = -1, e_ = false;
  const zavri = () => { box.hidden = true; ix = -1; k++; clearTimeout(cas); pole.setAttribute('aria-expanded', 'false'); pole.removeAttribute('aria-activedescendant'); };
  const oznac = i => { const l = [...box.children]; ix = (i + l.length + 1) % (l.length + 1); l.forEach((a, n) => a.setAttribute('aria-selected', n === ix)); if (l[ix]) { pole.setAttribute('aria-activedescendant', l[ix].id); l[ix].scrollIntoView({ block: 'nearest' }); } else pole.removeAttribute('aria-activedescendant'); };
  const zvyrazni = n => { const sl = pole.value.trim().split(/\s+/).filter(Boolean).map(w => bezDiakritiky(w)); const b = bezDiakritiky(n); if (b.length !== n.length) return esc(n); const zn = [...n].map(() => false); for (const w of sl) { const i = b.search(new RegExp(`(^|[^a-z0-9])${w.replace(/[^a-z0-9]/g, '\\$&')}`)); if (i >= 0) { const z = b.indexOf(w, i); for (let j = z; j < z + w.length; j++) zn[j] = true; } } let o = '', v = false; [...n].forEach((c, i) => { if (zn[i] !== v) { o += zn[i] ? '<b>' : '</b>'; v = zn[i]; } o += esc(c); }); return o + (v ? '</b>' : ''); };
  const ukazNavrhy = async () => {
    const cele = pole.value.trim(), ja_ = ++k;
    if (!cele) { posledni(); return; }
    const { q, filtr } = zDotazu(cele);
    if (q.length < 2 || /^(https?:|www\.)/i.test(q)) { zavri(); return; }
    const cesky = naCesky(q), kl = JSON.stringify([cesky, filtr]);
    let r = navrhy.get(kl); if (!r) { try { r = await api('POST', 'naseptavac', { dotaz: cesky, filtr }); } catch { return; } if (!r.neuplne) navrhy.set(kl, r); if (navrhy.size > 60) navrhy.delete(navrhy.keys().next().value); }
    if (ja_ !== k || document.activeElement !== pole) return;
    // Kdo přestal psát, nejspíš zmáčkne Enter
    clearTimeout(casVypisu); if (!UKAZKA) casVypisu = setTimeout(() => { if (ja_ === k) vypisDopredu('hledani', cesky, zAdresy(adresaHledani(q, filtr).split('?')[1]).filtr); }, 180);
    const l = [...r.kategorie.map(x => `<a role="option" href="#k-${x.oddeleni}${esc(doAdresy({ ...PRAZDNY, ...filtr, kategorie: [x.nazev] }))}">${ikona('lupa')}<span>${zvyrazni(tKategorie(x.nazev))}<small>${t`kategorie`}</small></span></a>`), ...r.vysledky.map(v => { karty.set(klicKarty(v), v); return `<a role="option" href="#v-${klicKarty(v)}">${v.obrazek ? obr(v.obrazek) : '<i></i>'}<span>${zvyrazni(v.nazev)}${v.obchodu ? `<small>${obchodu(v.obchodu)}</small>` : ''}</span>${v.od ? `<em>${kc(v.od)}</em>` : ''}</a>`; }), ...(r.celkem > r.vysledky.length ? [`<a role="option" class="vse" href="${esc(adresaHledani(q, filtr))}" data-hledat="${esc(cele)}">${ikona('dal')}<span>${t`Zobrazit všechny výsledky`}</span><em>${r.celkem.toLocaleString(misto())}</em></a>`] : [])];
    vypln(l);
  };
  /** Prázdné pole nabídne, co člověk hledal naposledy. */
  const posledni = () => { const h = hledane(); k++; vypln(h.length ? [...h.slice(0, 5).map(q => { const z = zDotazu(q); return `<a role="option" href="${esc(adresaHledani(z.q, z.filtr))}">${ikona('hodiny')}<span>${esc(q)}</span></a>`; }), `<a role="option" class="vse" href="#" data-smaz>${ikona('kos')}<span>${t`Smazat historii hledání`}</span></a>`] : []); };
  const vypln = l => {
    box.innerHTML = l.join(''); [...box.children].forEach((a, i) => { a.id = 'nv-' + i; a.tabIndex = -1; });
    ix = -1; box.hidden = !l.length; pole.setAttribute('aria-expanded', String(!!l.length)); dohledejObrazky(box);
  };
  pole.addEventListener('input', () => { clearTimeout(cas); cas = setTimeout(ukazNavrhy, UKAZKA ? 40 : 70); });
  pole.addEventListener('focus', () => { if (UKAZKA) api('GET', 'priprav').catch(() => {}); const q = pole.value.trim(); if (!q ? e_ : q.length > 1 && kdeJsme() !== '#hledat') ukazNavrhy(); });
  // Stránka, která políčko sama vybere, historii nerozbaluje; klepnutí ano
  pole.addEventListener('pointerdown', () => { e_ = true; if (document.activeElement === pole && !pole.value.trim() && box.hidden) posledni(); });
  pole.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); zavri(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !box.hidden) { e.preventDefault(); const n = box.children.length; oznac(e.key === 'ArrowDown' ? ix < 0 ? 0 : ix + 1 : ix < 0 ? n - 1 : ix === 0 ? n : ix - 1); }
    else if (e.key === 'Enter' && ix >= 0 && box.children[ix]) { e.preventDefault(); box.children[ix].click(); }
  });
  pole.form.addEventListener('submit', zavri);
  // Odkaz musí stihnout dostat kliknutí dřív, než se nabídka zavře
  box.addEventListener('pointerdown', e => e.preventDefault());
  box.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; if ('smaz' in a.dataset) { e.preventDefault(); zapisHledane([]); zavri(); return; } if (a.dataset.hledat) zapisHledane([a.dataset.hledat, ...hledane().filter(x => x !== a.dataset.hledat)]); if (location.hash === a.hash) ukaz(); zavri(); pole.blur(); });
  pole.addEventListener('blur', () => setTimeout(zavri, 120));
}
const bezDiakritiky = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fotka = (v, navic = '') => `<span class="fotka" style="--t:${ton(v)}" data-n="${esc(v.nazev)}" data-t="${v.typ ?? ''}">${v.obrazek ? obr(v.obrazek, '', 'loading="lazy" decoding="async"' + sadaMala(v.obrazek)) : bezFotky(v)}${navic}</span>`;
// Bez fotky jen značka nebo první slovo názvu; v ukázce, kde fotku nemá většina zboží, i kategorie
const bezFotky = v => { const z = v.znacka && v.znacka.length < 15 ? v.znacka : String(v.nazev ?? '').split(/[\s,]+/)[0].slice(0, 12), slovo = `<span class="slovo" style="--z:${Math.max(4, ...z.split(' ').map(x => x.length))}">${esc(z)}</span>`; return UKAZKA && v.odhad ? `<span class="zastup">${slovo}<small>${esc(tKategorie(v.kategorie))}</small></span>` : slovo; };
// Podklad fotek přebírá zvolenou barvu výrobku. Než dorazí velká fotka, ukazuje se její malý náhled.
// Hned stahujeme jen první velkou fotku, další až když se k nim člověk blíží (napojGalerii).
const velkaFotka = (v, f, i, z, nahled) => { const s = UKAZKA ? '' : sadaVelka(f), popis = t`${v.nazev}, fotka ${i + 1} z ${z}`, maly = i ? s && vel(f, 152) : nahled;
  return `<span class="fotka ceka" data-f="${esc(f)}">${maly ? `<span class="nahled">${obr(maly, '', i ? '' : sadaMala(maly))}</span>` : ''}${!s ? obr(f, popis, 'class="hlavni-f"') : i ? `<img class="hlavni-f" alt="${esc(popis)}" referrerpolicy="no-referrer" sizes="${SIRKA}" data-srcset="${s}" data-src="${esc(f)}">`
    : obr(f, popis, `class="hlavni-f" fetchpriority="high" sizes="${SIRKA}" srcset="${s}"`)}</span>`; };
const galerie = (v, fotky, barva) => { const styl = `style="--t:${barva ? `color-mix(in srgb,${barva} 22%,#f7f5f0)` : ton(v)}"`, nahled = v.nahled ?? v.obrazek; return !fotky?.length ? `<div class="galerie" ${styl}>${fotka(v)}</div>` : `<div class="galerie" ${styl}><div class="pasek" tabindex="0" role="group" aria-label="${t`Fotky výrobku, posouvejte do stran`}">${fotky.map((f, i) => velkaFotka(v, f, i, fotky.length, nahled)).join('')}</div>
  ${fotky.length > 1 ? `<button type="button" class="sipka vlevo" data-krok="-1" aria-label="${t`Předchozí fotka`}" hidden>${ikona('dal')}</button><button type="button" class="sipka" data-krok="1" aria-label="${t`Další fotka`}">${ikona('dal')}</button><div class="nahledy">${fotky.map((f, i) => `<button type="button" aria-label="${t`Zobrazit fotku ${i + 1}`}" aria-pressed="${!i}">${obr(vel(f, 152))}</button>`).join('')}</div>` : ''}</div>`; };
/** Fotky, které už jsou na stránce, po přepnutí varianty neskládáme znovu. */
function ponechFotky(stara) {
  const ma = new Map([...stara?.querySelectorAll('.pasek .fotka') ?? []].map(x => [x.dataset.f, x])); let vsechny = ma.size > 0; const nove = [...app.querySelectorAll('.pasek .fotka')];
  for (const n of nove) { const s = ma.get(n.dataset.f); if (s?.classList.contains('hotova')) { $('.nahled', s)?.remove(); n.replaceWith(s); } if (!s) vsechny = false; }
  return vsechny && nove.length === ma.size;
}
let fotoIndex = 0;
function napojGalerii() {
  dohledejObrazky(app);
  const p = $('.pasek'); if (!p) return;
  const nahledy = () => [...app.querySelectorAll('.nahledy button')];
  const dotahni = i => { for (const f of [...p.children].slice(Math.max(0, i), i + 2)) { const o = $('img[data-src]', f); if (o) { o.srcset = o.dataset.srcset; o.src = o.dataset.src; o.removeAttribute('data-src'); } } };
  const oznac = () => { fotoIndex = Math.round(p.scrollLeft / (p.clientWidth || 1)); if (fotoIndex) dotahni(fotoIndex); nahledy().forEach((b, i) => b.setAttribute('aria-pressed', i === fotoIndex)); app.querySelectorAll('.sipka').forEach(b => b.hidden = !nahledy()[fotoIndex + Number(b.dataset.krok)]); };
  const klid = matchMedia('(prefers-reduced-motion: reduce)').matches, na = i => { dotahni(i); p.scrollTo({ left: i * p.clientWidth, behavior: klid ? 'auto' : 'smooth' }); };
  p.scrollLeft = fotoIndex * p.clientWidth; oznac();
  // Druhá velká fotka přijde, až bude hotová první, nebo když člověk na galerii najede
  const prvni = p.children[0]; if (prvni?.classList.contains('hotova')) dotahni(0); else prvni?.addEventListener('load', () => dotahni(0), { capture: true, once: true });
  p.parentNode.addEventListener('pointerover', () => dotahni(fotoIndex), { passive: true, once: true });
  p.addEventListener('scroll', oznac, { passive: true });
  p.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); na(Math.max(0, Math.min(nahledy().length - 1, fotoIndex + d))); } });
  app.querySelectorAll('.sipka').forEach(b => b.onclick = () => na(Math.max(0, Math.min(nahledy().length - 1, fotoIndex + Number(b.dataset.krok)))));
  if ($('.nahledy')) $('.nahledy').onclick = e => { const i = nahledy().indexOf(e.target.closest('button')); if (i >= 0) na(i); };
}
const VEN = 'target="_blank" rel="noopener noreferrer"';
// Server najde přesnou stránku výrobku v obchodě a rovnou na ni přesměruje; v ukázce jsou odkazy zjištěné předem
const koupit = (r, o) => o.odkaz ?? (UKAZKA ? null : `/api/koupit?${new URLSearchParams({ slug: r.slug, varianta: r.varianta ?? '', n: o.id })}`);
const tlKoupit = (r, o) => koupit(r, o) ? `<a class="kup" href="${esc(koupit(r, o))}" ${VEN}>${t(o.druh === 'hledani' ? 'Najít v obchodě' : o.druh === 'prvni' ? 'Otevřít v obchodě' : o.druh === 'zbozi' ? 'Koupit přes Zboží.cz' : 'Koupit v obchodě')}${ikona('ven')}</a>` : '';
const obchodu = n => sklon(n, 'obchod', 'obchody', 'obchodů');
// Karty, které už člověk viděl: při otevření výrobku z nich hned ukážeme název, fotku a cenu
const karty = new Map();
// Ukázce prozradíme, kde záznam výrobku leží, ať nemusí čekat na celý seznam
const napoveda = v => UKAZKA && v ? { kategorie: v.kategorie, odhad: !!v.odhad } : {};
const klicKarty = v => v.slug + (v.varianta ? '/' + v.varianta : '');
const kartaVyrobku = v => { karty.set(klicKarty(v), v); return `<a class="karta" href="#v-${klicKarty(v)}" data-slug="${v.slug}" data-k="${klicKarty(v)}">${fotka(v, v.pokles >= 5 ? `<i class="stitek sleva">−${pct(v.pokles)}</i>` : v.minrok ? `<i class="stitek dno">${t`nejlevněji za rok`}</i>` : '')}<strong>${esc(v.nazev)}</strong>${v.pameti?.length > 1 ? `<small class="pam">${esc(v.pameti.join(', '))}</small>` : ''}
  ${cenaKarty(v)}</a>`; };
const hvezdy = v => v.hod ? `<small class="hv">${ikona('hvezda')}${pct(v.hod)}</small>` : '';
/** O kolik se cena změnila, když jsme ji teď znovu ověřili. */
const zmenaCeny = v => v.zmena ? `<small class="zm ${v.zmena < 0 ? 'dolu' : 'nahoru'}" title="${t`Proti ceně, kterou jsme tu ukazovali předtím`}"><span class="skryte">${v.zmena < 0 ? t('Zlevnilo o') : t('Zdražilo o')}</span>${kc(Math.abs(v.zmena))}</small>` : '';
const cenaKarty = v => v.od ? `<span class="radek"><span class="cena">${v.odhad ? `<small>${t`asi`} </small>` : ''}${cena(v.od)}</span>${zmenaCeny(v)}${v.obchodu ? `<small>${obchodu(v.obchodu)}</small>` : ''}${hvezdy(v)}</span>` : `<small class="ceka">${v.obchodu === 0 ? t('Teď ho nikdo nenabízí') : t('Klepnutím zjistíte ceny')}</small>`;
const nabizenych = l => l.some(v => v.obchodu > 0) ? l.filter(v => v.obchodu !== 0) : l;
const cenaRegalu = r => r.od ? `<span class="cena">${r.odhad ? `<small>${t`asi`} </small>` : r.presne ? '' : `<small>${t`od`} </small>`}${cena(r.od)}</span>` : `<small>${r.obchodu === 0 ? t('Teď ho nikdo nenabízí') : t('Porovnat ceny')}</small>`;
// Ceny zboží, které je zrovna vidět, zjistíme samy a po dvou hodinách je znovu ověříme. Ptáme se na celou obrazovku jedním dotazem, ať má prohlížeč volnou cestu pro kliknutí.
const CERSTVA = 2 * 36e5, viditelne = new Set(), ptaSe = { hrube: false, presne: false }; let klidDo = 0, casCen = null;
const zaElementem = el => el.classList.contains('kus') ? zbozi().find(r => klicKarty(r) === el.dataset.k) : karty.get(el.dataset.k);
// Nejdřív karty bez dnešní ceny, pak přesné ověření těch, které máme jen ze seznamu kategorie
const jeStara = v => v.odhad || !(v.cas > Date.now() - CERSTVA), kOvereni = (v, presne) => v && !v.pta && !(v.nejde > Date.now() - 5 * 60e3) && (presne ? v.presne === false && !jeStara(v) : jeStara(v));
const videt = UKAZKA || !window.IntersectionObserver ? null : new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting) viditelne.add(x.target); else viditelne.delete(x.target); dalsiCena(); }, { rootMargin: '100px 0px 500px' });
function prepisCenu(v) {
  for (const el of app.querySelectorAll(`[data-k="${klicKarty(v)}"]`)) {
    if (zaElementem(el) !== v) continue;
    const c = el.classList.contains('kus') ? $('.etiketa > :last-child', el) : $(':scope > .radek, :scope > .ceka', el); if (!c) continue;
    c.outerHTML = el.classList.contains('kus') ? cenaRegalu(v) : cenaKarty(v);
    ($('.cena', el) ?? el.lastElementChild)?.classList.add('nova-cena');
  }
}
// Chvilku počkáme, až se na obrazovku dostanou i sousední karty
function dalsiCena() { casCen ??= setTimeout(() => { casCen = null; zjistiCeny(false); if (!ptaSe.hrube) zjistiCeny(true); }, 40); }
async function zjistiCeny(presne) {
  const druh = presne ? 'presne' : 'hrube'; if (ptaSe[druh] || !ja || document.hidden || Date.now() < klidDo) return;
  const davka = []; // [výrobek, místo pro cenu]
  for (const el of viditelne) {
    if (davka.length >= (presne ? 4 : 20)) break;
    if (!el.isConnected || el.hidden) { viditelne.delete(el); videt.unobserve(el); continue; }
    const v = zaElementem(el); if (!kOvereni(v, presne)) continue;
    v.pta = true; const ceka = $('.ceka, .etiketa > small', el); davka.push([v, ceka]);
    if (ceka && !v.od) { ceka.textContent = t('Zjišťujeme cenu…'); ceka.classList.add('zjistuje'); }
  }
  if (!davka.length) return;
  ptaSe[druh] = true; let ceny = null;
  try { ({ ceny } = await api('POST', 'ceny', { karty: davka.map(([v]) => ({ slug: v.slug, varianta: v.varianta ?? undefined })), presne })); } catch { klidDo = Date.now() + 15e3; setTimeout(dalsiCena, 16e3); } // server neodpověděl, za chvilku to zkusíme znovu
  davka.forEach(([v, ceka], i) => {
    const r = ceny?.[i]; v.pta = false;
    if (r?.ceka && (v.cekalo = (v.cekalo ?? 0) + 1) < 12) return; // ještě se načítá, zeptáme se hned znovu
    v.cekalo = 0;
    if (r?.pauza) klidDo = Date.now() + r.pauza * 1e3; else if (r?.nejde || r?.ceka) v.nejde = Date.now(); else if (r) { zapisCenu(v, r, ceka); return; }
    if (ceka) prepisCenu(v);
  });
  ptaSe[druh] = false; dalsiCena();
}
function zapisCenu(v, r, ceka) {
  const pred = v.presne === false ? null : v.od, jina = v.odhad || r.od !== v.od || r.obchodu !== v.obchodu;
  Object.assign(v, { od: r.od, obchodu: r.obchodu, cas: r.cas ?? Date.now(), odhad: false });
  if (r.presne === false) v.presne = false; else if (v.presne === false) v.presne = true;
  if (pred && r.od && pred !== r.od) { v.zmena = r.od - pred; v.pokles = v.minrok = null; }
  if (r.obrazek && !v.obrazek) { Object.assign(v, { nazev: r.nazev, obrazek: r.obrazek, kategorie: v.kategorie ?? r.kategorie }); prekresliKartu(v); } else if (jina || ceka) prepisCenu(v);
  if (!r.obchodu) schovejNeprodavane();
}
/** Výrobek z velkého katalogu dostal fotku a pořádný název. */
function prekresliKartu(v) {
  for (const el of app.querySelectorAll(`.karta[data-k="${klicKarty(v)}"]`)) {
    if (zaElementem(el) !== v) continue;
    const ma = document.activeElement === el; el.insertAdjacentHTML('beforebegin', kartaVyrobku(v)); const n = el.previousElementSibling; el.remove();
    dohledejObrazky(n); videt?.observe(n); if (ma) n.focus({ preventScroll: true });
  }
}
/** Ve výsledcích hledání nemá co dělat zboží, které teď nikdo neprodává. */
function schovejNeprodavane() {
  const l = [...app.querySelectorAll('#nalezene .karta[data-k]')], je = l.some(el => karty.get(el.dataset.k)?.obchodu > 0);
  if (!je) return;
  for (const el of l) if (karty.get(el.dataset.k)?.obchodu === 0) el.hidden = true;
  $('#nalezene').dispatchEvent(new Event('schovano'));
}
const dohledejCeny = () => { if (videt) for (const el of app.querySelectorAll('.karta[data-k], a.kus[data-k]')) videt.observe(el); };
if (videt) setInterval(dalsiCena, 60e3);
const NEDAVNE = 'hc-nedavne' + (UKAZKA ? '-2' : '');
const nedavne = () => { try { return JSON.parse(localStorage.getItem(NEDAVNE)) ?? []; } catch { return []; } };
const zapamatuj = v => { try { localStorage.setItem(NEDAVNE, JSON.stringify([v, ...nedavne().filter(x => x.slug !== v.slug)].slice(0, 10))); } catch { /* bez úložiště */ } };
const STRANKA = 24; // tolik výsledků posílá server najednou
const KOSTRY = '<span class="karta" aria-hidden="true"><span class="fotka kostra"></span><i class="kostra r1"></i><i class="kostra r2"></i></span>'.repeat(10);
// ---------- výsledky s filtry: společné pro hledání i oddělení
const RAZENI = { vhodnost: 'Doporučené', obchody: 'Nejvíc obchodů', nejlevnejsi: 'Od nejlevnějšího', nejdrazsi: 'Od nejdražšího', slevy: 'Největší zlevnění', hodnoceni: 'Nejlépe hodnocené' };
const vypisy = new Map(); // adresa → načtené výsledky, ať je návrat zpět okamžitý
const siroke = matchMedia('(min-width: 1000px)'), rozbalene = new Set(['kategorie', 'cena', 'znacky', 'nabidka', 'hodnoceni', 'obchodu']);
const hezky = n => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return Math.round(n / k) * k; };
const prubeh = c => { const a = Math.log(Math.max(1, c.min)), b = Math.log(Math.max(1, c.max)) - a || 1; return { naCenu: x => hezky(Math.exp(a + b * x / 1000)), naPolohu: n => Math.max(0, Math.min(1000, Math.round((Math.log(Math.max(1, n)) - a) / b * 1000))) }; };

/**
 * Stránka s výsledky. „nacti(filtr, razeni, od)“ vrací výrobky i počty u jednotlivých filtrů, „hlava“ je nadpis stránky,
 * „po“ se zavolá po každém překreslení a „doplnky“ po prvním načtení.
 */
async function katalog({ zaklad, q = '', hlava, nacti, po, doplnky }) {
  const k = ++kolo, platne = () => k === kolo && kdeJsme() === zaklad, z = parametry(), vychozi = 'vhodnost';
  const klic = () => location.hash, m = vypisy.get(klic()) ?? { filtr: z.filtr, razeni: RAZENI[z.razeni] ? z.razeni : vychozi, vysledky: null };
  app.innerHTML = `${lista('')}${hlava}<main class="pas katalog"><div class="kategorie" id="kategorie"></div>
    <dialog class="filtry" id="filtry" aria-label="${t`Filtry`}"><div class="f-hlava"><h2 tabindex="-1">${t`Filtry`}</h2><button type="button" class="f-zavri" data-zavri aria-label="${t`Zavřít filtry`}">${ikona('krizek')}</button></div><div class="f-telo" id="f-telo">${'<i class="kostra f-k"></i>'.repeat(4)}</div>
      <div class="f-pata"><button type="button" class="druhy" data-vse>${t`Zrušit vše`}</button><button type="button" data-zavri id="f-hotovo">${t`Zobrazit`}</button></div></dialog>
    <div class="vypis"><div class="f-lista"><button type="button" class="druhy" id="f-otevri" aria-haspopup="dialog">${ikona('filtr')}<span>${t`Filtry`}</span><b class="pocet" hidden></b></button><p id="pocet" role="status"></p><label for="razeni" class="skryte">${t`Seřadit`}</label><select id="razeni">${Object.entries(RAZENI).map(([x, n]) => `<option value="${x}"${x === m.razeni ? ' selected' : ''}>${t(n)}</option>`).join('')}</select></div>
      <div class="zvolene" id="zvolene" hidden></div><div class="mriz" id="nalezene">${m.vysledky ? '' : KOSTRY}</div><button type="button" class="dalsi druhy" id="dalsi" hidden>${t`Zobrazit další`}</button><div id="pod-vypisem"></div></div></main>${paticka()}`;
  napojHledani();
  const okno = $('#filtry'), telo = $('#f-telo'), kats = $('#kategorie');
  let dotazu = 0, vice = { kategorie: false, znacky: false }, hledam = { kategorie: '', znacky: '' }, tahne = false;

  // Na počítači je filtr sloupec vedle výsledků, na mobilu vyjede zespodu jako okno
  const rozvrhni = () => { if (!okno.isConnected) { siroke.removeEventListener('change', rozvrhni); return; } if (okno.matches(':modal')) okno.close(); okno.toggleAttribute('open', siroke.matches); okno.setAttribute('role', siroke.matches ? 'region' : 'dialog'); };
  siroke.addEventListener('change', rozvrhni); rozvrhni();
  const zavri = () => { if (okno.matches(':modal')) okno.close(); };
  $('#f-otevri').onclick = () => { okno.showModal(); $('h2', okno).focus(); };
  okno.addEventListener('click', e => { if (e.target === okno || e.target.closest('[data-zavri]')) zavri(); });

  const volba = (skupina, x) => `<label class="volba"><input type="checkbox" data-f="${skupina}" value="${esc(x.nazev)}"${m.filtr[skupina].includes(x.nazev) ? ' checked' : ''}><span>${esc(skupina === 'kategorie' ? tKategorie(x.nazev) : x.nazev)}</span><small>${x.pocet.toLocaleString(misto())}</small></label>`;
  const seznam = (skupina, l, KOLIK) => {
    const h = bezDiakritiky(hledam[skupina]), vse = h ? l.filter(x => bezDiakritiky(skupina === 'kategorie' ? tKategorie(x.nazev) : x.nazev).includes(h)) : l, zv = m.filtr[skupina];
    // Zvolené jsou vždy nahoře, ať se nemusí hledat
    const s = [...vse].sort((a, b) => zv.includes(b.nazev) - zv.includes(a.nazev)), videt = vice[skupina] || h || s.length <= KOLIK + 2 ? s.slice(0, 200) : s.slice(0, Math.max(KOLIK, zv.length));
    return (videt.map(x => volba(skupina, x)).join('') || `<p class="f-nic">${skupina === 'kategorie' ? t`Takovou kategorii tu nemáme.` : t`Takovou značku tu nemáme.`}</p>`) + (videt.length < s.length && !h ? `<button type="button" class="odkaz" data-vice="${skupina}">${t`Zobrazit dalších ${s.length - videt.length}`}</button>` : '');
  };
  const prepinac = (f, h, popis, pocet) => `<label class="volba${pocet || m.filtr[f] ? '' : ' nic'}"><input type="checkbox" data-f="${f}" value="${h}"${m.filtr[f] === h || m.filtr[f] === true ? ' checked' : ''}><span>${popis}</span><small>${pocet.toLocaleString(misto())}</small></label>`;
  const skupina = (id, nazev, obsah) => `<details class="fs" data-fs="${id}"${rozbalene.has(id) ? ' open' : ''}><summary>${nazev}<b class="pocet" hidden></b>${ikona('dal')}</summary><div class="fs-telo" id="fs-${id}">${obsah}</div></details>`;
  const hledejVe = (s, popis) => `<label class="f-hledej">${ikona('lupa')}<input type="search" data-hledej="${s}" placeholder="${popis}" aria-label="${popis}" autocomplete="off"></label><div class="f-seznam"></div>`;
  /** Kostra panelu vznikne jednou se všemi skupinami, pak se mění jen seznamy a čísla, takže posuvník ani psaní nic nepřeruší. */
  const postavFiltry = () => {
    telo.innerHTML = [
      skupina('cena', t`Cena`, `<div class="ceny" aria-hidden="true"></div><div class="tahla"><input type="range" id="c-od" min="0" max="1000" aria-label="${t`Cena od`}"><input type="range" id="c-do" min="0" max="1000" aria-label="${t`Cena do`}"></div><div class="od-do"><label><span>${t`od`}</span><input inputmode="numeric" id="f-od" autocomplete="off" aria-label="${t`Cena od v korunách`}"></label><label><span>${t`do`}</span><input inputmode="numeric" id="f-do" autocomplete="off" aria-label="${t`Cena do v korunách`}"></label></div>`),
      skupina('nabidka', t`Zlevnění`, ''), skupina('kategorie', t`Kategorie`, hledejVe('kategorie', t`Najít kategorii`)),
      skupina('znacky', t`Značka`, hledejVe('znacky', t`Najít značku`)),
      skupina('hodnoceni', t`Hodnocení zákazníků`, ''), skupina('obchodu', t`Počet obchodů`, ''),
    ].join('');
  };
  const kresliCenu = () => {
    const c = m.moznosti.cena, box = $('#fs-cena'); if (!box || !c) return;
    const p = prubeh(c), od = m.filtr.od == null ? 0 : p.naPolohu(m.filtr.od), do_ = m.filtr.do == null ? 1000 : p.naPolohu(m.filtr.do), vrch = Math.sqrt(Math.max(...c.sloupce));
    $('.ceny', box).innerHTML = c.sloupce.map(n => `<i style="--v:${(Math.sqrt(n) / vrch).toFixed(3)}"></i>`).join('');
    if (!tahne) { $('#c-od').value = od; $('#c-do').value = do_; }
    for (const [i, h, jinak] of [['#f-od', m.filtr.od, c.min], ['#f-do', m.filtr.do, c.max]]) { const e = $(i); if (document.activeElement !== e) e.value = h ?? ''; e.placeholder = Math.round(jinak).toLocaleString(misto()); }
    oznacCenu();
  };
  const oznacCenu = () => {
    const c = m.moznosti.cena, p = prubeh(c), a = Number($('#c-od').value), b = Number($('#c-do').value), box = $('#fs-cena');
    $('.tahla', box).style.cssText = `--a:${a / 10}%;--b:${b / 10}%`;
    [...$('.ceny', box).children].forEach((i, n, l) => { const s = (n + .5) / l.length * 1000; i.className = s >= a && s <= b ? 'v' : ''; });
    $('#c-od').setAttribute('aria-valuetext', a ? kc(p.naCenu(a)) : kc(c.min)); $('#c-do').setAttribute('aria-valuetext', b < 1000 ? kc(p.naCenu(b)) : kc(c.max));
  };
  const kresliFiltry = () => {
    const o = m.moznosti, f = m.filtr, kde = document.activeElement, zpet = telo.contains(kde) && kde.dataset.f ? [kde.dataset.f, kde.value] : null;
    if (!$('.fs', telo)) postavFiltry();
    // Skupina, ze které není co vybrat, se schová; po zrušení filtru se zase objeví
    const ma = { cena: o.cena && (o.cena.max > o.cena.min || f.od != null || f.do != null), kategorie: o.kategorie.length > 1 || f.kategorie.length, znacky: o.znacky.length > 1 || f.znacky.length, hodnoceni: o.hodnoceni.at(-1) || f.hodnoceni };
    for (const [id, je] of Object.entries(ma)) $(`[data-fs=${id}]`, telo).hidden = !je;
    for (const s of ['kategorie', 'znacky']) $(`#fs-${s} .f-hledej`, telo).hidden = o[s].length <= 10 && !hledam[s];
    kresliCenu();
    $('#fs-nabidka').innerHTML = prepinac('sleva', true, t`Skutečně zlevněné`, o.sleva) + prepinac('minrok', true, t`Nejlevněji za rok`, o.minrok);
    $('#fs-kategorie .f-seznam').innerHTML = seznam('kategorie', o.kategorie, 7);
    $('#fs-znacky .f-seznam').innerHTML = seznam('znacky', o.znacky, 8);
    $('#fs-hodnoceni').innerHTML = HODNOCENI.map((h, i) => prepinac('hodnoceni', h, `<span class="hv">${ikona('hvezda')}${t`${h} % a víc`}</span>`, o.hodnoceni[i])).join('');
    $('#fs-obchodu').innerHTML = OBCHODU.map((h, i) => prepinac('obchodu', h, t`Aspoň ${sklon(h, 'obchod', 'obchody', 'obchodů')}`, o.obchodu[i])).join('');
    const pocty = { cena: +(f.od != null || f.do != null), nabidka: f.sleva + f.minrok, kategorie: f.kategorie.length, znacky: f.znacky.length, hodnoceni: +!!f.hodnoceni, obchodu: +!!f.obchodu };
    for (const d of telo.children) { const b = $('summary .pocet', d), n = pocty[d.dataset.fs]; b.hidden = !n; b.textContent = n; }
    const n = kolik(f), b = $('#f-otevri .pocet'); b.hidden = !n; b.textContent = n; okno.classList.toggle('ma-filtr', !!n);
    $('#f-hotovo').textContent = t`Zobrazit ${sklon(m.celkem, 'výrobek', 'výrobky', 'výrobků')}`;
    // Seznam se překreslil, tak vrátíme zaměření na stejnou volbu
    if (zpet) [...telo.querySelectorAll('[data-f]')].find(i => i.dataset.f === zpet[0] && i.value === zpet[1])?.focus({ preventScroll: true });
  };
  const stitky = () => {
    const f = m.filtr, s = (k_, h, popis) => `<button type="button" data-zrus="${k_}" data-h="${esc(h)}" aria-label="${t`Zrušit filtr ${esc(popis)}`}">${esc(popis)}${ikona('krizek')}</button>`;
    const l = [...f.kategorie.map(x => s('kategorie', x, tKategorie(x))), ...f.znacky.map(x => s('znacky', x, x)),
      ...(f.od != null || f.do != null ? [s('cena', '', f.od == null ? t`do ${kc(f.do)}` : f.do == null ? t`od ${kc(f.od)}` : `${kc(f.od)} – ${kc(f.do)}`)] : []),
      ...(f.sleva ? [s('sleva', '', t`Skutečně zlevněné`)] : []), ...(f.minrok ? [s('minrok', '', t`Nejlevněji za rok`)] : []), ...(f.hodnoceni ? [s('hodnoceni', '', t`${f.hodnoceni} % a víc`)] : []), ...(f.obchodu ? [s('obchodu', '', t`Aspoň ${sklon(f.obchodu, 'obchod', 'obchody', 'obchodů')}`)] : [])];
    const e = $('#zvolene'); e.hidden = !l.length; e.innerHTML = l.join('') + (l.length > 1 ? `<button type="button" class="odkaz" data-vse>${t`Zrušit vše`}</button>` : '');
  };
  const kresliKategorie = () => {
    const zv = m.filtr.kategorie;
    if (m.ukazky?.length > 1) {
      if (!$('.kat', kats)) { kats.innerHTML = rada(); $('.posuv', kats).innerHTML = m.ukazky.map(x => `<button type="button" class="kat" data-kat="${esc(x.nazev)}"><span class="fotka" style="--t:${ton({ obrazek: x.obrazek, kategorie: x.nazev })}">${x.obrazek ? obr(x.obrazek, '', 'decoding="async"') : bezFotky({ nazev: tKategorie(x.nazev) })}</span><b>${esc(tKategorie(x.nazev))}</b><small>${x.pocet.toLocaleString(misto())}</small></button>`).join(''); napojRadu($('.rada', kats)); }
    } else if (!m.ukazky && m.moznosti.kategorie.length > 1) {
      const l = m.moznosti.kategorie.filter((x, i) => i < 8 || zv.includes(x.nazev));
      kats.innerHTML = `<div class="filtr" role="group" aria-label="${t`Kategorie`}">${l.map(x => `<button type="button" data-kat="${esc(x.nazev)}">${esc(tKategorie(x.nazev))} <span>${x.pocet.toLocaleString(misto())}</span></button>`).join('')}</div>`;
    }
    kats.querySelectorAll('[data-kat]').forEach(b => b.setAttribute('aria-pressed', zv.includes(b.dataset.kat)));
  };
  // Schované zboží, které teď nikdo neprodává, do počtu nepatří
  const pocet = () => {
    const skryto = m.vysledky.length - nabizenych(m.vysledky).length, celkem = m.celkem - skryto, vse = m.vse - skryto;
    $('#pocet').innerHTML = celkem < vse ? t`<b>${celkem.toLocaleString(misto())}</b> z ${sklon(vse, 'výrobku', 'výrobků', 'výrobků')}` : `${zaklad === '#hledat' && vse >= 1500 ? t('přes') + ' ' : ''}<b>${sklon(celkem, 'výrobek', 'výrobky', 'výrobků')}</b>`;
    if (UKAZKA && q && m.neuplne) $('#pocet').innerHTML = `${celkem ? $('#pocet').innerHTML + ' · ' : ''}<span class="hleda">${t`prohledáváme celý katalog (${Math.round(m.neuplne * 100)} %)`}</span>`;
  };
  $('#nalezene').addEventListener('schovano', pocet);
  const kresliVysledky = pridano => {
    const mr = $('#nalezene'), n = m.vysledky.length;
    if (pridano) mr.insertAdjacentHTML('beforeend', m.vysledky.slice(-pridano).map(kartaVyrobku).join(''));
    else mr.innerHTML = nabizenych(m.vysledky).map(kartaVyrobku).join('') || (UKAZKA && m.neuplne ? KOSTRY : '') || `<div class="prazdno f-prazdno"><b>${kolik(m.filtr) ? t`Na zvolené filtry nic nesedí` : t`Tady zatím nic není`}</b>${kolik(m.filtr) ? `<button type="button" data-vse>${t`Zrušit filtry`}</button>` : ''}</div>`;
    mr.removeAttribute('aria-busy');
    pocet();
    $('#dalsi').hidden = n >= m.celkem || !n;
    po?.(m); dohledejObrazky(app); dohledejCeny();
  };
  const kresli = () => { kresliKategorie(); kresliFiltry(); stitky(); kresliVysledky(); };
  const uloz = () => { vypisy.delete(klic()); vypisy.set(klic(), m); if (vypisy.size > 12) vypisy.delete(vypisy.keys().next().value); };
  // Samo se načítá jen zboží, které někdo prodává; názvy z velkého katalogu až na kliknutí
  const zname = r => r.vysledky.every(v => v.obchodu != null);
  const obnov = async () => {
    const d = ++dotazu, r = await nacti(m.filtr, m.razeni, 0); if (d !== dotazu || !platne()) return;
    Object.assign(m, r, { ukazky: r.ukazky ?? m.ukazky, samo: zname(r), dale: undefined }); uloz(); kresli(); if (UKAZKA) dotahni();
  };
  /** Ukázka odpoví hned z toho, co má v paměti, a celý katalog dočítá po částech. Zobrazené zboží zůstává na místě, ať nikdo neklepne vedle; další se přidá pod něj. „dale“ říká, odkud pak pokračovat. */
  const dotahni = async () => {
    const d = dotazu;
    while (m.neuplne) {
      let r; try { r = await nacti(m.filtr, m.razeni, 0, m.neuplne); } catch (e) { if (d === dotazu && platne()) { m.neuplne = null; kresliVysledky(); rekni(e.message, true); } return; }
      if (d !== dotazu || !platne()) return;
      const bylo = m.vysledky, mam = new Set(bylo.map(klicKarty)), nech = bylo.length && m.razeni === vychozi, nove = nech && bylo.length < STRANKA ? r.vysledky.filter(v => !mam.has(klicKarty(v))) : [];
      Object.assign(m, r, { ukazky: m.ukazky, samo: zname(r) }, nech ? { vysledky: [...bylo, ...nove], dale: bylo.length < STRANKA ? r.vysledky.length : 0 } : { dale: undefined }); uloz();
      if (!nech) kresli(); else { kresliKategorie(); kresliFiltry(); if (nove.length) kresliVysledky(nove.length); else { pocet(); $('#dalsi').hidden = m.vysledky.length >= m.celkem; po?.(m); } }
    }
  };
  /** Změna filtru: hned ji zapíšeme do adresy a výsledky vyměníme, až dorazí. */
  const zmena = zmeny => {
    vypisy.delete(klic()); Object.assign(m.filtr, zmeny);
    history.replaceState(history.state, '', zaklad + (doAdresy(m.filtr, m.razeni, vychozi, q) || (zaklad === '#hledat' ? '?q=' : '')));
    $('#nalezene').setAttribute('aria-busy', 'true'); stitky();
    return zkus(obnov).finally(() => $('#nalezene')?.removeAttribute('aria-busy'));
  };
  const prepni = (l, h) => l.includes(h) ? l.filter(x => x !== h) : [...l, h];
  const zrusVse = () => zmena(structuredClone(PRAZDNY));
  const doVidu = () => { const y = $('.vypis').getBoundingClientRect().top; if (y < -40 && siroke.matches) scrollBy({ top: y - 16, behavior: 'instant' }); };
  telo.addEventListener('toggle', e => { const id = e.target.dataset.fs; if (id) rozbalene[e.target.open ? 'add' : 'delete'](id); }, true);
  telo.addEventListener('change', e => {
    const i = e.target, f = i.dataset.f;
    if (f === 'kategorie' || f === 'znacky') zmena({ [f]: prepni(m.filtr[f], i.value) }).then(doVidu);
    else if (f === 'sleva' || f === 'minrok') zmena({ [f]: i.checked }).then(doVidu);
    else if (f) zmena({ [f]: i.checked ? Number(i.value) : 0 }).then(doVidu);
    else if (i.type === 'range') { tahne = false; const p = prubeh(m.moznosti.cena), a = Number($('#c-od').value), b = Number($('#c-do').value); zmena({ od: a <= 0 ? null : p.naCenu(a), do: b >= 1000 ? null : p.naCenu(b) }).then(doVidu); }
    else if (i.id === 'f-od' || i.id === 'f-do') { let a = castka($('#f-od').value), b = castka($('#f-do').value); if (a && b && a > b) [a, b] = [b, a]; $('#f-od').value = a ?? ''; $('#f-do').value = b ?? ''; zmena({ od: a, do: b }).then(doVidu); }
  });
  telo.addEventListener('input', e => {
    const i = e.target;
    if (i.type === 'range') {
      tahne = true; const a = $('#c-od'), b = $('#c-do');
      if (Number(a.value) > Number(b.value) - 20) { if (i === a) a.value = Math.max(0, Number(b.value) - 20); else b.value = Math.min(1000, Number(a.value) + 20); }
      const p = prubeh(m.moznosti.cena); $('#f-od').value = Number(a.value) ? p.naCenu(Number(a.value)) : ''; $('#f-do').value = Number(b.value) < 1000 ? p.naCenu(Number(b.value)) : ''; oznacCenu();
    } else if (i.dataset.hledej) { const s = i.dataset.hledej; hledam[s] = i.value.trim(); $(`#fs-${s} .f-seznam`).innerHTML = seznam(s, m.moznosti[s], s === 'znacky' ? 8 : 7); }
  });
  telo.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('#f-od,#f-do')) e.target.blur(); });
  telo.addEventListener('click', e => { const b = e.target.closest('[data-vice]'); if (b) { const s = b.dataset.vice, i = b.parentElement.querySelectorAll('.volba').length; vice[s] = true; kresliFiltry(); $(`#fs-${s}`).querySelectorAll('.volba input')[i]?.focus({ preventScroll: true }); } });
  kats.addEventListener('click', e => { const b = e.target.closest('[data-kat]'); if (b) { const h = b.dataset.kat, l = m.filtr.kategorie; zmena({ kategorie: l.length === 1 && l[0] === h ? [] : [h] }).then(() => [...kats.querySelectorAll('[data-kat]')].find(x => x.dataset.kat === h)?.focus({ preventScroll: true })); } });
  $('.katalog').addEventListener('click', e => {
    if (e.target.closest('[data-vse]')) { zrusVse(); return; }
    const b = e.target.closest('[data-zrus]'); if (!b) return;
    const { zrus, h } = b.dataset;
    zmena(zrus === 'cena' ? { od: null, do: null } : zrus === 'kategorie' || zrus === 'znacky' ? { [zrus]: m.filtr[zrus].filter(x => x !== h) } : { [zrus]: PRAZDNY[zrus] }).then(() => ($('#zvolene button') ?? $('#razeni')).focus({ preventScroll: true }));
  });
  $('#razeni').onchange = e => { m.razeni = e.target.value; zmena({}); };
  const pridej = async sam => {
    const d = dotazu, mam = new Set(m.vysledky.map(klicKarty)); let r, n;
    do { r = await nacti(m.filtr, m.razeni, m.dale ?? m.vysledky.length); if (d !== dotazu || !platne()) return; n = r.vysledky.filter(v => !mam.has(klicKarty(v))); if (m.dale != null) m.dale += r.vysledky.length; } while (m.dale != null && !n.length && r.vysledky.length);
    m.vysledky.push(...n); m.samo = zname(r); if (!r.vysledky.length) m.celkem = m.vysledky.length;
    const kde = m.vysledky.length - n.length; kresliVysledky(n.length); if (!sam) $(`#nalezene .karta:nth-child(${kde + 1})`)?.focus({ preventScroll: true });
  };
  let samo_ = 0, nacita = false;
  const dalsi = async sam => {
    if (nacita) return; nacita = true;
    try { await (sam ? pridej(true).catch(() => { samo_ = 99; }) : zkus(() => pridej(false), $('#dalsi'))); } finally { nacita = false; }
    if (platne()) { hlidac.unobserve($('#dalsi')); hlidac.observe($('#dalsi')); }
  };
  const hlidac = new IntersectionObserver(l => { if (!platne()) { hlidac.disconnect(); return; } if (l.at(-1).isIntersecting && samo_ < 6 && m.vysledky?.length && m.samo) { samo_++; dalsi(true); } }, { rootMargin: '0px 0px 900px' });
  hlidac.observe($('#dalsi'));
  $('#dalsi').onclick = () => { samo_ = 0; dalsi(false); };
  const prvni = async () => {
    try { await obnov(); } catch (e) {
      if (e.kod === 401) { ja = null; ukaz(); return; }
      if (!platne() || m.vysledky) return;
      $('#pocet').textContent = e.message; $('#nalezene').innerHTML = `<button type="button" id="znovu">${t`Zkusit znovu`}</button>`;
      $('#znovu').onclick = () => { $('#pocet').textContent = ''; $('#nalezene').innerHTML = KOSTRY; prvni(); }; return;
    }
    if (platne() && m.vysledky) await doplnky?.(m, platne, () => kresliVysledky());
    // Velký katalog na pomalém disku nestihl odpovědět celý; zbytek doplníme, dokud člověk ještě nezačal procházet
    if (m.neuplne && !UKAZKA) { await new Promise(ok => setTimeout(ok, 1500)); if (platne() && m.vysledky.length <= STRANKA && scrollY < 300) await obnov().catch(() => {}); }
  };
  if (m.vysledky) { kresli(); if (UKAZKA) dotahni(); doplnky?.(m, platne, () => kresliVysledky()); } else await prvni();
}

async function hledani() {
  // Starší odkazy a záložky mají jen „#hledat“
  const { q } = parametry();
  if (!q) { kolo++; app.innerHTML = `${lista('')}<main class="pas"><h1>${t`Co hledáte?`}</h1></main>${paticka()}`; napojHledani(); $('#odkaz').focus(); return; }
  let cesky = naCesky(q), u = null;
  const hlava = `<div class="pas hlava"><h1>${t`Výsledky pro „${esc(q)}“`}</h1><p id="stav" hidden></p></div>`;
  await katalog({ zaklad: '#hledat', q, hlava,
    nacti: async (filtr, razeni, od, neuplne) => {
      let r = await (vezmiVypis('hledani', cesky, filtr, razeni, od) ?? api('POST', 'hledani', { dotaz: cesky, filtr, razeni, od, neuplne }));
      // Překlad dotazu nemusí sedět na název výrobku, pak hledáme přesně to, co člověk napsal
      if (!od && cesky !== q && !(UKAZKA && r.neuplne) && (!r.vse || r.ukazka?.priblizne || r.ukazka?.opraveno)) { const p = await api('POST', 'hledani', { dotaz: q, filtr, razeni }); if (p.vse && !(p.ukazka?.priblizne && r.vse)) { r = p; cesky = q; } }
      return { ...r, cesky };
    },
    po: m => {
      const s = m.stav, nic = !m.vse; u = m.ukazka; cesky = m.cesky ?? cesky;
      const l = u ? m.neuplne ? [] : [nic ? t`V ukázce „${q}“ není.` + ' ' + t('Zkuste třeba iPhone, Samsung, pračka, lednice, sluchátka nebo Lego.') : u.opraveno ? t`Hledali jsme „${u.opraveno}“.` : u.priblizne && t`V ukázce „${q}“ není, tohle je nejblíž.`]
        : [nic ? t('Nic jsme nenašli. Zkuste značku a model, třeba „Bosch Serie 6“.') : m.vse >= 600 && t('Výsledků je hodně. Přidejte značku nebo model.'), s.bezi ? t`Katalog zboží se právě připravuje (${s.celkem ? Math.round(s.hotovo / s.celkem * 100) : 0} %), výsledky zatím nejsou úplné.` : nic && !s.pripraven && t('Katalog zboží ještě není připravený.')];
      const e = $('#stav'), zprava = l.filter(Boolean).join(' '); e.hidden = !zprava; e.textContent = zprava;
      // Málo výsledků doplníme podobným zbožím
      const mam = new Set(m.vysledky.map(v => v.slug)), p = m.vysledky.length < 12 && !kolik(m.filtr) ? (m.podobne ?? []).filter(v => !mam.has(v.slug)) : [];
      $('#pod-vypisem').innerHTML = (p.length ? `<h2 id="pod-n">${t`Podobné zboží`}</h2><div class="mriz" id="podobne">${p.map(kartaVyrobku).join('')}</div>` : '') + (u ? `<p class="pozn">${t`Hledali jsme mezi ${u.pocet.toLocaleString(misto())} výrobky s cenami ze Zboží.cz k ${new Date(u.cas).toLocaleDateString(misto())}. Fotky a nabídky obchodů má v téhle verzi ${u.sFotkou.toLocaleString(misto())} nejprodávanějších, u ostatních je cena orientační.`}</p>` : '');
    },
    doplnky: async (m, platne, kresli) => {
      // S pamětí v dotazu musí cena patřit k ní. Po dvou, ať má prohlížeč volnou cestu pro kliknutí.
      const sPameti = /\d\s*[gt]b\b/i.test(cesky), l = sPameti && !UKAZKA ? m.vysledky.slice(0, 6) : [];
      await Promise.all([0, 1].map(async () => { for (let v; platne() && (v = l.shift());) {
        if (v.pameti) continue;
        let r; try { r = await api('POST', 'vyrobek', { slug: v.slug }); } catch { continue; }
        // Varianta s vlastní stránkou (jiná úhlopříčka) je ve výsledcích sama za sebe
        const nase = r.varianty.length > 1 ? podleDotazu(cesky, r.varianty) : null, chtel = nase?.slug ? null : nase, jina = chtel && chtel.kod !== r.varianta;
        Object.assign(v, { kategorie: r.kategorie ?? v.kategorie, nazev: chtel ? nazevVarianty(r.nazev, chtel.nazev) : r.nazev, obrazek: chtel ? chtel.obrazek ?? v.obrazek ?? r.obrazek : r.obrazek, obchodu: jina ? chtel.obchodu : r.obchodu, od: jina ? chtel.od : r.od, varianta: chtel?.kod ?? null, pameti: pameti(r.varianty) });
        if (platne() && m.vysledky.includes(v)) { const zam = document.activeElement?.dataset?.slug; kresli(); if (zam) $(`[data-slug="${zam}"]`)?.focus(); }
      } }));
      // Podobné zboží bereme od prvního, který se prodává
      const vzor = m.vysledky.find(v => v.obchodu) ?? m.vysledky[0];
      if (platne() && !m.podobne && vzor && m.vysledky.length < 12) { m.podobne = []; const r = await api('POST', 'navic', { slug: vzor.slug, ...napoveda(vzor) }).catch(() => null); if (r) { m.podobne = r.podobne; if (platne()) kresli(); } }
    } });
}

async function oddeleni(id) {
  const d = ODDELENI.find(o => o.id === id);
  if (!d) { location.hash = 'prehled'; return; }
  await katalog({ zaklad: '#k-' + id,
    hlava: `<div class="pruh" style="--t:${d.ton}"><div class="pas"><div><nav class="drobky" aria-label="${t`Cesta`}"><a href="#prehled">${t`Domů`}</a><span>${ikona('dal')}${t`Oddělení`}</span></nav><h1>${t(d.nazev)}</h1></div><img src="oddeleni/${id}.${format}" alt=""></div></div>`,
    nacti: (filtr, razeni, od, neuplne) => vezmiVypis('oddeleni', id, filtr, razeni, od) ?? api('POST', 'oddeleni', { id, filtr, razeni, od, neuplne }) });
}

/** Přehled všech kategorií. Dlouhá oddělení ukážou jen největší, zbytek se rozbalí nebo najde. */
let kategorieVse = null;
async function kategorie() {
  const KOLIK = 12, zname = kategorieVse?.cas > Date.now() - 10 * 60e3;
  app.innerHTML = `${lista('')}<main class="pas vsekat"><nav class="drobky" aria-label="${t`Cesta`}"><a href="#prehled">${t`Domů`}</a></nav><h1>${t`Všechny kategorie`}</h1><p id="vk-kolik" role="status"></p>
    <label class="f-hledej" for="vk-hledej">${ikona('lupa')}<input type="search" id="vk-hledej" placeholder="${t`Najít kategorii`}" aria-label="${t`Najít kategorii`}" autocomplete="off"></label><div id="vk"><i class="kostra"></i><i class="kostra"></i></div></main>${paticka()}`;
  napojHledani();
  if (!zname) try { kategorieVse = { ...await api('GET', 'kategorie'), cas: Date.now() }; } catch (e) { if (kdeJsme() !== '#kategorie') return; if (e.kod === 401) { ja = null; ukaz(); return; } if (!kategorieVse) { $('#vk').innerHTML = `<p class="prazdno">${esc(e.message)}</p>`; return; } }
  if (kdeJsme() !== '#kategorie' || !$('#vk')) return;
  const otevrene = new Set(), pole = $('#vk-hledej'), l = kategorieVse.oddeleni.map(o => ({ ...o, d: ODDELENI.find(x => x.id === o.id), k: o.kategorie.map(([nazev, pocet]) => ({ nazev, pocet, jmeno: tKategorie(nazev), hl: ' ' + bezDiakritiky(tKategorie(nazev)) })) }));
  const celkem = l.reduce((s, o) => s + o.k.length, 0);
  const kresli = () => {
    const h = bezDiakritiky(pole.value.trim()), vidim = l.map(o => ({ ...o, v: h ? o.k.filter(x => x.hl.includes(h)) : o.k })).filter(o => o.v.length), n = vidim.reduce((s, o) => s + o.v.length, 0);
    $('#vk-kolik').textContent = h ? sklon(n, 'kategorie', 'kategorie', 'kategorií') : t`${sklon(celkem, 'kategorie', 'kategorie', 'kategorií')} v ${l.length} odděleních`;
    $('#vk').innerHTML = vidim.map(o => { const vse = h || otevrene.has(o.id) || o.v.length <= KOLIK + 3; return `<section style="--t:${o.d.ton}"><h2><a href="#k-${o.id}"><img src="oddeleni/${o.id}.${format}" alt="" loading="lazy">${t(o.d.nazev)}<small>${sklon(o.pocet, 'výrobek', 'výrobky', 'výrobků')}</small></a></h2><ul>${(vse ? o.v : o.v.slice(0, KOLIK)).map(x => `<li><a href="#k-${o.id}${esc(doAdresy({ ...PRAZDNY, kategorie: [x.nazev] }))}">${esc(x.jmeno)}<small>${x.pocet.toLocaleString(misto())}</small></a></li>`).join('')}</ul>${vse ? '' : `<button type="button" class="odkaz" data-vic="${o.id}">${t`Zobrazit dalších ${o.v.length - KOLIK}`}</button>`}</section>`; }).join('') || `<p class="prazdno">${t`Takovou kategorii tu nemáme.`}</p>`;
  };
  pole.addEventListener('input', kresli); $('#vk').addEventListener('click', e => { const b = e.target.closest('[data-vic]'); if (!b) return; const s = b.closest('section'); otevrene.add(b.dataset.vic); const i = [...$('#vk').children].indexOf(s); kresli(); $('#vk').children[i].querySelectorAll('li a')[KOLIK]?.focus({ preventScroll: true }); });
  kresli();
}

const volby = { doprava: false, pouzite: false, vsechny: false, dni: 400 };
const VELKE = /^(alza|datart|planeo|mironet|smarty|okay|electro ?world|expert\.|ts ?bohemia|czc|notino|dr\.? ?max|pilulka|benu|lékárna\.cz|sportisimo|decathlon|allegro|kaufland|mountfield|hornbach|bauhaus|obi\b|sephora|dm drogerie|rossmann|teta|footshop|zalando|queens|megaknihy|dráčik|pompo|bambule|4camping|košík|rohlik|istores|kasa\.|super zoo|tescoma|ikea|siko|jysk|fann|hervis|intersport|a3 ?sport|xzone|comfor|samsung\.com|t-mobile|o2|sony cent)/i;
// Velké obchody, ve kterých jde hledat přímo, i když nabídku na Zboží.cz nemají
const JINDE = [['Alza.cz', 'https://www.alza.cz/search.htm?exps='], ['DATART', 'https://www.datart.cz/vyhledavani?q=', /^(telefony|pocitace|tv|hry|foto|hodinky|kuchyne|domacnost|krasa)$/], ['Allegro', 'https://allegro.cz/vyhledavani?string=']];
const nazevH1 = n => esc(n).replace(/(\d) (?=[GT]B\b)| (?=\d{1,2}(?:,|$))/g, '$1\u00a0');

/** Dokud neznáme dnešní nabídky (r), o dnešní ceně nic netvrdíme. */
function nadpisHistorie(r, hist, x) {
  const pas = x.max > x.min ? (x.ted - x.min) / (x.max - x.min) : 0, vic = x.ted - x.min;
  return !r || hist.varianta && x.max !== x.min ? t('Vývoj ceny') : x.max === x.min ? t('Cena se celou dobu nehnula') : vic <= 0 ? t('Levnější to za celou dobu nebylo') : pas < .12 ? t`Skoro na minimu, jen o ${kc(vic)} víc` : t`Nejlevněji to bylo o ${kc(vic)} méně`;
}
/** Vývoj ceny za rok: kdy bylo zboží nejlevnější, kdy nejdražší a jak je na tom dnes. */
function historieHtml(r, hist, x) {
  const cizi = hist.varianta, pas = x.max > x.min ? (x.ted - x.min) / (x.max - x.min) : 0, vic = x.ted - x.min, od = new Date(x.od).toLocaleDateString(misto(), { month: 'long', year: 'numeric' });
  return `<div class="nadpis"><div><h2>${nadpisHistorie(r, hist, x)}</h2><p>${cizi ? t`Zboží.cz vede historii u varianty ${esc(cizi)}.` + ' ' : ''}${t`Nejnižší cena ze všech obchodů, sledováno od: ${od}.`}</p></div>
    <div class="filtr" role="group" aria-label="${t`Období grafu`}">${[[90, t('3 měsíce')], [400, t('Celé období')]].map(([d, n]) => `<button type="button" data-obd="${d}" aria-pressed="${volby.dni === d}">${n}</button>`).join('')}</div></div>
    <div class="rok"><div class="graf velky-graf" id="graf-rok"></div><dl class="mezniky">
      <div class="lo"><dt>${t`Nejlevnější`}</dt><dd>${cena(Math.round(x.min))}</dd><dd class="kdy">${x.kdyMin}</dd></div><div class="hi"><dt>${t`Nejdražší`}</dt><dd>${cena(Math.round(x.max))}</dd><dd class="kdy">${x.kdyMax}</dd></div>
      ${cizi ? '' : `<div class="ted"><dt>${UKAZKA && Date.now() - r.cas > 864e5 ? `${t`K`} ${new Date(r.cas).toLocaleDateString(misto(), { day: 'numeric', month: 'numeric' })}` : t('Dnes')}</dt><dd>${cena(Math.round(x.ted))}</dd><dd class="kdy">${vic <= 0 ? t('na minimu') : t`${pct(Math.max(1, vic / x.min * 100))} nad minimem`}</dd></div>`}</dl></div>
    ${cizi || x.max === x.min ? '' : `<div class="merka" aria-hidden="true"><i style="left:${Math.max(0, Math.min(100, pas * 100))}%"></i><span>${t`levné`}</span><span>${t`drahé`}</span></div>`}
    <details><summary>${t`Ceny po měsících`}</summary><table><thead><tr><th>${t`Měsíc`}</th><th>${t`Nejníž`}</th><th>${t`Nejvýš`}</th></tr></thead><tbody>${x.mesice.map(([m, [a, b]]) => `<tr><td>${m}</td><td>${kc(a)}</td><td>${kc(b)}</td></tr>`).reverse().join('')}</tbody></table></details>
    <p class="pozn">${t`Zdroj: Zboží.cz. Starší údaje jsou po měsících, poslední tři měsíce po dnech. Historie může zahrnovat i rozbalené kusy.`}</p>`;
}

// ---------- recenze
const novyVyber = () => ({ hvezdy: 0, klady: false, zapory: false, fotky: false, varianta: '', razeni: 'nove' });
const rec = { slug: null, otevreno: false, data: null, ...novyVyber() };
const RAZENI_R = { nove: 'Od nejnovějších', podrobne: 'Nejpodrobnější', nejlepsi: 'Od nejlepších', nejhorsi: 'Od nejhorších' };
const hvezdicky = n => `<span class="hvz" role="img" aria-label="${t`${n} z 5 hvězdiček`}">${[1, 2, 3, 4, 5].map(i => `<i${i <= n ? ' class="plna"' : ''}>${ikona('hvezda')}</i>`).join('')}</span>`;
const recenzeHtml = x => `<li><div class="rec-kdo">${hvezdicky(x.hv)}<small>${[x.cas ? new Date(x.cas).toLocaleDateString(misto()) : '', x.varianta ? esc(x.varianta) : '', x.overena ? t('Ověřená recenze') : ''].filter(Boolean).join(' · ')}</small></div>${x.text ? `<p>${esc(x.text)}</p>` : ''}${x.klady ? `<p class="klad"><b>${t`Klady`}</b>${esc(x.klady)}</p>` : ''}${x.zapory ? `<p class="zapor"><b>${t`Zápory`}</b>${esc(x.zapory)}</p>` : ''}${x.fotky.length ? `<div class="rec-fotky">${x.fotky.map((f, i) => `<button type="button" data-rf="${esc(f)}" aria-expanded="false" aria-label="${t`Zvětšit fotku ${i + 1}`}">${obr(vel(f, 152), '', 'loading="lazy" decoding="async"')}</button>`).join('')}</div>` : ''}</li>`;
/** Posune stránku k části a chvíli hlídá, aby tam zůstala, i když nad ní dorazí třeba graf. Jakmile člověk sáhne na stránku sám, nechá ho být. */
function posunK(s) {
  const jed = () => s.scrollIntoView({ behavior: klidne.matches ? 'auto' : 'smooth', block: 'start' }), konec = new AbortController(), do_ = Date.now() + 6000; let y = -1;
  for (const u of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(u, () => konec.abort(), { passive: true, once: true, signal: konec.signal });
  jed(); const hlidej = setInterval(() => { if (konec.signal.aborted || !s.isConnected || Date.now() > do_) { clearInterval(hlidej); konec.abort(); return; } if (scrollY === y && Math.abs(s.getBoundingClientRect().top - 40) > 40) jed(); y = scrollY; }, 150);
}
function kresliRecenze(r, slug) {
  const s = $('#recenze'); if (!s || UKAZKA || !r.hodnoceni) return;
  let kolo_ = 0; s.hidden = false;
  const vybrano = () => !!(rec.hvezdy || rec.klady || rec.zapory || rec.fotky || rec.varianta);
  const vyber = () => ({ hvezdy: rec.hvezdy, klady: rec.klady, zapory: rec.zapory, fotky: rec.fotky, varianta: rec.varianta || null, razeni: rec.razeni });
  const souhrn = d => `<b class="rec-cislo">${pct(d?.hodnoceni ?? r.hodnoceni)}</b><small>${t`${sklon(d ? Math.max(d.hvezdy.reduce((a, b) => a + b, 0), d.napsanych) : r.hlasu, 'hodnocení', 'hodnocení', 'hodnocení')} zákazníků`}${d ? '<br>' + sklon(d.celkem, 'napsaná recenze', 'napsané recenze', 'napsaných recenzí') : ''}</small>`;
  const kresli = zaostri => {
    const d = rec.data, c = d && Math.max(1, d.hvezdy.reduce((a, b) => a + b, 0)), nic = d && !d.napsanych;
    const cip = (k, n) => d.pocty[k] || rec[k] ? `<button type="button" data-rv="${k}" aria-pressed="${rec[k]}">${n} <span>${d.pocty[k].toLocaleString(misto())}</span></button>` : '';
    s.innerHTML = `<div class="nadpis"><h2>${t`Recenze zákazníků`}</h2></div>${!rec.otevreno ? `<div class="rec-zavreno"><div>${souhrn()}</div><button type="button" id="rec-otevri">${t`Zobrazit recenze`}</button></div>` : !d ? `<p class="kostra rec-k" role="status">${t`Načítáme recenze…`}</p>` : `
      <div class="rec-prehled"><div class="rec-souhrn">${souhrn(d)}</div><div class="rec-hvezdy" role="group" aria-label="${t`Vybrat podle hvězdiček`}">${[5, 4, 3, 2, 1].map(h => { const n = d.hvezdy[h - 1], ma = d.pocty.hvezdy[h - 1]; return `<button type="button" data-rh="${h}" aria-pressed="${rec.hvezdy === h}"${ma || rec.hvezdy === h ? '' : ' disabled'} aria-label="${t`${h} z 5 hvězdiček`}, ${t`${sklon(ma, 'recenze', 'recenze', 'recenzí')} k přečtení`}"><span>${h}${ikona('hvezda')}</span><i><i style="width:${n / c * 100}%"></i></i><small>${n / c >= .005 || !n ? pct(n / c * 100) : '&lt; ' + pct(1)}</small></button>`; }).join('')}</div></div>
      ${nic ? `<p class="prazdno">${t`Zákazníci zatím dali jen hvězdičky, nikdo nic nenapsal.`}</p>` : `<div class="rec-volby"><div class="filtr" role="group" aria-label="${t`Vybrat recenze`}"><button type="button" data-rv="vse" aria-pressed="${!vybrano()}">${t`Všechny`}</button>${cip('klady', t`S klady`)}${cip('zapory', t`Se zápory`)}${cip('fotky', t`S fotkami`)}</div>
        <div class="rec-vyber">${d.varianty.length > 1 || rec.varianta ? `<select id="rec-varianta" aria-label="${t`Varianta`}"><option value="">${t`Všechny varianty`}</option>${d.varianty.map(v => `<option value="${esc(v.nazev)}"${v.nazev === rec.varianta ? ' selected' : ''}>${esc(v.nazev)} (${v.pocet})</option>`).join('')}</select>` : ''}<select id="rec-razeni" aria-label="${t`Seřadit`}">${Object.entries(RAZENI_R).map(([k, n]) => `<option value="${k}"${k === rec.razeni ? ' selected' : ''}>${t(n)}</option>`).join('')}</select></div></div>
      <p class="rec-pocet" role="status">${d.vse ? vybrano() ? t`${sklon(d.vse, 'recenze', 'recenze', 'recenzí')} podle vašeho výběru` : sklon(d.vse, 'recenze', 'recenze', 'recenzí') : t('Takovou recenzi nikdo nenapsal. Zkuste jiný výběr.')}</p>
      <ol class="rec-seznam">${d.recenze.map(recenzeHtml).join('')}</ol>${d.vse > d.recenze.length ? `<button type="button" class="dalsi druhy" id="rec-dalsi">${t`Další recenze`}</button>` : ''}`}
      <p class="pozn">${d.celkem > d.napsanych ? t`Vybíráme z ${d.napsanych.toLocaleString(misto())} nejnovějších.` + ' ' : ''}${t`Zdroj: Zboží.cz.`} <a href="${esc(d.url)}" ${VEN}>${t`Všechny recenze na Zboží.cz`}</a></p>`}`;
    if (zaostri) $(zaostri, s)?.focus({ preventScroll: true });
  };
  const nacti = async zaostri => {
    const k = ++kolo_; if (rec.data) $('.rec-seznam', s)?.setAttribute('aria-busy', 'true'); else kresli();
    try { const d = await api('POST', 'recenze', { slug, ...vyber() }); if (k !== kolo_ || !s.isConnected) return; rec.data = d; kresli(zaostri); } catch (e) {
      if (k !== kolo_ || !s.isConnected) return; if (e.kod === 401) { ja = null; ukaz(); return; }
      if (rec.data) { $('.rec-seznam', s)?.removeAttribute('aria-busy'); rekni(e.message, true); return; }
      $('.rec-k', s).outerHTML = `<p class="prazdno" role="alert">${t`Recenze se teď nepodařilo načíst.`} ${esc(e.message)} <button type="button" class="odkaz" id="rec-znovu">${t`Zkusit znovu`}</button></p>`;
    }
  };
  const otevri = () => { if (!rec.otevreno) { rec.otevreno = true; nacti(); } };
  s.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'rec-otevri') { otevri(); return; }
    if (b.id === 'rec-znovu') { nacti(); return; }
    if (b.dataset.rf) { const uz = b.getAttribute('aria-expanded') === 'true', box = b.parentNode; $('.rec-velka', box)?.remove(); box.querySelectorAll('[aria-expanded]').forEach(x => x.setAttribute('aria-expanded', x === b && !uz)); if (!uz) box.insertAdjacentHTML('beforeend', `<div class="rec-velka">${obr(vel(b.dataset.rf, 1200), t('Fotka od zákazníka'))}</div>`); return; }
    if (b.dataset.rh) { const h = Number(b.dataset.rh); rec.hvezdy = rec.hvezdy === h ? 0 : h; nacti(`[data-rh="${h}"]`); return; }
    if (b.dataset.rv === 'vse') { Object.assign(rec, novyVyber(), { razeni: rec.razeni }); nacti('[data-rv="vse"]'); return; }
    if (b.dataset.rv) { rec[b.dataset.rv] = !rec[b.dataset.rv]; nacti(`[data-rv="${b.dataset.rv}"]`); return; }
    if (b.id === 'rec-dalsi') zkus(async () => { const n = rec.data.recenze.length, k = kolo_, d = await api('POST', 'recenze', { slug, ...vyber(), od: n }); if (k !== kolo_ || !s.isConnected) return; rec.data.recenze.push(...d.recenze); $('.rec-seznam', s).insertAdjacentHTML('beforeend', d.recenze.map(recenzeHtml).join('')); if (rec.data.recenze.length >= d.vse) b.remove(); const p = s.querySelector(`.rec-seznam li:nth-child(${n + 1})`); if (p) { p.tabIndex = -1; p.focus({ preventScroll: true }); } }, b);
  };
  s.onchange = e => { if (e.target.id === 'rec-varianta') rec.varianta = e.target.value; else if (e.target.id === 'rec-razeni') rec.razeni = e.target.value; else return; nacti('#' + e.target.id); };
  kresli(); if ($('#k-recenzim')) $('#k-recenzim').onclick = () => { otevri(); posunK(s); };
  // Server si recenze připraví už při najetí nebo dotyku, kliknutí pak nečeká
  const predem = () => { if (!rec.otevreno) api('POST', 'recenze', { slug }).catch(() => {}); };
  for (const b of [$('#k-recenzim'), $('#rec-otevri')]) b?.addEventListener(matchMedia('(hover: hover)').matches ? 'pointerenter' : 'pointerdown', predem, { once: true, passive: true });
  if (rec.otevreno && !rec.data) nacti();
}

/** Jedna věta, jestli je dnešní cena dobrá, podle vývoje za celou sledovanou dobu. */
function hodnotCenu(x) {
  if (x.max === x.min) return ['klid', t('Cena se za celou dobu nehnula')];
  const vic = Math.round(x.ted - x.min), pas = (x.ted - x.min) / (x.max - x.min);
  return vic <= 0 ? ['dobra', t('Nejlevněji za celou dobu sledování')] : pas < .15 ? ['dobra', t`Dobrá cena, jen ${kc(vic)} nad minimem`] : pas < .6 ? ['klid', t`Běžná cena, už to stálo o ${kc(vic)} méně`] : ['draha', t`Teď je draho, už to stálo o ${kc(vic)} méně`];
}
let lepkaHlidac = null;
async function vyrobek(slug, varianta, skupina, zpet) {
  const k = ++kolo, h = location.hash, platne = () => k === kolo && location.hash === h;
  const znam = karty.get(slug + (varianta ? '/' + varianta : '')) ?? karty.get(slug), dotaz = { slug, varianta, ...napoveda(znam) };
  // Při přepnutí varianty necháme stránku stát a vyměníme ji až s novými cenami. Jinak hned ukážeme to, co víme z karty.
  if (skupina === undefined) {
    app.innerHTML = `${lista('')}<main class="pas"><p class="drobky ceka" role="status">${t`Porovnáváme obchody…`}</p><div class="vyrobek">${znam?.obrazek ? galerie(znam, UKAZKA || !sadaVelka(znam.obrazek) ? null : [vel(znam.obrazek, 1200)]) : '<div class="galerie"><span class="fotka kostra"></span></div>'}<div class="info">${znam ? `<h1>${nazevH1(znam.nazev)}</h1>` : '<p class="kostra nad"></p>'}${znam?.od && !znam.odhad ? `<div class="nej"><p>${t`Nejlevněji`}</p><span class="cena velka">${cena(znam.od)}</span></div>` : '<p class="kostra kus1"></p>'}<p class="kostra kus1"></p></div></div><section class="obchody" id="historie"><p class="kostra graf-k"></p></section></main>`;
    napojHledani(); dohledejObrazky(app);
  } else $('.varianty')?.setAttribute('aria-busy', 'true');
  // Graf na nic dalšího nečeká: jakmile dorazí, nakreslí se, i kdyby nabídky ještě nebyly. V ukázce je všechno v jednom souboru.
  let vyvoj, dopln = null, stoji = false, r;
  let verdikt_ = '';
  const kresliVyvoj = () => {
    const s = $('#historie'); if (!vyvoj || !s) return; s.removeAttribute('aria-busy'); s.hidden = UKAZKA && !!r?.odhad; if (s.hidden) return;
    if (vyvoj.nejde) { s.innerHTML = `<h2>${t`Vývoj ceny`}</h2><p class="prazdno">${t`Vývoj ceny se teď nepodařilo načíst.`} <button type="button" class="odkaz">${t`Zkusit znovu`}</button></p>`; $('button', s).onclick = () => { vyvoj = undefined; s.innerHTML = '<p class="kostra graf-k"></p>'; cekejVyvoj(); }; return; }
    const hist = vyvoj.h, mam = hist?.body.length > 1, x = mam && rok(hist, hist.varianta ? null : (r ?? (znam?.odhad || varianta ? null : znam))?.od, UKAZKA ? r?.cas : undefined);
    if (mam && !hist.varianta && r) { const [druh, veta] = hodnotCenu(x); verdikt_ = `<p class="verdikt ${druh}">${ikona(druh === 'draha' ? 'hodiny' : druh === 'dobra' ? 'ano' : 'graf')}${veta}</p>`; if ($('#verdikt')) $('#verdikt').innerHTML = verdikt_; }
    // Graf, který přišel dřív než nabídky, necháme stát. Překreslíme ho, jen když dnešní cena něco mění, a už bez animace.
    const podoba = mam ? [slug, varianta, x.ted, x.min, x.max].join() : '', uz = s.dataset.podoba; if (podoba && uz === podoba && $('svg', s)) { $('h2', s).textContent = nadpisHistorie(r, hist, x); return; } s.dataset.podoba = podoba;
    s.innerHTML = mam ? historieHtml(r, hist, x) : `<h2>${t`Vývoj ceny`}</h2><p class="prazdno">${t`U tohoto výrobku zatím není dost záznamů. Zapněte hlídání a historii začneme sbírat hned.`}</p>`;
    if (mam) {
      const nakresli = animuj => { $('#graf-rok').replaceChildren(); graf($('#graf-rok'), x.h, { mena: 'CZK', dni: volby.dni, extremy: true, poMesicich: hist.poMesicich, doKdy: UKAZKA ? r.cas : undefined, animuj }); };
      nakresli(!uz);
      s.querySelectorAll('[data-obd]').forEach(b => b.onclick = () => { volby.dni = Number(b.dataset.obd); s.querySelectorAll('[data-obd]').forEach(y => y.setAttribute('aria-pressed', y === b)); $('#graf-rok').replaceWith(Object.assign(document.createElement('div'), { id: 'graf-rok', className: 'graf velky-graf' })); nakresli(true); });
    }
  };
  const cekaDopln = api('POST', UKAZKA ? 'navic' : 'podobne', { ...dotaz, otevreno: true }).catch(() => ({ historie: null, podobne: [] }));
  const cekejVyvoj = () => (UKAZKA ? cekaDopln.then(d => d.historie) : nactiVyvoj(slug, varianta)).then(h => ({ h }), () => ({ nejde: true })).then(v => { vyvoj = v; if (platne() && (stoji || !UKAZKA && v.h?.body.length > 1)) kresliVyvoj(); });
  cekejVyvoj();
  try { r = await (nacteny(slug, varianta) ?? nactiVyrobek(slug, varianta, { ...dotaz, odkazy: true }).then(r => ({ ...r }))); } catch (e) {
    if (e.kod === 401) { ja = null; ukaz(); return; }
    if (zpet && platne()) { zpet(); rekni(e.message, true); return; } // nepovedené přepnutí barvy nesmí smazat stránku
    if (platne() && e.kod === 404) { app.innerHTML = `${lista('')}<main class="pas"><h1>${t`Tenhle výrobek už se neprodává`}</h1><p>${t`Zkuste podobné zboží, třeba od jiné značky.`}</p><p><a class="tl" href="#hledat?q=${encodeURIComponent(slug.replace(/-/g, ' ').slice(0, 60))}">${t`Najít podobné`}</a></p></main>`; napojHledani(); return; }
    if (platne()) { app.innerHTML = `${lista('')}<main class="pas"><h1>${t`Ceny se nepodařilo načíst`}</h1><p class="chyba">${esc(e.message)}</p><button id="znovu">${t`Zkusit znovu`}</button></main>`; napojHledani(); $('#znovu').onclick = () => vyrobek(slug, varianta); }
    return;
  }
  if (!platne()) return;
  volby.vsechny = false; if (rec.slug !== (r.slug ?? slug)) Object.assign(rec, novyVyber(), { slug: r.slug ?? slug, otevreno: false, data: null });
  const foto = kod => r.varianty.find(v => v.kod === kod)?.obrazek;
  const volbyVariant = sk => sk.map((g, i) => { const barvy = g.nazev === 'Barva' && g.volby.every(x => foto(x.kod)); return `<h2 id="sk-${i}">${t(g.nazev)}</h2><div role="group" aria-labelledby="sk-${i}"${barvy ? ' class="barvy"' : ''}>${g.volby.map(x => `<button type="button" data-sk="${i}" data-kod="${esc(x.kod)}" aria-pressed="${x.vybrana}">${barvy ? obr(vel(foto(x.kod), 152)) : x.barva ? `<i style="background:${x.barva}"></i>` : ''}<span>${esc(t(tBarva(x.text)))}${x.od ? `<small>${barvy ? '' : t`od` + ' '}${kc(x.od)}</small>` : ''}</span></button>`).join('')}</div>`; }).join('');
  const kresli = () => {
    const o_ = oddeleniPro(r.kategorie), zvolena = r.varianty.find(v => v.kod === r.varianta), sk = r.varianty.length > 1 ? skupiny(r.varianty, r.varianta) : [], cely = nazevVarianty(r.nazev, zvolena?.nazev);
    const barva = sk.find(g => g.nazev === 'Barva')?.volby.find(x => x.vybrana)?.barva;
    r.nahled = foto(r.varianta) ?? r.obrazek ?? znam?.obrazek; if (skupina !== undefined && !UKAZKA) r.nahled = vel(r.nahled, 152); // tenhle náhled už je vidět na tlačítku barvy
    const stara = $('.galerie'), staryGraf = (vyvoj || skupina !== undefined) && $('#historie svg') ? $('#historie') : null;
    if (r.od) zapamatuj({ slug: r.slug ?? slug, varianta: r.varianty.length > 1 ? r.varianta : null, nazev: cely, kategorie: r.kategorie, od: r.od, odhad: r.odhad || undefined, obchodu: r.obchodu, cas: r.cas, obrazek: r.karta ?? r.obrazek });
    app.innerHTML = `${lista('')}<main class="pas"><nav class="drobky" aria-label="${t`Cesta`}">${/^#(hledat|k-)/.test(odkud) ? `<a class="zpet" href="${esc(odkud)}">${ikona('dal')}${t`Zpět na výsledky`}</a>` : `<a href="#prehled">${t`Domů`}</a>`}${o_ ? `<span>${ikona('dal')}<a href="#k-${o_.id}">${t(o_.nazev)}</a></span>` : ''}${r.kategorie ? `<span>${ikona('dal')}${o_ ? `<a href="#k-${o_.id}${esc(doAdresy({ ...PRAZDNY, kategorie: [r.kategorie] }))}">${esc(tKategorie(r.kategorie))}</a>` : esc(tKategorie(r.kategorie))}</span>` : ''}</nav>
    <div class="vyrobek">${galerie(r, r.galerie, barva)}<div class="info"><h1>${nazevH1(cely)}</h1>${r.hodnoceni ? UKAZKA ? `<p class="hodn">${ikona('hvezda')}<b>${pct(r.hodnoceni)}</b> ${t`${sklon(r.hlasu, 'hodnocení', 'hodnocení', 'hodnocení')} zákazníků`}</p>` : `<button type="button" class="hodn" id="k-recenzim">${ikona('hvezda')}<b>${pct(r.hodnoceni)}</b> <span>${t`${sklon(r.hlasu, 'hodnocení', 'hodnocení', 'hodnocení')} zákazníků`}</span><u>${t`Přečíst recenze`}</u></button>` : ''}
      ${sk.length ? `<div class="varianty">${volbyVariant(sk)}</div>` : ''}
      <div id="nej"></div></div></div>
    <section class="obchody" id="historie"${UKAZKA && r.odhad ? ' hidden' : ''}><p class="kostra graf-k"></p></section>
    <section class="obchody" id="obchody"></section>
    <section class="obchody" id="recenze" hidden></section>
    ${r.popis || r.parametry?.length ? `<section class="obchody popisek">${r.popis ? `<div><h2>${t`O výrobku`}</h2><p>${esc(r.popis)}</p></div>` : ''}${r.parametry?.length ? `<div><h2>${t`Parametry`}</h2><dl class="parametry">${r.parametry.map(([n, h]) => `<div><dt>${esc(n)}</dt><dd>${esc(h)}</dd></div>`).join('')}</dl></div>` : ''}</section>` : ''}
    <section class="obchody" id="pod" hidden><h2>${t`Podobné zboží`}</h2><div class="mriz"></div></section></main><div class="lepka" id="lepka"></div>${paticka()}`;
    if (!ponechFotky(stara)) fotoIndex = 0;
    // Nakreslený graf necháme. Než dorazí vývoj ceny nové varianty, zůstane ztlumený ten předchozí, ať stránka neposkočí
    if (staryGraf) { if (!vyvoj) staryGraf.setAttribute('aria-busy', 'true'); $('.kresli', staryGraf)?.classList.remove('kresli'); $('#historie').replaceWith(staryGraf); }
    stoji = true;
    napojHledani(); kresliObchody(); napojGalerii(); kresliDoplnky(); kresliRecenze(r, slug);
    const box = $('.varianty'); if (!box) return;
    const cilZ = b => { const jiny = r.varianty.find(v => v.kod === b.dataset.kod)?.slug; return jiny ? [jiny, undefined] : [slug, b.dataset.kod]; };
    let ukazana = r.varianta;
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b || b.dataset.kod === ukazana) return;
      const cil = cilZ(b), v = r.varianty.find(v => v.kod === b.dataset.kod); prepnuto = true; ukazana = b.dataset.kod;
      history.replaceState(history.state, '', '#v-' + cil.filter(Boolean).join('/')); prepisVolby(box, skupiny(r.varianty, ukazana));
      if (v && !UKAZKA && !maHotove(...cil)) ukazVariantu(v);
      // Když se varianta nenačte, vrátíme tu předchozí i s ověřováním ceny
      vyrobek(...cil, Number(b.dataset.sk), () => { history.replaceState(history.state, '', h); predem.set(klicP(slug, varianta), { p: Promise.resolve(r), cas: Date.now(), hotovo: true }); vyrobek(slug, varianta, Number(b.dataset.sk)); });
    };
    if (!UKAZKA) pripravVarianty(box, cilZ, r.varianta);
  };
  /** Po kliknutí vedou všechna tlačítka na kombinace s novou volbou: kdo klikne na 512 GB a hned na modrou, dostane modrou s 512 GB. Tlačítka měníme na místě, ať obrázky neprobliknou. */
  const prepisVolby = (box, sk) => {
    const n = document.createElement('div'); n.innerHTML = volbyVariant(sk); const stara = [...box.querySelectorAll('button')], nova = [...n.querySelectorAll('button')], popis = b => b.dataset.sk + $('span', b).firstChild?.textContent;
    if (stara.length !== nova.length || nova.some((b, i) => popis(b) !== popis(stara[i]))) { const f = document.activeElement?.closest?.('.varianty button'), k = f && popis(f); box.innerHTML = n.innerHTML; dohledejObrazky(box); if (k) [...box.querySelectorAll('button')].find(b => popis(b) === k)?.focus({ preventScroll: true }); return; }
    nova.forEach((b, i) => { const s = stara[i], o = $('img', s), p = $('img', b); s.dataset.kod = b.dataset.kod; s.setAttribute('aria-pressed', b.getAttribute('aria-pressed')); $('span', s).innerHTML = $('span', b).innerHTML; if (o && p?.getAttribute('src') && o.src !== p.src) o.src = p.src; });
  };
  /** Než dorazí nabídky obchodů, ukážeme hned to, co o variantě víme: název, fotku a cenu „od“. */
  const ukazVariantu = v => {
    $('h1').innerHTML = nazevH1(nazevVarianty(r.nazev, v.nazev)); for (const x of ['#obchody', '#historie']) $(x).setAttribute('aria-busy', 'true'); $('#lepka').innerHTML = ''; lepkaHlidac?.disconnect();
    $('#nej').innerHTML = `<div class="nej"><p role="status">${t`Porovnáváme obchody…`}</p>${v.od ? `<span class="cena velka"><small>${t`od`}</small> ${cena(v.od)}</span>` : '<p class="kostra kus1"></p>'}</div>`;
    const f = v.obrazek && vel(v.obrazek, 1200); if (!f || $('.pasek .fotka')?.dataset.f === f) return;
    fotoIndex = 0; const g = document.createElement('div'); g.innerHTML = galerie({ ...r, nahled: vel(v.obrazek, 152) }, [f], skupiny(r.varianty, v.kod).find(g => g.nazev === 'Barva')?.volby.find(x => x.vybrana)?.barva); $('.galerie').replaceWith(g.firstElementChild); napojGalerii();
  };
  const kresliObchody = () => {
    const suma = o => o.cena + (volby.doprava ? o.doprava ?? 0 : 0), jsouPouzite = r.nabidky.some(o => o.pouzite), id = oddeleniPro(r.kategorie)?.id;
    const s = r.nabidky.filter(o => volby.pouzite || !o.pouzite).sort((a, b) => volby.doprava && (a.doprava == null) !== (b.doprava == null) ? (a.doprava == null) - (b.doprava == null) : suma(a) - suma(b));
    const n = s[0], dop = o => o.doprava == null ? t('dopravu ověřte v obchodě') : o.doprava ? t`doprava od ${kc(o.doprava)}` : t('doprava zdarma'), stav = o => `<span class="${o.skladem ? 'ano' : 'ne'}">${o.skladem ? ikona('ano') + t('skladem') : t('není hned skladem')}</span>`;
    const uz = r.url && hlidky.find(w => w.url === r.url);
    // V ukázce má nabídky obchodů jen část zboží; u zbytku ukážeme orientační cenu a cestu k porovnání
    if (UKAZKA && r.odhad) $('#nej').innerHTML = `<div class="nej"><p>${t`Orientační cena k ${new Date(r.cas).toLocaleDateString(misto())}`}</p><span class="radek"><span class="cena velka"><small>${t`asi`} </small>${cena(r.od)}</span></span><p class="stav"><span>${t`Prodává ${obchodu(r.obchodu)}`}</span></p><div class="vakce"><a class="kup" href="${esc(r.url)}" ${VEN}>${t`Porovnat obchody na Zboží.cz`}${ikona('ven')}</a>${uz ? `<a class="druhy tl" href="#w-${uz.id}">${ikona('ano')}${t`Cenu už hlídáte`}</a>` : `<button id="hlidat" class="druhy">${ikona('zvon')}${t`Hlídat cenu`}</button>`}</div><p class="pozn">${t`Fotky a jednotlivé obchody tahle verze u tohoto výrobku nemá, ukáže je Zboží.cz nebo aplikace spuštěná u vás na počítači.`}</p></div>`;
    else $('#nej').innerHTML = n ? `<div class="nej"><p>${volby.doprava ? t`Nejlevněji i s dopravou v obchodě` : t`Nejlevněji v obchodě`} <b>${esc(n.obchod)}</b></p><span class="radek"><span class="cena velka">${cena(volby.doprava && n.doprava != null ? suma(n) : n.cena)}</span>${zmenaCeny(r)}</span><p class="overeno" id="overeno"></p><p class="stav">${stav(n)}<span>${dop(n)}</span>${n.pouzite ? `<span>${t`použité`}</span>` : ''}</p><div id="verdikt">${verdikt_}</div><div class="vakce">${tlKoupit(r, n)}${uz ? `<a class="druhy tl" href="#w-${uz.id}">${ikona('ano')}${t`Cenu už hlídáte`}</a>` : r.nabidky.some(o => !o.pouzite) ? `<button id="hlidat" class="druhy">${ikona('zvon')}${t`Hlídat cenu`}</button>` : ''}</div></div>`
      : `<p class="chyba">${jsouPouzite ? t('Teď jsou v nabídce jen použité kusy. Zobrazíte je volbou níže.') : t('Tenhle výrobek teď žádný obchod nenabízí. Níže je podobné zboží.')}</p>`;
    // Na mobilu drží nejlepší nabídka u spodního okraje, když ji člověk odroluje. Okraj dole je schválně obří: „není vidět“ pak znamená jen „je nad obrazovkou“
    lepkaHlidac?.disconnect(); $('#lepka').innerHTML = n ? `<span><b class="cena">${cena(volby.doprava && n.doprava != null ? suma(n) : n.cena)}</b><small>${esc(n.obchod)}</small></span>${tlKoupit(r, n)}` : '';
    if (n && window.IntersectionObserver) (lepkaHlidac = new IntersectionObserver(l => $('#lepka')?.classList.toggle('vidno', !l.at(-1).isIntersecting), { rootMargin: '0px 0px 99999px' })).observe($('.vakce'));
    if ($('#hlidat')) $('#hlidat').onclick = e => zkus(async () => { const w = await api('POST', 'hlidky', { typ: 'zbozi', slug, varianta: r.varianta, prah: 5 }); hlidky.unshift(w); location.hash = 'w-' + w.id; rekni(UKAZKA ? t('Přidáno mezi hlídané. Tahle verze ceny sama nezjišťuje, novou cenu zapíšete na této stránce.') : t('Hlídáme nejnižší cenu ve všech obchodech.')); }, e.currentTarget);
    const KOLIK = 8, vidim = volby.vsechny ? s : s.slice(0, KOLIK), velke = s.filter((o, i) => !o.pouzite && VELKE.test(o.obchod) && s.findIndex(x => x.obchod === o.obchod) === i).slice(0, 6);
    const nazev = nazevVarianty(r.nazev, r.varianty.find(v => v.kod === r.varianta)?.nazev), jinde = JINDE.filter(([j, , kde]) => (!kde || kde.test(id ?? '')) && !r.nabidky.some(o => o.obchod.toLowerCase().startsWith(j.toLowerCase().split('.')[0])));
    $('#obchody').hidden = !r.nabidky.length && !jinde.length;
    $('#obchody').innerHTML = `${r.nabidky.length ? `<div class="nadpis"><h2>${s.length > 1 ? t`Porovnání ${sklon(new Set(s.map(o => o.obchod)).size, 'obchodu', 'obchodů', 'obchodů')}` : t('Nabídka')}</h2><div class="volby"><label><input type="checkbox" id="s-dopravou"${volby.doprava ? ' checked' : ''}> ${t`Řadit i s dopravou`}</label>${jsouPouzite ? `<label><input type="checkbox" id="s-pouzite"${volby.pouzite ? ' checked' : ''}> ${t`Zahrnout použité`}</label>` : ''}</div></div>
      ${velke.length ? `<div class="velke"><span>${t`Velké obchody:`}</span>${velke.map(o => { const u = koupit(r, o), x = `<b>${esc(o.obchod)}</b>${kc(o.cena)}`; return u ? `<a href="${esc(u)}" ${VEN}>${x}</a>` : `<span>${x}</span>`; }).join('')}</div>` : ''}
      <ol class="nabidky">${vidim.map((o, i) => `<li class="${i ? '' : 'prvni'}">${o.logo ? `<span class="av logo">${obr(o.logo, '', 'loading="lazy"')}</span>` : ''}<i class="av"${o.logo ? ' hidden' : ''} style="--h:${[...o.obchod].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)}">${esc([...o.obchod].find(c => /[\p{L}\d]/u.test(c))?.toUpperCase() ?? '?')}</i><div class="kdo"><b>${esc(o.obchod)}</b>${o.hodnoceni ? `<small class="hv">${ikona('hvezda')}${pct(o.hodnoceni)}${o.hodnotilo ? ' ' + t`z ${o.hodnotilo.toLocaleString(misto())} hodnocení` : ''}</small>` : ''}<small>${esc(o.nazev)}</small></div><div class="stav">${stav(o)}<span>${dop(o)}</span>${o.pouzite ? `<span>${t`použité`}</span>` : ''}</div><div class="kolik"><span class="cena">${cena(o.cena)}</span><small>${i ? suma(o) - suma(n) >= 1 ? t`o ${kc(Math.round(suma(o) - suma(n)))} víc` : t('stejná cena') : t('nejlevnější')}</small></div>${tlKoupit(r, o)}</li>`).join('')}</ol>
      ${s.length > vidim.length ? `<button type="button" class="dalsi druhy" id="vsechny">${t`Zobrazit všech ${s.length} nabídek`}</button>` : ''}` : ''}
      ${jinde.length ? `<div class="velke jinde"><span>${r.nabidky.length ? t('V nabídce nejsou, hledat můžete přímo:') : t('Zkuste hledat přímo:')}</span>${jinde.map(([j, u]) => `<a href="${u}${encodeURIComponent(nazev.replace(/,/g, ''))}" ${VEN}><b>${j}</b>${ikona('ven')}</a>`).join('')}</div>` : ''}
      ${r.nabidky.length ? `<p class="pozn">${[t('Kde přesnou stránku zboží v obchodě neznáme, otevře tlačítko první stránku, kterou v něm najde DuckDuckGo.'), t('Před objednávkou zkontrolujte cenu a variantu.'), UKAZKA ? t`Skutečné nabídky ze Zboží.cz uložené ${new Date(r.cas).toLocaleDateString(misto())}, dnes už se mohou lišit.` : t`Ceny ze Zboží.cz, načteno ${kdy(r.cas)}.`].join(' ')}${r.url ? ` <a href="${esc(r.url)}" ${VEN}>${t`Výrobek na Zboží.cz`}</a>` : ''}</p>` : ''}`;
    dohledejObrazky($('#obchody'));
    for (const [i, v] of [['s-dopravou', 'doprava'], ['s-pouzite', 'pouzite']]) if ($('#' + i)) $('#' + i).onchange = e => { volby[v] = e.target.checked; kresliObchody(); $('#' + i)?.focus(); };
    if ($('#vsechny')) $('#vsechny').onclick = () => { volby.vsechny = true; kresliObchody(); $(`.nabidky li:nth-child(${KOLIK + 1}) a`)?.focus({ preventScroll: true }); };
  };
  const kresliDoplnky = () => { kresliVyvoj(); kresliPodobne(); };
  const kresliPodobne = () => {
    if (!dopln || !$('#pod')) return;
    const p = (dopln.podobne ?? []).filter(v => v.slug !== slug).slice(0, 10);
    $('#pod').hidden = !p.length; $('#pod .mriz').innerHTML = p.map(kartaVyrobku).join(''); dohledejObrazky($('#pod')); dohledejCeny();
  };
  kresli();
  if (skupina !== undefined) $(`[data-sk="${skupina}"][aria-pressed="true"]`)?.focus({ preventScroll: true });
  // Ceny starší tří hodin ukážeme hned a na pozadí je vyměníme za čerstvé
  const otisk = x => JSON.stringify(x.nabidky.map(o => [o.obchod, o.cena, o.doprava, o.skladem]));
  let overuje = false, nejde = 0;
  const overeno = () => {
    const m = $('#overeno'); if (!m || UKAZKA) return;
    m.className = 'overeno' + (overuje ? ' pta' : ''); m.innerHTML = `<i></i><span>${overuje ? t('Ověřujeme dnešní cenu…') : nejde ? t`Cenu teď nejde ověřit, tahle je ${kdy(r.cas)}.` : t`Cena ověřená ${kdy(r.cas)}`}</span>${overuje || Date.now() - r.cas < 6e4 ? '' : `<button type="button" class="odkaz">${t('Ověřit znovu')}</button>`}`;
    if ($('button', m)) $('button', m).onclick = () => over();
  };
  const over = async () => {
    if (overuje) return; overuje = true; overeno();
    try {
      const n = await api('POST', 'vyrobek', { ...dotaz, odkazy: true, cerstve: true }); if (!platne()) return;
      const pred = r.od, jine = otisk(n) !== otisk(r); r = n; nejde = 0; predem.set(klicP(slug, varianta), { p: Promise.resolve(n), cas: Date.now(), hotovo: true });
      if (pred && n.od && n.od !== pred) r.zmena = n.od - pred;
      if (jine) { kresliObchody(); kresliDoplnky(); }
      zapamatuj({ ...nedavne().find(x => x.slug === (n.slug ?? slug)) ?? { slug: n.slug ?? slug, varianta: n.varianty.length > 1 ? n.varianta : null, nazev: n.nazev, kategorie: n.kategorie, obrazek: n.obrazek }, od: n.od, obchodu: n.obchodu, cas: n.cas });
    } catch { nejde = Date.now(); } finally { overuje = false; if (platne()) overeno(); }
  };
  if (!UKAZKA) {
    if (r.stare) over(); else overeno();
    // Dokud je stránka otevřená a vidět, cena na ní nezestárne o víc než čtvrt hodiny
    const hlida = () => { if (!platne()) { clearInterval(hodiny); document.removeEventListener('visibilitychange', hlida); return; } if (document.hidden) return; if (Date.now() - r.cas > 15 * 60e3 && Date.now() - nejde > 5 * 60e3) over(); else if (!overuje) overeno(); };
    const hodiny = setInterval(hlida, 30e3); document.addEventListener('visibilitychange', hlida);
  }
  dopln = await cekaDopln;
  if (platne()) kresliPodobne();
}

const PRAHY = [[3, 'Každý skutečný pokles od 3 %'], [5, 'Pokles od 5 %'], [10, 'Pokles od 10 %'], [20, 'Jen velké slevy od 20 %'], [0, 'Jen cílová cena']];
const prahy = (id, v) => `<select id="${id}">${PRAHY.map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${t(n)}</option>`).join('')}</select>`;

function detail(id) {
  const w = hlidky.find(x => x.id === id);
  if (!w) { location.hash = 'prehled'; return; }
  const a = rozbor(w), v = verdikt(a, w.mena), rucne = w.zdroj === 'rucne', skut = Math.max(0, a.pokles);
  app.innerHTML = `${lista('')}<main class="pas"><nav class="drobky" aria-label="${t`Cesta`}"><a href="#prehled">${t`Zpět na přehled`}</a></nav><h1>${esc(w.nazev)}</h1><p class="zdroj">${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">${esc(obchod(w))}</a>` : esc(obchod(w))}</p>
  <div class="detail"><section class="hl"><div class="vrch"><div id="fotky">${galerie(w)}</div>
    <div class="souhrn ${a.druh}"><i class="stitek">${v[0]}</i><span class="cena velka">${cena(a.cena, w.mena)}</span><p>${v[1]}</p>
    ${w.chyba ? `<p class="chyba">${esc(preloz(w.chyba))}</p>` : ''}${w.overujeme ? `<p class="chyba">${t`Stránka ukázala ${kc(w.overujeme, w.mena)}. Tak velký pád nejdřív ověřujeme.`}</p>` : ''}${w.sklad === 0 ? `<p class="chyba">${t`Obchod hlásí, že položka není skladem.`}</p>` : ''}
    ${w.obchod ? `<p class="chyba">${t`Nejlevněji teď v obchodě ${esc(w.obchod)}.`} <a href="#v-${esc(new URL(w.url).pathname.split('/')[2])}${/^[a-z0-9-]+$/.test(new URL(w.url).searchParams.get('varianta') ?? '') ? '/' + new URL(w.url).searchParams.get('varianta') : ''}">${t`Porovnat obchody`}</a></p><p id="kup"></p>` : ''}</div></div>
    ${w.kod ? `<p class="chyba">${t`Cena platí jen se slevovým kódem, který najdete na stránce obchodu.`}</p>` : ''}
    ${w.historie.length ? `<div class="filtr" role="group" aria-label="${t`Období grafu`}">${[[30, t('30 dní')], [90, t('90 dní')], [3650, t('Celá historie')]].map(([d, n]) => `<button data-dni="${d}" aria-pressed="${dniGrafu === d}">${n}</button>`).join('')}</div>
    <div class="graf velky-graf" id="graf"></div>
    <dl class="fakta"><div><dt>${t`Nejnižší zaznamenaná`}</dt><dd>${kc(a.minimum, w.mena)}</dd></div><div><dt>${t`Obvyklá za 90 dní`}</dt><dd>${kc(a.obvykla, w.mena)}</dd></div>${w.min30 ? `<div><dt>${t`30denní minimum podle obchodu`}</dt><dd>${kc(w.min30, w.mena)}</dd></div>` : ''}<div><dt>${t`Sledujeme`}</dt><dd>${a.dni < 1 ? t('od dneška') : sklon(Math.floor(a.dni), 'den', 'dny', 'dní')}</dd></div></dl>
    ${a.tvrzena !== null ? `<div class="srovnani"><h2>${a.nafouknuta ? t('Sleva je menší, než obchod tvrdí') : a.dni < 14 ? t('Slevu obchodu zatím nemůžeme posoudit') : t('Sleva odpovídá skutečnosti')}</h2>
      <div><span>${t`Tvrdí obchod`}</span><span class="sl"><i style="width:${Math.min(100, a.tvrzena)}%"></i></span><b>−${pct(a.tvrzena)}</b></div>
      <div class="s"><span>${t`Proti minimu`}</span><span class="sl"><i style="width:${Math.min(100, skut)}%"></i></span><b>${skut >= .5 ? '−' : ''}${pct(skut)}</b></div></div>` : ''}
    <details><summary>${t`Všechny změny ceny`}</summary><table><thead><tr><th>${t`Datum`}</th><th>${t`Cena`}</th><th>${t`Změna`}</th></tr></thead><tbody>${w.historie.map(([cas, c], i, h) => `<tr><td>${new Date(cas).toLocaleDateString(misto())}</td><td>${kc(c, w.mena)}</td><td>${i ? (c > h[i - 1][1] ? '+' : '−') + kc(Math.abs(c - h[i - 1][1]), w.mena) : t('začátek')}</td></tr>`).reverse().join('')}</tbody></table></details>` : ''}
  </section><aside>
    <form id="hlidani"><h2>${t`Kdy se ozvat`}</h2><label for="d-prah">${t`Citlivost`}</label>${prahy('d-prah', w.prah)}
      <label for="d-cil">${t`Cílová cena (nepovinná)`}</label><input id="d-cil" inputmode="decimal" value="${w.cil ?? ''}" autocomplete="off"><button>${t`Uložit`}</button></form>
    ${rucne ? `<form id="rucni"><h2>${t`Zapsat novou cenu`}</h2><label for="d-cena">${t`Aktuální cena`}</label><input id="d-cena" inputmode="decimal" autocomplete="off"><button>${t`Zapsat cenu`}</button></form>`
      : `<div><h2>${t`Automatická kontrola`}</h2><p>${t`Naposledy ${kdy(w.zkontrolovano)}.`}</p><button id="zkontrolovat">${t`Zkontrolovat teď`}</button></div>`}
    <button class="odkaz smaz" id="smazat">${t`Přestat hlídat`}</button></aside></div></main>${paticka()}`;
  napojHledani();
  if (w.historie.length) graf($('#graf'), w.historie, { mena: w.mena, doKdy: keDni(w), dni: dniGrafu, zaklad: ['skutecna', 'mala', 'navrat'].includes(a.druh) ? a.zaklad : null, cil: w.cil });
  const slug = w.url && /^https:\/\/www\.zbozi\.cz\/vyrobek\/([a-z0-9-]+)\//.exec(w.url)?.[1];
  if (slug) api('POST', 'vyrobek', { slug, varianta: new URL(w.url).searchParams.get('varianta'), odkazy: true }).then(r => {
    if (location.hash !== '#w-' + id || !$('#fotky')) return;
    fotoIndex = 0; $('#fotky').innerHTML = galerie({ ...w, kategorie: r.kategorie }, r.galerie.slice(0, 5)); napojGalerii();
    const n = r.nabidky.find(o => !o.pouzite); if (n && $('#kup')) $('#kup').innerHTML = tlKoupit(r, n);
  }).catch(() => {});
  const nahrad = n => { hlidky = hlidky.map(x => x.id === n.id ? n : x); if (location.hash === '#w-' + n.id) detail(id); };
  app.querySelectorAll('[data-dni]').forEach(b => b.onclick = () => { const [p, c] = [$('#d-prah').value, $('#d-cil').value]; dniGrafu = Number(b.dataset.dni); detail(id); $('#d-prah').value = p; $('#d-cil').value = c; $(`[data-dni="${dniGrafu}"]`).focus(); });
  $('#hlidani').onsubmit = e => { e.preventDefault(); zkus(async () => { nahrad(await api('PATCH', 'hlidky/' + id, { prah: Number($('#d-prah').value), cil: castka($('#d-cil').value) })); rekni(t('Uloženo.')); }, e.submitter); };
  if (rucne) $('#rucni').onsubmit = e => { e.preventDefault(); zkus(async () => {
    const c = castka($('#d-cena').value); if (!c) throw new Error(t('Zadejte cenu.'));
    const pred = ja.neprectene, n = await api('POST', `hlidky/${id}/cena`, { cena: c });
    ja = await api('GET', 'ja'); nahrad(n); rekni(ja.neprectene > pred ? t('Zapsáno. Máte nové upozornění.') : t('Zapsáno. Na upozornění to není.'));
  }, e.submitter); };
  else $('#zkontrolovat').onclick = e => zkus(async () => { nahrad(await api('POST', `hlidky/${id}/kontrola`)); rekni(t('Zkontrolováno.')); }, e.target);
  let jiste;
  $('#smazat').onclick = e => { if (!jiste) { jiste = true; e.target.textContent = t('Opravdu smazat hlídání?'); return; } zkus(async () => { await api('DELETE', 'hlidky/' + id); hlidky = hlidky.filter(x => x.id !== id); location.hash = 'prehled'; rekni(t('Položku už nehlídáme.')); }, e.target); };
}
const castka = s => {
  let x = String(s).replace(/kč|czk|\s/gi, ''); if (!x) return null;
  x = x.replace(/,-+$/, ''); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) x = x.replace(/\./g, '');
  const n = Number(x.replace(',', '.')); if (!(n > 0)) throw new Error(t('Cenu napište jako číslo, třeba 1290.')); return n;
};

async function upozorneni() {
  const s = await api('GET', 'upozorneni');
  if (location.hash !== '#upozorneni') return;
  app.innerHTML = `${lista('upozorneni')}<main class="pas uzka"><h1>${t`Upozornění`}</h1><p>${t`Sem přijde jen to, co opravdu zlevnilo.`}</p><ul class="zpravy">${s.map(z => `<li class="${z.precteno ? '' : 'nova'}"><a href="${z.hlidka ? '#w-' + z.hlidka : '#prehled'}"><b>${esc(preloz(z.nadpis))}</b><span>${esc(preloz(z.text))}</span><small>${kdy(z.cas)}</small></a></li>`).join('') || `<li class="prazdno">${t`Zatím žádné upozornění. Jakmile něco skutečně zlevní, najdete to tady.`}</li>`}</ul></main>`;
  napojHledani();
  if (ja.neprectene) { await api('POST', 'upozorneni/prectena'); ja.neprectene = 0; $('nav .pocet')?.remove(); }
}

async function nastaveni() {
  const umi = 'serviceWorker' in navigator && 'PushManager' in window && isSecureContext && !UKAZKA;
  const reg = umi && await navigator.serviceWorker.getRegistration(), odber = reg && await reg.pushManager.getSubscription();
  if (location.hash !== '#nastaveni') return;
  app.innerHTML = `${lista('nastaveni')}<main class="pas"><h1>${t`Nastavení`}</h1><p>${UKAZKA ? t('Prohlížíte ukázku bez účtu.') : esc(ja.email)}</p><div class="nast">
    <section><h2 id="n-vzhled">${t`Vzhled`}</h2><div class="filtr" role="group" aria-labelledby="n-vzhled">${[['', 'Podle zařízení'], ['light', 'Světlý'], ['dark', 'Tmavý']].map(([k, n]) => `<button type="button" data-vzh="${k}" aria-pressed="${(document.documentElement.dataset.vzhled ?? '') === k}">${t(n)}</button>`).join('')}</div></section>
    <section><h2 id="n-pohyb">${t`Animace`}</h2><div class="filtr" role="group" aria-labelledby="n-pohyb">${[['', 'Podle zařízení'], ['ano', 'Zapnuté'], ['ne', 'Vypnuté']].map(([k, n]) => `<button type="button" data-poh="${k}" aria-pressed="${window.pohyb.volba === k}">${t(n)}</button>`).join('')}</div>${window.pohyb.zarizeniNechce ? `<p class="pozn">${t`V nastavení tohoto zařízení jsou animace vypnuté. Tady si je můžete zapnout jen pro HlídačCen.`}</p>` : ''}</section>
    <section><h2 id="n-jazyk">${t`Jazyk`}</h2><div class="filtr" role="group" aria-labelledby="n-jazyk">${[['cs', 'Čeština'], ['en', 'English']].map(([k, n]) => `<button type="button" lang="${k}" data-jaz="${k}" aria-pressed="${jazyk() === k}">${n}</button>`).join('')}</div>${jazyk() === 'en' ? `<p class="pozn">${t`Názvy, popisy a parametry zboží zůstávají česky, tak jak je uvádějí obchody.`}</p>` : ''}</section>
    <section><h2>${t`Upozornění na tomto zařízení`}</h2><p>${UKAZKA ? t('V ukázce upozornění na telefon neodesíláme. Fungují v nasazené aplikaci.') : umi ? odber ? t('Zapnutá. Přijdou, i když je aplikace zavřená.') : t('Vypnutá.') : t('Tento prohlížeč je tady nepodporuje. Na iPhonu nejdřív přidejte aplikaci na plochu (Sdílet, Přidat na plochu) a otevřete ji odtud.')}</p>
      ${umi ? `<button id="push">${odber ? t('Vypnout') : t('Zapnout upozornění')}</button>${odber ? ` <button class="druhy" id="zkouska">${t`Poslat zkušební`}</button>` : ''}` : ''}</section>
    ${UKAZKA ? `<section><h2>${t`Ukázková data`}</h2><p>${t`Vrátí původní položky a smaže vaše změny.`}</p><button id="obnovit">${t`Obnovit ukázku`}</button></section>` : `
    ${ja.adresa ? `<section><h2>${t`Adresa na internetu`}</h2><p><a href="${esc(ja.adresa)}">${esc(ja.adresa.replace('https://', ''))}</a></p><p class="pozn">${t`Funguje, dokud běží počítač, na kterém je aplikace spuštěná.`}</p></section>` : ''}
    <section><h2>${t`E-mail`}</h2>${ja.mailZapnuty ? `<label class="prepinac"><input type="checkbox" id="mail"${ja.mail ? ' checked' : ''}> ${t`Posílat upozornění i na e-mail`}</label>` : `<p>${t`Správce serveru zatím odesílání e-mailů nenastavil.`}</p>`}</section>
    <section><h2>${t`Účet`}</h2>${ja.mailZapnuty ? `<p>${t`Přihlášení potvrzujete kódem, který vám pošleme na e-mail.`}</p>` : ''}<p><a href="/soukromi">${t`Osobní údaje`}</a></p><button id="odhlasit">${t`Odhlásit se`}</button><form id="zrusit"><label for="z-heslo">${t`Zrušení účtu smaže všechna vaše data. Potvrďte heslem.`}</label><input type="password" id="z-heslo" autocomplete="current-password"><button class="druhy">${t`Zrušit účet`}</button></form></section>`}</div>${VERZE ? `<p class="pozn verze">${t`Verze aplikace: ${VERZE}`}</p>` : ''}</main>`;
  napojHledani();
  app.querySelectorAll('[data-vzh]').forEach(b => b.onclick = () => {
    const d = document.documentElement, r = b.getBoundingClientRect();
    window.nastavVzhled(b.dataset.vzh, zmen => {
      if (!document.startViewTransition || klidne.matches || document.hidden) { zmen(); return; }
      d.style.setProperty('--vx', r.x + r.width / 2 + 'px'); d.style.setProperty('--vy', r.y + r.height / 2 + 'px'); d.classList.add('meni-vzhled');
      const p = prechod = document.startViewTransition(zmen); for (const x of [p.ready, p.updateCallbackDone]) x.catch(() => {});
      menil = p; p.finished.catch(() => {}).then(() => { if (menil === p) d.classList.remove('meni-vzhled'); });
    });
    app.querySelectorAll('[data-vzh]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  app.querySelectorAll('[data-poh]').forEach(b => b.onclick = () => { zapniPohyb(b.dataset.poh); app.querySelectorAll('[data-poh]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  app.querySelectorAll('[data-jaz]').forEach(b => b.onclick = e => zkus(async () => {
    const j = b.dataset.jaz; if (j === jazyk()) return;
    await prepniJazyk(j);
    if (!UKAZKA) api('PATCH', 'ja', { jazyk: j }).catch(() => {});
    if (location.hash === '#nastaveni') { await nastaveni(); $(`[data-jaz="${j}"]`)?.focus(); }
  }, e.currentTarget));
  if (UKAZKA) { $('#obnovit').onclick = () => zkus(async () => { await api('DELETE', 'ja'); await nacti(); location.hash = 'prehled'; }); return; }
  if (umi) $('#push').onclick = e => zkus(async () => {
    if (odber) { await api('DELETE', 'push', { endpoint: odber.endpoint }); await odber.unsubscribe(); }
    else {
      if (await Notification.requestPermission() !== 'granted') throw new Error(t('Upozornění jsou v prohlížeči zakázaná. Povolte je v nastavení webu.'));
      const r = await navigator.serviceWorker.ready;
      const b = Uint8Array.from(atob(ja.klicPush.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      await api('POST', 'push', (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b })).toJSON());
    }
    await nastaveni();
  }, e.target);
  if (odber) $('#zkouska').onclick = e => zkus(async () => { await api('POST', 'push/zkouska'); rekni(t('Odesláno.')); }, e.target);
  if ($('#mail')) $('#mail').onchange = e => zkus(async () => { await api('PATCH', 'ja', { mail: e.target.checked }); ja.mail = e.target.checked; rekni(t('Uloženo.')); });
  const pryc = async () => { const r = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration(), o = await r?.pushManager?.getSubscription(); if (o) { await api('DELETE', 'push', { endpoint: o.endpoint }).catch(() => {}); await o.unsubscribe(); } };
  $('#odhlasit').onclick = e => zkus(async () => { await pryc(); await api('POST', 'odhlaseni'); ja = null; hlidky = []; location.hash = ''; ukaz(); }, e.target);
  $('#zrusit').onsubmit = e => { e.preventDefault(); zkus(async () => { await api('DELETE', 'ja', { heslo: $('#z-heslo').value }); ja = null; hlidky = []; location.hash = ''; ukaz(); rekni(t('Účet je zrušený.')); }, e.submitter); };
}

async function prepniJazyk(j) {
  try { await nastavJazyk(j); } catch { throw new Error(t('Jazyk se nepodařilo načíst. Zkuste to znovu.')); }
  ulozJazyk(j); vypisy.clear();
}
const ramVstupu = form => `<div class="zluty cely"><div class="pas vstup"><div><p class="znacka">${ZNAK}HlídačCen</p><h1>${t`Kde to dnes mají nejlevněji?`}</h1><p>${t`Porovná obchody a sleduje ceny zboží a služeb. Ozve se, až cena skutečně klesne, a ne když obchod jen přeškrtne vyšší číslo.`}</p></div>
    ${form}</div>${regal(REGAL.slice(0, SADA), false)}</div>`;
// Rozdělané přihlášení si pamatujeme, protože odskok do pošty může aplikaci v telefonu zavřít
const KOD = 'hc-kod';
const cekaKod = () => { try { const k = JSON.parse(localStorage.getItem(KOD)); return k?.do > Date.now() ? k : null; } catch { return null; } };
const ulozKod = k => { try { if (k) localStorage.setItem(KOD, JSON.stringify(k)); else localStorage.removeItem(KOD); } catch { /* bez úložiště */ } };
function zadejKod(k) {
  // Stejná obrazovka potvrzuje přihlášení i nastavuje nové heslo
  const obnova = k.ucel === 'heslo', mail = `<b>${esc(k.email)}</b>`;
  app.innerHTML = ramVstupu(`<form id="kod"><h2>${obnova ? t('Nové heslo') : t('Zadejte kód z e-mailu')}</h2><p>${obnova ? t`Pokud k adrese ${mail} patří účet, poslali jsme na ni kód. Platí 10 minut.` : t`Poslali jsme ho na ${mail}. Platí 10 minut.`}</p><label for="k-kod">${t`Šestimístný kód`}</label><input id="k-kod" class="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9]{3} ?[0-9]{3}" required>
    ${obnova ? `<input type="email" autocomplete="username" value="${esc(k.email)}" hidden><label for="k-heslo">${t`Nové heslo (aspoň 8 znaků)`}</label><input id="k-heslo" type="password" minlength="8" autocomplete="new-password" required>` : `<label class="prepinac"><input type="checkbox" id="k-duveruj"> ${t`Na tomto zařízení se 30 dní na kód neptat`}</label>`}
    <button>${obnova ? t('Nastavit heslo') : t('Potvrdit')}</button><div class="pod-form"><button type="button" class="odkaz" id="k-znovu">${t`Poslat nový kód`}</button><button type="button" class="odkaz" id="k-zpet">${t`Zpět`}</button></div><p class="pozn">${obnova ? t('Nepřišel? Podívejte se i do nevyžádané pošty a zkontrolujte, že je to přesně ten e-mail, se kterým jste se registrovali. Na jiný nic neposíláme.') : t('Nepřišel? Podívejte se i do nevyžádané pošty.')}</p></form>`);
  const pole = $('#k-kod');
  pole.focus();
  $('#k-znovu').onclick = e => zkus(async () => { await api('POST', 'kod/znovu', { zadost: k.zadost }); ulozKod({ ...k, do: Date.now() + 6e5 }); pole.value = ''; pole.focus(); rekni(t('Poslali jsme nový kód.')); }, e.currentTarget);
  $('#k-zpet').onclick = () => { ulozKod(null); vstup(k.novy, k.email); $('#v-heslo').focus(); };
  let bezi = false;
  $('#kod').onsubmit = e => {
    e.preventDefault(); if (bezi) return; bezi = true;
    zkus(async () => {
      try { await api('POST', obnova ? 'heslo/nove' : 'kod', { zadost: k.zadost, kod: pole.value, ...obnova ? { heslo: $('#k-heslo').value } : { duveruj: $('#k-duveruj').checked } }); } catch (x) { bezi = false; pole.select(); throw x; }
      ulozKod(null); await start(); if (obnova) rekni(t('Heslo je změněné. Na ostatních zařízeních jsme vás odhlásili.'));
    });
  };
}
const cekejNaKod = (r, k) => { const x = { ...r, ...k, do: Date.now() + 6e5 }; ulozKod(x); zadejKod(x); };
function zapomenute(mail) {
  app.innerHTML = ramVstupu(`<form id="obnova"><h2>${t`Zapomenuté heslo`}</h2><p>${t`Napište e-mail, se kterým jste se registrovali. Pošleme na něj kód a nastavíte si nové heslo.`}</p><label for="o-mail">${t`E-mail`}</label><input id="o-mail" type="email" autocomplete="email" value="${esc(mail)}" required>
    <button>${t`Poslat kód`}</button><div class="pod-form"><button type="button" class="odkaz" id="o-zpet">${t`Zpět`}</button></div></form>`);
  $('#o-mail').focus();
  $('#o-zpet').onclick = () => { vstup(false, $('#o-mail').value); $('#v-heslo').focus(); };
  $('#obnova').onsubmit = e => { e.preventDefault(); zkus(async () => cekejNaKod(await api('POST', 'heslo/zapomenute', { email: $('#o-mail').value, jazyk: jazyk() }), { ucel: 'heslo', novy: false }), e.submitter); };
}
function vstup(novy = true, mail = '') {
  app.innerHTML = ramVstupu(`<form id="vstup"><h2>${novy ? t('Vytvořit účet') : t('Přihlásit se')}</h2><label for="v-mail">${t`E-mail`}</label><input id="v-mail" type="email" autocomplete="email" value="${esc(mail)}" required><label for="v-heslo">${novy ? t`Heslo (aspoň 8 znaků)` : t`Heslo`}</label><input id="v-heslo" type="password" minlength="${novy ? 8 : 1}" autocomplete="${novy ? 'new' : 'current'}-password" required>
    <button>${novy ? t('Začít hlídat') : t('Přihlásit se')}</button><div class="pod-form"><button type="button" class="odkaz" id="jinak">${novy ? t('Už mám účet') : t('Vytvořit nový účet')}</button>${novy ? '' : `<button type="button" class="odkaz" id="zapomenute">${t`Zapomenuté heslo`}</button>`}<button type="button" class="odkaz jazyky" id="prepni" lang="${jazyk() === 'en' ? 'cs' : 'en'}">${jazyk() === 'en' ? 'Čeština' : 'English'}</button></div>${novy ? `<p class="pozn"><a href="/soukromi">${t`Jaké údaje ukládáme`}</a></p>` : ''}</form>`);
  $('#jinak').onclick = () => { vstup(!novy, $('#v-mail').value); $('#v-mail').focus(); };
  if (!novy) $('#zapomenute').onclick = () => zapomenute($('#v-mail').value);
  $('#prepni').onclick = e => zkus(async () => { await prepniJazyk(jazyk() === 'en' ? 'cs' : 'en'); vstup(novy, $('#v-mail').value); $('#prepni').focus(); }, e.currentTarget);
  $('#vstup').onsubmit = e => { e.preventDefault(); zkus(async () => { 
    const r = await api('POST', novy ? 'registrace' : 'prihlaseni', { email: $('#v-mail').value, heslo: $('#v-heslo').value, jazyk: jazyk() });
    if (!r.zadost) return start();
    cekejNaKod(r, { novy });
  }, e.submitter); };
}

// ---------- přidání
function otevri(z = {}) {
  let typ = z.typ || 'zbozi', nalez = null, rucne = UKAZKA || !z.url, kotva = false;
  const s = { url: z.url || '' };
  const zapamatuj = () => dlg.querySelectorAll('input,select').forEach(i => s[i.id.slice(2)] = i.value);
  const pole = (id, popis, at = '') => `<label for="p-${id}">${popis}</label><input id="p-${id}" value="${esc(s[id])}" autocomplete="off" ${at}>`;
  const kresli = () => {
    dlg.innerHTML = `<form><h2 id="pridat-n">${t`Co máme hlídat?`}</h2>
      <div class="filtr" role="group" aria-label="${t`Typ`}">${Object.entries({ zbozi: 'Zboží', sluzba: 'Služba' }).map(([k, n]) => `<button type="button" data-typ="${k}" aria-pressed="${typ === k}">${t(n)}</button>`).join('')}</div>
      ${pole('url', rucne ? t('Odkaz (nepovinný)') : t('Odkaz'), `type="url" inputmode="url" placeholder="https://" ${rucne ? '' : 'required'}`)}
        ${nalez ? `<div class="nalez"><b>${esc(nalez.nazev)}</b><span class="cena">${kc(nalez.cena, nalez.mena)}</span>${nalez.kod ? `<small>${t`Platí jen se slevovým kódem z webu obchodu.`}</small>` : ''}${nalez.min30 ? `<small>${t`Nejnižší cena za 30 dní podle obchodu: ${kc(nalez.min30, nalez.mena)}`}</small>` : ''}</div>` : ''}
        ${rucne ? pole('nazev', t('Název'), 'maxlength="160" required') : ''}
        ${rucne || kotva ? pole('cena', kotva && !rucne ? t('Cena přesně tak, jak je na stránce') : t('Aktuální cena (Kč)'), 'inputmode="decimal" required') : ''}
        ${UKAZKA ? `<p class="pozn">${t`Ukázka nemůže číst weby obchodů, proto cenu zadejte sami. Nasazená aplikace ji z odkazu načte.`}</p>` : `<button type="button" class="odkaz" id="p-rezim">${rucne ? t('Načítat cenu automaticky z odkazu') : t('Cenu budu zapisovat ručně')}</button>`}
      <div class="dva"><div><label for="p-prah">${t`Kdy se ozvat`}</label>${prahy('p-prah', Number(s.prah ?? 5))}</div><div>${pole('cil', t('Cílová cena (nepovinná)'), 'inputmode="decimal"')}</div></div>
      <p class="chyba" role="alert" hidden></p>
      <div class="akce"><button type="button" class="druhy" id="p-zrusit">${t`Zrušit`}</button><button id="p-ok">${!rucne && !nalez && !kotva ? t('Načíst cenu') : t('Začít hlídat')}</button></div></form>`;
    dlg.querySelectorAll('[data-typ]').forEach(b => b.onclick = () => { zapamatuj(); typ = b.dataset.typ; kresli(); });
    if ($('#p-rezim')) $('#p-rezim').onclick = () => { zapamatuj(); rucne = !rucne; nalez = null; kotva = false; kresli(); };
    if ($('#p-url')) $('#p-url').oninput = () => { if (nalez || kotva) { zapamatuj(); nalez = null; kotva = false; kresli(); $('#p-url').focus(); } };
    $('#p-zrusit').onclick = () => dlg.close();
    dlg.querySelector('form').onsubmit = async e => { e.preventDefault(); zapamatuj(); await odesli(); };
  };
  const odesli = async () => {
    const ok = $('#p-ok'), ch = dlg.querySelector('.chyba');
    ok.disabled = true; ok.textContent = 'Moment…'; ch.hidden = true;
    try {
      if (!rucne && !nalez && !kotva) {
        try { nalez = await api('POST', 'nahled', { url: s.url }); } catch (e) { if (e.kod !== 422) throw e; kotva = true; kresli(); const c = dlg.querySelector('.chyba'); c.textContent = e.message; c.hidden = false; $('#p-cena').focus(); return; }
        kresli(); $('#p-ok').focus(); return;
      }
      const w = await api('POST', 'hlidky', { typ, url: s.url, rucne, nazev: rucne ? s.nazev : undefined,
        cena: s.cena ? castka(s.cena) : undefined, prah: Number(s.prah), cil: castka(s.cil ?? '') });
      hlidky.unshift(w); dlg.close(); location.hash = 'w-' + w.id; rekni(t('Hlídáme.'));
    } catch (e) { kresli(); const c = dlg.querySelector('.chyba'); c.textContent = e.message; c.hidden = false; }
  };
  kresli(); dlg.showModal();
  if (z.url && !UKAZKA) odesli();
}

// ---------- směrování
// Titulek okna podle stránky, ať se dá vyznat v záložkách a v historii
new MutationObserver(() => { const n = !$('.uvodni,.cely') && $('h1', app)?.textContent; document.title = n ? `${n} | HlídačCen` : 'HlídačCen'; }).observe(app, { childList: true });
const nacti = async () => {
  [ja, hlidky] = await Promise.all([api('GET', 'ja'), api('GET', 'hlidky')]);
  // Na novém zařízení převezmeme jazyk z účtu; volba na tomto zařízení má přednost a uloží se do účtu
  if (UKAZKA || (ulozenyJazyk() ?? ja.jazyk) === ja.jazyk && ja.jazyk === jazyk()) return;
  if (!ulozenyJazyk()) { await nastavJazyk(ja.jazyk).catch(() => {}); ulozJazyk(jazyk()); } else api('PATCH', 'ja', { jazyk: jazyk() }).catch(() => {});
};
const stranka = async (f, nazev) => {
  const h = location.hash;
  try { await f(); } catch (e) {
    if (e.kod === 401) { ja = null; ukaz(); return; }
    if (location.hash !== h) return;
    app.innerHTML = `${lista(h.slice(1))}<main class="pas uzka"><h1>${t(nazev)}</h1><p class="chyba">${esc(e.message)}</p><button id="znovu">${t`Zkusit znovu`}</button></main>`; napojHledani(); $('#znovu').onclick = () => stranka(f, nazev);
  }
};
async function ukaz() {
  if (!ja) { zahodDomu(); const k = cekaKod(); return k ? zadejKod(k) : vstup(false); }
  const h = location.hash.slice(1), m = /^w-(\d+)$/.exec(h);
  // Zpět v historii vrací i místo na stránce, nová stránka začíná nahoře
  const zname = history.state?.krok, kam = zname ? pozice.get(zname) ?? 0 : 0;
  krok = zname ?? Date.now(); if (!zname) history.replaceState({ ...history.state, krok }, '');
  scrollTo(0, 0); if (kam) requestAnimationFrame(() => { if (location.hash.slice(1) === h) scrollTo(0, kam); });
  if (m) detail(Number(m[1]));
  else if (/^v-[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(h)) await vyrobek(...h.slice(2).split('/'));
  else if (/^k-[a-z]+(\?|$)/.test(h)) await oddeleni(h.slice(2).split('?')[0]);
  else if (/^hledat(\?|$)/.test(h)) await hledani();
  else if (h === 'kategorie') await stranka(kategorie, 'Kategorie');
  else if (h === 'upozorneni') await stranka(upozorneni, 'Upozornění');
  else if (h === 'nastaveni') await stranka(nastaveni, 'Nastavení');
  else prehled();
}
/** Hlídané zboží ze srovnání, které server půl hodiny neviděl, zkontrolujeme hned. Stránku překreslíme, jen když se něco změnilo. */
const stavHlidek = () => JSON.stringify(hlidky.map(w => [w.id, w.historie.at(-1), w.chyba, w.obchod]));
const naPrehledu = () => /^#?(prehled)?$/.test(location.hash) && !dlg.open && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName);
async function overHlidane() {
  if (UKAZKA || !ja || !hlidky.some(w => w.zdroj === 'srovnani' && !(w.zkontrolovano > Date.now() - 30 * 60e3))) return;
  const v = ++verze, pred = stavHlidek();
  try { const n = await api('POST', 'hlidky/obnov'); if (v !== verze || !ja) return; hlidky = n; if (stavHlidek() !== pred && naPrehledu()) { ja = await api('GET', 'ja'); ukaz(); } } catch { /* zkusíme příště */ }
}
async function start() {
  // Co stránka ukazovala minule, je na obrazovce hned; na server se mezitím ptáme na to dnešní
  const d = UKAZKA || ja ? null : minule(), pocatecni = jazyk(), nova = nacti(); nova.catch(() => {});
  if (!UKAZKA) novaVyloha().catch(() => {});
  if (d) { ({ ja, hlidky, vyloha } = d); vylohaCas = 0; ukaz(); }
  const pred = d && stavHlidek(), zprav = d?.ja.neprectene;
  try { await nova; } catch (e) {
    if (e.kod === 401) { ja = null; hlidky = []; vyloha = null; zahodDomu(); const k = cekaKod(); if (k) zadejKod(k); else vstup(!d); return; }
    if (d) { rekni(preloz(e.message), true); return; }
    app.innerHTML = `<div class="zluty cely"><div class="pas"><h1>HlídačCen</h1><p>${esc(e.message)}</p><button id="znovu">${t`Zkusit znovu`}</button></div></div>`; $('#znovu').onclick = start; return;
  }
  // Uložená kopie stránky je z minulé verze: jednou ji hned vyměníme za novou
  if (zastarala?.()) { obnovStranku(); return; }
  if (!d || jazyk() !== pocatecni) await ukaz(); else if ((stavHlidek() !== pred || ja.neprectene !== zprav) && naPrehledu()) ukaz();
  ulozDomu(); nabidniPohyb(); overHlidane();
  const p = new URLSearchParams(location.search), sdileno = /https?:\/\/\S+/.exec(p.get('sdileno_url') || p.get('sdileno_text') || '')?.[0];
  if (sdileno) { history.replaceState(null, '', location.pathname); otevri({ url: sdileno }); }
}
addEventListener('pagehide', () => ulozDomu());
const pozice = new Map(), klidne = { get matches() { return document.documentElement.dataset.pohyb === 'ne'; } };
let krok = 0;
try { history.scrollRestoration = 'manual'; } catch { /* nic */ }
addEventListener('scroll', () => { if (krok) pozice.set(krok, scrollY); }, { passive: true });
addEventListener('hashchange', e => {
  if (zastarala?.()) { obnovStranku(); return; }
  odkud = new URL(e.oldURL).hash; krok = 0;
  if (document.startViewTransition && !klidne.matches && !document.hidden) { const p = prechod = document.startViewTransition(() => { ukaz(); }); for (const s of [p.ready, p.finished, p.updateCallbackDone]) s.catch(() => {}); } else ukaz();
});
// Prolínání překrývá celou stránku: klepnutí ho hned ukončí a předáme ho tomu, co je pod prstem
let prechod, menil;
addEventListener('pointerdown', () => { prechod?.skipTransition(); prechod = null; }, true);
addEventListener('click', e => {
  if (e.target !== document.documentElement) return;
  const c = document.elementFromPoint(e.clientX, e.clientY)?.closest('a,button,summary,label,input,select');
  if (c?.matches('input,select')) c.focus(); else c?.click();
});
// Oddělení načítáme už při najetí nebo dotyku a hledání po chvilce psaní, takže po kliknutí nebo Enteru bývá hotovo
const vypisPredem = new Map();
const klicVypisu = (cesta, co, filtr, razeni) => JSON.stringify([cesta, co, filtr, RAZENI[razeni] ? razeni : 'vhodnost']);
function vypisDopredu(cesta, co, filtr, razeni) {
  const k = klicVypisu(cesta, co, filtr, razeni), x = vypisPredem.get(k); if (UKAZKA || !ja || x && Date.now() - x.cas < 45e3) return;
  const n = { cas: Date.now(), p: api('POST', cesta, { ...(cesta === 'oddeleni' ? { id: co } : { dotaz: co }), filtr, razeni, predem: true }) };
  n.p.catch(() => { if (vypisPredem.get(k) === n) vypisPredem.delete(k); });
  vypisPredem.delete(k); vypisPredem.set(k, n); if (vypisPredem.size > 8) vypisPredem.delete(vypisPredem.keys().next().value);
}
/** První strana výsledků, jestli už je na cestě. Podruhé ji nevydáme, další dotaz má dostat čerstvou. */
function vezmiVypis(cesta, co, filtr, razeni, od) { const k = klicVypisu(cesta, co, filtr, razeni), x = od ? null : vypisPredem.get(k); if (!x || Date.now() - x.cas > 60e3) return null; vypisPredem.delete(k); return x.p; }
const oddDopredu = a => { const [id, cast] = a.getAttribute('href').slice(3).split('?'), z = zAdresy(cast ?? ''); if (!vypisy.has(a.hash)) vypisDopredu('oddeleni', id, z.filtr, z.razeni); };
// Výrobek začneme načítat už při stisku, ne až po puštění prstu
const predem = new Map(), PAMATUJ = 5 * 6e4; let casPredem, prepnuto = false;
const klicP = (slug, varianta) => `${slug}/${varianta ?? ''}`, platiP = x => x && Date.now() - x.cas < PAMATUJ;
const maHotove = (slug, varianta) => { const x = predem.get(klicP(slug, varianta)); return !!x?.hotovo && platiP(x); };
// Tichá příprava čeká na serveru až za ostatními. Když na ni člověk mezitím klikne, požádáme znovu a server ji předběhne.
const nacteny = (slug, varianta) => { const x = predem.get(klicP(slug, varianta)); return platiP(x) && (x.hotovo || !x.tise) ? x.p.then(r => ({ ...r })) : null; };
function nactiVyrobek(slug, varianta, dotaz, tise = false) {
  const k = klicP(slug, varianta), x = { cas: Date.now(), tise }; x.p = api('POST', 'vyrobek', dotaz);
  x.p.then(() => x.hotovo = true, () => { if (predem.get(k) === x) predem.delete(k); });
  predem.delete(k); predem.set(k, x); if (predem.size > 40) predem.delete(predem.keys().next().value);
  return x.p;
}
/** Vývoj ceny si pamatujeme zvlášť: je malý, a když ho máme předem, graf je na stránce hned s ní. */
const vyvoje = new Map();
function nactiVyvoj(slug, varianta, tise = false) {
  const k = klicP(slug, varianta), x = vyvoje.get(k); if (x && Date.now() - x.cas < 30 * 6e4 && (x.hotovo || !x.tise || tise)) return x.p;
  const n = { cas: Date.now(), tise }; n.p = api('POST', 'historie', { slug, varianta, predem: tise || undefined }).then(d => { n.hotovo = true; return d.historie; });
  n.p.catch(() => { if (vyvoje.get(k) === n) vyvoje.delete(k); });
  vyvoje.delete(k); vyvoje.set(k, n); if (vyvoje.size > 60) vyvoje.delete(vyvoje.keys().next().value);
  return n.p;
}
function priprav(a) {
  const [slug, varianta] = a.hash.slice(3).split('/'); if (!UKAZKA) nactiVyvoj(slug, varianta, true); if (platiP(predem.get(klicP(slug, varianta)))) return;
  nactiVyrobek(slug, varianta, { slug, varianta, odkazy: true, predem: true, ...napoveda(karty.get(klicP(slug, varianta).replace(/\/$/, '')) ?? karty.get(slug)) }).then(r => predfotka(r.galerie?.[0]), () => {});
}
/** Barvy a paměti připravíme, jakmile je vidět, že o ně člověk stojí: najetím na tlačítko tu jednu, po chvilce u výběru i pár dalších. */
let hlidacVariant = null;
function pripravVarianty(box, cilZ, ted) {
  const jednu = (b, tise) => { const [slug, varianta] = cilZ(b), x = predem.get(klicP(slug, varianta)); if (b.dataset.kod === ted || platiP(x) && (x.hotovo || !x.tise || tise)) return null; if (!tise) nactiVyvoj(slug, varianta, true); return nactiVyrobek(slug, varianta, { slug, varianta, predem: true, tise: tise || undefined }, tise).then(r => { if (!tise) predfotka(r.galerie?.[0]); }, () => false); };
  let cas; const dalsi = async () => { for (const b of [...box.querySelectorAll('button[aria-pressed=false]')].slice(0, prepnuto ? 8 : 4)) { if (!box.isConnected || document.hidden) return; if (await jednu(b, true) === false) return; } };
  box.addEventListener('pointerover', e => { const b = e.target.closest('button'); if (e.pointerType !== 'mouse' || !b || b.contains(e.relatedTarget)) return; clearTimeout(cas); cas = setTimeout(() => jednu(b), 60); }, { passive: true });
  box.addEventListener('pointerleave', () => clearTimeout(cas), { passive: true });
  box.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (b && e.pointerType === 'mouse') jednu(b); }, { passive: true });
  hlidacVariant?.disconnect(); let pocka;
  if (prepnuto) { pocka = setTimeout(dalsi, 400); return; }
  if (matchMedia('(hover: hover)').matches) box.addEventListener('pointerenter', () => { pocka = setTimeout(dalsi, 250); }, { once: true, passive: true });
  else if (window.IntersectionObserver) (hlidacVariant = new IntersectionObserver(l => { clearTimeout(pocka); if (l.at(-1).isIntersecting) pocka = setTimeout(() => { hlidacVariant.disconnect(); dalsi(); }, 1200); }, { threshold: .4 })).observe(box);
}
document.addEventListener('pointerdown', e => {
  const o = e.target.closest?.('a[href^="#k-"]'); if (o && ja && !(e.button > 0)) { clearTimeout(casPredem); casPredem = setTimeout(() => oddDopredu(o), e.pointerType === 'mouse' ? 0 : 50); return; }
  const a = e.target.closest?.('a[href^="#v-"]'); if (!a || !ja || e.button > 0) return;
  // Při posouvání prstem přijde hned pointercancel, to nic nestahujeme
  clearTimeout(casPredem); casPredem = setTimeout(() => priprav(a), e.pointerType === 'mouse' ? 0 : 70);
}, { passive: true });
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse' || !ja) return;
  const a = e.target.closest?.('a[href^="#v-"],a[href^="#k-"]'); if (a && a.contains(e.relatedTarget)) return;
  clearTimeout(casPredem); if (a) casPredem = a.hash.startsWith('#k-') ? setTimeout(() => oddDopredu(a), 60) : setTimeout(() => priprav(a), 110);
}, { passive: true });
document.addEventListener('pointercancel', () => clearTimeout(casPredem), { passive: true });
// Velká fotka je tady: schováme pod ní malý náhled
document.addEventListener('load', e => { if (e.target.classList?.contains('hlavni-f')) e.target.closest('.fotka').classList.replace('ceka', 'hotova'); }, true);
// Fotku, kterou se nepodaří načíst, schováme
document.addEventListener('error', e => { if (e.target.tagName !== 'IMG') return;
  const cesta = e.target.getAttribute('src'); if (/^(regal|oddeleni)\/.*\.avif$/.test(cesta)) { format = 'webp'; e.target.src = cesta.replace(/avif$/, 'webp'); return; }
  const g = e.target.closest('.galerie'), f = e.target.closest('.fotka');
  if (e.target.closest('.nahled')) { e.target.closest('.nahled').remove(); return; }
  const lg = e.target.closest('.logo'); if (lg) { lg.nextElementSibling.hidden = false; lg.remove(); return; }
  if (g) { const v = [...g.querySelectorAll('.pasek .fotka')], n = [...g.querySelectorAll('.nahledy button')], i = Math.max(v.indexOf(f), n.indexOf(e.target.closest('button'))); if (v.length > 1 && i >= 0) { const nh = $('.nahled', v[i]); if (nh && v[i + 1]) v[i + 1].prepend(nh); v[i].remove(); n[i]?.remove(); if (n.length < 3) g.querySelectorAll('.nahledy,.sipka').forEach(x => x.remove()); } else if ($('.nahled', f)) e.target.remove(); else f?.classList.remove('ceka'); return; }
  if (f) e.target.outerHTML = `<span class="slovo">${f.dataset.n?.split(/[\s,]+/)[0].slice(0, 12) ?? ''}</span>`; else e.target.remove(); }, true);
// Po návratu do aplikace načteme čerstvé ceny, ale nepřepíšeme rozepsaný formulář
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { ulozDomu(); return; }
  if (!ja || UKAZKA) return;
  dalsiCena();
  const v = ++verze, pred = stavHlidek(), neprectene = ja.neprectene;
  try { await nacti(); } catch { return; }
  if (v !== verze) return;
  if ((stavHlidek() !== pred || ja.neprectene !== neprectene) && !dlg.open && !/^(INPUT|SELECT)$/.test(document.activeElement?.tagName) && !/^#(nast|v-|k-|kategorie|hledat)/.test(location.hash)) ukaz();
  overHlidane();
});
if (!UKAZKA && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js' + new URL(import.meta.url).search).catch(() => {});
// ---------- pohyb
/** Uloží volbu a hned ukáže, že platí: to, co je vidět, znovu přijede. */
function zapniPohyb(v) {
  window.pohyb.nastav(v); $('.nabpohyb')?.remove(); if (klidne.matches) return;
  for (const el of app.querySelectorAll('.kus,' + VYNORIT)) { const r = el.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) vynor?.observe(el); }
}
/** Když má počítač animace vypnuté, zeptáme se jednou, jestli je tu člověk chce. */
function nabidniPohyb() {
  if (!window.pohyb.zarizeniNechce || window.pohyb.volba || $('.nabpohyb')) return;
  const n = document.createElement('div'); n.className = 'nabpohyb'; n.setAttribute('role', 'region'); n.setAttribute('aria-label', t('Animace'));
  n.innerHTML = `<p>${t`Animace se nehýbou, protože je máte vypnuté v nastavení počítače nebo telefonu.`}</p><button type="button" class="ano">${t`Zapnout animace`}</button><button type="button" class="ne">${t`Nechat vypnuté`}</button>`;
  $('.ano', n).onclick = () => zapniPohyb('ano'); $('.ne', n).onclick = () => zapniPohyb('ne');
  document.body.prepend(n);
}
// Vlnka v místě stisku
addEventListener('pointerdown', e => {
  const b = e.target.closest?.('button,.kup,.tl,nav a,.velke a'); if (!b || b.disabled || klidne.matches || b.matches('.odkaz,[data-sada]')) return;
  const r = b.getBoundingClientRect(), x = e.clientX - r.x, y = e.clientY - r.y, R = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
  try { b.animate([{ clipPath: `circle(0 at ${x}px ${y}px)`, opacity: .32 }, { clipPath: `circle(${R}px at ${x}px ${y}px)`, opacity: 0 }], { duration: 560, easing: 'cubic-bezier(.2,.7,.3,1)', pseudoElement: '::after' }); } catch { /* starší prohlížeč */ }
}, { passive: true });
// Co přijede na obrazovku, to se plynule vynoří. Bez pohybu je všechno vidět rovnou, takže se nemůže nic ztratit.
// Graf tu schválně není: má vlastní krátké kreslení a dvojí animace by ho jen zdržela.
const VYNORIT = '.karta,.nej,.oddeleni a,.kroky li,.nabidky li,.velke>*,.mezniky>div,.nast section,.zpravy a,.fakta div,.hlavni,.nadpis h2,.sl i,.merka i,.varianty button';
const pohyb = el => el.matches('.sl i') ? [{ scale: '0 1', transformOrigin: '0 50%' }, { transformOrigin: '0 50%' }] : el.matches('.merka i') ? [{ left: '0%' }, {}] : [{ opacity: 0, translate: '0 20px' }, {}];
let vlna = 0, casVlny = 0;
const vynor = window.IntersectionObserver && new IntersectionObserver(l => {
  for (const { target: el, isIntersecting } of l) {
    if (!isIntersecting) continue;
    vynor.unobserve(el); if (klidne.matches || !el.isConnected) continue;
    const ted = performance.now(); vlna = ted - casVlny > 90 ? 0 : vlna + 1; casVlny = ted;
    el.animate(pohyb(el), { duration: el.matches('.sl i,.merka i') ? 400 : 260, delay: Math.min(vlna, 10) * 14, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
  }
});
if (vynor) new MutationObserver(zmeny => {
  // Překreslený seznam obsahuje i to, co už na obrazovce bylo; to se podruhé nevynořuje
  const bylo = new Set(), klic = e => e.getAttribute('href') ?? e.dataset.kod ?? '';
  for (const z of zmeny) for (const n of z.removedNodes) if (n.nodeType === 1) { if (n.matches(VYNORIT)) bylo.add(klic(n)); for (const e of n.querySelectorAll(VYNORIT)) bylo.add(klic(e)); }
  for (const z of zmeny) for (const n of z.addedNodes) if (n.nodeType === 1 && n.isConnected) for (const e of [...n.matches(VYNORIT) ? [n] : [], ...n.querySelectorAll(VYNORIT)]) { const k = klic(e); if (!k || !bylo.has(k)) vynor.observe(e); }
}).observe(app, { childList: true, subtree: true });
start();
