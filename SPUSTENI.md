# Jak HlídačCen spustit

Doporučená cesta je **Railway**: aplikace se nasadí přímo z tohoto repozitáře, HTTPS dostanete hned a nemusíte nic psát do terminálu. Tarif Hobby stojí 5 USD měsíčně a v ceně je spotřeba za stejnou částku. Co je nad ni, se doplácí. Aplikace při zkoušce zabírala asi 250 MB paměti a 240 MB disku, takže by se do základní částky měla vejít. Je to odhad, skutečnou spotřebu uvidíte na Railway. Ceny se mění, aktuální jsou na [railway.com/pricing](https://railway.com/pricing).

Popisky tlačítek na Railway se mohou časem trochu lišit.

## Railway krok za krokem

1. **Účet.** Na [railway.com](https://railway.com) se přihlaste přes GitHub a zvolte tarif Hobby.
2. **Projekt.** Klikněte na **New Project**, vyberte nasazení z GitHubu a repozitář `hlidac-cen`. Když v seznamu není, povolte k němu Railway přístup v nastavení propojení s GitHubem (repozitář je soukromý). Railway najde `Dockerfile` a aplikaci sestaví.
3. **Region.** V nastavení služby (**Settings**) zvolte Evropu, Amsterdam. Udělejte to před připojením disku, pozdější přesun znamená výpadek.
4. **Adresa.** V **Settings → Networking** klikněte na **Generate Domain**. Když se zeptá na port, nechte ten nabízený.
5. **Disk.** Na ploše projektu klikněte pravým tlačítkem, vytvořte **Volume**, připojte ho ke službě a jako cestu (mount path) zadejte `/data`. **Bez disku se účty a historie cen při každém nasazení smažou.**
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
- Oddělení jsou plná hned (asi 2 800 výrobků), ceny se u karet doplní, když je máte na obrazovce. Sekce „Tohle opravdu zlevnilo“ se objeví, až server přečte historii cen, tedy během prvních hodin.

### V telefonu

- **Android:** v Chromu otevřete nabídku a zvolte „Nainstalovat aplikaci“.
- **iPhone:** v Safari zvolte „Sdílet“ a „Přidat na plochu“. Upozornění fungují jen z takto přidané aplikace.

Pak v aplikaci povolte upozornění a pošlete si zkušební.

## Upozornění e-mailem

Upozornění do telefonu a prohlížeče fungují bez nastavování. Pro e-mail přidejte proměnné `SMTP_URL` (například `smtps://uzivatel:heslo@smtp.example.cz`) a `MAIL_OD`.

Railway odesílání přes SMTP povoluje až od tarifu Pro. Na Hobby proto e-maily odcházet nebudou.

## Letenky

Ceny letenek se načítají automaticky po přidání proměnné `TRAVELPAYOUTS_TOKEN` (účet na Travelpayouts). Bez ní se zapisují ručně.

Hesla a tokeny patří jen do proměnných hostitele, nikdy do repozitáře.

## Vlastní server

Potřebujete server s Dockerem, volné porty 80 a 443 a doménu, která na server míří. Ve složce s kódem vytvořte soubor `.env`:

```
DOMENA=hlidac.example.cz
```

Do stejného souboru patří i `REGISTRACE`, `SMTP_URL`, `MAIL_OD` a `TRAVELPAYOUTS_TOKEN`. Pak spusťte:

```bash
docker compose up -d --build
```

Certifikát pro HTTPS se vyřídí a obnovuje sám. Aktualizace:

```bash
git pull && docker compose up -d --build
```

## Než aplikaci otevřete ostatním

- Domluvte se se Zboží.cz (Seznam) na podmínkách užití dat. Do té doby nechte registraci zavřenou.
- Doplňte zásady zpracování osobních údajů, aplikace ukládá e-maily uživatelů.
- Zálohujte disk. Jsou na něm účty, historie cen a klíče pro upozornění.
