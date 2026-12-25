// Vlákno, které ze souboru se základem postaví balík a posílá ho po dílcích. Po skončení vrátí všechnu paměť.
import { parentPort, workerData } from 'node:worker_threads';
import { postavBalik } from './balik.js';

for await (const [k, d] of postavBalik(workerData)) parentPort.postMessage([k, d.byteLength === d.buffer.byteLength ? d : Uint8Array.from(d)]);
parentPort.postMessage(null);
