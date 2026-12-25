import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gh, getRateLimit, HttpError } from './github.js';
import { parseCommit, explainCommitDetail, TYPE_INFO } from './explain.js';
import { analyzeRepo } from './insights.js';
import * as db from './db.js';
import { agentEnabled } from './agent.js';
import * as demo from './demo.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CONFIG_FILE = process.env.PROJECTS_FILE || path.join(ROOT, 'projects.json');
const TTL = (Number(process.env.CACHE_TTL_MINUTES) || 60) * 60_000;
const MAX_COMMITS = Number(process.env.MAX_COMMITS) || 400;
const DATA_VERSION = 4; // aumente ao mudar o formato dos dados guardados no banco

export const STAGES = [
  { key: 'inicio', label: 'Início' },
  { key: 'desenvolvimento', label: 'Desenvolvimento' },
  { key: 'testes', label: 'Testes' },
  { key: 'validacao', label: 'Validação' },
  { key: 'producao', label: 'Deploy em produção' },
];
const STAGE_KEYS = STAGES.map((s) => s.key);

// ------------------------------------------------------------ configuração

async function loadConfig() {
  try {
    return JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return { projects: [] };
    throw new HttpError(`projects.json inválido: ${e.message}`, 500);
  }
}

function normalizeEntry(e) {
  if (typeof e === 'string') e = { repo: e };
  const repo = String(e.repo || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/\.git$/, '')
    .replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`Repositório inválido em projects.json: "${e.repo}"`);
  return { ...e, repo };
}

async function resolveEntries(config, ttl) {
  const warnings = [];
  const entries = new Map();
  if (config.user) {
    try {
      const repos = await gh(`/users/${config.user}/repos?per_page=100&type=owner&sort=pushed`, { ttl });
      for (const r of repos) if (!r.fork) entries.set(r.full_name.toLowerCase(), { repo: r.full_name });
    } catch (e) {
      warnings.push(`Não foi possível listar os repositórios de "${config.user}": ${e.message}`);
    }
  }
  for (const raw of config.projects || []) {
    try {
      const e = normalizeEntry(raw);
      entries.set(e.repo.toLowerCase(), { ...entries.get(e.repo.toLowerCase()), ...e });
    } catch (err) {
      warnings.push(err.message);
    }
  }
  const exclude = new Set((config.exclude || []).map((x) => normalizeEntry(x.includes('/') ? x : `${config.user}/${x}`).repo.toLowerCase()));
  return { entries: [...entries.values()].filter((e) => !exclude.has(e.repo.toLowerCase()) && !e.hidden), warnings };
}

// ------------------------------------------------------------ GitHub

async function fetchCommits(repo, branch, ttl) {
  const all = [];
  for (let page = 1; all.length < MAX_COMMITS; page++) {
    const perPage = Math.min(100, MAX_COMMITS - all.length);
    let batch;
    try {
      batch = await gh(`/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=${perPage}&page=${page}`, { ttl });
    } catch (e) {
      if (e.status === 409) break; // repositório vazio
      throw e;
    }
    all.push(...batch);
    if (batch.length < perPage) break;
  }
  return all;
}

