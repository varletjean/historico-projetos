// Eventos de uso do site (o que os visitantes abrem e por onde navegam) e o resumo exibido no painel.
// O registro é anônimo: um código aleatório por navegador, sem IP, sem nome e sem os textos digitados.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CACHE_DIR } from './cache.js';
import { dbEnabled, loadEvents, purgeEvents, saveEvents } from './db.js';
import { HttpError } from './github.js';
import { requireListed } from './projects.js';

const DAY = 86400_000;
const RETENTION_DAYS = 180;
const MAX_BATCH = 50;
const MAX_PENDING = 5000;
const MAX_READ = 50_000; // eventos lidos por consulta: os mais recentes do período
const TZ = 'America/Sao_Paulo';
const TABS = ['timeline', 'kanban', 'cidade', 'arcade'];
const DEVICES = ['computador', 'celular', 'tablet'];

// O painel é público e qualquer um pode enviar eventos: só entram nomes e detalhes conhecidos, nunca texto livre.
const oneOf = (...list) => (v) => list.includes(v);
const SHA = (v) => /^[0-9a-f]{7,40}$/.test(v);
const HOST = (v) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) || v === 'direto';
const EVENTS = {
  session_start: { detail: HOST }, // de onde veio
  tab_view: {},
  active: {}, // value = segundos de uso ativo na aba
  project_open: { project: true },
  project_tab: { project: true, detail: oneOf('overview', 'commits', 'prints', 'readme') },
  dossier_open: { project: true },
  commit_open: { project: true, detail: SHA },
  print_open: { project: true },
  commit_search: { project: true }, // value = quantos resultados
  commit_filter: { project: true, detail: (v) => /^[a-z]{1,20}$/.test(v) },
  agent_open: { project: true },
  agent_question: { project: true, detail: oneOf('sugestao', 'livre') },
  agent_flow: { project: true },
  link_open: { project: true, detail: oneOf('github', 'site', 'commit') },
  building_focus: { project: true },
  timeline_sort: { detail: oneOf('start', 'end', 'duration', 'commits') },
  timeline_zoom: {},
  arcade_character: { detail: oneOf('taxi', 'kong', 'horse', 'pogo') },
  refresh: {},
  repeated_click: { detail: oneOf('pagina', 'janela') },
  error: { detail: oneOf('projetos', 'commit', 'readme', 'agente', 'cidade', 'arcade') },
};

// ------------------------------------------------------------ recebimento

const BOTS = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python/i;
const PER_MINUTE = 40; // envios por visitante; a página envia no máximo um a cada poucos segundos
const senders = new Map(); // ip → { minute, count }

function allowed(ip) {
  const minute = Math.floor(Date.now() / 60_000);
  for (const [k, s] of senders) if (s.minute !== minute) senders.delete(k);
  const s = senders.get(ip) || { minute, count: 0 };
  s.count++;
  senders.set(ip, s);
  return s.count <= PER_MINUTE;
}

const ID = /^[0-9a-f]{16}$/;

/** Confere o envio da página e devolve as linhas a gravar; eventos inválidos são descartados. */
export async function parseEvents(body, now = Date.now(), isListed = (repo) => requireListed(repo).then(() => true, () => false)) {
  if (!ID.test(body?.visitor) || !ID.test(body?.session) || !DEVICES.includes(body.device) || !Array.isArray(body.events)) {
    throw new HttpError('Eventos inválidos.', 400);
  }
  const listed = new Map();
  const rows = [];
  for (const e of body.events.slice(0, MAX_BATCH)) {
    const rule = typeof e?.event === 'string' && Object.hasOwn(EVENTS, e.event) && EVENTS[e.event];
    if (!rule || !TABS.includes(e.tab)) continue;
    if (rule.detail && !(typeof e.detail === 'string' && e.detail.length <= 100 && rule.detail(e.detail))) continue;
    if (rule.project) {
      if (typeof e.project !== 'string' || e.project.length > 200) continue;
      if (!listed.has(e.project)) listed.set(e.project, await isListed(e.project));
      if (!listed.get(e.project)) continue;
    }
    // o relógio do visitante pode estar errado: a página informa há quanto tempo o evento aconteceu
    const age = Math.min(DAY, Math.max(0, Number(e.age) || 0));
    rows.push({
      id: crypto.randomUUID(),
      at: Math.round(now - age),
      visitor: body.visitor,
      session: body.session,
      device: body.device,
      event: e.event,
      tab: e.tab,
      project: rule.project ? e.project : null,
      detail: rule.detail ? e.detail : null,
      value: Number.isFinite(e.value) ? Math.min(3600, Math.max(0, Math.round(e.value))) : null,
    });
  }
  return rows;
}

