// Velký katalog názvů čte vlastní vlákno: na pomalém disku může jedno hledání trvat i vteřiny a celá aplikace by mezitím stála
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';

const d = new DatabaseSync(workerData, { readOnly: true }), cti = d.prepare('SELECT slug FROM k WHERE k MATCH ? LIMIT 4000');
parentPort.on('message', ({ id, dotaz, lhuta }) => {
  if (!dotaz) { d.close(); parentPort.close(); return; }
  const konec = Date.now() + lhuta, l = new Set(); let neuplne = false;
  try { for (const r of cti.iterate(dotaz)) { l.add(r.slug); if (Date.now() > konec) { neuplne = true; break; } } } catch (e) { console.error('Katalog:', e.message); }
  parentPort.postMessage({ id, neuplne, l: [...l].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).slice(0, 600) });
});
