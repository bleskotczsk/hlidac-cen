# Předání projektu HlídačCen

Stav k 26. 12. 2026, verze 28. Dokument je pro toho, kdo na aplikaci bude dál pracovat. Jak aplikace funguje, popisuje [README.md](README.md), jak ji spustit, [SPUSTENI.md](SPUSTENI.md). Tady je hlavně to, co z nich nevyčtete.

## Ve zkratce

HlídačCen porovnává ceny zboží v českých obchodech, sleduje jejich vývoj a upozorní, až cena skutečně klesne. Je to webová aplikace, kterou jde nainstalovat i do telefonu (PWA).

- **Kde běží:** od 26. 12. 2026 **přímo na Cloudflare**, na adrese https://hlidacen.com (projekt `hlidacen`). Každý push do větve `main` se nasadí sám, viz [CLOUDFLARE.md](CLOUDFLARE.md). Dřív běžela doma na počítači majitele s Windows přes Cloudflare Tunnel, a pořád tak spustit jde.
- **Majitel není programátor.** Novou verzi dostává jako ZIP a spouští ji dvojklikem. Pokyny mu pište česky, krátce a po krocích.
- **Kód:** větev `main` tohoto repozitáře, pracuje se přímo v ní.

## Co je hotové a co čeká

| Co | Stav |
|---|---|
| Hledání, filtry, oddělení, varianty, graf ceny za rok, hlídání a upozornění | Hotové |
| Účty: heslo a kód z e-mailu, obnova hesla | Hotové. Gmail a Seznam majitel vyzkoušel, Brevo je ověřené jen v testech |
| Zveřejnění přes Cloudflare Tunnel | Majitel potvrdil, že funguje |
| Verze 21 až 24: oprava načítání cen (MacBook Pro), recenze, rychlejší fotky a graf, nová verze se na webu ukáže hned | Poslané. Majitel po verzi 23 poslal snímek, na kterém odkaz „Přečíst recenze“ chybí: prohlížeč mu ukazoval starou stránku. Verze 24 to řeší, **potvrzené to zatím nemá** |
| Verze 25: stránka Všechny kategorie, hledání kategorií ve filtru | Poslaná jako ZIP, majitel ji výslovně nepotvrdil |
| Verze 26: graf ceny se ukáže dřív než nabídky, katalog má 777 507 výrobků v 3 112 kategoriích | Poslaná jako ZIP, **majitel ji zatím nepotvrdil**. Vyzkoušená z rozbaleného ZIPu i přechodem z dat verzí 24 a 25, ale ne na Windows |
| Verze 27: zrychlení celé aplikace, viz „Jak je to rychlé“ | Poslaná jako ZIP, **majitel ji zatím nepotvrdil**. Výměna verzí 24 a 26 za 27 je vyzkoušená, ale ne na Windows |
| Verze 28: běh na Cloudflare, ceny karet najednou, víc zboží, opravy | Běží na https://hlidacen.com, ceny ze Zboží.cz se tam načítají a e-maily s kódy přes Gmail odcházejí (ověřeno 26. 12. 2026) |
| Server na iPadu | Majitel se ptal. Nejde to spolehlivě: iPadOS programy na pozadí uspí. Prohlížet aplikaci na iPadu jde přes její adresu |
| Tempo dotazů na Zboží.cz | **K rozhodnutí**, viz „Rizika“ |
| Dohoda se Zboží.cz (Seznam) o užití dat a fotek | **Chybí**, je potřeba před otevřením veřejnosti |
| `PROVOZOVATEL` a `KONTAKT` na stránce `/soukromi` | Vyplňuje majitel, není ověřeno |

**První krok:** zeptejte se majitele, jaké číslo verze vidí v černém okně a jaké na webu dole v Nastavení. Obě mají být 28. Pak ať zkusí „Přečíst recenze“ pod názvem výrobku (třeba JBL Flip 7) a cenu MacBooku Pro.

- Černé okno píše méně než 28: spustil starou složku.
- Černé okno píše 28, web méně nebo nic: prohlížeč drží starou stránku, viz „Na co si dát pozor“.

## Spuštění pro vývoj

Potřebujete Node.js 22.13 nebo novější.

```bash
npm install
```

```bash
npm start
```

```bash
npm test
```

Testů je 130, trvají asi 40 sekund a internet nepotřebují. Automaticky se nikde nespouštějí, pusťte je před každým vydáním.

