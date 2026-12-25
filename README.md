# HlídačCen

Webová a mobilní aplikace (PWA), která sleduje ceny zboží a služeb a ozve se, až cena **skutečně** klesne.

## Spuštění

Na domácím počítači stačí dvakrát kliknout na `Spustit-Windows.bat` nebo `Spustit-Mac.command`, postup je v [SPUSTENI.md](SPUSTENI.md). `Zverejnit-Windows.bat` a `Zverejnit-Mac.command` ji navíc zpřístupní z internetu přes Cloudflare Tunnel (`scripts/tunel.js`). Potřebujete Node.js 22.13 nebo novější.

Pro vývoj:

```bash
npm install
```

```bash
npm start
```

Aplikace běží na http://localhost:3000. Data jsou v `data/` (SQLite a klíče pro upozornění), tuto složku zálohujte.

**Nasazení na internet:** nejjednodušší a zdarma je Cloudflare, postup je v [CLOUDFLARE.md](CLOUDFLARE.md). Railway a vlastní server popisuje [SPUSTENI.md](SPUSTENI.md).

Pro mobil musí web běžet na **HTTPS**, jinak prohlížeč nedovolí instalaci ani upozornění. Na Androidu zvolte v Chromu „Nainstalovat aplikaci“, na iPhonu v Safari „Sdílet“ a „Přidat na plochu“.

## Nastavení (proměnné prostředí)

| Proměnná | Význam |
|---|---|
| `VEREJNA_URL` | Veřejná adresa, např. `https://hlidac.example.cz`. S HTTPS zapne i zabezpečené cookies. Na Railway se doplní sama. |
| `BREVO_KLIC`, `MAIL_OD` | Zapne e-maily přes službu Brevo: upozornění i přihlášení kódem. Funguje i tam, kde je SMTP zakázané. `MAIL_OD` je odesílatel, např. `HlídačCen <hlidac@example.cz>`. |
| `SMTP_URL`, `MAIL_OD` | Totéž přes vlastní poštovní server, např. `smtps://uzivatel:heslo@smtp.example.cz`. |
| `INTERVAL_HODIN` | Jak často kontrolovat hlídané ceny. Výchozí jsou 2 hodiny pro zboží ze srovnání a 6 hodin pro odkazy z jiných obchodů. |
| `REGISTRACE=vypnuta` | Zakáže nové účty. |
| `REGISTRACE=volna` | Pustí registraci bez ověření e-mailu. Jen na předvádění. |
| `POSTA_EMAIL`, `POSTA_HESLO` | Schránka Gmail nebo Seznam a její heslo aplikace. Platí na Cloudflare, doma se vyplňují v `nastaveni.txt`. |
| `PROVOZOVATEL`, `KONTAKT` | Kdo aplikaci provozuje a kam mu napsat. Ukáže se na stránce `/soukromi`, kontakt dostanou i push služby. |
| `TUNEL_TOKEN` | Jen pro zveřejnění z domácího počítače: klíč ke Cloudflare Tunnel s vlastní adresou ve `VEREJNA_URL`. Bez něj je adresa dočasná. |
| `ZA_PROXY=1` | Nastavte jen za vlastní reverzní proxy, která doplňuje `X-Forwarded-For`. |
| `PORT`, `DATA_DIR`, `USER_AGENT` | Port, složka dat, označení robota. |

## Přihlášení

Účet je e-mail a heslo. V databázi je jen otisk hesla (scrypt s náhodnou solí), přihlášení drží cookie, na kterou skripty stránky nedosáhnou.

Jakmile server umí posílat e-maily, zapne se druhý krok: po hesle přijde šestimístný kód. Platí 10 minut a snese pět pokusů, za hodinu jich na jednu adresu odejde nejvýš šest. Při registraci vznikne účet až po zadání kódu, takže nejde založit na cizí e-mail. Na označeném zařízení se aplikace 30 dní na kód neptá.

Zapomenuté heslo se obnovuje také kódem z e-mailu. Po změně hesla se účet odhlásí na všech ostatních zařízeních. Odpověď je stejná, ať účet s danou adresou existuje, nebo ne.

Bez nastavené pošty stačí heslo a obnova hesla nefunguje. Kdyby e-maily přestaly chodit, odeberte `BREVO_KLIC` (nebo `SMTP_URL`) a přihlásíte se zase jen heslem.

## Jak se pozná skutečná sleva

Pravidla jsou v `public/cena.js` a sdílí je server i prohlížeč.