export async function recordEvents({ body, ip, userAgent = '' }) {
  if (BOTS.test(userAgent)) return;
  if (!allowed(ip)) throw new HttpError('Muitos eventos em pouco tempo.', 429);
  pending.push(...(await parseEvents(body)));
  if (pending.length > MAX_PENDING) pending.splice(0, pending.length - MAX_PENDING);
  await flush();
}

// ------------------------------------------------------------ armazenamento: MySQL ou, sem banco configurado, um arquivo no cache

const FILE = path.join(CACHE_DIR, 'usage.jsonl');
const pending = []; // o que ainda não foi gravado; com o banco fora do ar, espera o próximo envio
let flushing = null;
let purgedAt = 0;

const flush = () => (flushing ||= write().finally(() => (flushing = null)));

async function write() {
  if (Date.now() - purgedAt > DAY) {
    purgedAt = Date.now();
    const limit = purgedAt - RETENTION_DAYS * DAY;
    await (dbEnabled ? purgeEvents(limit) : purgeFile(limit));
  }
  while (pending.length) {
    const batch = pending.slice(0, 500);
    if (!(await (dbEnabled ? saveEvents(batch) : appendFile(batch)))) return;
    const saved = new Set(batch);
    pending.splice(0, pending.length, ...pending.filter((e) => !saved.has(e)));
  }
}

async function appendFile(rows) {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.appendFile(FILE, rows.map((r) => JSON.stringify(r) + '\n').join(''));
    return true;
  } catch (e) {
    console.warn('[uso] não foi possível gravar os eventos:', e.message);
    return false;
  }
}

async function readFile(since) {
  const text = await fs.readFile(FILE, 'utf8').catch(() => '');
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
    await fs.writeFile(`${FILE}.tmp`, rows.map((r) => JSON.stringify(r) + '\n').join(''));
    await fs.rename(`${FILE}.tmp`, FILE);
  } catch (e) {
    console.warn('[uso] não foi possível limpar os eventos antigos:', e.message);
  }
}

// ------------------------------------------------------------ resumo do painel

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

const PASSIVE = new Set(['session_start', 'tab_view', 'active', 'error']); // acontecem sem o visitante escolher um conteúdo
const isProject = (e) => e.event === 'project_open' || e.event === 'dossier_open';
const RECENT_SESSIONS = 20;
const MAX_STEPS = 80;

const countBy = (list, key) => {
  const out = new Map();
  for (const x of list) out.set(key(x), (out.get(key(x)) || 0) + 1);
  return [...out].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count);
};

