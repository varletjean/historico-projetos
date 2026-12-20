import { cacheGet, cacheSet } from './cache.js';

const API = 'https://api.github.com';

export class HttpError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

let lastRateLimit = null;
export const getRateLimit = () => lastRateLimit;

function headers(accept = 'application/vnd.github+json') {
  const h = {
    Accept: accept,
    'User-Agent': 'historico-projetos-app',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

/**
 * GET na API do GitHub com cache (memória + disco).
 * Em caso de falha (ex.: limite de requisições) usa o cache vencido, se existir.
 */
export async function gh(path, { ttl = 3600_000 } = {}) {
  const cached = await cacheGet(path, ttl);
  if (cached !== undefined) return cached;

  let res;
  try {
    res = await fetch(API + path, { headers: headers() });
  } catch (e) {
    const stale = await cacheGet(path, Infinity);
    if (stale !== undefined) return stale;
    throw new HttpError(`Falha de rede ao acessar o GitHub: ${e.message}`, 502);
  }

  const remaining = res.headers.get('x-ratelimit-remaining');
  if (remaining !== null) {
    lastRateLimit = {
      limit: Number(res.headers.get('x-ratelimit-limit')),
      remaining: Number(remaining),
      reset: new Date(Number(res.headers.get('x-ratelimit-reset')) * 1000).toISOString(),
    };
  }

  if (!res.ok) {
    const stale = await cacheGet(path, Infinity);
    if (stale !== undefined) return stale;
    let msg = `GitHub respondeu ${res.status} para ${path}`;
    if ((res.status === 403 || res.status === 429) && remaining === '0') {
      const reset = new Date(Number(res.headers.get('x-ratelimit-reset')) * 1000);
      msg = `Limite de requisições do GitHub atingido (renova às ${reset.toLocaleTimeString('pt-BR')}). Configure GITHUB_TOKEN no .env.`;
    } else if (res.status === 404) {
      msg = `Repositório ou recurso não encontrado: ${path} (é privado? configure GITHUB_TOKEN)`;
    } else if (res.status === 409) {
      msg = `Repositório vazio: ${path}`;
    }
    throw new HttpError(msg, res.status);
  }

  const data = await res.json();
  await cacheSet(path, data);
  return data;
}

/** Baixa o conteúdo bruto de um arquivo (usado como proxy de imagens de repositórios privados). */
export async function ghRaw(repo, filePath, ref) {
  const url = `${API}/repos/${repo}/contents/${filePath.split('/').map(encodeURIComponent).join('/')}${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`;
  const res = await fetch(url, { headers: headers('application/vnd.github.raw') });
  if (!res.ok) throw new HttpError(`Arquivo não encontrado: ${filePath}`, res.status);
  return { buffer: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get('content-type') };
}
