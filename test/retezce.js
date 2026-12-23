// Najde obyčejné řetězce ('…' a "…") s ${…}: v nich se nic nevyhodnotí a člověk by viděl kus kódu
export function mrtveVyrazy(kod) {
  const nal = [], zas = []; // zásobník: '`' uvnitř šablony, '{' uvnitř kódu
  let i = 0, predtim = '';
  while (i < kod.length) {
    const c = kod[i], d = kod[i + 1];
    if (zas.at(-1) === '`') {
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { zas.pop(); predtim = ')'; } else if (c === '$' && d === '{') { zas.push('{'); i += 2; predtim = ''; continue; }
      i++; continue;
    }
    if (c === '/' && d === '/') { while (i < kod.length && kod[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i = kod.indexOf('*/', i) + 2; continue; }
    if (c === '/' && !/[\w)\]$]/.test(predtim)) { let v = false; for (i++; kod[i] !== '/' || v; i++) { if (kod[i] === '\\') i++; else if (kod[i] === '[') v = true; else if (kod[i] === ']') v = false; } i++; predtim = ')'; continue; }
    if (c === "'" || c === '"') { const z = i; for (i++; kod[i] !== c; i++) if (kod[i] === '\\') i++; const s = kod.slice(z, ++i); if (s.includes('${')) nal.push(s); predtim = ')'; continue; }
    if (c === '`') { zas.push('`'); i++; continue; }
    if (c === '{') zas.push('{'); else if (c === '}') zas.pop();
    if (!/\s/.test(c)) predtim = c;
    i++;
  }
  return nal;
}
