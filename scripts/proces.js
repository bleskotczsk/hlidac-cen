// Kdo poslouchá na portu. Domácí spuštění tak umí vypnout starší verzi aplikace, na kterou člověk zapomněl.
import { execFileSync } from 'node:child_process';

const vypis = (p, a) => { try { return execFileSync(p, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); } catch { return ''; } };
/** Číslo procesu z výpisu „netstat -ano“. Stav spojení je v jazyce Windows, proto se poznává podle vzdálené adresy s nulovým portem. */
export function pidZNetstatu(text, port) {
  for (const r of text.split(/\r?\n/)) { const m = /^\s*TCP\s+\S+:(\d+)\s+\S+:0\s.*?(\d+)\s*$/i.exec(r); if (m && Number(m[1]) === port && Number(m[2]) > 0) return Number(m[2]); }
  return null;
}
/** Vypne Node.js, který poslouchá na daném portu, i s tunelem, který spustil. Jiný program nechá být. Vrací, jestli se to povedlo. */
export function vypniNaPortu(port) {
  if (process.platform === 'win32') {
    const pid = pidZNetstatu(vypis('netstat', ['-ano']), port);
    if (!pid || pid === process.pid || !/^"node\.exe"/i.test(vypis('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']).trim())) return false;
    vypis('taskkill', ['/PID', String(pid), '/T', '/F']); return true;
  }
  const pid = Number(vypis('lsof', ['-t', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN']).split('\n')[0]);
  if (!pid || pid === process.pid || !/node/i.test(vypis('ps', ['-p', String(pid), '-o', 'comm=']))) return false;
  try { process.kill(pid); return true; } catch { return false; }
}