- Základem je **nejnižší cena za 30 dní před začátkem zlevňování**, stejný princip jako u evropské směrnice Omnibus.
- Zdražit a vrátit se na původní cenu není sleva.
- Postupné zlevňování se počítá jako jedna sleva a upozornění se neopakuje, dokud cena neklesne znovu o nastavené procento.
- Pokud obchod uvádí původní cenu, aplikace porovná jeho slevu se skutečností.
- Pád o víc než polovinu se nejdřív ověří druhým čtením, protože to bývá chyba stránky.
- Cílová cena upozorní vždy, i když jde jen o návrat po zdražení. Text to řekne.

## Odkud jsou ceny

1. Strukturovaná data stránky: JSON-LD, meta značky, mikrodata.
2. Když chybí, uživatel napíše cenu, kterou na stránce vidí, a aplikace si zapamatuje její místo.
3. Ruční zápis pro obchody, které automatické čtení blokují.

Když obchod uvádí 30denní minimum nebo cena platí jen se slevovým kódem, aplikace to ukáže. V prosinci 2026 bylo ověřeno na Datartu (funguje) a Alze (roboty blokuje, je nutný ruční zápis).

Aplikace dodržuje `robots.txt`, na jednu doménu posílá nejvýš jeden dotaz za 4 sekundy a ochrany proti robotům neobchází. Weby, které cenu vykreslují až JavaScriptem, zatím přečíst neumí. Před komerčním provozem ověřte podmínky jednotlivých obchodů a pravidla GDPR.

## Vyhledávání zboží

Názvy výrobků (přes 3 miliony) si server jednou týdně stáhne z veřejné mapy webu Zboží.cz do `data/katalog.db`. Zabere asi 250 MB, při obnově dočasně dvojnásobek, a první příprava trvá několik minut. Hledá se jen v tomto katalogu. Při psaní pole samo napovídá výrobky i kategorie, prázdné pole nabídne poslední hledání. Po rozkliknutí výrobku se z veřejného rozhraní Zboží.cz (`/api/`, `robots.txt` ho povoluje) načtou nabídky všech obchodů včetně Alzy, Datartu nebo PLANEA, jejich hodnocení, loga, fotky, popis a parametry. Vývoj ceny a podobné zboží se dočítají zvlášť, aby se nabídky ukázaly hned. Ceny se drží 3 hodiny, starší (do 24 hodin) se zobrazí okamžitě a na pozadí se vymění za čerstvé. Když si Zboží.cz řekne o pomalejší tempo, aplikace zpomalí. Nabídky hluboko pod ostatními se vynechávají, bývá to příslušenství zařazené k výrobku omylem.

Fotky se načítají z obrázkového serveru Zboží.cz (`sdn.cz`), u výrobku je jich obvykle 4 až 8. Každá barva má vlastní sadu: po přepnutí barvy se vymění celá galerie a barvu má i tlačítko s náhledem. Fotky se stahují v rozlišení až 1200 px a než dorazí, je vidět jejich malý náhled. Služby fotku nemají, místo ní mají dlaždici s názvem. Práva k fotkám mají jejich vlastníci.

Velikost fotky volí stránka podle místa: na kartě 200 nebo 350 bodů, v náhledech 152, velká fotka 600 nebo 1200. Hned se stahuje jen první velká fotka, druhá po ní a ostatní, až když k nim člověk dojde.

Varianty (paměť, připojení, barva, velikost) rozpoznává `public/varianty.js` z názvů na Zboží.cz a nabízí je jako tlačítka s cenou. Změna paměti drží zvolenou barvu, adresa stránky si variantu pamatuje a hlídat jde přímo zvolenou variantu. Hledání rozumí i dotazu s pamětí, třeba „iphone 17 512gb“. Zboží.cz počítá do ceny variant i použité kusy, proto se cena „od“ zpřesní, jakmile variantu někdo otevře.

Tlačítko do obchodu (`server/obchody.js`) má vést přímo na stránku výrobku. Zboží.cz adresu výrobku v obchodě nedává, proto ji server hledá ve veřejné mapě webu obchodu (velké mapy čte po částech), potom ve vlastním hledání obchodu, a ověřuje ji podle názvu a ceny. Když ji nenajde, „Otevřít v obchodě“ pošle člověka přes DuckDuckGo rovnou na první nalezenou stránku zboží v daném obchodě. Jen na tržišti Allegro, kde jednotlivé nabídky rychle mizí, se otevře jeho vlastní hledání s vyplněným názvem. Kde neznáme ani adresu obchodu, vede tlačítko na nabídky na Zboží.cz. Některé obchody roboty nepouštějí (například Alza, PLANEO, TS Bohemia, Eldum), u nich přesnou stránku předem zjistit nejde.

