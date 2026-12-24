// Oddělení obchodu: skládají se z kategorií Zboží.cz. Barva „ton“ je podklad fotek výrobků.
const bez = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const ODDELENI = [
  ['telefony', 'Telefony a tablety', '#e4deff', /mobilni telefon|tablet|pouzdra na|lokator|powerbank|ostatni akumulator|nabijec|ochranna skla|chytre telefon|telefony/],
  ['pocitace', 'Počítače', '#d8e6ff', /notebook|monitor|graficke kart|ssd|pevne disk|procesor|klavesnic|^mysi|tiskarn|router|pristupove|pocitac|pameti|usb |flash|zakladni desk|zdroje|chladic|datova uloziste|nas\b|pametove kart|webkamer|toner|napln|cartridge|graficke tablet|dokovaci/],
  ['tv', 'TV a zvuk', '#ffdfd2', /televizor|sluchatk|reproduktor|soundbar|domaci kina|projektor|multimedial|gramofon|radi[ao]|mikrofon|set.?top|satelit|diktafon/],
  ['hry', 'Hry a konzole', '#ffd6e4', /herni konzol|herni volant|gamepad|^hry pro|deskove hry|volant|puzzle/],
  ['foto', 'Foto a drony', '#d9ece1', /fotoaparat|bezzrcadlov|zrcadlov|objektiv|kamer|dron/],
  ['hodinky', 'Hodinky a šperky', '#ffe7a3', /hodinky|naramk|tachometr|sperk/],
  ['kuchyne', 'Kuchyň', '#ffe0c2', /fritez|kuchyn|kavovar|mixer|odstavnov|panve|konvic|vyrobnik|lednic|mycky|trouby|varn|mraz|topinkovac|termohrn|termosk|vakuov|nadobi|noze|hrnc|toustov|vaflov|sendvic|cajovar|zmrzlin|pekarn|pribor|digestor|mlynk|lahve|dozy|sporak|gril/],
  ['domacnost', 'Domácnost a úklid', '#d2ecf2', /pracky|susick|vysavac|zehlic|cistick|zvlhcov|odvlhc|klimatiz|ventilator|topidl|primotop|ochlazov|difuzer|parni|praci|avivaz|mopy|uklid|odpadkov|susak|toaletni papir|osobni vahy|bateri[ei] primar|jednorazove bater|zarovk|zasuvk|prodluzov|hlavice|zvonk/],
  ['bydleni', 'Bydlení a koupelna', '#e6e0f0', /zidle|kresl|stoly|postel|polstar|povlecen|rucnik|koberc|koberec|zaclon|zavesy|skrin|komod|matrac|svitidl|lamp|osvetlen|umyvadl|sprch|wc|sedatk|bojler|ohrivac|kamna|dekorac|hodiny|budik|nabytek|vodovodni|pohovk|sedac|police/],
  ['krasa', 'Krása a drogerie', '#ffd9dc', /feny|kulmo|kulmy|holic|epilator|zastrih|zubni|parfem|kosmet|krem|sampon|deodorant|make.?up|rasenk|opalov|plet|vlasy|mydl|sprchove gel|telo/],
  ['zdravi', 'Zdraví a výživa', '#dff0d2', /vitamin|protein|kreatin|horcik|mineral|doplnk|leky|tlakomer|teplomer|sportovni vyziv|kloubni|imunit/],
  ['deti', 'Pro děti', '#fff0a8', /stavebnic|kocark|autosedack|figurk|panenk|hrack|detsk|kojeneck|plenk|pleny|vlhcene|auticka|autodrah|plysak|plysov|chuvick|postylk|odrazed|pistol|piskovist|modelovac|pisek/],
  ['moda', 'Boty a móda', '#e9e3d8', /tenisk|pantof|sandal|batoh|tasky|obuv|boty|kabelk|bund|oblecen|penezenk|kufr|mikin|bryle|\btrick|kalhot|cepic/],
  ['dilna', 'Dílna a zahrada', '#dcebcf', /vrtack|brusk|pily|seker|sekack|cistice|zahradni|naradi|sroubovak|krovinorez|kladiv|kompresor|svarec|svarov|zebrik|nuzky|plotostrih|bazen|virivk|sklenik|cerpadl|hadic|ochrann/],
  ['sport', 'Sport a outdoor', '#d6f0e8', /kolobezk|elektrokol|\bkol[ao]\b|cyklist|helm|sport|fitness|brusl|stany|spac|karimatk|lyz|snowboard|bezeck|rotoped|cinky|trampolin|paddle|nafukov|florbal|mic|raket|lahve na kolo|bidon|orbitrek|joga/],
  ['auto', 'Auto-moto', '#dfe3e8', /pneu|nosice|auto|motorov|oleje|stresni|moto/],
  ['skola', 'Škola a hobby', '#ffe3ec', /psaci|penal|kalkulac|pera|tuzk|pastel|kytar|pian|klaves|hudebn|teleskop|dalekohled|mikroskop|hvezdarsk|kancelar|skartov/],
  ['jidlo', 'Potraviny a zvířata', '#efdfcf', /krmivo|cokolad|cukrov|kava|kavove|kapsle|potravin|napoj|caj|oleje|voditk|psy|kocky|zvirat|granul/],
].map(([id, nazev, ton, re]) => ({ id, nazev, ton, re }));
const pamet = new Map();
/** Kategorie, u které už oddělení známe ze seznamu: nemusí se podle názvu hledat znovu. */
export const zaradDo = (kategorie, id) => { const o = ODDELENI.find(x => x.id === id); if (o) pamet.set(kategorie, o); };
/** Oddělení pro kategorii Zboží.cz, nebo null, když ji nikam neřadíme. Rozhoduje první shoda s výjimkami níže. */
export function oddeleniPro(kategorie) {
  let o = pamet.get(kategorie);
  if (o === undefined) { o = podleNazvu(kategorie); if (pamet.size < 8000) pamet.set(kategorie, o); }
  return o;
}
/** Oddělení jen podle slov v názvu kategorie. */
export function podleNazvu(kategorie) {
  const k = bez(kategorie);
  return !k ? null : ODDELENI.find(x => x.id === VYJIMKY.find(([re]) => re.test(k))?.[1]) ?? ODDELENI.find(x => x.re.test(k)) ?? null;
}
const VYJIMKY = [
  // slova, která se kryjí s jiným oddělením: tablety do myčky nejsou tablety, elektrické hoblíky nejsou trička
  [/do mycky|odvapnov|^wc cist/, 'domacnost'], [/pouzdra na notebook|^pc |brasny na notebook/, 'pocitace'], [/autobateri|startovaci zdroj|^starter/, 'auto'], [/hlavice k elektr|micelar|na oboci|sprchove olej|na holeni|holitk|rtenk|korektor|kondicioner|styling|regenerace|manikur|pedikur|lak\w* na|parfem|toaletni vod|rasy|ocni stin|podkladove baze|lesky na rty|tvarenk|bronzer/, 'krasa'],
  [/krbov|sprchov\w+ (hlavic|hadic|set|sety|kout)|botnik|stolky|splachov|sanitarni|vanocni strom|svick|stojany na vino|zrcadla|vesak|lustr|truhly|svetelne retez|fotoramec|termostaty|domov a zahrada/, 'bydleni'], [/^3d bryle/, 'tv'], [/hoblik|horkovzdusn|gola|^bity|kotouc|pilove plat|dilensk|hrabe|elektrocentral|stipac|utahovak|pracovni rukavic|zametaci|slunecnik|houpaci sit|^cerpadla|lopaty|parenist|hrebikovac|^frezy|rucni pilk|vrtaky|frezk|truhlik|kvetinac|kompost/, 'dilna'],
  [/loveck|celovk|kettlebell|stanov|trenazer|kapesni noz|posilov|svihadl|hokejk|kopack|kluzaky/, 'sport'], [/kompakt|fotopast|stativ|blesky|filtry na objekt/, 'foto'], [/ponozk|legin|boxerk|kozack|spodni pradl|kosile|svetr|sukne|saty\b|pyzam|plavky|opask|ksiltovk|rukavice (dam|pan)|polobotk|holink|\bparky|valenky|klobouk|dziny|^turfy|naramenik/, 'moda'],
  [/inhalator|probioti|aminokys|prirodni produkt|masazni|glukomet|oximetr|naplast/, 'zdravi'], [/odsavack\w* mlek|letadla|jidelni zidl|manasc|vlack|loutk|dudlik|savick|kousatk|experimenty|kostym|slizy|barvy na oblic/, 'deti'], [/odpocivadl|skrabadl|pelis|kocici|steliv|terari/, 'jidlo'], [/lisy na citrus|udirn|vodni filtr|struhadl|vahy kuch|sklenic|hrnk|vinotek|na dorty|plechy na/, 'kuchyne'],
  [/keyboard|globus|fotoalb|orezavatk|fantasy|sci-fi|komiks|hudba|basne|ukulel|bubn|housle|zaneten|sesit|lepidl|knizk|knihy|ucebnic|slovnik|mapy|sici a vys|\bkridy|\bvedy|zivotni styl|dejiny|vypocetni tech/, 'skola'], [/herni klaves|herni mys|herni monitor|sitove karty/, 'pocitace'], [/drzaky na mobil/, 'telefony'], [/nausnic|nahrdeln|prsteny|privesk/, 'hodinky'], [/pexes/, 'hry'], [/dalkove ovlad/, 'tv'],
  [/stmivac|vypinac/, 'domacnost'], [/kruzitk/, 'skola'], [/^mesh/, 'pocitace'], [/svacin/, 'kuchyne'], [/panenk/, 'deti'], [/outdoor|kempingov|na kolo|cyklistik/, 'sport'], [/saunov/, 'bydleni'], [/zahradni (zidl|kresl|lehat)|oleje na drevo/, 'dilna'], [/bundy/, 'moda'], [/rostlinne ole/, 'jidlo'],
  [/radiator|kotle|zidlim/, 'bydleni'], [/monokular/, 'foto'], [/vetrovk|satky|rukavice (dam|pan)/, 'moda'], [/mopum/, 'domacnost'], [/rybarsk|na snowboard/, 'sport'], [/prodluzovaci kab/, 'domacnost'], [/clankove bater|tuzkove bater|lavor/, 'domacnost'], [/filmy|roman|povidk|knih[ya]|kreativn|omalovan|vytvarn/, 'skola'], [/formy na pec/, 'kuchyne'], [/prisady|orech|susenk|koreni/, 'jidlo'], [/vozidl|karoseri|autokosmet/, 'auto'], [/zavlazov|sachty|do sekacek|hnojiv|osiv|substrat/, 'dilna'], [/hudebni/, 'skola'], [/chlapeck|divci|dets\w+ (tenis|obuv|bot)/, 'moda'], [/^dets|autosedack|pro miminka|nocnik|autodrah|autick|plysac|^rc /, 'deti'], [/pro psy|pro kock|ryby|akvari/, 'jidlo'], [/napl\w+ do psacich|detektory|modelar|kuchark/, 'skola'], [/^auto|autodopl|parkovac|nosice lyz/, 'auto'], [/pc skrin|vodni chlaz|zvukove kart/, 'pocitace'], [/cistici prostr/, 'domacnost'],
  [/karavan|surf|padla|stojanky na kolo|cyklosed/, 'sport'], [/rolety|vytapen/, 'bydleni'], [/plachty|pajeck|dlata|vodovah/, 'dilna'], [/sety domacich/, 'kuchyne'], [/nehtu/, 'krasa'], [/zavazad|galanter/, 'moda'], [/fitness strava/, 'zdravi'], [/zahradni gril|vysokotlak/, 'dilna'], [/roboticke sekac/, 'dilna'], [/chytre hodinky|fitness naram/, 'hodinky'], [/sportovni kamer|autokamer|bezpecnostni kamer/, 'foto'], [/kavovar|vestavne|digestor/, 'kuchyne'], [/kojeneck|detsk(e|a|y) (kol|post|lah|telef|odr|stol|matr|hel)|detska domac/, 'deti'], [/kuchynske gril|elektricke gril|kuchynsk/, 'kuchyne'], [/obaly na herni|herni konz|prislusenstvi k herni/, 'hry'], [/zehlicky na vlasy|prislusenstvi pro kulm/, 'krasa'], [/ctecky/, 'telefony'], [/vlhcene/, 'deti'],
  [/drzaky na ovladac|prislusenstvi pro vr|^vr bryle|obaly na herni|karetni hry/, 'hry'], [/pohadk/, 'skola'], [/gadget/, 'telefony'], [/bluetooth adapter/, 'pocitace'], [/cestovni kufr/, 'moda'], [/herni zidl|kancelarske zidl/, 'bydleni'], [/pocitacove skrin/, 'pocitace'], [/nastenne hodiny/, 'bydleni'], [/graficke tablet/, 'pocitace'], [/autoradi/, 'auto'], [/motorove oleje/, 'auto'], [/motorove pily/, 'dilna'], [/olivov|jedle oleje/, 'jidlo'], [/zahradni nabyt/, 'dilna'], [/slunecni bryle/, 'moda'], [/lyzarske boty|cyklisticke|bezecke pas/, 'sport'], [/bezeck\w+ (bot|obuv|tenis)|treko\w+ (bot|obuv)/, 'moda'], [/sportovni tas/, 'sport'], [/nosice pro vodni/, 'auto'], [/zubni/, 'krasa'], [/kabel/, 'pocitace'], [/svitidla|zarovk/, 'bydleni'], [/detske spotreb/, 'deti'], [/aku /, 'dilna'], [/digitalni pian|klaviry/, 'skola'], [/termostatick/, 'domacnost'], [/cistice\b.*(obuv|tel)/, 'domacnost']];