Domácí spuštění včetně načtení nastavení vyzkoušíte přes `node scripts/doma.js`, veřejné přes `node scripts/doma.js verejne`. Aby zkouška nesáhla na skutečná data, nastavte `HLIDAC_SLOZKA` na jinou složku, `PORT` na volný port a `OTEVRIT=0`, ať se neotvírá prohlížeč.

## Kde co je

| Soubor | K čemu je |
|---|---|
| `server/index.js` | HTTP server, API, přihlášení, limity pokusů, hlavičky |
| `server/katalog.js` | Zboží.cz: hledání, výrobek, ceny karet, oddělení, obnova kategorií, plnění ze `zaklad.json.br` |
| `server/db.js` | Databáze `hlidac.db` a její úpravy při nové verzi |
| `server/zbozi.js` | Sklad zboží: základní katalog a nad ním přečtené ceny a nové výrobky, hledání podle slov |
| `server/balik.js` | Úsporný tvar katalogu, „balík“: jak se staví a čte |
| `server/stavba.js` | Samostatné vlákno, které po aktualizaci doma balík postaví |
| `server/oddily.js` | Skládá, filtruje a řadí oddělení a úvodní výběr |
| `server/ctenar.js` | Samostatné vlákno, které čte velký katalog názvů |
| `server/stahni.js` | Veškeré stahování: fronta, rozestupy, `robots.txt`, zákaz adres vnitřní sítě |
| `server/kontrola.js` | Plánovač hlídaných cen, každou minutu projde, co je na řadě |
| `server/recenze.js` | Recenze zákazníků ze Zboží.cz a výběr z nich |
| `server/obchody.js` | Hledá přímou stránku výrobku v obchodě |
| `server/extract.js` | Čte cenu z libovolné stránky obchodu |
| `server/oznam.js` | E-maily, push, veřejná adresa aplikace |
| `server/soukromi.js` | Stránka o osobních údajích |
| `server/zaklad.json.br` | Výchozích 871 077 výrobků (zabalené), aby aplikace nezačínala prázdná |
| `public/app.js` | Celé rozhraní, bez frameworku |
| `public/oddeleni.js` | Oddělení a zařazení kategorií podle názvu, zboží na regálu |
| `public/filtr.js` | Filtry a řazení. Sdílí je server i prohlížeč |
| `public/cena.js` | Pravidla, kdy je sleva skutečná. Sdílí je server i prohlížeč |
| `public/obrazky.js` | Velikosti fotek a jejich načítání dopředu |
| `public/en.js` | Anglické překlady |
| `public/sw.js` | Uložená kopie stránky a skriptů, provoz bez připojení, upozornění a číslo verze |
| `scripts/doma.js` | Domácí spuštění dvojklikem |
| `scripts/tunel.js` | Stažení a hlídání programu `cloudflared` |

Data jsou ve dvou databázích SQLite. `hlidac.db` obsahuje účty, hlídané zboží a historii cen, **je nenahraditelná**. `katalog.db` obsahuje názvy zboží a aplikace si ji umí stáhnout znovu.

## Cloudflare

Stejný server jako doma, jen zabalený jinak. Rozdíly v kódu jsou podmíněné konstantou `CLOUD` (`server/db.js`), zapíná ji proměnná `CLOUDFLARE=1` ve `wrangler.jsonc`.

| Soubor | K čemu je |
|---|---|
| `cloudflare/worker.js` | Vstup. Soubory webu vydává Cloudflare sám, `/api/*` a `/soukromi` jdou do jediného Durable Objectu, ve kterém běží celý server i databáze |
| `cloudflare/sqlite.js` | Náhrada `node:sqlite` nad databází Durable Objectu |
| `cloudflare/posta.js` | Odesílání e-mailů přes port 465 (nodemailer tam nefunguje) |
| `scripts/cloudflare.js` | Připraví `cloudflare/web/` a zboží v kompaktních souborech. Spouští ho sám `wrangler deploy` |