/** Transforma os eventos (em ordem de data) nos números do painel. */
export function summarize(events, days, now = Date.now()) {
  const sessions = new Map();
  for (const e of events) {
    let s = sessions.get(e.session);
    if (!s) sessions.set(e.session, (s = { id: e.session, visitor: e.visitor, device: e.device, start: e.at, end: e.at, seconds: 0, events: [] }));
    s.end = e.at;
    if (e.event === 'active') s.seconds += e.value || 0;
    s.events.push(e);
  }
  const list = [...sessions.values()];
  const has = (fn) => list.filter((s) => s.events.some(fn)).length;

  const byDay = new Map();
  for (let i = days - 1; i >= 0; i--) byDay.set(dayFmt.format(now - i * DAY), 0);
  const byHour = new Array(24).fill(0);
  for (const s of list) {
    const d = dayFmt.format(s.start);
    if (byDay.has(d)) byDay.set(d, byDay.get(d) + 1);
    byHour[Number(hourFmt.format(s.start))]++;
  }

  const tabs = TABS.map((tab) => {
    const own = events.filter((e) => e.tab === tab);
    return {
      tab,
      sessions: new Set(own.map((e) => e.session)).size,
      seconds: own.reduce((s, e) => s + (e.event === 'active' ? e.value || 0 : 0), 0),
      actions: own.filter((e) => !PASSIVE.has(e.event)).length,
    };
  });

  const projects = new Map();
  for (const e of events) {
    if (!e.project) continue;
    let p = projects.get(e.project);
    if (!p) projects.set(e.project, (p = { repo: e.project, sessions: new Set(), opens: 0, commits: 0, questions: 0, links: 0 }));
    p.sessions.add(e.session);
    if (isProject(e)) p.opens++;
    if (e.event === 'commit_open') p.commits++;
    if (e.event === 'agent_question') p.questions++;
    if (e.event === 'link_open') p.links++;
  }

  const starts = events.filter((e) => e.event === 'session_start');
  return {
    days,
    totals: {
      visitors: new Set(list.map((s) => s.visitor)).size,
      sessions: list.length,
      seconds: list.length ? Math.round(list.reduce((s, x) => s + x.seconds, 0) / list.length) : 0,
      idle: list.length - has((e) => !PASSIVE.has(e.event)),
    },
    byDay: [...byDay].map(([day, count]) => ({ day, count })),
    byHour,
    depth: [
      { key: 'visit', count: list.length },
      { key: 'project', count: has(isProject) },
      { key: 'commit', count: has((e) => e.event === 'commit_open') },
      { key: 'agent', count: has((e) => e.event === 'agent_question') },
      { key: 'link', count: has((e) => e.event === 'link_open') },
    ],
    tabs,
    projects: [...projects.values()]
      .map((p) => ({ ...p, sessions: p.sessions.size }))
      .sort((a, b) => b.sessions - a.sessions || b.opens + b.commits - (a.opens + a.commits)),
    actions: countBy(events.filter((e) => !PASSIVE.has(e.event) && e.event !== 'repeated_click'), (e) => e.event),
    friction: {
      errors: countBy(events.filter((e) => e.event === 'error'), (e) => e.detail),
      repeatedClicks: countBy(events.filter((e) => e.event === 'repeated_click'), (e) => e.tab),
      emptySearches: events.filter((e) => e.event === 'commit_search' && e.value === 0).length,
    },
    origins: countBy(starts, (e) => e.detail).slice(0, 8),
    devices: countBy(list, (s) => s.device),
    recent: list
      .sort((a, b) => b.end - a.end)
      .slice(0, RECENT_SESSIONS)
      .map((s) => {
        const steps = s.events.filter((e) => e.event !== 'active');
        return {
          // só um pedaço dos códigos: o bastante para reconhecer o mesmo visitante na lista
          id: s.id.slice(0, 8),
          visitor: s.visitor.slice(0, 4),
          device: s.device,
          start: s.start,
          seconds: s.seconds,
          hidden: Math.max(0, steps.length - MAX_STEPS),
          steps: steps.slice(0, MAX_STEPS).map(({ at, event, tab, project, detail, value }) => ({ at, event, tab, project, detail, value })),
        };
      }),
  };
}

const PERIODS = [7, 30, 90];

export async function usageReport(query) {
  const days = PERIODS.includes(Number(query)) ? Number(query) : 30;
  const now = Date.now();
  const since = startOfDay(now - (days - 1) * DAY);
  const rows = dbEnabled ? await loadEvents(since, MAX_READ) : (await readFile(since)).slice(-MAX_READ);
  if (!rows) throw new HttpError('O banco de dados não respondeu. Tente de novo em instantes.', 503);
  return { ...summarize(rows, days, now), truncated: rows.length === MAX_READ };
}

/** Meia-noite do dia no fuso do painel, para o primeiro dia do gráfico não vir pela metade. */
function startOfDay(t) {
  const day = dayFmt.format(t);
  let start = Math.floor(t / 3600_000) * 3600_000;
  while (dayFmt.format(start - 1) === day) start -= 3600_000;
  return start;
}
