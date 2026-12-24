# Předání projektu HlídačCen

Stav k 24. 12. 2026, verze 25. Dokument je pro toho, kdo na aplikaci bude dál pracovat. Jak aplikace funguje, popisuje [README.md](README.md), jak ji spustit, [SPUSTENI.md](SPUSTENI.md). Tady je hlavně to, co z nich nevyčtete.

## Ve zkratce

HlídačCen porovnává ceny zboží v českých obchodech, sleduje jejich vývoj a upozorní, až cena skutečně klesne. Je to webová aplikace, kterou jde nainstalovat i do telefonu (PWA).

- **Kde běží:** doma na počítači majitele s Windows. Na internet ji zpřístupňuje Cloudflare Tunnel na jeho vlastní doméně.
- **Majitel není programátor.** Novou verzi dostává jako ZIP a spouští ji dvojklikem. Pokyny mu pište česky, krátce a po krocích.
- **Kód:** větev `main` tohoto repozitáře, pracuje se přímo v ní.

## Co je hotové a co čeká

| Co | Stav |
|---|---|
| Hledání, filtry, oddělení, varianty, graf ceny za rok, hlídání a upozornění | Hotové |
| Účty: heslo a kód z e-mailu, obnova hesla | Hotové. Gmail a Seznam majitel vyzkoušel, Brevo je ověřené jen v testech |
| Zveřejnění přes Cloudflare Tunnel | Majitel potvrdil, že funguje |
| Verze 21: oprava načítání cen | Poslaná jako ZIP, **majitel ji zatím nepotvrdil** |
| Verze 22: rychlejší fotky a přepínání variant, recenze s výběrem, víc registrací za hodinu | Majitel hlásil, že recenze nefungují a graf se načítá dlouho |
| Verze 23: recenze u výrobků jen s hvězdičkami, rychlý graf | Majitel poslal snímek, na kterém odkaz „Přečíst recenze“ chybí. Zobrazovala se mu tedy stará stránka |
| Verze 24: po aktualizaci se nová stránka ukáže hned, číslo verze je v Nastavení | Poslaná jako ZIP, majitel ji zatím nepotvrdil |
| Verze 25: trojnásobek zboží (276 773 výrobků), stránka Všechny kategorie, hledání kategorií ve filtru | Poslaná jako ZIP, **majitel ji zatím nepotvrdil** |
| Dohoda se Zboží.cz (Seznam) o užití dat a fotek | **Chybí**, je potřeba před otevřením veřejnosti |
| `PROVOZOVATEL` a `KONTAKT` na stránce `/soukromi` | Vyplňuje majitel, není ověřeno |

**První krok:** zeptejte se majitele, jaké číslo verze vidí v černém okně a jaké na webu dole v Nastavení. Obě mají být 25. Pak ať zkusí „Přečíst recenze“ pod názvem výrobku (třeba JBL Flip 7) a cenu MacBooku Pro.

- Černé okno píše méně než 25: spustil starou složku.
- Černé okno píše 25, web méně nebo nic: prohlížeč drží starou stránku, viz „Na co si dát pozor“.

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

Testů je 84, trvají asi 15 sekund a internet nepotřebují. Automaticky se nikde nespouštějí, pusťte je před každým vydáním.

Domácí spuštění včetně načtení nastavení vyzkoušíte přes `node scripts/doma.js`, veřejné přes `node scripts/doma.js verejne`. Aby zkouška nesáhla na skutečná data, nastavte `HLIDAC_SLOZKA` na jinou složku, `PORT` na volný port a `OTEVRIT=0`, ať se neotvírá prohlížeč.

## Kde co je

| Soubor | K čemu je |
|---|---|
| `server/index.js` | HTTP server, API, přihlášení, limity pokusů, hlavičky |
| `server/katalog.js` | Zboží.cz: hledání, výrobek, ceny karet, obnova kategorií |
| `server/ctenar.js` | Samostatné vlákno, které čte velký katalog názvů |
| `server/stahni.js` | Veškeré stahování: fronta, rozestupy, `robots.txt`, zákaz adres vnitřní sítě |
| `server/kontrola.js` | Plánovač hlídaných cen, každou minutu projde, co je na řadě |
| `server/recenze.js` | Recenze zákazníků ze Zboží.cz a výběr z nich |
| `server/obchody.js` | Hledá přímou stránku výrobku v obchodě |
| `server/extract.js` | Čte cenu z libovolné stránky obchodu |
| `server/oznam.js` | E-maily, push, veřejná adresa aplikace |
| `server/soukromi.js` | Stránka o osobních údajích |
| `server/zaklad.json` | Výchozích 276 773 výrobků, aby aplikace nezačínala prázdná |
| `public/app.js` | Celé rozhraní, bez frameworku |
| `public/cena.js` | Pravidla, kdy je sleva skutečná. Sdílí je server i prohlížeč |
| `public/obrazky.js` | Velikosti fotek a jejich načítání dopředu |
| `public/en.js` | Anglické překlady |
| `public/sw.js` | Provoz bez připojení, upozornění a číslo verze |
| `scripts/doma.js` | Domácí spuštění dvojklikem |
| `scripts/tunel.js` | Stažení a hlídání programu `cloudflared` |

