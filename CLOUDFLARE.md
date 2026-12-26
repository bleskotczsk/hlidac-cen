# HlídačCen na Cloudflare

Web poběží přímo u Cloudflare. Domácí počítač už k tomu nebude potřeba, může být vypnutý. Vejde se to do bezplatného tarifu a vaše doména zůstává stejná.

**Hotovo 26. 12. 2026:** web běží na https://hlidacen.com, všechny čtyři kroky jsou udělané, e-maily s kódy se odesílají. Zbytek návodu je pro případ, že byste to někdy dělali znovu.

Všechno zvládnete i na iPadu, jen v prohlížeči. Trvá to asi 10 minut.

## 1. Spuštění webu

1. Otevřete https://dash.cloudflare.com a přihlaste se.
2. Vlevo vyberte **Workers & Pages** a klikněte na **Create application**.
3. Vyberte **GitHub**. Poprvé se vás Cloudflare zeptá na přihlášení ke GitHubu a na povolení. Povolte repozitář `hlidac-cen`.
4. V seznamu vyberte **hlidac-cen**.
5. Zkontrolujte dvě políčka, ostatní nechte, jak jsou:
   - název (Project name): `hlidacen` (musí být přesně takhle, bez pomlčky)
   - Deploy command: `npx wrangler deploy`
6. Klikněte na **Save and Deploy** a pár minut počkejte.
7. Až to skončí, Cloudflare ukáže adresu, která končí na `workers.dev`. Otevřete ji. Hotovo, web běží.

Po každé další úpravě na GitHubu se web aktualizuje sám.

## 2. Váš účet v aplikaci

**Zaregistrujte se hned po spuštění.** První účet patří majiteli a žádný e-mail k němu není potřeba.

Účty a hlídané zboží z domácího počítače se na Cloudflare nepřenesou, je to nový začátek.

## 3. Aby se mohli registrovat i ostatní

Ostatní se zaregistrují, až bude aplikace umět poslat ověřovací kód e-mailem:

1. V Cloudflare otevřete **Workers & Pages → hlidacen → Settings**.
2. V části **Variables and secrets** klikněte na **Add variable**. Vyplňte první řádek, tlačítkem **+ Add** přidejte druhý a u obou zaškrtněte vpravo **Secret**:

   | Key | Value |
   | --- | --- |
   | `POSTA_EMAIL` | adresa vaší schránky (Gmail nebo Seznam) |
   | `POSTA_HESLO` | heslo aplikace, stejné jako doma v `nastaveni.txt` |

3. **Production** nechte zaškrtnuté, **Previews** prázdné a klikněte na modré tlačítko **Add 2 variables and deploy**.

Hesla vkládejte jen sem. Nikdy ne na GitHub ani do zprávy.

**Jen na prezentaci:** když místo toho přidáte `REGISTRACE` s hodnotou `volna`, zaregistruje se kdokoli i bez ověření e-mailu. Po prezentaci ji zase smažte.

## 4. Vaše doména

Dokud tohle neuděláte, vede doména pořád na domácí počítač.

1. V Cloudflare otevřete svou doménu a **DNS → Records**. Najděte řádek, který vede na tunel (typ **Tunnel** nebo **CNAME**, v obsahu bývá `cfargotunnel.com`), a smažte ho. Nic jiného nemažte.
2. Vraťte se do **Workers & Pages → hlidacen → Settings → Domains & Routes**.
3. Klikněte na **Add → Custom Domain**, napište svou doménu a potvrďte.
4. Během pár minut poběží web na vaší doméně. Nic dalšího se neplatí.

Kdybyste se chtěli vrátit k domácímu počítači, doménu tady zase odeberte a spusťte doma zveřejnění znovu.

## Kolik toho vydrží zdarma

Bezplatný tarif zvládne 100 000 dotazů denně, to je zhruba několik tisíc návštěv. Kdyby to jednou nestačilo, web do půlnoci světového času (u nás 1:00, v létě 2:00) hlásí, že je dnešní limit vyčerpaný, a pak se zase rozběhne. Nic se nikdy nezačne platit samo. Vyšší tarif stojí 5 dolarů měsíčně.

## Když něco nejde

- **Nasazení skončilo červeně:** nejčastěji nesedí název. Musí být `hlidacen`. Jinak pošlete, co je napsané na konci výpisu.
- **U cen je pořád „asi“:** Zboží.cz zrovna neodpovídá. Z Cloudflare to jinak funguje (ověřeno 26. 12. 2026). Web běží dál, jen ukazuje orientační ceny z katalogu.
- **Doménu nejde přidat:** v DNS je pořád starý řádek tunelu, viz krok 4.
- **Nechodí e-maily:** heslo v `POSTA_HESLO` musí být heslo aplikace, ne běžné heslo ke schránce.

## Pro vývojáře: nasazení z počítače

```bash
npm ci
```

```bash
npx wrangler login
```

```bash
npx wrangler deploy
```

Místní zkouška: `npx wrangler dev`. Jak je to uvnitř postavené, popisuje [HANDOVER.md](HANDOVER.md).