Úvodní stránka má regál s 32 vybranými výrobky (`REGAL`), řadu skutečně zlevněného zboží se šipkami, oblíbené zboží a oddělení (`public/oddeleni.js`), která se skládají z kategorií Zboží.cz. Všechny kategorie jsou na jedné stránce (`#kategorie`), kde se v nich dá i hledat. Regál, zlevněné i oblíbené zboží se po 8 sekundách samo střídá, tlačítkem jde střídání zastavit. Aby nebyla po prvním spuštění prázdná, nový server začíná se základem asi 778 tisíc výrobků v 3 112 kategoriích (`server/zaklad.json.br`: názvy, kategorie, značky, hodnocení, adresy fotek a orientační ceny). Zařazení do databáze trvá po prvním spuštění několik vteřin, web při něm odpovídá. Orientační cena se ukazuje s „asi“, a to jen když je základ mladší než třicet dní; jakmile je karta na obrazovce, cena se ověří. Pod odděleními má každé z nich řadu zboží, která se načte při rolování. Výřezy fotek jsou v `public/regal` a `public/oddeleni` a práva k nim mají jejich vlastníci.

Výsledky hledání i oddělení mají stejné filtry (`public/filtr.js`, sdílí ho server i ukázka): cena, skutečné zlevnění, nejnižší cena za rok, kategorie, značka, hodnocení a počet obchodů. U každé volby je počet výrobků, které po jejím zapnutí zbudou. Filtry i řazení jsou v adrese stránky, takže přežijí návrat zpět, obnovení i uložení do záložek. Cenu jde napsat rovnou do hledání, třeba „notebook do 15 000“ nebo „vysavač ve slevě“. Výchozí pořadí „Doporučené“ střídá kategorie, aby první stránku nezabralo jen levné příslušenství.

Seznam zboží se obnovuje sám. Zboží.cz k výrobku vrací i seznam nejžádanějších kusů jeho kategorie, takže jeden dotaz (`obnovKategorii`) načte ceny až 300 výrobků najednou a přidá ty, které ještě neznáme. Na pozadí projde až 900 kusů kategorie. Server tak projde všechny kategorie jednou za dva dny, a tu, na kterou se právě někdo dívá, nejpozději po 12 hodinách. Seznam počítá i použité kusy, proto cenu karty na obrazovce ještě ověří přímo u výrobku. Při aktualizaci aplikace dostane nové zboží i starší databáze. Kategorie, které základ nezná, se server učí postupně, čte jeden výrobek za minutu. Obecné dotazy typu „pračka“ jsou proto čím dál lepší, značka a model fungují hned.

Robots.txt tyto adresy povoluje, výsledky hledání a prokliky do obchodů ne, proto je aplikace nepoužívá a odkazuje na stránku výrobku. **Než službu otevřete veřejnosti, domluvte se se Zboží.cz (Seznam) na podmínkách užití dat.** Vyhledávání vypnete přes `KATALOG=0`.

Hledání jde nejdřív po známém zboží v paměti. Velký katalog se 4 miliony názvů se prohledává, jen když známého a prodávaného zboží není aspoň 60 kusů, a čte ho vlastní vlákno (`server/ctenar.js`), takže pomalý disk nezastaví zbytek aplikace. Když je co ukázat ze známého, čeká se na něj nejvýš 150 ms a zbytek se do stránky doplní sám. Zkratky („gta“, „cod“) a synonyma („telka“, „lednička“) jsou v `public/varianty.js`. Co teď nikdo neprodává, se z výsledků schová.

### Přepínání variant

Po kliknutí na barvu nebo paměť se hned změní název, fotka a cena „od“, které už stránka zná. Nabídky obchodů dorazí vzápětí. Variantu, na kterou člověk najede myší, si stránka načte předem, pár dalších potichu na konci fronty. Načtené si pamatuje 5 minut. Když se varianta nenačte, vrátí se ta předchozí.

### Aktualizace stránky

Server připisuje k adresám skriptů a stylů značku verze (`app.js?v=24-…`), takže si je prohlížeč může nechat natrvalo a po aktualizaci přesto dostane nové. Číslo verze je dole v Nastavení.

