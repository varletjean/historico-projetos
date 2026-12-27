// Registros que só crescem (eventos, sessões e conversas): MySQL ou, sem banco configurado, um arquivo no cache.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CACHE_DIR } from './cache.js';
import { dbEnabled, loadRows, purgeRows, saveRows } from './db.js';

const DAY = 86400_000;
const RETENTION_DAYS = 180;
const MAX_PENDING = 5000;

const toText = (rows) => rows.map((r) => JSON.stringify(r) + '\n').join('');

export function createLog(table, fileName) {
  const file = path.join(CACHE_DIR, fileName);
  const pending = []; // o que ainda não foi gravado; com o banco fora do ar, espera o próximo envio
  let flushing = null;
  let purgedAt = 0;

  async function write() {
    if (Date.now() - purgedAt > DAY) {
      purgedAt = Date.now();
      const limit = purgedAt - RETENTION_DAYS * DAY;
      await (dbEnabled ? purgeRows(table, limit) : purgeFile(limit));
    }
    while (pending.length) {
      const batch = pending.slice(0, 500);
      if (!(await (dbEnabled ? saveRows(table, batch) : appendFile(batch)))) return;
      const saved = new Set(batch);
      pending.splice(0, pending.length, ...pending.filter((r) => !saved.has(r)));
    }
  }

  async function appendFile(rows) {
    try {
      await fs.mkdir(CACHE_DIR, { recursive: true });
      await fs.appendFile(file, toText(rows));
      return true;
    } catch (e) {
      console.warn(`[uso] não foi possível gravar ${fileName}:`, e.message);
      return false;
    }
  }

  async function readFile(since) {
    const text = await fs.readFile(file, 'utf8').catch(() => '');
    const rows = [];
    for (const line of text.split('\n')) {
      try {
        const row = JSON.parse(line);
        if (row.at >= since) rows.push(row);
      } catch {
        /* linha vazia ou cortada por uma queda no meio da gravação */
      }
    }
    return rows.sort((a, b) => a.at - b.at);
  }

  async function purgeFile(limit) {
    try {
      const rows = await readFile(limit);
      if (!rows.length) return;
      await fs.writeFile(`${file}.tmp`, toText(rows));
      await fs.rename(`${file}.tmp`, file);
    } catch (e) {
      console.warn(`[uso] não foi possível limpar ${fileName}:`, e.message);
    }
  }

  return {
    add(...rows) {
      pending.push(...rows);
      if (pending.length > MAX_PENDING) pending.splice(0, pending.length - MAX_PENDING);
      return (flushing ||= write().finally(() => (flushing = null)));
    },
    /** Os mais recentes desde `since`, do mais antigo ao mais novo; null se o banco não responder. */
    read: async (since, limit) => (dbEnabled ? loadRows(table, since, limit) : (await readFile(since)).slice(-limit)),
  };
}