Data jsou ve dvou databázích SQLite. `hlidac.db` obsahuje účty, hlídané zboží a historii cen, **je nenahraditelná**. `katalog.db` obsahuje názvy zboží a aplikace si ji umí stáhnout znovu.

## Počítač majitele

- Data a nastavení jsou v `%LOCALAPPDATA%\HlidacCen`, mimo složku aplikace. Nová verze je proto nepřepíše. **Automaticky se nezálohují.**
- `nastaveni.txt` obsahuje heslo aplikace ke schránce a klíč tunelu. Nechtějte ho poslat a nedávejte ho do repozitáře ani do chatu.
- `Spustit-Windows.bat` pustí aplikaci jen doma, `Zverejnit-Windows.bat` i na internet, `Nastaveni-Windows.bat` otevře nastavení.
- Web běží, jen když je počítač zapnutý. Po restartu Windows se aplikace sama nespustí.

## Jak vydat novou verzi

1. V `public/sw.js` zvyšte číslo `hc-25` na další. Je to zároveň číslo verze: ukazuje se v černém okně i v Nastavení a nová verze podle něj pozná a vypne starší spuštěnou.
2. Pusťte `npm test`.
3. Změny uložte a nahrajte do `main`.
4. Vytvořte ZIP z uloženého stavu:

   ```bash
   git archive --format=zip -o hlidac-cen.zip HEAD
   ```

5. ZIP rozbalte jinam, spusťte ho a teprve pak pošlete majiteli.

## Na co si dát pozor

- **Nezkoušejte zátěž na živém Zboží.cz.** Při zkoušení začalo dotazy odmítat. Aplikace posílá nejvýš 4 dotazy za sekundu (na pozadí 2) a po odmítnutí čeká 1 až 15 minut. Tyto limity neobcházejte. Pro zkoušky použijte místní server a proměnnou `ZBOZI_URL`.
- **`POVOLIT_VNITRNI=1` vypíná ochranu sítě.** Pro místní zkušební server je nutné, ale schová chyby v ochraně. Tak prošla chyba verze 20, která doma zablokovala načítání všech nových cen. Změny v `server/stahni.js` proto zkoušejte i bez něj. Příslušný test je „domácí síť jako ve Windows“ v `test/verejne.test.js`.
- **Obrázkový server Zboží.cz umí jen některé velikosti:** 152, 200, 350, 600 a 1200 bodů. Na jiné (třeba 500 nebo 800) vrátí chybu. Velikost mění `vel()` v `public/obrazky.js`.
- **Cloudflare může prohlížeči nařídit, ať si skripty a styly nechá hodiny** (volba Browser Cache TTL, výchozí jsou 4 hodiny), i když server posílá `no-cache`. Napodobenina takového nastavení ukázala přesně to, co hlásil majitel. Co má na své doméně skutečně nastavené, ověřeno není.
  - `soubor()` v `server/index.js` proto připisuje k adresám skriptů a stylů značku verze (`app.js?v=24-…`). Nové skripty volejte zápisem `'./nazev.js'`, jinak ji nedostanou.
  - API posílá značku v hlavičce `x-web`. Otevřená stránka podle ní pozná novou verzi a při nejbližším přechodu se načte znovu.
