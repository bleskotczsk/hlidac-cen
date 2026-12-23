// Ceny letenek z Travelpayouts (Aviasales) Data API. Token zdarma: https://www.travelpayouts.com
import { Chyba } from './stahni.js';
export const letenkyZapnute = () => !!process.env.TRAVELPAYOUTS_TOKEN;

export async function cenaLetenky({ z, do: kam, tam, zpet }) {
  if (!letenkyZapnute()) throw new Chyba('Automatické ceny letenek nejsou na serveru zapnuté.');
  const q = new URLSearchParams({ origin: z, destination: kam, departure_at: tam, currency: 'czk', sorting: 'price', limit: '1', one_way: String(!zpet) });
  if (zpet) q.set('return_at', zpet);
  const r = await fetch((process.env.TRAVELPAYOUTS_URL || 'https://api.travelpayouts.com') + '/aviasales/v3/prices_for_dates?' + q, {
    headers: { 'x-access-token': process.env.TRAVELPAYOUTS_TOKEN }, signal: AbortSignal.timeout(20000),
  }).catch(() => { throw new Chyba('Zdroj letenek neodpovídá.', 502); });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.success) throw new Chyba('Zdroj letenek vrátil chybu. Zkontrolujte token.', 502);
  const n = d.data?.[0];
  if (!n?.price) throw new Chyba('Pro tento let zatím nikdo cenu nehledal. Zkusíme to znovu.');
  return { cena: n.price, mena: (d.currency || 'czk').toUpperCase(), puvodni: null, sklad: true };
}
