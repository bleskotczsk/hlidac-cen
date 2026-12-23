// Vypíše všechny české věty, které kód nechává překládat: t('…'), t`…${x}…`, sklon(n, 'a', 'b', 'c') i názvy v konstantách
import fs from 'node:fs';
import { ODDELENI } from '../public/oddeleni.js';
export function vety() {
  const V = new Set(ODDELENI.map(o => o.nazev));
  for (const f of ['app.js', 'cena.js', 'graf.js']) {
    const s = fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
    for (const m of s.matchAll(/\b(?:t|preklad)`/g)) {
      let i = m.index + m[0].length, k = '', n = 0;
      while (s[i] !== '`') {
        if (s[i] === '$' && s[i + 1] === '{') { let h = 1; i += 2; while (h) { if (s[i] === '{') h++; else if (s[i] === '}') h--; i++; } k += `{${n++}}`; } else k += s[i++];
      }
      V.add(k);
    }
    for (const m of s.matchAll(/\b(?:t|preklad)\(((?:[^()']|\([^()]*\)|'(?:[^'\\]|\\.)*')*)\)/g)) for (const x of m[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)) if (/\p{L}{2}/u.test(x[1])) V.add(x[1]);
    for (const m of s.matchAll(/\bsklon\((?:[^()']|\((?:[^()]|\([^()]*\))*\))*?((?:, '[^']*'){3})\)/g)) { const [a, , c] = [...m[1].matchAll(/'([^']*)'/g)].map(x => x[1]); V.add(a); V.add(c); }
    // konstanty s popisky, které se překládají až při vykreslení
    for (const m of s.matchAll(/^const (?:TYPY|LETISTE|RAZENI|PRAHY) = .*$/gm)) for (const x of m[0].matchAll(/'([^']*)'/g)) V.add(x[1]);
  }
  for (const x of ['Domů', 'Upozornění', 'Nastavení', 'Vše', 'Letenka', 'Služba', 'Barva', 'Velikost', 'Provedení', 'Paměť', 'Připojení', 'Základní', 'Ostatní', 'Univerzální', 'nejlevnější', 'nejdražší', 'Podle zařízení', 'Světlý', 'Tmavý']) V.add(x);
  for (const x of ['zbozi', 'hledani', 'prvni', 'druh']) V.delete(x);
  return [...V];
}
if (process.argv[1]?.endsWith('vety.js')) console.log(vety().join('\n'));