/** Výrobky vystavené na úvodním regálu v barvě, na kterou odkaz vede. Výřezy fotek leží v public/regal/. */
export const REGAL = [
  ['kitchenaid-artisan-5ksm175psevb', 'KitchenAid', 1], ['nike-air-force-1-ct3839-100', 'Nike Air Force 1', .92], ['apple-iphone-17-pro', 'iPhone 17 Pro', .86, '256-gb-kosmicky-oranzovy'], ['jbl-flip-7', 'JBL Flip 7', .82, 'cerveny'],
  ['de-longhi-magnifica-s-ecam-21-117-b', 'De’Longhi', 1, 'cerny'], ['lego-icons-10298-vespa-125', 'LEGO Vespa 125', .9], ['fujifilm-instax-mini-12', 'Instax mini 12', .7, 'mint-green'], ['sony-wh-1000xm6', 'Sony XM6', .82, 'modra'],
  // další sady, střídají se po osmi
  ['samsung-galaxy-s26-ultra', 'Galaxy S26 Ultra', .9], ['lavazza-super-crema-zrnkova', 'Lavazza Super Crema', .88], ['adidas-campus-00s-gy0042', 'adidas Campus 00s', .92], ['kenwood-chef-kvl4170s', 'Kenwood Chef XL', .92],
  ['sony-playstation-5-dualsense-wireless-controller', 'PS5 DualSense', .74], ['lego-botanicals-11501-kytice-tulipanu', 'LEGO Tulipány', .94], ['marshall-major-v', 'Marshall Major V', .84], ['canon-eos-r50', 'Canon EOS R50', .78],
  ['apple-macbook-air-15-3-m5-2026-mdvk4cz-a', 'MacBook Air 15', .9], ['barbie-jdm72-kouzelna-kvetinova-morska-vila', 'Barbie mořská víla', 1], ['makita-hr4002', 'Makita HR4002', .86], ['nintendo-switch-2-n2h005-256-gb', 'Nintendo Switch 2', .84],
  ['fjallraven-kanken-mini-7-l', 'Kånken Mini', .9], ['apple-watch-ultra-3-49-mm', 'Apple Watch Ultra 3', .84], ['lego-speed-champions-77251-zavodni-auto-mclaren-f1', 'LEGO McLaren F1', .86], ['stihl-ms-231', 'Stihl MS 231', .9],
  ['xiaomi-electric-scooter-6-max', 'Xiaomi Scooter 6 Max', 1], ['bose-quietcomfort-ultra-gen-2-890101-0100', 'Bose QC Ultra', .84], ['braun-series-7-72-c7200cc', 'Braun Series 7', .9], ['stanley-1913-quencher-h2-o-flowstate-tumbler-1-18-l', 'Stanley Quencher', .94],
  ['samsonite-daydream-detsky-kufr-45-cm', 'Samsonite Frozen', .94], ['gopro-hero-2024', 'GoPro HERO', .76], ['garmin-venu-3', 'Garmin Venu 3', .84], ['philips-oneblade-pro-360-qp6542-15', 'OneBlade Pro', .9],
].map(([slug, nazev, velikost, varianta]) => ({ slug, nazev, velikost, varianta }));
