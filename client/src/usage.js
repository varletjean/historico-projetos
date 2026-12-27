// Registro de como o site é usado; o painel da aba Uso mostra o resultado.
// Envia o que foi aberto, quando e em qual aba, e o tamanho da tela. O texto das buscas não é enviado;
// as perguntas à IA são guardadas pelo servidor, ligadas à sessão por usageIds().
import { sendUsage } from './api.js';

export const PANEL = 'uso'; // consultar o painel não conta como uso do site

const SESSION_GAP = 30 * 60_000; // sem atividade por mais tempo que isso, começa outra sessão
const IDLE = 60_000; // sem mexer na página, o tempo para de contar
const TICK = 5_000;
const SEND_EVERY = 10_000;
const MAX_QUEUE = 20;
const VISITOR_KEY = 'usage-visitor';
const SESSION_KEY = 'usage-session';

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
const read = (storage, key) => {
  try {
    return window[storage].getItem(key);
  } catch {
    return null; // armazenamento bloqueado
  }
};
const write = (storage, key, value) => {
  try {
    window[storage].setItem(key, value);
  } catch {
    /* sem armazenamento: vale só enquanto a página estiver aberta */
  }
};

let tab = null;
let visitor = null;
let session = null; // { id, last }
let referrer = null;
let queue = [];
let seconds = 0; // tempo ativo na aba atual ainda não enviado
let lastTime = 0;
let lastInput = 0;

function device() {
  if (!window.matchMedia?.('(pointer: coarse)').matches) return 'computador';
  return Math.min(screen.width, screen.height) < 600 ? 'celular' : 'tablet';
}

/** Tamanho da tela em pixels CSS (o que o site enxerga) e a escala do sistema. */
const screenSize = () => ({ width: Math.round(screen.width), height: Math.round(screen.height), ratio: window.devicePixelRatio });

/** Códigos que ligam uma conversa com a IA à sessão do visitante. */
export const usageIds = () => ({ visitor, session: session?.id });

function origin() {
  const from = referrer;
  referrer = null; // só a primeira sessão da página veio de lá
  try {
    const { hostname, host } = new URL(from);
    if (host !== location.host && hostname.includes('.')) return hostname.replace(/^www\./, '');
  } catch {
    /* sem origem */
  }
  return 'direto';
}

function push(event, data) {
  lastTime = Math.max(Date.now(), lastTime + 1); // horários distintos preservam a ordem dos eventos
  queue.push({ event, tab, time: lastTime, ...data });
}

/** Garante uma sessão ativa, criando outra depois de muito tempo parado. */
function touch() {
  const now = Date.now();
  if (!session || now - session.last > SESSION_GAP) {
    flush(); // o que está na fila pertence à sessão anterior
    session = { id: newId(), last: now };
    push('session_start', { detail: origin() });
    push('tab_view');
  }
  session.last = now;
  write('sessionStorage', SESSION_KEY, JSON.stringify(session));
}

export function track(event, { project, detail, value } = {}) {
  if (!tab || tab === PANEL) return;
  touch();
  push(event, { project: project?.repo, detail, value });
  if (queue.length >= MAX_QUEUE) flush();
}

function keepTime() {
  if (!seconds) return;
  push('active', { value: seconds });
  seconds = 0;
}

/** Envia o que está na fila; uma falha aqui nunca atrapalha quem está usando o site. */
export async function flush() {
  keepTime();
  if (!queue.length || !session) return;
  const now = Date.now();
  const events = queue.map(({ time, ...e }) => ({ ...e, age: Math.max(0, now - time) }));
  queue = [];
  await sendUsage({ visitor, session: session.id, device: device(), screen: screenSize(), brave: !!navigator.brave, events }).catch(() => {});
}

export function setUsageTab(next) {
  if (next === tab) return;
  keepTime(); // o tempo acumulado é da aba que está saindo
  tab = next;
  if (tab === PANEL) return;
  const before = session?.id;
  touch();
  if (session.id === before) push('tab_view'); // uma sessão nova já registra a aba
}

const CLICKABLE = 'button, a, input, select, textarea, label, summary, canvas, figure, [role="button"], .tl-bar, .lightbox';
let clicks = [];

/** Vários cliques seguidos em algo que não responde: sinal de que a pessoa esperava uma ação ali. */
function watchClicks(e) {
  if (!(e.target instanceof Element) || e.target.closest(CLICKABLE) || e.target.matches('.modal-backdrop')) return;
  const now = Date.now();
  clicks = clicks.filter((c) => now - c.t < 1500 && Math.hypot(c.x - e.clientX, c.y - e.clientY) < 30);
  clicks.push({ t: now, x: e.clientX, y: e.clientY });
  if (clicks.length === 4) track('repeated_click', { detail: e.target.closest('.modal') ? 'janela' : 'pagina' });
}

export function startUsage() {
  visitor = read('localStorage', VISITOR_KEY);
  if (!/^[0-9a-f]{16}$/.test(visitor || '')) {
    visitor = newId();
    write('localStorage', VISITOR_KEY, visitor);
  }
  try {
    const saved = JSON.parse(read('sessionStorage', SESSION_KEY));
    if (/^[0-9a-f]{16}$/.test(saved?.id) && saved.last > 0) session = saved;
  } catch {
    /* sessão nova */
  }
  referrer = document.referrer;

  const active = () => {
    lastInput = Date.now();
  };
  active();
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart']) window.addEventListener(type, active, { passive: true, capture: true });
  document.addEventListener('click', watchClicks, true);

  setInterval(() => {
    if (!tab || tab === PANEL || document.hidden || Date.now() - lastInput > IDLE) return;
    touch();
    seconds += TICK / 1000;
  }, TICK);
  setInterval(flush, SEND_EVERY);
  // ao sair ou trocar de aba do navegador, pode ser a última chance de enviar
  document.addEventListener('visibilitychange', () => document.hidden && flush());
  window.addEventListener('pagehide', flush);
}