### Graf vývoje ceny

Graf má vlastní dotaz (`POST /api/historie`) s předností před cenami karet. U zboží bez variant nečeká ani na nabídky a obvykle je na stránce dřív než ony; u zboží s variantami se nejdřív ověří, že patří té, která se otevřela. Záznamy se ukládají do tabulky `trendy`, takže podruhé je graf hned a nové dny se doplní na pozadí. Pro zboží z úvodní stránky se historie připravuje dopředu, nejvýš jednou za tři dny.

### Recenze

Hodnocení u výrobku jde rozkliknout. Server (`server/recenze.js`) přečte ze Zboží.cz jedním dotazem až tisíc nejnovějších napsaných recenzí, šest hodin si je pamatuje a vybírá z nich sám: podle hvězdiček, kladů, záporů, fotek a varianty, s řazením. Jména autorů se nečtou ani nezobrazují.

## Jak jsou ceny čerstvé

Ceny zboží, které je na obrazovce, si aplikace zjistí sama a po dvou hodinách je znovu ověří: nejdřív jedním dotazem pro celou kategorii, potom přesně u výrobku. Když se cena mezitím změnila, karta ukáže, o kolik. Na stránce výrobku je vidět, kdy jsme cenu ověřili; dokud je stránka otevřená, nezestárne o víc než čtvrt hodiny, a tlačítko „Ověřit znovu“ ji načte hned. Zboží na úvodní stránce a výrobky otevřené v posledním týdnu obnovuje server na pozadí, nejvýš jeden za 15 sekund. Hlídané zboží kontroluje každé dvě hodiny a také při otevření aplikace.

Naposledy přečtené nabídky jsou zabalené v databázi (tabulka `nabidky`, nejvýš 4 000 výrobků), takže se i po restartu ukážou hned a na pozadí se vymění za dnešní. Ve frontě na Zboží.cz (nejvýš 4 dotazy za sekundu, na práci, na kterou člověk přímo nečeká, nejvýš 2) má otevřený výrobek přednost před kartami a karty před prací na pozadí. Když Zboží.cz výrobek přejmenuje nebo variantu zruší, server dojde k tomu dnešnímu; hlídka ale cenu jiné varianty nikdy nepřevezme.

Když Zboží.cz odpoví 429, 403 nebo 503, server mu dá pokoj: karty a práce na pozadí počkají minutu, při dalším odmítnutí dvě, nejvýš čtvrt hodiny. Mezitím zůstanou vidět poslední známé ceny.

## Kdy bylo zboží nejlevnější a nejdražší

Každý výrobek má graf nejnižší ceny za poslední rok s vyznačením, kdy byl nejlevnější, kdy nejdražší a jak si stojí dnes. Zdrojem je Zboží.cz: starší údaje jsou po měsících, poslední tři měsíce po dnech. Dny, kdy cenu zjevně kazilo příslušenství nebo použitý kus, se vynechávají. Štítky „−18 %“ a „nejlevněji za rok“ a sekce „Tohle opravdu zlevnilo“ vycházejí ze stejné historie.

## Jazyk a vzhled

V Nastavení jde přepnout češtinu a angličtinu a zvolit světlý nebo tmavý vzhled, případně ho nechat podle zařízení. Animace se řídí zařízením: kdo je má ve Windows nebo v telefonu vypnuté, tomu se nabídne jejich zapnutí jen pro HlídačCen, a změnit to jde i v Nastavení. Volby si pamatuje prohlížeč (`public/vzhled.js` je nastaví dřív, než se stránka vykreslí), jazyk i účet, takže v něm chodí i upozornění.

Texty se v kódu píšou česky přes `t('…')` nebo t`… ${x} …` a anglické znění je v `public/en.js`. Test `test/jazyk.test.js` hlídá, že žádná věta nechybí. Názvy, popisy a parametry zboží zůstávají česky, tak jak je uvádějí obchody. Anglické hledání („washing machine“) se převádí na české názvy.

## Vývoj

`npm test` spustí testy, `npm run ukazka` sestaví do `dist/` statickou ukázku bez serveru. Data ukázky (`public/vitrina.json`, `sklad.json`, `seznam-*.json`, `obchody.json`, `karty-*.json`, `barvy-*.json`, `zbozi-*.json`, `fotky-*.json`, `loga-*.json`) mají stovky megabajtů a ve zdrojovém kódu nejsou. Aplikace se serverem je nepotřebuje.