- **Zboží.cz odpovídá i kódem 204** (prázdná odpověď), třeba na recenze výrobku, u kterého jsou jen hvězdičky. `stahni.js` pak vyhodí chybu s `prazdne: true` a volající ji musí ošetřit.
- **Katalog je velký, nečtěte ho najednou.** Dotaz přes celou tabulku `vyrobky` zdrží celý web, protože SQLite běží v hlavním vlákně. Oddělení se skládají po kategoriích s přestávkami (`slozOddeleni`), hledá se v jednom dlouhém textu (`postavRejstrik`) a počty jsou v mezipaměti (`poctyKategorii`).
- **`net.BlockList` míchá IPv4 a IPv6.** Rozsah `::1/64` zachytí i všechny adresy IPv4, to byla příčina téže chyby. Každý druh adres musí mít vlastní seznam.
- **Hlavičce `CF-Connecting-IP` se věří jen u spojení z tohoto počítače** a jen ve veřejném režimu. Jinak by šlo obejít limity pokusů.
- **Každý text v rozhraní a každá hláška `new Chyba('…')` potřebuje překlad** v `public/en.js`, jinak neprojde test.
- **Soubory `.bat`** musí zůstat v ASCII a s konci řádků CRLF.
- **Když se změní, co se ukládá o lidech,** upravte i text v `server/soukromi.js`.
- **Obchody, které roboty odmítají** (třeba Alza), se neobcházejí. Cena se u nich zapisuje ručně.

## Rizika

1. **Zboží.cz.** Aplikace stojí na jejich veřejném rozhraní, ke kterému nemá smlouvu. Mohou ho změnit nebo zavřít. Do dohody je rozumné nechat `REGISTRACE=vypnuta`.
2. **Registrace.** Se zapnutými e-maily si účet založí kdokoli, kdo zná adresu a potvrdí e-mail. Jestli ji majitel zavřel, není ověřeno.
3. **Jeden domácí počítač.** Porucha disku znamená ztrátu účtů i historie cen.
4. **E-maily přes Gmail nebo Seznam** mají denní limit. Registrací projde 100 za hodinu z jedné adresy, celkem 300 za hodinu a 400 za den (`omez('reg…')` v `server/index.js`). Pro víc lidí přejděte na Brevo (`BREVO_KLIC`).

## Co v repozitáři není

- **Data statické ukázky** (`public/sklad.json`, `karty-*.json` a další, asi 175 MB). Bez nich `npm run ukazka` skončí hláškou. Nasazená aplikace je nepotřebuje.
- **Jednorázové skripty,** kterými vznikl `server/zaklad.json` a data ukázky, a **místní napodobenina Zboží.cz** pro zkoušky. Byly jen v pracovním prostředí a s ním zaniknou.

[Ukázka](https://claude.ai/artifact/G37tSEqCVVwTmTt2pKEje6) (19 740 výrobků, jen pro majitele) má ceny uložené k jednomu dni. Změny z verzí 20 až 25 v ní nejsou. Recenze v ní být nemohou, potřebují server.

Řádek v `zaklad.json` je `[adresa, název, kategorie, počet obchodů, fotka, odhad ceny, značka, hodnocení, počet hlasů]`. Kategorie je pořadí v seznamu `kategorie` od nuly, značka v seznamu `znacky` od jedné. Pole `oddeleni` (stejně dlouhé jako `kategorie`) říká, kam kategorie patří, když to z jejího názvu nejde poznat; nula znamená „podle názvu“. Každý výrobek je na vlastním řádku a řádky jsou seřazené podle adresy. Server podle toho soubor čte po kouscích, zápis uspořádání nerozbíjejte.

Zboží do verze 25 je ze dvou veřejných zdrojů: z mapy webu Zboží.cz (`sitemap`, názvy kategorií a výrobků) a z dotazu `/api/v1/product/{id}/similar?limit=300`, který k výrobku vrátí nejprodávanější kusy jeho kategorie. Jiný výchozí výrobek dá zčásti jiné zboží, proto se v kategorii ptalo postupně z různých cenových pater. Při 2,5 dotazu za sekundu to šlo bez potíží, při 3 za sekundu odpovědělo Zboží.cz po chvíli kódem 429. Sběr se zastavil, počkal a pokračoval s jedním dotazem za sekundu; rychlejší tempo nezkoušejte. V katalogu je jen zboží s fotkou a cenou, asi pětinu prodává jediný obchod. Vynechané je erotické zboží, tabák, alkohol, zbraně a léky.

## Nabídnuté a neudělané

Majiteli to bylo nabídnuto, zatím si o to neřekl:

- automatické spuštění po přihlášení do Windows,
- přihlášení přes Google nebo Seznam,
- nepřetržitý provoz na serveru (Railway, postup je v SPUSTENI.md).

Dál by se hodilo pravidelné zálohování `hlidac.db` a automatické spouštění testů na GitHubu.