- **Zboží není v databázi po řádcích.** Bezplatný tarif smí zapsat 100 000 řádků denně, proto leží v tabulce `balik` ve stovkách velkých dílků. Změněné ceny jsou v `zmeny`, nové výrobky v `nove`. Nový katalog se vymění sám při prvním spuštění nové verze.
- **Limity tarifu zdarma:** 100 000 dotazů, 5 milionů přečtených a 100 000 zapsaných řádků denně, 128 MB paměti, 30 sekund výpočtu na dotaz, 50 dotazů ven na jedno volání. Nulují se o půlnoci UTC. Kolik toho aplikace drží v paměti, určuje `V_PAMETI` v `server/katalog.js` a `PAMET` v `server/zbozi.js`.
- **Práce na pozadí** neběží pořád. Objekt si nastavuje budík, probudí se, udělá pár dotazů a usne (`pozadi` v `server/index.js`).
- **Nasazení:** dělá ho Cloudflare z GitHubu. `wrangler deploy` přes proxy, která sama doplňuje klíč do hlavičky, nejde: soubory webu se nahrávají s jednorázovým klíčem ve stejné hlavičce a proxy ho přepíše (chyba 401).
- **První spuštění** s prázdnou databází: první hledání čeká asi 10 sekund, než se uloží celý katalog.
- **Zkouška:** `npx wrangler dev`. Test `test/cloud.test.js` pouští testy serveru v podobě pro Cloudflare i bez něj.
- **Zboží.cz na dotazy z Cloudflare odpovídá** (ověřeno 26. 12. 2026). Kdyby přestalo, zůstanou ceny „asi“. Limity ani odmítnutí neobcházejte, řešením je dohoda se Seznamem.
- **Liší se od domácí verze:** odkaz „přímo na výrobek“ nehledá v mapách webů obchodů. Účty a hlídané zboží z domácího počítače se nepřenášejí.
- `REGISTRACE=volna` pustí registraci bez ověření e-mailu. Je jen na předvádění.

## Počítač majitele

- Data a nastavení jsou v `%LOCALAPPDATA%\HlidacCen`, mimo složku aplikace. Nová verze je proto nepřepíše. **Automaticky se nezálohují.**
- `nastaveni.txt` obsahuje heslo aplikace ke schránce a klíč tunelu. Nechtějte ho poslat a nedávejte ho do repozitáře ani do chatu.
- `Spustit-Windows.bat` pustí aplikaci jen doma, `Zverejnit-Windows.bat` i na internet, `Nastaveni-Windows.bat` otevře nastavení.
- Web běží, jen když je počítač zapnutý. Po restartu Windows se aplikace sama nespustí.

## Jak vydat novou verzi

1. V `public/sw.js` zvyšte číslo `hc-28` na další. Je to zároveň číslo verze: ukazuje se v černém okně i v Nastavení a nová verze podle něj pozná a vypne starší spuštěnou.
2. Pusťte `npm test`.
3. Změny uložte a nahrajte do `main`.
4. Vytvořte ZIP z uloženého stavu:

   ```bash
   git archive --format=zip -o hlidac-cen.zip HEAD
   ```

5. ZIP rozbalte jinam, spusťte ho a teprve pak pošlete majiteli. Po změně katalogu vyzkoušejte i přechod na kopii dat z předchozí verze: účty a historie cen musí zůstat.

## Na co si dát pozor

- **Nezkoušejte zátěž na živém Zboží.cz.** Při zkoušení začalo dotazy odmítat. Aplikace posílá nejvýš 4 dotazy za sekundu (na pozadí 2) a po odmítnutí čeká 1 až 15 minut. Tyto limity neobcházejte. Pro zkoušky použijte místní server a proměnnou `ZBOZI_URL`.
- **`POVOLIT_VNITRNI=1` vypíná ochranu sítě.** Pro místní zkušební server je nutné, ale schová chyby v ochraně. Tak prošla chyba verze 20, která doma zablokovala načítání všech nových cen. Změny v `server/stahni.js` proto zkoušejte i bez něj. Příslušný test je „domácí síť jako ve Windows“ v `test/verejne.test.js`.
- **Obrázkový server Zboží.cz umí jen některé velikosti:** 152, 200, 350, 600 a 1200 bodů. Na jiné (třeba 500 nebo 800) vrátí chybu. Velikost mění `vel()` v `public/obrazky.js`.
- **Cloudflare může prohlížeči nařídit, ať si skripty a styly nechá hodiny** (volba Browser Cache TTL, výchozí jsou 4 hodiny), i když server posílá `no-cache`. Napodobenina takového nastavení ukázala přesně to, co hlásil majitel. Co má na své doméně skutečně nastavené, ověřeno není.
  - `soubor()` v `server/index.js` proto připisuje k adresám skriptů a stylů značku verze (`app.js?v=25-…`). Nové skripty volejte zápisem `'./nazev.js'`, jinak ji nedostanou.
  - API posílá značku v hlavičce `x-web`. Otevřená stránka podle ní pozná novou verzi a při nejbližším přechodu se načte znovu.
