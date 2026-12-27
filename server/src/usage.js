// Eventos de uso do site (o que os visitantes abrem e por onde navegam) e o resumo exibido no painel.
// Também guarda o aparelho, o IP e a localização aproximada de cada sessão, e as conversas com a IA da recepção.
// O resumo público não traz IP, cidade nem conversas: isso exige a chave USAGE_KEY.
import crypto from 'node:crypto';
import { cleanIp, locate } from './geo.js';
import { HttpError } from './github.js';
import { createLog } from './log.js';
import { requireListed } from './projects.js';
import { parseUserAgent } from './userAgent.js';

const DAY = 86400_000;
const MAX_BATCH = 50;
const MAX_READ = 50_000; // eventos lidos por consulta: os mais recentes do período
const TZ = 'America/Sao_Paulo';
const TABS = ['timeline', 'kanban', 'cidade', 'arcade'];
const DEVICES = ['computador', 'celular', 'tablet'];

const events = createLog('usage_events', 'usage.jsonl');
const sessions = createLog('usage_sessions', 'usage-sessions.jsonl');
const chats = createLog('agent_logs', 'agent-logs.jsonl');
const known = new Set(); // sessões já enviadas para gravação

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

const SCREEN = (v) => Number.isInteger(v) && v >= 100 && v <= 20_000;

/** O aparelho e a origem de uma sessão: navegador, sistema, tela, IP e localização aproximada. */
export function describeSession({ body, ip, userAgent }, now = Date.now()) {
  const { width, height, ratio } = body.screen || {};
  ip = cleanIp(ip);
  return {
    session: body.session,
    at: now,
    visitor: body.visitor,
    ...parseUserAgent(userAgent, { device: body.device, brave: body.brave === true }),
    screen: SCREEN(width) && SCREEN(height) ? `${width}x${height}` : null,
    pixel_ratio: Number.isFinite(ratio) && ratio > 0 && ratio <= 10 ? Math.round(ratio * 100) / 100 : null,
    ip,
    ...(locate(ip) || { country: null, region: null, city: null, latitude: null, longitude: null }),
  };
}

export async function recordEvents({ body, ip, userAgent = '' }) {
  if (BOTS.test(userAgent)) return;
  if (!allowed(ip)) throw new HttpError('Muitos eventos em pouco tempo.', 429);
  const rows = await parseEvents(body);
  if (!rows.length) return;
  const session = describeSession({ body, ip, userAgent });
  for (const r of rows) r.device = session.device;
  const saving = [events.add(...rows)];
  // cada sessão é gravada uma vez; depois de reiniciar o servidor, a repetição é ignorada na gravação ou na leitura
  if (!known.has(session.session)) {
    if (known.size >= 5000) known.clear();
    known.add(session.session);
    saving.push(sessions.add(session));
  }
  await Promise.all(saving);
}

/** Guarda uma pergunta feita à IA e a resposta (ou o erro). Não atrasa nem derruba a resposta ao visitante. */
export function recordChat({ usage, ip, project, question, answer = null, error = null, ms }) {
  const id = (v) => (typeof v === 'string' && ID.test(v) ? v : null);
  chats
    .add({
      id: crypto.randomUUID(), at: Date.now(), visitor: id(usage?.visitor), session: id(usage?.session), ip: cleanIp(ip),
      project, question, answer, error: error?.slice(0, 255) ?? null, ms,
    })
    .catch((e) => console.warn('[uso] conversa não registrada:', e.message));
}

// ------------------------------------------------------------ acesso aos dados pessoais

const KEY = (process.env.USAGE_KEY || '').trim();
const MAX_FAILURES = 10; // chaves erradas por minuto, por IP
const failures = new Map(); // ip → { minute, count }
const sha = (v) => crypto.createHash('sha256').update(v).digest();