/** Devolve null só quando o repositório não tem README; outras falhas são repassadas. */
async function fetchReadme(repo, ttl) {
  try {
    const r = await gh(`/repos/${repo}/readme`, { ttl });
    return { markdown: Buffer.from(r.content || '', r.encoding || 'base64').toString('utf8'), path: r.path };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

const IMG_EXT = /\.(png|jpe?g|gif|webp)$/i;
const BADGE = /shields\.io|badge|badgen|travis-ci|codecov|forthebadge|komarev|readme-stats|skillicons|simpleicons|devicon|vercel\.com\/button|deploy-button|\.svg(\?|$)/i;
const SHOT_DIR = /(^|\/)(screenshots?|screens?|prints?|capturas?|previews?|demo|gifs?)\//i;
const SOFT_DIR = /(^|\/)(images?|imgs?|imagens|docs?|media|\.github)\//i;
const SHOT_NAME = /screen|shot|print|tela|captura|preview|demo/i;
const NOT_SHOT = /node_modules|favicon|logo|icon|sprite|avatar|apple-touch|android-chrome|(^|\/)vendor\//i;

function rawBase(repo, branch, isPrivate) {
  return isPrivate ? `/api/projects/${repo}/raw/` : `https://raw.githubusercontent.com/${repo}/${branch}/`;
}

function resolveUrl(url, base, readmeDir = '') {
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:')) return url.replace(/^\/\//, 'https://');
  const clean = url.replace(/^\.\//, '').replace(/^\//, '');
  return base + (url.startsWith('/') ? '' : readmeDir) + clean;
}

function collectScreenshots({ repo, branch, isPrivate, files, readme, configured = [] }) {
  const base = rawBase(repo, branch, isPrivate);
  const shots = [];
  const seen = new Set();
  const add = (url, source, caption) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    shots.push({ url, source, caption: caption || decodeURIComponent(url.split('/').pop().split('?')[0]).replace(IMG_EXT, '').replace(/[-_]+/g, ' ') });
  };

  for (const s of configured) add(resolveUrl(typeof s === 'string' ? s : s.url, base), 'config', s.caption);

  if (readme?.markdown) {
    const dir = readme.path.includes('/') ? readme.path.replace(/[^/]+$/, '') : '';
    const re = /!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|<img[^>]*?src=["']([^"']+)["'][^>]*>/gi;
    let m;
    while ((m = re.exec(readme.markdown))) {
      const url = m[2] || m[3];
      if (!url || BADGE.test(url)) continue;
      add(resolveUrl(url, base, dir), 'readme', m[1] || null);
    }
  }

  const inShotDir = files.filter((f) => IMG_EXT.test(f) && SHOT_DIR.test(f) && !NOT_SHOT.test(f));
  // pastas genéricas (img/, images/, docs/) costumam guardar recursos do próprio app: só entra se o nome indicar captura
  const inSoftDir = files.filter((f) => IMG_EXT.test(f) && !SHOT_DIR.test(f) && SOFT_DIR.test(f) && !NOT_SHOT.test(f) && SHOT_NAME.test(f.split('/').pop()));
  for (const f of [...inShotDir, ...inSoftDir]) add(base + f.split('/').map(encodeURIComponent).join('/'), 'repo');

  return shots.slice(0, 16);
}

function detectStage({ repo, files, commits, homepage, entry }) {
  const has = (re) => files.some((f) => re.test(f));
  const msgs = commits.map((c) => c.title).join('\n');
  const fmt = (d) => new Date(d).toLocaleDateString('pt-BR');

  const testFiles = files.filter((f) => /(^|\/)(__tests__|tests?|spec|e2e|cypress)\//i.test(f) || /(^|\/)tests?\.\w+$/i.test(f) || /\.(test|spec)\.\w+$/i.test(f) || /(^|\/)test_\w+\.py$/.test(f));
  const workflows = files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/i.test(f));
  const deployFiles = files.filter((f) => /(^|\/)(vercel\.json|netlify\.toml|Procfile|fly\.toml|render\.yaml|app\.yaml|firebase\.json|serverless\.ya?ml)$/i.test(f));
  const deployWorkflow = workflows.find((f) => /deploy|release|pages|publish|cd\b/i.test(f));
  const deployMsg = commits.find((c) => /\b(deploy\w*|release|produ[cç][aã]o|publica\w*|v[1-9]\d*(\.\d+)*)\b/i.test(c.title) || /^v?[1-9]\d*\.\d+\.\d+$/.test(c.title));
  const validationMsg = commits.find((c) => /\b(homolog\w*|staging|review|valida\w*|qa|aprova\w*)\b/i.test(c.title));
  const testCommits = commits.filter((c) => c.type === 'test').length;

  const stages = [
    {
      key: 'inicio',
      reached: true,
      reason: commits.length ? `Primeiro commit em ${fmt(commits[0].date)}` : `Repositório criado em ${fmt(repo.created_at)}`,
    },
    {
      key: 'desenvolvimento',
      reached: commits.length >= 3,
      reason: commits.length >= 3 ? `${commits.length} commits de desenvolvimento` : 'Poucos commits até agora',
    },
    {
      key: 'testes',
      reached: testFiles.length > 0 || testCommits > 0 || has(/(^|\/)(jest|vitest|playwright|cypress|karma)\.config\.\w+$/i) || has(/(^|\/)pytest\.ini$/i),
      reason: testFiles.length
        ? `${testFiles.length} arquivo(s) de teste encontrados`
        : testCommits
          ? `${testCommits} commit(s) de testes`
          : 'Nenhum teste automatizado encontrado',
    },
    {
      key: 'validacao',
      reached: workflows.length > 0 || has(/(^|\/)(\.gitlab-ci\.yml|\.travis\.yml|azure-pipelines\.yml|Jenkinsfile|bitbucket-pipelines\.yml)$/) || has(/^\.circleci\//) || !!validationMsg,
      reason: workflows.length
        ? `Pipeline de CI configurado (${workflows.length} workflow(s))`
        : validationMsg
          ? `Commit de validação: “${validationMsg.title}”`
          : 'Sem pipeline de validação detectado',
    },
    {
      key: 'producao',
      reached: !!homepage || !!repo.has_pages || deployFiles.length > 0 || !!deployWorkflow || !!deployMsg,
      reason: homepage
        ? `Publicado em ${homepage}`
        : repo.has_pages
          ? 'Publicado no GitHub Pages'
          : deployWorkflow
            ? `Workflow de deploy: ${deployWorkflow.split('/').pop()}`
            : deployFiles.length
              ? `Configuração de deploy: ${deployFiles[0].split('/').pop()}`
              : deployMsg
                ? `Commit de deploy: “${deployMsg.title}”`
                : 'Ainda não publicado',
    },
  ];

  let stage = [...stages].reverse().find((s) => s.reached).key;
  if (entry.stage && STAGE_KEYS.includes(entry.stage)) {
    stage = entry.stage;
    const idx = STAGE_KEYS.indexOf(stage);
    stages.forEach((s, i) => {
      if (i <= idx && !s.reached) {
        s.reached = true;
        s.reason += ' (definido manualmente)';
      }
    });
  }
  return { stage, stages };
}

function summarizeTypes(commits) {
  const counts = {};
  for (const c of commits) counts[c.type] = (counts[c.type] || 0) + 1;
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({ type, label: TYPE_INFO[type].label, color: TYPE_INFO[type].color, count }));
}

function summarizeContributors(commits) {
  const map = new Map();
  for (const c of commits) {
    const key = c.login || c.author;
    const cur = map.get(key) || { name: c.author, login: c.login, avatar: c.avatar, commits: 0 };
    cur.commits++;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.commits - a.commits);
}

async function buildProject(entry, ttl) {
  const full = entry.repo;
  const repo = await gh(`/repos/${full}`, { ttl });
  const branch = entry.branch || repo.default_branch;
  // falha temporária (limite da API, rede): o projeto é exibido, mas não pode substituir o que já está no banco
  let partial = false;
  const optional = (promise, fallback) =>
    promise.catch((e) => {
      if (e.status !== 404 && e.status !== 409) partial = true;
      return fallback;
    });
  const [rawCommits, tree, languages, readme] = await Promise.all([
    fetchCommits(full, branch, ttl),
    optional(gh(`/repos/${full}/git/trees/${encodeURIComponent(branch)}?recursive=1`, { ttl }), null),
    optional(gh(`/repos/${full}/languages`, { ttl }), {}),
    optional(fetchReadme(full, ttl), null),
  ]);

  const commits = rawCommits.map(parseCommit).filter((c) => c.date).sort((a, b) => new Date(a.date) - new Date(b.date));
  const files = (tree?.tree || []).filter((t) => t.type === 'blob').map((t) => t.path);
  const homepage = entry.homepage || repo.homepage || null;
  const { stage, stages } = detectStage({ repo, files, commits, homepage, entry });
  const insights = await analyzeRepo({ repo: full, branch, headSha: rawCommits[0]?.sha, files, language: repo.language });

  // projetos Fluig são identificados já no nome, em todas as telas
  const title = entry.title || repo.name;
  const isFluig = insights.product.name === 'TOTVS Fluig';

  const project = buildPayload({
    id: repo.full_name,
    repo: repo.full_name,
    owner: repo.owner?.login,
    name: isFluig && !/^fluig\s*-/i.test(title) ? `Fluig - ${title}` : title,
    description: entry.description || repo.description || '',
    url: repo.html_url,
    homepage: homepage || (repo.has_pages ? `https://${repo.owner.login.toLowerCase()}.github.io/${repo.name}/` : null),
    language: repo.language,
    languages,
    topics: repo.topics || [],
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    isPrivate: repo.private,
    archived: repo.archived,
    defaultBranch: branch,
    createdAt: repo.created_at,
    truncated: rawCommits.length >= MAX_COMMITS,
    stage,
    stages,
    screenshots: collectScreenshots({ repo: full, branch, isPrivate: repo.private, files, readme, configured: entry.screenshots }),
    hasReadme: !!readme,
    rawBase: rawBase(full, branch, repo.private),
    ...insights,
    commits,
  });
  return { project, partial, readme: readme && readmePayload(readme, repo, branch) };
}

function readmePayload(readme, repo, branch) {
  const dir = readme.path.includes('/') ? readme.path.replace(/[^/]+$/, '') : '';
  return {
    ...readme,
    rawBase: rawBase(repo.full_name, branch, repo.private) + dir,
    blobBase: `${repo.html_url}/blob/${branch}/${dir}`,
  };
}

const syncing = new Map(); // evita sincronizar o mesmo repositório duas vezes ao mesmo tempo

/** Lê o projeto do MySQL; se estiver vencido (ou em "Atualizar"), busca no GitHub e grava. */
async function getProject(entry, refresh) {
  const hash = crypto.createHash('sha1').update(JSON.stringify([DATA_VERSION, MAX_COMMITS, entry])).digest('hex');
  const stored = await db.loadProject(entry.repo);
  if (!refresh && stored?.configHash === hash && Date.now() - stored.syncedAt < TTL) return stored.project;

  const key = entry.repo.toLowerCase();
  if (!syncing.has(key)) {
    const job = buildProject(entry, refresh ? 0 : TTL)
      .then(async ({ project, readme, partial }) => {
        if (partial) {
          if (stored) throw new HttpError('o GitHub não devolveu todos os dados', 502);
          return project;
        }
        project.integrations ??= stored?.project.integrations ?? null;
        await db.saveProject(project, readme, hash);
        return project;
      })
      .finally(() => syncing.delete(key));
    syncing.set(key, job);
  }
  try {
    return await syncing.get(key);
  } catch (e) {
    if (!stored) throw e;
    console.warn(`[sync] ${entry.repo}: ${e.message} (usando os dados do banco)`);
    return stored.project;
  }
}

export function buildPayload(p) {
  const commits = p.commits;
  return {
    ...p,
    start: commits[0]?.date || p.createdAt,
    end: commits.at(-1)?.date || p.createdAt,
    commitCount: commits.length,
    typeSummary: summarizeTypes(commits),
    contributors: summarizeContributors(commits),
  };
}

// ------------------------------------------------------------ API pública

const isDemoRepo = (repo) => repo.startsWith('demo/');

/**
 * Garante que o repositório pedido na URL é um dos exibidos no app; senão, 404 sem consultar o GitHub.
 * O GTOKEN pode ler repositórios privados que não devem ficar acessíveis a quem visita o site.
 */
async function findEntry(repo) {
  const { entries } = await resolveEntries(await loadConfig(), TTL);
  const entry = entries.find((e) => e.repo.toLowerCase() === repo.toLowerCase());
  if (!entry) throw new HttpError('Projeto não encontrado.', 404);
  return entry;
}
export const requireListed = async (repo) => (isDemoRepo(repo) ? repo : (await findEntry(repo)).repo);

/** Projeto e README de um repositório listado (contexto do agente de IA). */
export async function getProjectWithReadme(repo) {
  const project = isDemoRepo(repo) ? demo.getProjects().find((p) => p.repo === repo) : await getProject(await findEntry(repo), false);
  if (!project) throw new HttpError('Projeto não encontrado.', 404);
  const readme = project.hasReadme ? await getReadme(project.repo).catch(() => null) : null;
  return { project, readme: readme?.markdown };
}

export async function listProjects({ refresh = false } = {}) {
  const config = await loadConfig();
  const ttl = refresh ? 0 : TTL;
  const { entries, warnings } = await resolveEntries(config, ttl);
  const base = { stages: STAGES, types: TYPE_INFO, agent: agentEnabled, generatedAt: new Date().toISOString() };

  if (!entries.length) {
    return { ...base, mode: 'demo', warnings, projects: demo.getProjects() };
  }

  const results = await Promise.allSettled(entries.map((e) => getProject(e, refresh)));
  const projects = [];
  results.forEach((r, i) => {
    // as etapas dos fluxos só interessam ao agente de IA, no servidor
    if (r.status === 'fulfilled') projects.push({ ...r.value, flows: (r.value.flows || []).map(({ steps, ...f }) => f) });
    else warnings.push(`${entries[i].repo}: ${r.reason.message}`);
  });
  projects.sort((a, b) => new Date(a.start) - new Date(b.start));
  return { ...base, mode: 'github', warnings, rateLimit: getRateLimit(), projects };
}

export async function getReadme(repo) {
  if (isDemoRepo(repo)) return demo.getReadme(repo);
  const stored = await db.loadReadme(repo);
  if (stored) return stored;
  const info = await gh(`/repos/${repo}`, { ttl: TTL });
  const readme = await fetchReadme(repo, TTL);
  if (!readme) throw new HttpError('Este repositório não possui README.', 404);
  return readmePayload(readme, info, info.default_branch);
}

export async function getCommitDetail(repo, sha) {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw new HttpError('SHA inválido', 400);
  if (isDemoRepo(repo)) return demo.getCommitDetail(repo, sha);
  let raw = await db.loadCommitDetail(repo, sha);
  if (!raw) {
    raw = await gh(`/repos/${repo}/commits/${sha}`, { ttl: Infinity });
    await db.saveCommitDetail(repo, raw);
  }
  const commit = parseCommit(raw);
  return { commit, explanation: explainCommitDetail(commit, raw.files || []) };
}