- **Zboží.cz odpovídá i kódem 204** (prázdná odpověď), třeba na recenze výrobku, u kterého jsou jen hvězdičky. `stahni.js` pak vyhodí chybu s `prazdne: true` a volající ji musí ošetřit.
- **Katalog je velký, nečtěte ho najednou.** V databázi leží jako stovky dílků (tabulka `balik`), v paměti je jen pár čísel na výrobek: cena, obchody, hodnocení, kategorie, značka. Hledání, filtry a řazení čtou jen tato čísla a názvy a fotky se berou, až když jsou vidět. Výrobek se pozná podle „místa“, tedy pořadí v balíku. S novým katalogem se místa změní, trvale proto ukládejte adresu výrobku, nikdy místo.
- **Graf nečeká na nabídky** (`vyvojCeny` v `server/katalog.js`). Vývoj ceny se stahuje podle čísla výrobku (poslední číslo výrobku v katalogu). Kladné číslo je jisté a graf se pošle hned. **Záporné znamená, že výrobek má varianty nebo to nevíme:** seznam totiž uvádí číslo jedné z variant, a to nemusí být ta, která se otevře. Graf se pak pošle, až se číslo ověří podle nabídek. Kdyby se znaménko ignorovalo, ukázal by se u zboží graf jiné velikosti nebo barvy.
- **Fronta dotazů** (`server/stahni.js`) drží pro Zboží.cz nejvýš 4 odeslané dotazy v libovolné sekundě. Karty a práce na pozadí smí zabrat nejvýš dva naráz, aby výrobek a graf, na které někdo čeká, nestály za nimi.
- **`net.BlockList` míchá IPv4 a IPv6.** Rozsah `::1/64` zachytí i všechny adresy IPv4, to byla příčina téže chyby. Každý druh adres musí mít vlastní seznam.
- **Hlavičce `CF-Connecting-IP` se věří jen u spojení z tohoto počítače** a jen ve veřejném režimu. Jinak by šlo obejít limity pokusů.
- **Každý text v rozhraní a každá hláška `new Chyba('…')` potřebuje překlad** v `public/en.js`, jinak neprojde test.
- **Soubory `.bat`** musí zůstat v ASCII a s konci řádků CRLF.
- **Když se změní, co se ukládá o lidech,** upravte i text v `server/soukromi.js`.
- **Obchody, které roboty odmítají** (třeba Alza), se neobcházejí. Cena se u nich zapisuje ručně.

## Jak je to rychlé

Naměřeno proti verzi 26 na napodobenině domácího připojení přes tunel. Doby jsou v milisekundách.

| Co | Verze 26 | Verze 27 |
|---|---|---|
| Úvodní stránka poprvé (počítač / slabší mobil) | 457 / 979 | 316 / 636 |
| Úvodní stránka znovu | 345 / 867 | 178 / 732 |
| Od kliknutí na oddělení po zboží | 257–1 527 / 487–848 | 51–147 / 102–242 |
| Stažená data při první návštěvě | 1 011 kB | 416 kB |
| Spuštění na počítači | 2 300 | 300–800 |

Čím to je a co při úpravách nerozbít:

- **První oddělení se skládají dopředu** hned po spuštění (`pripravOddeleni`) a hotové výběry zůstávají deset minut v paměti (`server/oddily.js`).
- **Stránka začíná z uložené kopie.** `sw.js` vrátí `/` hned z paměti prohlížeče a `app.js` vykreslí minulou úvodní stránku z `localStorage` (`hc-domu`). Čerstvá data se jen dopíšou. Kopie se maže při odhlášení a zrušení účtu, a kdyby se do ní přidávaly další údaje, patří o tom zmínka do `server/soukromi.js`.
- **Novou verzi pozná stránka z hlavičky `x-web`**, smaže uloženou kopii (`obnovStranku`) a jednou se načte znovu. Vyzkoušejte to při každé změně `sw.js`, chyba by lidi nechala na staré verzi.
- **Oddělení a hledání se načítají dopředu** už při najetí, dotyku nebo krátké pauze v psaní (`vypisDopredu`). Takový dotaz má `predem: true` a server kvůli němu nestahuje ceny ze Zboží.cz.
- **Obrázky v `public/regal` a `public/oddeleni` jsou dvakrát:** AVIF pro dnešní prohlížeče, WebP pro starší. Když přidáte nový, udělejte obě podoby, hlídá to test. Stačí dvojnásobek velikosti, ve které se ukazují, tedy 380 × 520 a 440 × 360 bodů.

