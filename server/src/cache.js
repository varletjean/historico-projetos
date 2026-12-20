import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = process.env.CACHE_DIR || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.cache');
const mem = new Map();

const fileFor = (key) => path.join(DIR, crypto.createHash('sha1').update(key).digest('hex') + '.json');

/** Retorna o valor em cache se tiver menos de `ttl` ms; senão undefined. */
export async function cacheGet(key, ttl) {
  let entry = mem.get(key);
  if (!entry) {
    try {
      entry = JSON.parse(await fs.readFile(fileFor(key), 'utf8'));
      mem.set(key, entry);
    } catch {
      return undefined;
    }
  }
  if (Date.now() - entry.t > ttl) return undefined;
  return entry.data;
}

export async function cacheSet(key, data) {
  const entry = { t: Date.now(), data };
  mem.set(key, entry);
  try {
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(fileFor(key), JSON.stringify(entry));
  } catch (e) {
    console.warn('[cache] não foi possível gravar em disco:', e.message);
  }
}
