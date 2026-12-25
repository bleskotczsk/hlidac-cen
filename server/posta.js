// Adresa poštovního serveru z POSTA_EMAIL a POSTA_HESLO: stačí vyplnit schránku a heslo aplikace. Používá ji domácí spuštění i Cloudflare.
const POSTY = { 'gmail.com': 'smtp.gmail.com', 'googlemail.com': 'smtp.gmail.com', 'seznam.cz': 'smtp.seznam.cz', 'email.cz': 'smtp.seznam.cz', 'post.cz': 'smtp.seznam.cz' };
/** Vrací null, když schránku neznáme. */
export function smtpZ(mail, heslo) {
  const smtp = POSTY[mail.split('@')[1]?.toLowerCase()];
  // Google ukazuje heslo aplikace po čtyřech znacích s mezerami, mezery k němu nepatří
  return smtp ? `smtps://${encodeURIComponent(mail)}:${encodeURIComponent(smtp.endsWith('gmail.com') ? heslo.replace(/\s/g, '') : heslo)}@${smtp}` : null;
}