## Rizika

1. **Zboží.cz.** Aplikace stojí na jejich veřejném rozhraní, ke kterému nemá smlouvu. Mohou ho změnit nebo zavřít. Do dohody je rozumné nechat `REGISTRACE=vypnuta`.
   - **Limit aplikace je vyšší než tempo, které už odmítli.** Aplikace smí krátce poslat až 4 dotazy za sekundu (`rozestup()` v `server/stahni.js`), sběr zboží ale dostal odmítnutí (429) krátce po zrychlení na 3. Jestli rozhodlo tempo, nebo celkový počet dotazů, nevíme. S víc návštěvníky hrozí hláška „Zboží.cz si řeklo o chvilku klidu“. Zvažte snížení na 2 za sekundu; karty se pak budou plnit pomaleji.
2. **Registrace.** Se zapnutými e-maily si účet založí kdokoli, kdo zná adresu a potvrdí e-mail. Jestli ji majitel zavřel, není ověřeno.
3. **Jeden domácí počítač.** Porucha disku znamená ztrátu účtů i historie cen.
4. **E-maily přes Gmail nebo Seznam** mají denní limit. Registrací projde 100 za hodinu z jedné adresy, celkem 300 za hodinu a 400 za den (`omez('reg…')` v `server/index.js`). Pro víc lidí přejděte na Brevo (`BREVO_KLIC`).

## Co v repozitáři není

- **Data statické ukázky** (`public/sklad.json`, `karty-*.json` a další, asi 175 MB). Bez nich `npm run ukazka` skončí hláškou. Nasazená aplikace je nepotřebuje.
- **Jednorázové skripty,** kterými vznikl `server/zaklad.json.br` a data ukázky, a **místní napodobenina Zboží.cz** pro zkoušky. Byly jen v pracovním prostředí a s ním zaniknou.

