// Stránka /soukromi: co aplikace o lidech ukládá. Když se změní, co se ukládá, musí se změnit i tenhle text.
import { mailZapnuty } from './oznam.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export function soukromi() {
  const kdo = (process.env.PROVOZOVATEL ?? '').trim(), kontakt = (process.env.KONTAKT ?? '').trim().replace(/^mailto:/, ''), odkaz = /@/.test(kontakt) ? `<a href="mailto:${esc(kontakt)}">${esc(kontakt)}</a>` : /^https:/.test(kontakt) ? `<a href="${esc(kontakt)}">${esc(kontakt)}</a>` : '';
  const spravce = kdo || odkaz ? `${esc(kdo) || 'Provozovatel'}${odkaz ? `, ${odkaz}` : ''}` : 'Provozovatel tu zatím své údaje nedoplnil.', operator = kdo || odkaz ? `${esc(kdo) || 'Operator'}${odkaz ? `, ${odkaz}` : ''}` : 'The operator has not filled in their details yet.';
  return `<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><title>Osobní údaje – HlídačCen</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/ikona.svg" type="image/svg+xml"><link rel="stylesheet" href="/style.css"><script src="/vzhled.js"></script></head>
<body><main class="pas soukromi"><p><a href="/">HlídačCen</a></p><h1>Osobní údaje</h1>
<h2>Kdo aplikaci provozuje</h2><p>${spravce}</p>
<h2>Co ukládáme a proč</h2><ul>
<li><b>E-mail a heslo</b>, abyste se mohli přihlásit. Heslo ukládáme jen jako otisk, ze kterého ho nejde přečíst.</li>
<li><b>Co hlídáte</b>, tedy zboží, odkazy, cílové ceny a upozornění, která jsme vám poslali.</li>
<li><b>Adresu pro upozornění</b> do prohlížeče nebo telefonu, pokud si je zapnete.</li>
<li><b>Jazyk</b>, který jste si zvolili.</li></ul>
<p>IP adresu používáme jen k omezení počtu pokusů o přihlášení. Držíme ji jen v paměti, nejdéle zhruba den, a do databáze ji nezapisujeme.</p>
<h2>Cookies</h2><p>Jen dvě nezbytné: jedna drží přihlášení (180 dní), druhá si pamatuje důvěryhodné zařízení (30 dní, když o to požádáte). Reklamní ani měřicí cookies nepoužíváme. Vzhled, nedávno otevřené zboží, historie hledání a naposledy zobrazená úvodní stránka zůstávají ve vašem prohlížeči.</p>
<h2>Kdo se k údajům dostane</h2><ul>
<li>Připojení k aplikaci může zajišťovat Cloudflare nebo jiný hostitel, přes kterého prochází provoz.</li>
${mailZapnuty ? '<li>E-maily s kódy a upozorněními doručuje poštovní služba provozovatele.</li>\n' : ''}<li>Upozornění do prohlížeče doručuje výrobce prohlížeče, třeba Google, Apple nebo Mozilla.</li>
<li>Fotky zboží načítá váš prohlížeč ze serverů Seznam.cz, které tak uvidí vaši IP adresu.</li></ul>
<p>Údaje neprodáváme a nikomu dalšímu je nepředáváme.</p>
<h2>Jak dlouho a jak je smazat</h2><p>Dokud máte účet. Zrušíte ho v aplikaci v Nastavení, údaje se smažou hned. Máte také právo chtít kopii svých údajů, jejich opravu nebo výmaz a obrátit se na <a href="https://uoou.gov.cz">Úřad pro ochranu osobních údajů</a>.</p>
<section lang="en"><h2>In English</h2><p>${operator}</p><p>We store your e-mail, a one-way hash of your password, the products you watch, your alerts, your language and, if you turn them on, the push notification address. IP addresses are kept only in memory to limit sign-in attempts. We use two necessary cookies (sign-in, trusted device) and no ads or analytics. Traffic may pass through Cloudflare or another host, product photos load from Seznam.cz servers. Delete your account in Settings and your data is erased immediately.</p></section>
</main></body></html>`;
}