/** O painel é público; IP, cidade e conversas só aparecem para quem tem a chave de administrador. */
export function isAdmin(key, ip) {
  if (!key) return false;
  const minute = Math.floor(Date.now() / 60_000);
  for (const [k, f] of failures) if (f.minute !== minute) failures.delete(k);
  const f = failures.get(ip) || { minute, count: 0 };
  if (f.count >= MAX_FAILURES) throw new HttpError('Muitas tentativas. Espere um minuto.', 429);
  // a página envia a chave codificada, porque cabeçalhos HTTP não aceitam acentos
  if (KEY && crypto.timingSafeEqual(sha(key), sha(encodeURIComponent(KEY)))) return true;
  f.count++;
  failures.set(ip, f);
  throw new HttpError(KEY ? 'Chave incorreta.' : 'A chave USAGE_KEY não foi definida no servidor.', 401);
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

const UNKNOWN = 'desconhecido';
const RECENT_CHATS = 100;

/**
 * Transforma os eventos (em ordem de data) nos números do painel.
 * `details` são as linhas de usage_sessions e `talks` as de agent_logs; IP, cidade e conversas só saem com `admin`.
 */
export function summarize(events, days, now = Date.now(), { details = [], talks = [], admin = false } = {}) {
  const info = new Map();
  for (const d of details) if (!info.has(d.session)) info.set(d.session, d.country ? d : { ...d, ...locate(d.ip) });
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
    browsers: countBy(list, (s) => info.get(s.id)?.browser || UNKNOWN),
    systems: countBy(list, (s) => info.get(s.id)?.os || UNKNOWN),
    screens: countBy(list, (s) => info.get(s.id)?.screen || UNKNOWN).slice(0, 10),
    countries: countBy(list, (s) => info.get(s.id)?.country || UNKNOWN).slice(0, 10),
    admin,
    ...(admin && {
      cities: countBy(list, (s) => {
        const d = info.get(s.id);
        return d?.country ? [d.city, d.region, d.country].filter(Boolean).join(', ') : UNKNOWN;
      }).slice(0, 15),
      chatCount: talks.length,
      chats: talks.slice(-RECENT_CHATS).reverse().map((c) => {
        const place = info.get(c.session) || locate(c.ip);
        return {
          id: c.id, at: c.at, visitor: c.visitor?.slice(0, 4) || null, ip: c.ip, project: c.project,
          question: c.question, answer: c.answer, error: c.error, ms: c.ms,
          city: place?.city || null, region: place?.region || null, country: place?.country || null,
        };
      }),
    }),
    recent: list
      .sort((a, b) => b.end - a.end)
      .slice(0, RECENT_SESSIONS)
      .map((s) => {
        const steps = s.events.filter((e) => e.event !== 'active');
        const d = info.get(s.id);
        return {
          // só um pedaço dos códigos: o bastante para reconhecer o mesmo visitante na lista
          id: s.id.slice(0, 8),
          visitor: s.visitor.slice(0, 4),
          device: s.device,
          browser: d?.browser || null,
          browserVersion: d?.browser_version || null,
          os: d?.os || null,
          osVersion: d?.os_version || null,
          screen: d?.screen || null,
          pixelRatio: d?.pixel_ratio || null,
          country: d?.country || null,
          ...(admin && d && { ip: d.ip, city: d.city, region: d.region, latitude: d.latitude, longitude: d.longitude }),
          start: s.start,
          seconds: s.seconds,
          hidden: Math.max(0, steps.length - MAX_STEPS),
          steps: steps.slice(0, MAX_STEPS).map(({ at, event, tab, project, detail, value }) => ({ at, event, tab, project, detail, value })),
        };
      }),
  };
}

const PERIODS = [7, 30, 90];

export async function usageReport(query, admin = false) {
  const days = PERIODS.includes(Number(query)) ? Number(query) : 30;
  const now = Date.now();
  const since = startOfDay(now - (days - 1) * DAY);
  const [rows, details, talks] = await Promise.all([
    events.read(since, MAX_READ),
    sessions.read(since - DAY, MAX_READ), // uma sessão pode ter começado antes do período
    admin ? chats.read(since, MAX_READ) : [],
  ]);
  if (!rows || !details || !talks) throw new HttpError('O banco de dados não respondeu. Tente de novo em instantes.', 503);
  return { ...summarize(rows, days, now, { details, talks, admin }), truncated: rows.length === MAX_READ };
}

/** Meia-noite do dia no fuso do painel, para o primeiro dia do gráfico não vir pela metade. */
function startOfDay(t) {
  const day = dayFmt.format(t);
  let start = Math.floor(t / 3600_000) * 3600_000;
  while (dayFmt.format(start - 1) === day) start -= 3600_000;
  return start;
}