[Verze na claude.ai](https://claude.ai/artifact/G37tSEqCVVwTmTt2pKEje6) (jen pro majitele) běží bez serveru, takže funguje i s vypnutým počítačem majitele. Zná celý katalog, 776 727 výrobků (varianty jsou sloučené):
- **19 740 výrobků** má fotky, nabídky obchodů a vývoj ceny, uložené k 24. 12. 2026. Stará se o ně `public/demo.js`.
- **Ostatní** mají název, orientační cenu, počet obchodů a hodnocení. Místo fotky je značka s kategorií a tlačítko vede na porovnání na Zboží.cz. Hledá v nich `public/velky.js` ve vlastním vlákně prohlížeče. Data (`velky.json` a `vse-*.json`, 16 MB) se stáhnou při prvním hledání, oddělení si bere jen svou část.
- **Po změně katalogu** pusťte `node scripts/velky-katalog.js`, pak `npm run ukazka` a nahrajte změněné soubory z `dist/`. Jedna verze smí mít nejvýš 512 souborů.
- Ceny se samy neobnovují a recenze v ní nejsou, obojí potřebuje server. Obrázky musí být WebP: verzi se soubory AVIF claude.ai neukáže nikomu mimo účet.

## Výchozí katalog `server/zaklad.json.br`

871 077 výrobků v 3 458 kategoriích, sebraných 24. až 26. 12. 2026. Při prvním spuštění nové verze se přidají do databáze; co už v ní je, si nechá své ceny. Ve zkušebním prostředí to trvalo 12 sekund a databáze má pak asi 60 MB. Server si při prvním spuštění vezme krátce až 650 MB paměti, potom asi 170 až 230 MB.

**Tvar souboru**
- Je to JSON zabalený metodou brotli (rozbalený má 109 MB, zabalený 30 MB). Rozbalíte ho v Node: `zlib.brotliDecompressSync(fs.readFileSync('server/zaklad.json.br'))`.
- Výrobek je `[adresa, název, kategorie, počet obchodů, fotka, odhad ceny, značka, číslo výrobku, hodnocení, počet hlasů]`. Adresa 0 znamená „název bez diakritiky a s pomlčkami“, tak ji má skoro všechno zboží. Kategorie je pořadí v seznamu `kategorie` od nuly, značka v seznamu `znacky` od jedné, nula je bez značky. Číslo výrobku je záporné, když má varianty nebo to nevíme (viz „Na co si dát pozor“).
- `oddeleni` je stejně dlouhé jako `kategorie` a říká, kam kategorie patří, když to z názvu nejde poznat. Nula znamená „podle názvu“. Opravit špatné zařazení jde tady, bez zásahu do kódu.
- `vzory` jsou čísla výrobků, přes které se obnovují ceny kategorie (`obnovKategorii`). Záporné číslo je výrobek, který už nikdo neprodává: přes něj přijde celá kategorie, až 900 kusů na tři dotazy. Kladná čísla jsou nejžádanější kusy, ty vrátí jen zboží v podobné ceně a slouží jako záloha.
- **Každý výrobek musí být na vlastním řádku a řádky seřazené podle adresy.** Server soubor čte po kouscích a zápis je díky tomu rychlý. Že se soubor změnil, pozná podle velikosti.
- Orientační ceny („asi“) se ukazují třicet dní od data v `cas` (`odhadPlati`). Potom karta čeká na skutečnou cenu.
- GitHub nepřijme soubor nad 100 MB, místa je tedy ještě dost.

**Co v něm je:** jen zboží s fotkou a cenou. 21 % prodává jediný obchod. Vynechané je erotické a intimní zboží, tabák, alkohol, léky, pyrotechnika, střelné zbraně a prostředky k sebeobraně. Lovecké nože, mačety a harpuny v něm jsou.

**Jak se sbíral**
1. Z mapy webu Zboží.cz (`sitemap`) se vzaly kategorie a u každé pár výrobků.
2. `/api/v3/product/{adresa}/` řekne číslo výrobku a jeho kategorii.
3. `/api/v1/product/{číslo}/similar?limit=300` vrátí nejžádanější zboží téže kategorie **v podobné ceně** (pásmo je v odpovědi, u běžného zboží zhruba o pětinu až třetinu níž a výš). Další stránky přes `offset` 300 a 600, víc než 900 kusů nedá.
4. **Nejlepší cesta je výrobek, který už nikdo neprodává.** Nemá cenu, takže `similar` nic neomezí a vrátí celou kategorii. V mapě webu je takových výrobků asi polovina.
5. **Mezery najde seznam jedné značky v kategorii:** `/api/v2/category-search?categoryPath=…&vyrobce=…&limit=100&page=1` (nejvýš 100 kusů na stránku a 600 na značku, napřed výrobky, pak nabídky obchodů).
6. Z kategorií nad 900 kusů se zbytek získá přes výrobky z různých cenových pásem a přes `/api/v1/product/{číslo}/similarBrand?limit=300`, které vrátí zboží téže značky v kategorii.

**Co ještě zbývá:** podle odhadu asi 50 tisíc výrobků. Jsou roztroušené po tisících málo známých značek, jeden dotaz už přinese v průměru jen jeden až dva nové. Největší mezery byly u méně známých značek pneumatik, nakladatelství a hudebních vydavatelství. Dalšího půl milionu výrobků už na Zboží.cz není: miliony dalších záznamů v kategoriích jsou **nespárované nabídky jednotlivých obchodů**. Do katalogu nepatří, protože se opakují, nemají stálou adresu, ceny k porovnání ani vývoj a jejich odkazy vedou na `/nabidka/`, kterou `robots.txt` zakazuje.

`robots.txt` rozhraní `/api/` povoluje, ale **adresy s `cena-od=` a `cena-do=` zakazuje**, proto se ceny nikdy nezadávají v dotazu. Tempo bylo jeden dotaz za 1,1 sekundy a prošlo bez odmítnutí. Dříve přišlo odmítnutí (429) krátce po zrychlení na 3 za sekundu. **Víc než jeden za sekundu už nezkoušejte a při prvním odmítnutí přestaňte.**

## Nabídnuté a neudělané

Majiteli to bylo nabídnuto, zatím si o to neřekl:

- automatické spuštění po přihlášení do Windows,
- přihlášení přes Google nebo Seznam,
- nepřetržitý provoz na serveru (Railway, postup je v SPUSTENI.md).

Dál by se hodilo pravidelné zálohování `hlidac.db` a automatické spouštění testů na GitHubu.
