// Localização aproximada (país, estado e cidade) de um IP, consultada em uma base local: o IP nunca sai do servidor.
// Base gratuita "IP to City Lite", da DB-IP (https://db-ip.com, licença CC BY 4.0), baixada para a pasta do cache e renovada todo mês.
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { isIP } from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { Reader } from 'mmdb-lib';
import { CACHE_DIR } from './cache.js';

const FILE = path.join(CACHE_DIR, 'dbip-city-lite.mmdb');
const DAY = 86400_000;
const MAX_AGE = 32 * DAY;
const RETRY = 3600_000;
let reader = null;

export const cleanIp = (ip) => String(ip || '').replace(/^::ffff:/i, '');

/** { country, region, city, latitude, longitude }, ou null se a base não estiver pronta ou não conhecer o IP (rede interna). */
export function locate(ip) {
  if (!reader || !isIP(ip)) return null;
  try {
    const r = reader.get(ip);
    if (!r?.country?.iso_code) return null;
    return {
      country: r.country.iso_code,
      region: r.subdivisions?.[0]?.names?.en?.slice(0, 100) || null,
      city: r.city?.names?.en?.slice(0, 100) || null,
      latitude: r.location?.latitude ?? null,
      longitude: r.location?.longitude ?? null,
    };
  } catch {
    return null;
  }
}

async function download() {
  const now = new Date();
  // no começo do mês, a edição nova pode ainda não ter saído
  const months = [0, 1].map((back) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7));
  const tmp = `${FILE}.tmp`;
  await fs.mkdir(CACHE_DIR, { recursive: true });
  for (const month of months) {
    const res = await fetch(`https://download.db-ip.com/free/dbip-city-lite-${month}.mmdb.gz`, { signal: AbortSignal.timeout(10 * 60_000) });
    if (!res.ok) {
      await res.body?.cancel();
      continue;
    }
    await pipeline(Readable.fromWeb(res.body), createGunzip(), createWriteStream(tmp));
    const next = new Reader(await fs.readFile(tmp)); // arquivo inválido falha aqui, sem substituir o atual
    await fs.rename(tmp, FILE);
    reader = next;
    console.log(`[geo] base de localização de ${month} pronta`);
    return;
  }
  throw new Error('nenhuma edição recente disponível');
}

/** Carrega a base e a mantém atualizada em segundo plano; sem ela, só a localização fica de fora. */
export async function startGeo() {
  let wait = DAY;
  try {
    const age = await fs.stat(FILE).then((s) => Date.now() - s.mtimeMs, () => Infinity);
    if (!reader && age < Infinity) {
      try {
        reader = new Reader(await fs.readFile(FILE));
      } catch (e) {
        console.warn('[geo] base local ilegível:', e.message);
      }
    }
    if (!reader || age > MAX_AGE) await download();
  } catch (e) {
    console.warn('[geo] não foi possível baixar a base de localização:', e.message);
    wait = RETRY;
  }
  setTimeout(startGeo, wait).unref();
}
