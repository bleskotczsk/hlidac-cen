# Jak HlídačCen spustit

- **Doma na svém počítači:** zdarma a hned. Ceny se hlídají, jen když je počítač zapnutý.
- **Z vašeho počítače na internet:** zdarma, dostanete se k ní odkudkoli, ale jen když je počítač zapnutý.
- **Na Cloudflare:** zdarma, běží pořád a počítač k tomu nepotřebujete. Postup je v [CLOUDFLARE.md](CLOUDFLARE.md). **Doporučujeme.**
- **Na serveru (Railway):** běží pořád, ale po zkušební době se platí.

## Doma na svém počítači

1. Nainstalujte [Node.js](https://nodejs.org), verzi LTS.
2. Stáhněte aplikaci (na GitHubu **Code → Download ZIP**) a ZIP **rozbalte** do složky, která se nesynchronizuje s cloudem, třeba `C:\HlidacCen`.
3. Dvakrát klikněte na **Spustit-Windows.bat**, na Macu na **Spustit-Mac.command**. Aplikace si stáhne potřebné součásti a otevře se v prohlížeči. Okno, které se objeví, nechte otevřené.

- Windows může poprvé varovat před neznámým souborem: **Další informace → Přesto spustit**. Na Macu klikněte na soubor pravým tlačítkem a zvolte **Otevřít**.
- Když se Windows zeptá na přístup k síti, povolte **soukromé sítě**, jinak se k aplikaci nedostanete z telefonu.
- Hledání začne fungovat za několik minut, až se stáhne katalog (asi 250 MB místa na disku).

**V telefonu:** adresa pro stejnou Wi-Fi je vypsaná v okně aplikace. Přes ni jde aplikace používat, ale ne nainstalovat ani posílat upozornění do telefonu, na to je potřeba HTTPS. Upozornění vám místo toho může chodit e-mailem.

**E-maily z Gmailu nebo Seznamu:** dvakrát klikněte na **Nastaveni-Windows.bat** (na Macu **Nastaveni-Mac.command**), v souboru, který se otevře, vyplňte `POSTA_EMAIL` a `POSTA_HESLO`, uložte ho a aplikaci spusťte znovu. Heslo není to běžné, ale **heslo aplikace**: vytvoříte ho v nastavení účtu Google nebo Seznam a musíte mít zapnuté dvoufázové ověření. Zapne se tím přihlášení kódem, obnova hesla i upozornění e-mailem.

**Mimo domov:** aplikaci můžete zveřejnit, viz [Z vašeho počítače na internet](#z-vašeho-počítače-na-internet). Když ji chcete jen pro svá zařízení, hodí se [Tailscale](https://tailscale.com), pro osobní použití zdarma. Nainstalujete ho do počítače i telefonu a v počítači spustíte `tailscale serve --bg 3000`. Vypíše adresu s HTTPS, kterou uvidí jen vaše zařízení. Zapište ji do nastavení jako `VEREJNA_URL=https://…` a aplikaci otevírejte už jen přes ni. Přesměrování portu na routeru nepoužívejte, aplikace by byla otevřená celému internetu bez šifrování.

**Data** (účet, historie cen a nastavení) jsou mimo složku aplikace: ve Windows v `%LOCALAPPDATA%\HlidacCen`, na Macu v `~/Library/Application Support/HlidacCen`. Tuto složku zálohujte.

**Nová verze:** nový ZIP rozbalte kamkoli a spusťte. Starší verzi, která ještě běží, si aplikace sama vypne. Účet i nastavení zůstanou. Ze starších verzí, které měly data ve své složce, si je aplikace při prvním spuštění sama zkopíruje a v okně napíše odkud.

## Z vašeho počítače na internet

Dvakrát klikněte na **Zverejnit-Windows.bat** (na Macu **Zverejnit-Mac.command**) místo běžného spuštění. Když už aplikace běží, sama se přepne. Napoprvé si stáhne program Cloudflare Tunnel (asi 55 MB) a za chvíli vypíše v okně adresu, která funguje odkudkoli, třeba `https://neco-neco-neco.trycloudflare.com`. Na routeru ani ve firewallu nic nenastavujete, spojení je šifrované a adresa vaší domácnosti zůstane skrytá.

- **Adresa je dočasná.** Po každém spuštění je jiná a Cloudflare ji nabízí jen na zkoušení, bez záruky. Na trvalo si nastavte vlastní adresu, viz níže.
- **Web běží jen se zapnutým počítačem.** Vypněte uspávání: ve Windows **Nastavení → Systém → Napájení**. Zavřením okna web z internetu zmizí.
- **Kdo se dostane dovnitř:** jen ten, kdo má účet. Nový účet si z internetu založí jen ten, kdo potvrdí svůj e-mail kódem, takže musíte mít zapnuté e-maily (viz výše). Bez nich jde účet založit jen doma. Další registrace zavřete řádkem `REGISTRACE=vypnuta`.
- **Zpátky jen domů:** zavřete okno a spusťte **Spustit-Windows.bat**.

### Vlastní adresa

Stálá adresa, třeba `https://hlidac.vasedomena.cz`, potřebuje vlastní doménu. Ta se platí ročně u prodejce domén, Cloudflare je na tohle zdarma. Popisky v Cloudflare se mohou časem trochu lišit.

1. **Doména.** Kupte ji u kteréhokoli prodejce domén. U prodejce pak **vypněte DNSSEC**, jinak doména po kroku 2 přestane fungovat. Když v administraci takovou volbu nenajdete, napište jeho podpoře.
2. **Cloudflare.** Na [dash.cloudflare.com](https://dash.cloudflare.com) si založte účet, přidejte doménu (**Domains → Onboard a domain**) a zvolte tarif **Free**. Když už na doméně máte web nebo e-maily, zkontrolujte, že Cloudflare převzal všechny jejich záznamy, hlavně MX pro poštu. Chybějící dopište, jinak přestanou fungovat. Cloudflare vám pak ukáže dva názvy serverů (nameservery). Ty zadejte u prodejce domény místo původních. Než se změna projeví, může to trvat i den.
3. **Tunel.** V Cloudflare otevřete **Networking → Tunnels → Create a tunnel** a tunel pojmenujte. Ukáže se příkaz k instalaci. Nic neinstalujte, příkaz jen zkopírujte, je v něm tajný klíč začínající na `eyJ`.
4. **Nastavení.** Dvakrát klikněte na **Nastaveni-Windows.bat**, za `TUNEL_TOKEN=` vložte zkopírovaný příkaz (stačí i samotný klíč) a za `VEREJNA_URL=` svou adresu. Soubor uložte. Klíč nikomu neposílejte.
5. **Kam adresa vede.** V Cloudflare u tunelu otevřete **Routes → Add route → Published application**, vyplňte začátek adresy (`hlidac`), vyberte doménu a jako **Service URL** zadejte `http://localhost:3000`.
6. **Spuštění.** Dvakrát klikněte na **Zverejnit-Windows.bat**.

Než adresu dáte ostatním, přečtěte si [Než aplikaci otevřete ostatním](#než-aplikaci-otevřete-ostatním).

## Na serveru

Jednodušší a zdarma je [Cloudflare](CLOUDFLARE.md). Kdo chce klasický server, může použít **Railway**: aplikace se nasadí přímo z tohoto repozitáře, HTTPS dostanete hned a nemusíte nic psát do terminálu. Začít můžete **zdarma**, viz níže. Tarif Hobby stojí 5 USD měsíčně a v ceně je spotřeba za stejnou částku. Co je nad ni, se doplácí. Aplikace při zkoušce zabírala asi 250 MB paměti a 240 MB disku, takže by se do základní částky měla vejít. Je to odhad, skutečnou spotřebu uvidíte na Railway. Ceny se mění, aktuální jsou na [railway.com/pricing](https://railway.com/pricing).

Popisky tlačítek na Railway se mohou časem trochu lišit.

## Nejdřív zdarma

Nový účet na Railway má 30 dní na zkoušku s kreditem 5 USD a nechce platební kartu. Aplikace se vejde i na jeho disk 0,5 GB. Postup je stejný jako níže, jen v kroku 1 nezvolíte žádný tarif.

- **Po 30 dnech, nebo když kredit dojde dřív, se aplikace zastaví.** Pak můžete přejít na tarif Free za 0 USD, nebo na Hobby. Free má měsíční kredit, ale stránky Railway uvádějí jednou 5 USD a jindy 1 USD. S 5 USD by aplikace měla vystačit celý měsíc, s 1 USD nejspíš ne.
- **Railway ověřuje účet na GitHubu** podle stáří a aktivity. Neověřený účet dostane zkoušku s omezeným přístupem k síti a aplikace pak nemusí umět načítat ceny. V záznamu nasazení se to pozná podle `Katalog se nepodařilo stáhnout`.
- **Účty a historii cen máte na disku.** Než zkouška skončí, rozhodněte se, jestli pokračovat, ať o ně nepřijdete.

## Railway krok za krokem

1. **Účet.** Na [railway.com](https://railway.com) se přihlaste přes GitHub. Začněte zkouškou zdarma, nebo rovnou zvolte tarif Hobby.
2. **Projekt.** Klikněte na **New Project**, vyberte nasazení z GitHubu a repozitář `hlidac-cen`. Když v seznamu není, povolte k němu Railway přístup v nastavení propojení s GitHubem (repozitář je soukromý). Railway najde `Dockerfile` a aplikaci sestaví.
3. **Region.** V nastavení služby (**Settings**) zvolte Evropu, Amsterdam. Udělejte to před připojením disku, pozdější přesun znamená výpadek.
4. **Adresa.** V **Settings → Networking** klikněte na **Generate Domain**. Když se zeptá na port, nechte ten nabízený.
5. **Disk.** V **Settings** služby najděte část **Volumes** a klikněte na **Add Volume** (jde to i pravým tlačítkem na ploše projektu). Jako cestu (**Mount Path**) zadejte `/data`. **Bez disku se účty a historie cen při každém nasazení smažou.**
6. **Nasazení.** Potvrďte změny (**Deploy**). Pokud se nové nasazení nespustí samo, zvolte u posledního nasazení **Redeploy**.
7. **Účet v aplikaci.** Otevřete vygenerovanou adresu a zaregistrujte se.
8. **Zavřít registraci.** Ve **Variables** přidejte `REGISTRACE` s hodnotou `vypnuta` a změnu nasaďte. Bez přihlášení se do aplikace nikdo nedostane, takže ji budete používat jen vy a ti, kdo se stihli zaregistrovat.

Adresu webu ani port nastavovat nemusíte, aplikace si je na Railway zjistí sama. Každá změna ve větvi `main` se nasadí automaticky.

### Kontrola, že všechno běží

V záznamu nasazení (**Logs**) má být:

```
HlídačCen běží na portu …, adresa https://….up.railway.app
Katalog připraven: … názvů.
```

- Druhý řádek se objeví po několika minutách, do té doby hledání nic nenajde.
- `POZOR: Není připojený disk` znamená, že chybí krok 5.
- Adresa `http://localhost:3000` znamená, že jste po kroku 4 aplikaci znovu nenasadili.
- Oddělení jsou plná hned (asi 91 tisíc výrobků), ceny se u karet doplní, když je máte na obrazovce. Sekce „Tohle opravdu zlevnilo“ se objeví, až server přečte historii cen, tedy během prvních hodin.

### V telefonu

- **Android:** v Chromu otevřete nabídku a zvolte „Nainstalovat aplikaci“.
- **iPhone:** v Safari zvolte „Sdílet“ a „Přidat na plochu“. Upozornění fungují jen z takto přidané aplikace.

Pak v aplikaci povolte upozornění a pošlete si zkušební.

## E-maily a přihlášení kódem

Upozornění do telefonu a prohlížeče fungují bez nastavování. E-maily potřebujete na dvě věci: na kódy (přihlášení a obnova zapomenutého hesla) a na upozornění do pošty. Railway zdarma i na tarifu Hobby běžné odesílání (SMTP) blokuje, proto aplikace umí posílat přes službu **Brevo**. Zdarma je 300 e-mailů denně a vlastní doménu k tomu mít nemusíte.

1. Založte si účet na [brevo.com](https://www.brevo.com).
2. V **Settings → Senders, Domains, IPs → Senders** přidejte odesílatele se svým e-mailem a potvrďte ho kódem, který vám přijde. Bez vlastní domény uvidí příjemci adresu končící na `brevosend.com`.
3. V nastavení účtu Brevo vytvořte **API klíč**.
4. Na Railway ve **Variables** přidejte `BREVO_KLIC` (klíč) a `MAIL_OD` (například `HlídačCen <vas@email.cz>`, stejná adresa jako v kroku 2) a změnu nasaďte.

Od té chvíle chce registrace i přihlášení kód z e-mailu. Nejlepší je nastavit to dřív, než si založíte účet: kdo už účet má, dostane kód na adresu, se kterou se registroval. Kdyby e-maily přestaly chodit, proměnnou `BREVO_KLIC` smažte a přihlásíte se jen heslem.

S vlastním poštovním serverem použijte místo klíče `SMTP_URL` (například `smtps://uzivatel:heslo@smtp.example.cz`).

Hesla a tokeny patří jen do proměnných hostitele, nikdy do repozitáře.

## Vlastní server

Potřebujete server s Dockerem, volné porty 80 a 443 a doménu, která na server míří. Ve složce s kódem vytvořte soubor `.env`:

```
DOMENA=hlidac.example.cz
```

Do stejného souboru patří i `REGISTRACE`, `BREVO_KLIC`, `SMTP_URL`, `MAIL_OD`, `PROVOZOVATEL` a `KONTAKT`. Pak spusťte:

```bash
docker compose up -d --build
```

Certifikát pro HTTPS se vyřídí a obnovuje sám. Aktualizace:

```bash
git pull && docker compose up -d --build
```

## Než aplikaci otevřete ostatním

- Domluvte se se Zboží.cz (Seznam) na podmínkách užití dat. Do té doby nechte registraci zavřenou.
- Vyplňte `PROVOZOVATEL` (vaše jméno nebo firma) a `KONTAKT` (e-mail). Ukážou se na stránce `/soukromi`, která popisuje, jaké osobní údaje aplikace ukládá. Text si projděte, za údaje uživatelů odpovídáte vy.
- Gmail a Seznam mají denní limit odeslaných zpráv. Pro víc než pár desítek lidí použijte službu na rozesílání, třeba Brevo.
- Zálohujte disk nebo složku s daty. Jsou na něm účty, historie cen a klíče pro upozornění.
