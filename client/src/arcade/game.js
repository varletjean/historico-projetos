// "Sobe & Desce" — jogo original em pixel-art (Canvas 2D).
// Rua: o personagem espera, chama um táxi e vai até o prédio escolhido.
// Prédio: cada andar é um commit; secretárias e estagiários entregam a pilha de papéis (detalhes do commit).

const FH = 44; // altura de um andar (pixels virtuais)
const CH = 28; // altura de um andar visto por fora (escalada do gorila)
const WALK = 62;
const NPC_SPEED = 40;
const BUILDING_W = 212; // largura máxima de um andar por dentro: poucos passos da porta ao elevador

// Personagens jogáveis
export const CHARACTERS = ['taxi', 'kong', 'horse', 'pogo'];
const SPEED = { taxi: 1, kong: 2.2, horse: 2.8, pogo: 1.7 }; // multiplicador do passo na rua
const INSIDE_SPEED = { taxi: 1, horse: 1.5, pogo: 1.15 };
const TOP_H = { taxi: 22, kong: 31, horse: 31, pogo: 32 }; // altura do sprite (para balões)
const GO_LINE = { kong: 'UH! UH!', horse: 'Iiirrá!', pogo: 'Boing!' };

const PAL = {
  player: { hair: '#3b2a20', skin: '#f2c29b', shirt: '#14b8a6', shade: '#0f766e', legs: '#334155', shoes: '#111827', acc: '#fb923c' },
  secretaria: { hair: '#7c2d12', skin: '#e8b48f', shirt: '#a855f7', shade: '#7e22ce', legs: '#1e293b', shoes: '#be123c', acc: '#111827' },
  estagiario: { hair: '#111827', skin: '#c68a5e', shirt: '#22c55e', shade: '#15803d', legs: '#475569', shoes: '#f8fafc', acc: '#ef4444' },
};
const BUILD_COLORS = ['#3b3f6b', '#46395f', '#2f4a5c', '#4a3a4f', '#33465e', '#3d3557'];
const ACCENTS = ['#f97316', '#22d3ee', '#a3e635', '#f472b6', '#facc15', '#818cf8'];
const GIVE_LINES = {
  secretaria: ['Relatório do commit!', 'Assine aqui, por favor!', 'Chegou a papelada!'],
  estagiario: ['Trouxe os papéis!', 'Tá tudo aqui, chefe!', 'Imprimi o diff!'],
};

function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shade = (hex, f) => '#' + [1, 3, 5].map((i) => clamp(Math.round(parseInt(hex.slice(i, i + 2), 16) * f), 0, 255).toString(16).padStart(2, '0')).join('');
const fmt = (d) => new Date(d).toLocaleDateString('pt-BR');

export function createArcade(container, projects, cb = {}) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;image-rendering:pixelated';
  canvas.tabIndex = 0;
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const buf = document.createElement('canvas');
  const g = buf.getContext('2d');

  let W = 320;
  let H = 240;
  let ps = 1; // pixels de tela por pixel virtual
  let scale = 1;
  let sky = null;
  let texts = [];
  let offX = 0; // deslocamento horizontal do que está sendo desenhado (prédio centralizado na tela)
  let paused = false;
  let resumeAt = 0; // ignora teclas logo após fechar um modal (ex.: o Esc que fechou o modal)
  let time = 0;

  // ---------------------------------------------------------- desenho básico
  const R = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const T = (str, x, y, o = {}) => texts.push({ str: String(str), x: x + offX, y, size: 5, color: '#fff', align: 'left', ...o });
  const charW = (size) => size * 0.62;

  function flushTexts() {
    ctx.save();
    ctx.textBaseline = 'top';
    for (const t of texts) {
      ctx.font = `${t.bold === false ? '' : '700 '}${t.size * ps}px ui-monospace, "Cascadia Code", Consolas, monospace`;
      let s = t.str;
      if (t.maxW) {
        const max = t.maxW * ps;
        if (ctx.measureText(s).width > max) {
          while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
          s += '…';
        }
      }
      ctx.textAlign = t.align;
      if (t.shadow !== false) {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillText(s, t.x * ps + ps * 0.5, t.y * ps + ps * 0.5);
      }
      ctx.fillStyle = t.color;
      ctx.fillText(s, t.x * ps, t.y * ps);
    }
    ctx.restore();
    texts = [];
  }

  function balloon(x, y, str, size = 5) {
    const w = Math.ceil(str.length * charW(size) + 8);
    const h = size + 6;
    const bx = Math.round(clamp(x - w / 2, 2 - offX, W - w - 2 - offX));
    const by = Math.round(y - h - 4);
    R(bx - 1, by, w + 2, h, '#111827');
    R(bx, by - 1, w, h + 2, '#111827');
    R(bx, by, w, h, '#fffbeb');
    R(x - 2, by + h, 4, 2, '#fffbeb');
    R(x - 1, by + h + 2, 2, 2, '#fffbeb');
    T(str, bx + w / 2, by + 3, { size, color: '#111827', align: 'center', shadow: false });
  }

  function drawPerson(x, y, kind, o = {}) {
    const c = PAL[kind];
    const dir = o.dir || 1;
    const step = o.walking ? (Math.floor(o.anim * 8) % 2 ? 1 : -1) : 0;
    const bob = o.walking ? 0 : Math.round(Math.sin(time * 2 + (o.seed || 0)) * 0.4);
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(dir, 1);
    if (o.alpha != null) g.globalAlpha = o.alpha;
    // pernas e sapatos
    if (kind === 'secretaria') {
      R(-3 + step, -6, 2, 5, c.skin);
      R(1 - step, -6, 2, 5, c.skin);
      R(-4, -8, 8, 3, c.legs);
    } else {
      R(-3 + step, -7, 2, 6, c.legs);
      R(1 - step, -7, 2, 6, c.legs);
    }
    R(-3 + step, -1, 3, 1, c.shoes);
    R(1 - step, -1, 3, 1, c.shoes);
    // corpo
    R(-3, -14 + bob, 6, 7, c.shirt);
    R(-3, -14 + bob, 1, 7, c.shade);
    // cabeça
    R(-3, -20 + bob, 6, 6, c.skin);
    R(-3, -21 + bob, 6, 2, c.hair);
    R(-3, -20 + bob, 2, 3, c.hair);
    R(1, -18 + bob, 1, 1, '#111827');
    // braços / papéis
    if (o.carry) {
      const wob = Math.round(Math.sin(time * 9 + (o.seed || 0)) * 0.6);
      R(1, -12 + bob, 4, 2, c.shade);
      R(3, -18 + bob + wob, 7, 6, '#f8fafc');
      R(3, -16 + bob + wob, 7, 1, '#cbd5e1');
      R(3, -14 + bob + wob, 7, 1, '#cbd5e1');
      R(4, -19 + bob + wob, 6, 1, '#e2e8f0');
    } else {
      const swing = o.walking ? -step : 0;
      R(-1 + swing, -13 + bob, 2, 5, c.shade);
      R(-1 + swing, -8 + bob, 2, 1, c.skin);
    }
    // acessórios
    if (kind === 'player') {
      R(-3, -22 + bob, 6, 1, c.acc);
      R(-1, -19 + bob, 2, 3, c.acc);
    } else if (kind === 'secretaria') {
      R(-6, -22 + bob, 3, 3, c.hair);
      R(0, -18 + bob, 3, 1, '#1f2937');
    } else if (kind === 'estagiario') {
      R(-3, -22 + bob, 6, 2, c.acc);
      R(3, -21 + bob, 3, 1, c.acc);
      R(-1, -12 + bob, 2, 2, '#facc15');
    }
    g.restore();
  }

  /** Agente de IA da recepção: capivara de fone, com uma tangerina na cabeça, atrás do balcão. */
  function drawAgent(x, y) {
    const breath = Math.round(Math.sin(time * 1.6) * 0.6);
    const blink = time % 3.8 < 0.18;
    const chew = Math.sin(time * 5) > 0.3 ? 1 : 0;
    const FUR = '#a8744a';
    const DARK = '#80532f';
    g.save();
    g.translate(Math.round(x) + 2, Math.round(y));
    g.globalAlpha = 0.16 + Math.sin(time * 3) * 0.05;
    R(-15, -29, 26, 28, '#22d3ee');
    g.globalAlpha = 1;
    R(-8, -15, 19, 14, DARK); // corpo
    R(-8, -15, 17, 3, FUR);
    g.translate(0, breath);
    R(3, -26, 3, 3, DARK); // orelha
    R(4, -25, 1, 1, '#4a2c17');
    R(-11, -24, 17, 12, FUR); // cabeça
    R(-10, -24, 15, 1, '#c08a5c');
    R(-14, -21, 5, 9, FUR); // focinho quadrado
    R(-14, -21, 5, 1, '#c08a5c');
    R(-15, -20, 2, 3, '#3b2416');
    R(-14, -14 + chew, 6, 1, '#5b3a22'); // boca mastigando
    R(-7, -20, 3, 1, '#2b1a10'); // olhar tranquilo
    if (!blink) R(-7, -19, 2, 1, '#2b1a10');
    R(-1, -25, 2, 5, '#0e7490'); // fone com microfone
    R(-2, -20, 5, 5, '#22d3ee');
    R(-1, -19, 3, 3, '#0c1a33');
    R(-6, -16, 4, 1, '#67e8f9');
    R(-8, -17, 2, 2, '#f472b6');
    R(-8, -28, 5, 4, '#fb923c'); // tangerina
    R(-7, -28, 2, 1, '#fdba74');
    R(-5, -29, 2, 1, '#22c55e');
    g.restore();
  }

  function drawHorseRider(x, y, o = {}) {
    const dir = o.dir || 1;
    const ph = o.walking ? Math.floor(o.anim * 12) % 4 : -1;
    const bob = ph === 1 || ph === 3 ? -1 : 0;
    const HC = '#8b5a2b';
    const HD = '#6b4220';
    const MN = '#2b1a10';
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(dir, 1);
    if (o.alpha != null) g.globalAlpha = o.alpha;
    // pernas (galope)
    const OFF = [-2, 0, 2, 0];
    [[-6, 0], [-4, 2], [2, 1], [4, 3]].forEach(([lx, k]) => {
      const off = ph < 0 ? 0 : OFF[(ph + k) % 4];
      const lift = off !== 0 ? 1 : 0;
      R(lx + off, -7 + bob, 2, 6 - lift, k % 2 ? HD : HC);
      R(lx + off, -1 - lift, 2, 1, '#1f1308');
    });
    // corpo, pescoço e cabeça
    R(-7, -13 + bob, 13, 7, HC);
    R(-7, -7 + bob, 13, 1, HD);
    R(4, -18 + bob, 3, 6, HC);
    R(5, -21 + bob, 6, 4, HC);
    R(9, -19 + bob, 3, 3, HD);
    R(11, -18 + bob, 1, 1, '#111827');
    R(7, -20 + bob, 1, 1, '#111827');
    R(5, -23 + bob, 2, 2, HC);
    R(3, -20 + bob, 2, 8, MN);
    R(-9, -13 + bob, 2, 2, MN);
    R(-10, -11 + bob + (ph >= 0 ? ph % 2 : 0), 2, 6, MN);
    // sela e rédea
    R(-3, -14 + bob, 6, 2, '#7f1d1d');
    R(-2, -12 + bob, 1, 3, '#fbbf24');
    g.globalAlpha = 1;
    drawPerson(-1, -8 + bob, 'player', { dir: 1, alpha: o.alpha, seed: o.seed, carry: false });
    if (o.alpha != null) g.globalAlpha = o.alpha;
    R(1, -14 + bob, 6, 1, '#451a03');
    g.restore();
  }

  function drawPogo(x, y, o = {}) {
    const dir = o.dir || 1;
    const amp = o.small ? 2 : o.walking ? 7 : 4;
    const b = Math.round(Math.abs(Math.sin(time * (o.walking ? 9 : 6) + (o.seed || 0))) * amp);
    const tip = -b;
    const pogoPart = (fn) => {
      g.save();
      g.translate(Math.round(x), Math.round(y));
      g.scale(dir, 1);
      if (o.alpha != null) g.globalAlpha = o.alpha;
      fn();
      g.restore();
    };
    pogoPart(() => {
      R(-1, tip - 4, 2, 4, '#9ca3af');
      R(-1, tip - 3, 2, 1, '#4b5563');
      R(-1, tip - 1, 2, 1, '#111827');
      R(-4, tip - 6, 8, 2, '#ef4444');
      if (b === 0) R(-3, 0, 6, 1, 'rgba(0,0,0,0.35)');
    });
    drawPerson(x, y + tip - 5, 'player', { dir, alpha: o.alpha, seed: o.seed });
    pogoPart(() => {
      R(1, tip - 19, 1, 14, '#e5e7eb');
      R(-2, tip - 19, 7, 1, '#111827');
      R(4, tip - 19, 1, 2, '#ef4444');
    });
  }

  function drawKong(x, y, o = {}) {
    const dir = o.dir || 1;
    const F = '#3b2a20';
    const D = '#24170f';
    const C = '#6b4f3a';
    const S = '#b08968';
    const pose = o.pose || 'walk';
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(dir, 1);
    if (o.alpha != null) g.globalAlpha = o.alpha;
    if (pose === 'walk') {
      const step = o.walking ? (Math.floor(o.anim * 6) % 2 ? 1 : -1) : 0;
      const br = o.walking ? 0 : Math.round(Math.sin(time * 2) * 0.5);
      R(-12 - step, -19 + br, 4, 16, F); // braço de trás
      R(-13 - step, -3, 5, 3, D);
      R(-7 + step, -8, 4, 8, F); // pernas
      R(1 - step, -8, 4, 8, F);
      R(-8 + step, -1, 5, 1, D);
      R(1 - step, -1, 5, 1, D);
      R(-10, -23 + br, 17, 15, F); // corpo
      R(-10, -23 + br, 17, 2, D);
      R(-2, -20 + br, 8, 9, C);
      R(3, -30 + br, 9, 9, F); // cabeça
      R(6, -27 + br, 6, 6, S);
      R(5, -28 + br, 7, 1, D);
      R(8, -26 + br, 1, 1, '#111827');
      R(10, -26 + br, 1, 1, '#111827');
      R(8, -23 + br, 3, 1, D);
      R(6 + step, -20 + br, 4, 17, F); // braço da frente
      R(5 + step, -3, 6, 3, D);
    } else {
      // agarrado à parede (à direita), escalando ou enfiando a mão na janela
      const a = Math.floor(o.climbAnim || 0) % 2 ? 3 : -3;
      const grab = pose === 'grab';
      R(-6, -9, 4, 7, F);
      R(-3, -4 + a / 3, 9, 3, F);
      R(4, -5 + a / 3, 3, 4, D);
      R(-9, -26, 15, 18, F);
      R(-9, -26, 2, 18, D);
      R(-1, -23, 7, 11, C);
      R(1, -33, 9, 9, F);
      R(5, -30, 6, 6, S);
      R(4, -31, 7, 1, D);
      R(8, -29, 1, 1, '#111827');
      R(10, -29, 1, 1, '#111827');
      R(7, -26, 3, 1, D);
      if (grab) {
        R(3, -40, 4, 16, F); // braço de trás segura a parede
        R(3, -42, 5, 3, D);
        const ext = Math.round((o.grab || 0) * 9);
        R(5, -21, 6 + ext, 4, F);
        R(10 + ext, -22, 4, 6, D);
        if (o.carry) {
          const wob = Math.round(Math.sin(time * 14) * 0.6);
          R(9 + ext, -27 + wob, 8, 6, '#f8fafc');
          R(9 + ext, -25 + wob, 8, 1, '#cbd5e1');
          R(10 + ext, -28 + wob, 7, 1, '#e2e8f0');
        }
      } else {
        R(3, -40 + a, 4, 16, F);
        R(3, -42 + a, 5, 3, D);
        R(6, -36 - a, 4, 14, F);
        R(6, -38 - a, 5, 3, D);
      }
    }
    g.restore();
  }

  function drawPlayer(x, y, o = {}) {
    if (character === 'horse') drawHorseRider(x, y, o);
    else if (character === 'pogo') drawPogo(x, y, o);
    else if (character === 'kong') drawKong(x, y, o);
    else drawPerson(x, y, 'player', o);
  }

  function drawTaxi(x, y, dir) {
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(dir, 1);
    R(-12, -4, 5, 4, '#0b0b10');
    R(7, -4, 5, 4, '#0b0b10');
    R(-10, -3, 1, 1, '#9ca3af');
    R(9, -3, 1, 1, '#9ca3af');
    R(-17, -10, 34, 7, '#facc15');
    R(-17, -10, 34, 1, '#fde68a');
    for (let i = 0; i < 34; i += 2) R(-17 + i, -7, 1, 1, (i / 2) % 2 ? '#111827' : '#f8fafc');
    for (let i = 1; i < 34; i += 2) R(-17 + i, -6, 1, 1, ((i - 1) / 2) % 2 ? '#f8fafc' : '#111827');
    R(-9, -15, 18, 5, '#facc15');
    R(-8, -14, 7, 3, '#93c5fd');
    R(1, -14, 7, 3, '#93c5fd');
    R(-3, -18, 7, 3, '#fff7c2');
    R(16, -9, 1, 2, '#fffbeb');
    R(-17, -9, 1, 2, '#ef4444');
    g.globalAlpha = 0.18;
    g.fillStyle = '#fff7c2';
    g.beginPath();
    g.moveTo(17, -8);
    g.lineTo(42, -14);
    g.lineTo(42, 0);
    g.closePath();
    g.fill();
    g.restore();
  }

  // ---------------------------------------------------------- dados
  let bx = 120;
  const buildings = projects.map((p, i) => {
    const seed = strHash(p.id);
    const w = 72 + Math.floor(hash(seed) * 3) * 10;
    const b = { i, p, seed, x: bx, w, h: 60, n: p.commits.length, color: BUILD_COLORS[seed % BUILD_COLORS.length], accent: ACCENTS[(seed >> 3) % ACCENTS.length], door: 0 };
    bx += w + 28;
    return b;
  });
  const streetW = bx + 60;
  const readSets = new Map(projects.map((p) => [p.id, new Set()]));

  const street = {
    camX: 0,
    follow: true,
    player: { x: 64, dir: 1, visible: true, alpha: 1, walking: false, anim: 0 },
    taxi: null,
    seq: null,
    hover: -1,
    balloonT: 0,
  };
  let scene = 'street'; // 'street' | 'inside' | 'climb'
  let inside = null;
  let climb = null;
  let briefing = null; // projeto cujo dossiê ainda precisa ser exibido (abre quando a tela clareia)
  let character = CHARACTERS.includes(cb.character) ? cb.character : 'taxi';

  // ---------------------------------------------------------- som
  const play = (name) => cb.sound?.play(name);
  const STEP_FX = { taxi: 'step', horse: 'clop', kong: 'stomp', pogo: 'boing' };
  const STEP_RATE = { taxi: 4, horse: 7, kong: 3, pogo: 9 / Math.PI }; // pula-pula: acompanha o quique
  let stepTick = -1;
  function walkSound(walking) {
    if (!walking) {
      stepTick = -1;
      return;
    }
    const tick = Math.floor(time * STEP_RATE[character]);
    if (tick !== stepTick) {
      stepTick = tick;
      play(STEP_FX[character]);
    }
  }
  let fade = null; // { t, dir: 1 escurecendo | -1 clareando, then }
  let toast = null;

  // ---------------------------------------------------------- tamanho
  function resize() {
    const cw = Math.max(200, container.clientWidth);
    const ch = Math.max(200, container.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scale = Math.max(1, Math.round(ch / 260));
    W = Math.ceil(cw / scale);
    H = Math.ceil(ch / scale);
    ps = scale * dpr;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    buf.width = W;
    buf.height = H;
    for (const b of buildings) b.h = Math.round(Math.min(H - 90, 58 + Math.log2(1 + b.n) * 16));
    sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#120a2a');
    sky.addColorStop(0.55, '#3b1d5a');
    sky.addColorStop(0.85, '#9d3f62');
    sky.addColorStop(1, '#f08a4b');
  }

  // ---------------------------------------------------------- entrada
  const keys = { left: false, right: false, up: false, down: false };
  const just = new Set();
  const KEYMAP = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ' ': 'action', Enter: 'action', Escape: 'exit' };

  function press(name, down) {
    if (paused && down) return;
    if (name in keys) {
      if (down && !keys[name]) just.add(name);
      keys[name] = down;
    } else if (down) just.add(name);
  }
  function onKey(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const name = KEYMAP[e.key];
    if (!name || paused) return;
    if (e.type === 'keydown' && performance.now() < resumeAt) return;
    cb.sound?.unlock();
    e.preventDefault();
    if (e.repeat && !(name in keys)) return;
    press(name, e.type === 'keydown');
  }
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKey);

  function toScreen(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  }
  let drag = null;
  function onDown(e) {
    cb.sound?.unlock();
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    drag = { ...toScreen(e), cam: street.camX, moved: 0 };
  }
  function onMove(e) {
    const p = toScreen(e);
    if (drag && scene === 'street') {
      drag.moved = Math.max(drag.moved, Math.abs(p.x - drag.x));
      if (drag.moved > 3) {
        street.camX = clamp(drag.cam - (p.x - drag.x), 0, Math.max(0, streetW - W));
        street.follow = false;
      }
    }
    if (scene === 'street') {
      street.hover = hitBuilding(p.x + street.camX, p.y);
      canvas.style.cursor = street.hover >= 0 && !street.seq ? 'pointer' : drag?.moved > 3 ? 'grabbing' : 'default';
    } else if (scene === 'inside') {
      canvas.style.cursor = hitMinimap(p.x, p.y) != null || hitReception(p.x, p.y) ? 'pointer' : 'default';
    } else if (scene === 'climb' && climb) {
      const k = hitMinimap(p.x, p.y) ?? hitFacade(p.x, p.y);
      climb.hover = k ?? -1;
      canvas.style.cursor = k != null ? 'pointer' : 'default';
    }
  }
  function onUp(e) {
    const p = toScreen(e);
    if (drag && drag.moved <= 3 && !paused) {
      if (scene === 'street') {
        const i = hitBuilding(p.x + street.camX, p.y);
        if (i >= 0) startTrip(i);
      } else if (scene === 'inside') {
        const k = hitMinimap(p.x, p.y);
        if (k != null) travelTo(k);
        else if (hitReception(p.x, p.y)) talkToAgent();
      } else if (scene === 'climb') {
        const k = hitMinimap(p.x, p.y) ?? hitFacade(p.x, p.y);
        if (k != null) selectFloor(k);
      }
    }
    drag = null;
  }
  function onWheel(e) {
    if (scene !== 'street') return;
    e.preventDefault();
    street.camX = clamp(street.camX + (e.deltaX || e.deltaY) / scale, 0, Math.max(0, streetW - W));
    street.follow = false;
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', () => (drag = null));
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function say(msg, secs = 2.2) {
    toast = { msg, t: secs };
  }

  // ---------------------------------------------------------- rua
  const groundY = () => H - 34;

  function hitBuilding(wx, y) {
    if (y > groundY() + 2) return -1;
    return buildings.findIndex((b) => wx >= b.x && wx <= b.x + b.w && y >= groundY() - b.h - 4);
  }

  function startTrip(i) {
    if (street.seq || scene !== 'street' || fade) return;
    const b = buildings[i];
    const doorX = b.x + b.w / 2;
    const kong = character === 'kong';
    const destX = kong ? b.x - 9 : doorX; // o gorila vai até a lateral do prédio
    const P = street.player;
    street.follow = true;
    if (Math.abs(P.x - destX) < 4) {
      P.x = destX;
      if (kong) P.dir = 1;
      street.seq = { stage: kong ? 'scale' : 'enter', t: 0, i, doorX, destX, dir: 1 };
      return;
    }
    const dir = destX >= P.x ? 1 : -1;
    street.seq = { stage: character === 'taxi' ? 'call' : 'go', t: 0, i, doorX, destX, dir };
    P.dir = dir;
    play({ taxi: 'horn', kong: 'roar', horse: 'neigh', pogo: 'boing' }[character]);
  }

  function updateStreet(dt) {
    const P = street.player;
    const s = street.seq;
    P.walking = false;
    if (s) {
      s.t += dt;
      const moveTaxi = (target, max) => {
        const tx = street.taxi;
        const dist = target - tx.x;
        const sp = Math.min(max, Math.sqrt(2 * 260 * Math.abs(dist)));
        tx.x += Math.sign(dist) * Math.min(Math.abs(dist), sp * dt);
        return Math.abs(target - tx.x) < 0.5;
      };
      if (s.stage === 'call') {
        if (s.t > 0.35 && !street.taxi) street.taxi = { x: street.camX + (s.dir > 0 ? -40 : W + 40), dir: s.dir, v: 0 };
        if (street.taxi && moveTaxi(P.x, 170)) {
          play('carDoor');
          s.stage = 'board';
          s.t = 0;
        }
      } else if (s.stage === 'board') {
        P.alpha = Math.max(0, 1 - s.t * 3);
        if (s.t > 0.45) {
          P.visible = false;
          play('engine');
          s.stage = 'ride';
          s.t = 0;
        }
      } else if (s.stage === 'ride') {
        if (moveTaxi(s.doorX + s.dir * 24, 230)) {
          P.x = s.doorX + s.dir * 12;
          P.dir = -s.dir;
          P.visible = true;
          P.alpha = 1;
          play('carDoor');
          s.stage = 'alight';
          s.t = 0;
        }
      } else if (s.stage === 'alight') {
        const dx = s.doorX - P.x;
        if (s.t > 0.25) {
          P.x += Math.sign(dx) * Math.min(Math.abs(dx), WALK * dt);
          P.walking = Math.abs(dx) > 0.5;
          P.dir = Math.sign(dx) || P.dir;
        }
        if (Math.abs(dx) < 0.5 && s.t > 0.3) {
          s.stage = 'enter';
          s.t = 0;
        }
      } else if (s.stage === 'go') {
        // a cavalo, no pula-pula ou o gorila: vão por conta própria
        const dx = s.destX - P.x;
        if (s.t > 0.35) {
          P.x += Math.sign(dx) * Math.min(Math.abs(dx), WALK * SPEED[character] * dt);
          P.walking = Math.abs(dx) > 0.5;
          P.dir = Math.sign(dx) || P.dir;
        }
        if (Math.abs(dx) < 0.5 && s.t > 0.4) {
          s.stage = character === 'kong' ? 'scale' : 'enter';
          s.t = 0;
          if (character === 'kong') P.dir = 1;
        }
      } else if (s.stage === 'scale') {
        // o gorila começa a subir pela lateral do prédio
        P.climbY = Math.min(46, s.t * 40);
        const before = Math.floor(P.climbAnim || 0);
        P.climbAnim = (P.climbAnim || 0) + dt * 7;
        if (Math.floor(P.climbAnim) !== before) play('grip');
        if (s.t > 0.85 && !fade) {
          const idx = s.i;
          fade = { t: 0, dir: 1, then: () => enterClimb(idx) };
        }
      } else if (s.stage === 'enter') {
        if (!s.doorSnd) {
          s.doorSnd = true;
          play('door');
        }
        buildings[s.i].door = Math.min(1, s.t * 4);
        P.alpha = clamp(1 - (s.t - 0.35) * 4, 0, 1);
        if (s.t > 0.6 && !fade) {
          const idx = s.i;
          fade = { t: 0, dir: 1, then: () => enterBuilding(idx) };
        }
      }
      if (street.taxi && s.stage !== 'call' && s.stage !== 'ride') {
        const tx = street.taxi;
        if (s.stage !== 'board') {
          tx.v = Math.min(220, tx.v + 260 * dt);
          tx.x += tx.dir * tx.v * dt;
          if (tx.x < street.camX - 80 || tx.x > street.camX + W + 80) street.taxi = null;
        }
      }
    }
    if (P.walking || P.visible) P.anim += dt;
    walkSound(P.walking);
    // câmera
    if (street.follow) {
      const focus = street.taxi && (s?.stage === 'ride' || s?.stage === 'call') ? (s.stage === 'ride' ? street.taxi.x : P.x) : P.x;
      const target = clamp(focus - W * 0.4, 0, Math.max(0, streetW - W));
      street.camX += (target - street.camX) * Math.min(1, dt * 4);
    }
    for (const b of buildings) if (!s || s.i !== b.i) b.door = Math.max(0, b.door - dt * 3);
  }

  function drawStreet() {
    const gy = groundY();
    const cam = Math.round(street.camX);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    // estrelas e sol se pondo
    for (let i = 0; i < 70; i++) {
      const sx = Math.floor(hash(i, 7) * (W + 200) - (cam * 0.05) % (W + 200));
      const sy = Math.floor(hash(i, 9) * (gy * 0.55));
      if (hash(i, Math.floor(time * 1.5 + i)) > 0.15) R(((sx % W) + W) % W, sy, 1, 1, hash(i, 3) > 0.8 ? '#fde68a' : '#c7d2fe');
    }
    const sunX = W * 0.78 - cam * 0.03;
    for (let r = 18; r > 0; r -= 3) R(sunX - r, gy - 34 - r * 0.3, r * 2, 3, r % 2 ? '#fb923c' : '#fdba74');
    // silhueta distante
    for (let i = -2; i < 40; i++) {
      const w = 26 + Math.floor(hash(i, 21) * 30);
      const x = i * 44 - ((cam * 0.4) % 44) - 44;
      const h = 30 + Math.floor(hash(i + Math.floor(cam * 0.4 / 44), 22) * 70);
      R(x, gy - h, w, h, '#2a1740');
      for (let wy = gy - h + 5; wy < gy - 8; wy += 7) for (let wx = x + 4; wx < x + w - 4; wx += 6) if (hash(wx + cam, wy) > 0.9) R(wx, wy, 2, 2, '#f59e0b');
    }
    // prédios dos projetos
    for (const b of buildings) {
      const x0 = b.x - cam;
      if (x0 > W + 10 || x0 + b.w < -10) continue;
      const top = gy - b.h;
      R(x0 - 2, top - 3, b.w + 4, 3, shade(b.color, 0.6));
      R(x0, top, b.w, b.h, b.color);
      R(x0 + b.w - 6, top, 6, b.h, shade(b.color, 0.75));
      if (b.n > 30) {
        R(x0 + b.w * 0.3, top - 15, 1, 12, '#64748b');
        if (Math.sin(time * 3 + b.i) > 0.3) R(x0 + b.w * 0.3 - 1, top - 17, 3, 2, '#ef4444');
      }
      if (b.seed % 2) {
        R(x0 + b.w - 24, top - 10, 12, 7, shade(b.color, 0.7));
        R(x0 + b.w - 23, top - 3, 1, 3, '#334155');
        R(x0 + b.w - 14, top - 3, 1, 3, '#334155');
      }
      const cols = Math.floor((b.w - 16) / 9);
      const rows = Math.floor((b.h - 48) / 10);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lit = hash(b.seed, r * 31 + c, Math.floor(time / 6 + hash(b.seed, r, c) * 5)) > 0.38;
          R(x0 + 6 + c * 9, top + 8 + r * 10, 5, 6, lit ? (hash(b.seed, c, r) > 0.85 ? '#a5f3fc' : '#fde68a') : '#1e1b3a');
        }
      }
      // letreiro
      R(x0 + 3, gy - 40, b.w - 9, 15, '#0b1020');
      R(x0 + 3, gy - 40, b.w - 9, 1, b.accent);
      R(x0 + 3, gy - 26, b.w - 9, 1, b.accent);
      T(b.p.name, x0 + 3 + (b.w - 9) / 2, gy - 38.5, { size: 4.6, align: 'center', color: '#fff', maxW: b.w - 13 });
      T(`${fmt(b.p.start)}–${fmt(b.p.end)}`, x0 + 3 + (b.w - 9) / 2, gy - 32.5, { size: 3.4, align: 'center', color: b.accent, maxW: b.w - 13, bold: false });
      // porta
      const cx = x0 + b.w / 2 - 3;
      R(cx - 10, gy - 23, 20, 3, b.accent);
      R(cx - 7, gy - 20, 14, 20, '#111827');
      const open = b.door;
      R(cx - 6, gy - 19, 12, 19, open > 0 ? '#fde68a' : '#334155');
      R(cx - 6, gy - 19, 6 * (1 - open), 19, '#475569');
      R(cx + 6 - 6 * (1 - open), gy - 19, 6 * (1 - open), 19, '#475569');
      if (street.hover === b.i && !street.seq) {
        R(x0 - 3, top - 4, b.w + 6, 1, '#fff');
        R(x0 - 3, gy, b.w + 6, 1, '#fff');
        R(x0 - 3, top - 4, 1, b.h + 4, '#fff');
        R(x0 + b.w + 2, top - 4, 1, b.h + 4, '#fff');
        T(`${b.p.name}`, x0 + b.w / 2, top - 22, { size: 5, align: 'center', color: '#fde68a' });
        T(`${b.n} andares · clique para ir`, x0 + b.w / 2, top - 15, { size: 3.8, align: 'center', color: '#e2e8f0', bold: false });
      }
    }
    // postes
    for (let lx = 20; lx < streetW; lx += 140) {
      const x = lx - cam;
      if (x < -20 || x > W + 20) continue;
      R(x, gy - 34, 2, 34, '#334155');
      R(x, gy - 34, 7, 2, '#334155');
      R(x + 5, gy - 33, 4, 2, '#fde68a');
      g.globalAlpha = 0.12;
      R(x - 6, gy - 30, 22, 30, '#fde68a');
      g.globalAlpha = 1;
    }
    // ponto de táxi
    const px = 40 - cam;
    R(px, gy - 26, 1, 26, '#94a3b8');
    R(px - 6, gy - 30, 13, 7, '#facc15');
    T('TÁXI', px + 0.5, gy - 29, { size: 3.6, align: 'center', color: '#111827', shadow: false });
    // calçada e rua
    R(0, gy, W, 5, '#57534e');
    R(0, gy + 5, W, 1, '#a8a29e');
    R(0, gy + 6, W, H - gy - 6, '#1c1917');
    for (let x = -((cam) % 24); x < W; x += 24) R(x, gy + 19, 12, 1, '#facc15');
    // táxi e personagem
    if (street.taxi) drawTaxi(street.taxi.x - cam, gy + 16, street.taxi.dir);
    const P = street.player;
    const climbY = character === 'kong' ? P.climbY || 0 : 0;
    if (P.visible) drawPlayer(P.x - cam, gy + 3 - climbY, { dir: P.dir, walking: P.walking, anim: P.anim, alpha: P.alpha, pose: climbY > 0 ? 'climb' : 'walk', climbAnim: P.climbAnim });
    const s = street.seq;
    const by = gy + 2 - TOP_H[character] - climbY;
    if (s && s.stage === 'call') balloon(P.x - cam, by, 'TÁXI!', 6);
    if (s && s.stage === 'go' && s.t < 0.9) balloon(P.x - cam, by, GO_LINE[character], 5);
    if (!s && scene === 'street' && Math.sin(time * 1.2) > 0.6) balloon(P.x - cam, by, character === 'kong' ? 'Qual prédio? UH!' : 'Qual prédio?', 4.2);
  }

  // ---------------------------------------------------------- prédio (interior)
  function enterBuilding(i) {
    const b = buildings[i];
    scene = 'inside';
    street.seq = null;
    street.taxi = null;
    inside = {
      b,
      p: b.p,
      n: b.n,
      read: readSets.get(b.p.id),
      P: { x: 30, floor: 0, wy: 0, dir: 1, inElev: false, walking: false, anim: 0, stun: 0, knock: 0 },
      papers: [],
      E: { y: 0, v: 0, mode: 'idle', target: 0, doors: 0, hold: 0 },
      camY: 0,
      npcs: new Map(),
      pendingEnter: false,
      welcome: 5,
    };
    briefing = b.p;
  }

  function exitBuilding() {
    if (!inside || fade) return;
    const b = inside.b;
    fade = {
      t: 0,
      dir: 1,
      then: () => {
        scene = 'street';
        inside = null;
        const P = street.player;
        P.x = b.x + b.w / 2;
        P.visible = true;
        P.alpha = 1;
        P.dir = 1;
        street.follow = true;
      },
    };
  }

  const screenW = () => W;
  // chão do térreo acima da ajuda (computador) ou dos botões de toque (celular), para a recepção não ficar coberta
  const insideBase = () => Math.round((container.clientWidth < 760 ? 130 : 66) / scale);
  const insideW = () => Math.min(W, BUILDING_W);
  const insideX = () => Math.round((W - insideW()) / 2);
  const shaftC = () => Math.round(insideW() / 2);
  const receptionX = () => Math.round(insideW() * 0.79);
  const atReception = () => !inside.P.inElev && inside.P.floor === 0 && Math.abs(inside.P.x - receptionX()) < 26;
  const elevFloor = () => Math.round(inside.E.y / FH);

  function getNpcs(k) {
    let list = inside.npcs.get(k);
    if (list) return list;
    const W = insideW();
    const seed = inside.b.seed;
    const r = hash(seed, k);
    const count = 1 + (r > 0.5 ? 1 : 0) + (r > 0.88 ? 1 : 0);
    const sc = shaftC();
    list = [];
    for (let j = 0; j < count; j++) {
      const left = hash(seed, k, j * 7) > 0.5;
      const a = left ? 40 : sc + 34;
      const bnd = left ? sc - 30 : W - 34;
      const homeX = a + hash(seed, k, j * 13 + 1) * Math.max(10, bnd - a);
      const kind = hash(seed, k * 3, j) > 0.5 ? 'secretaria' : 'estagiario';
      list.push({ kind, homeX, x: homeX, dir: hash(seed, j, k) > 0.5 ? 1 : -1, state: 'idle', t: 0, walking: false, anim: 0, seed: hash(seed, k, j) * 10, line: GIVE_LINES[kind][Math.floor(hash(seed, k, j + 5) * 3)] });
    }
    inside.npcs.set(k, list);
    return list;
  }

  function spawnPapers(x, wy, dir) {
    const floorY = Math.floor(wy / FH) * FH;
    for (let i = 0; i < 14; i++) {
      inside.papers.push({
        x: x + (Math.random() - 0.5) * 6,
        wy: wy + Math.random() * 4,
        vx: (Math.random() - 0.5) * 140 + dir * 20,
        vy: 70 + Math.random() * 110,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 18,
        floorY,
        landed: false,
        life: 1.6 + Math.random() * 0.8,
      });
    }
    inside.bumpFx = { x, wy, t: 0.7 };
    play('pof');
    play('papers');
  }

  function openCommit(k) {
    if (k < 1 || k > inside.n) return;
    inside.read.add(k);
    play('open');
    cb.onCommit?.(inside.p, k - 1);
  }

  function talkToAgent() {
    play('open');
    cb.onReception?.(inside.p);
  }

  /** O clique caiu no balcão da recepção? */
  function hitReception(x, y) {
    if (!inside || inside.P.floor !== 0 || inside.P.inElev) return false;
    const ground = H - insideBase() + inside.camY;
    return Math.abs(x - insideX() - receptionX()) < 24 && y > ground - 38 && y < ground;
  }

  function enterElev() {
    const P = inside.P;
    P.inElev = true;
    P.x = shaftC();
    P.walking = false;
    inside.pendingEnter = false;
    if (inside.n > 0 && !inside.toldElev) {
      inside.toldElev = true;
      say('Segure ↑ ou ↓ para subir/descer · solte para parar no andar', 3);
    }
  }

  function callElev(k) {
    const E = inside.E;
    E.target = clamp(k, 0, inside.n);
    E.mode = 'auto';
  }

  function travelTo(k) {
    if (!inside) return;
    if (!inside.P.inElev) {
      say('Entre no elevador (↑ ou ↓ na porta) para viajar');
      play('deny');
      return;
    }
    play('select');
    callElev(k);
  }

  function hitMinimap(x, y) {
    const n = inside ? inside.n : climb ? climb.n : 0;
    if (n < 1) return null;
    const top = 12;
    const bottom = H - 14;
    if (x < W - 16 || x > W - 2 || y < top || y > bottom) return null;
    return clamp(Math.round(((bottom - y) / (bottom - top)) * n), 0, n);
  }

  function drawMinimap(n, commits, read, posFloor, markFloor, markColor) {
    if (n < 1) return;
    const top = 12;
    const bottom = H - 14;
    R(W - 13, top - 2, 9, bottom - top + 4, '#0b0d17');
    const segH = (bottom - top) / (n + 1);
    for (let k = 1; k <= n; k++) {
      const y0 = bottom - (k + 1) * segH;
      g.globalAlpha = read.has(k) ? 1 : 0.45;
      R(W - 11, y0, 5, Math.max(1, segH), commits[k - 1].typeColor);
    }
    g.globalAlpha = 1;
    const my = bottom - (posFloor + 0.5) * segH;
    R(W - 16, my - 1, 3, 3, '#ffffff');
    const py = bottom - (markFloor + 0.5) * segH;
    R(W - 4, py - 1, 2, 3, markColor);
  }

  function updateInside(dt) {
    const { P, E } = inside;
    const W = insideW();
    const sc = shaftC();
    const maxY = inside.n * FH;
    const dirIn = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    P.walking = false;

    // papéis voando: sobem, giram e caem no chão do andar
    for (const s of inside.papers) {
      if (!s.landed) {
        s.vy -= 300 * dt;
        s.vx *= 1 - dt * 1.5;
        s.x += s.vx * dt;
        s.wy += s.vy * dt;
        s.rot += s.vr * dt;
        if (s.vy < 0) s.vx += Math.sin(time * 6 + s.rot) * 30 * dt; // balança ao cair
        if (s.wy <= s.floorY) {
          s.wy = s.floorY;
          s.landed = true;
        }
      } else s.life -= dt;
    }
    inside.papers = inside.papers.filter((s) => s.life > 0);

    if (P.stun > 0) {
      P.stun -= dt;
      if (P.stun > 0.35) P.x = clamp(P.x + P.knock * 22 * dt, 13, W - 22);
    } else if (!P.inElev) {
      const mv = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      if (mv) {
        P.x += mv * WALK * (INSIDE_SPEED[character] || 1) * dt;
        P.dir = mv;
        P.walking = true;
      }
      P.x = clamp(P.x, 13, W - 22);
      if (P.floor === 0 && P.x <= 13 && keys.left) return exitAny();
      const near = Math.abs(P.x - sc) < 10;
      if (near && (just.has('up') || just.has('down'))) {
        if (E.mode === 'idle' && elevFloor() === P.floor && E.doors > 0.85) enterElev();
        else {
          callElev(P.floor);
          inside.pendingEnter = true;
          say('Chamando o elevador…', 1.4);
        }
      }
      if (!near) inside.pendingEnter = false;
      if (inside.pendingEnter && E.mode === 'idle' && elevFloor() === P.floor && E.doors > 0.85) enterElev();
      if (just.has('action')) {
        if (P.floor > 0) openCommit(P.floor);
        else if (atReception()) talkToAgent();
      }
      P.wy = P.floor * FH;
    } else {
      P.x = sc;
      if (dirIn) {
        E.mode = 'manual';
        E.hold += dt;
      } else if (E.mode === 'manual') {
        const f = E.y / FH;
        E.target = Math.abs(E.v) < 2 ? Math.round(f) : E.v > 0 ? Math.ceil(f - 0.02) : Math.floor(f + 0.02);
        E.target = clamp(E.target, 0, inside.n);
        E.mode = 'auto';
        E.hold = 0;
      }
      if (E.mode === 'idle' && E.doors > 0.85 && (just.has('left') || just.has('right'))) {
        const d = just.has('left') ? -1 : 1;
        P.inElev = false;
        P.floor = elevFloor();
        P.x = sc + d * 14;
        P.dir = d;
      }
      if (just.has('action') && E.mode === 'idle' && elevFloor() > 0) openCommit(elevFloor());
    }

    // elevador
    if (E.mode === 'manual') {
      if (E.doors > 0) E.doors = Math.max(0, E.doors - dt * 4);
      else {
        const maxSp = FH * (3 + Math.min(22, E.hold * E.hold * 5));
        E.v = clamp(E.v + dirIn * FH * 18 * dt, -maxSp, maxSp);
        if (dirIn && Math.sign(E.v) !== dirIn) E.v += dirIn * FH * 30 * dt;
      }
      E.y += E.v * dt;
      if (E.y < 0 || E.y > maxY) {
        E.y = clamp(E.y, 0, maxY);
        E.v = 0;
      }
    } else if (E.mode === 'auto') {
      const dist = E.target * FH - E.y;
      if (Math.abs(dist) > 0.5 && E.doors > 0) E.doors = Math.max(0, E.doors - dt * 4);
      else {
        const desired = Math.sign(dist) * Math.min(FH * 26, Math.sqrt(2 * FH * 22 * Math.abs(dist)) + FH * 0.5);
        E.v = desired;
        const stepY = E.v * dt;
        if (Math.abs(stepY) >= Math.abs(dist)) {
          E.y = E.target * FH;
          E.v = 0;
          E.mode = 'idle';
          play('ding');
        } else E.y += stepY;
      }
    } else {
      E.doors = Math.min(1, E.doors + dt * 3);
    }
    if (Math.abs(E.v) > FH) play('elevMove');
    walkSound(P.walking);
    if (P.inElev) {
      P.wy = E.y;
      P.floor = elevFloor();
    }

    // secretárias e estagiários
    const here = !P.inElev && P.floor > 0 && !inside.read.has(P.floor) ? P.floor : -1;
    const kmin = Math.max(1, Math.floor(inside.camY / FH) - 1);
    const kmax = Math.min(inside.n, Math.ceil((inside.camY + H) / FH) + 1);
    for (let k = kmin; k <= kmax; k++) {
      const list = getNpcs(k);
      if (k === here && !list.some((n) => n.state === 'approach' || n.state === 'bump')) {
        const idle = list.filter((n) => n.state === 'idle');
        if (idle.length) {
          const nearest = idle.reduce((a, b) => (Math.abs(a.x - P.x) < Math.abs(b.x - P.x) ? a : b));
          nearest.state = 'approach';
        }
      }
      for (const n of list) {
        n.walking = false;
        if (n.state === 'approach') {
          if (k !== here) n.state = 'return';
          else {
            const dx = P.x - n.x;
            if (Math.abs(dx) > (character === 'horse' ? 13 : 6)) {
              // apressa o passo quando está perto
              n.x += Math.sign(dx) * NPC_SPEED * (Math.abs(dx) < 40 ? 1.6 : 1) * dt;
              n.dir = Math.sign(dx);
              n.walking = true;
            } else {
              // trombada! os papéis voam
              n.state = 'bump';
              n.t = 0;
              n.dir = Math.sign(dx) || 1;
              P.stun = 0.6;
              P.knock = n.dir;
              spawnPapers((P.x + n.x) / 2, k * FH + 14, n.dir);
            }
          }
        } else if (n.state === 'bump') {
          n.t += dt;
          if (n.t < 0.25) n.x -= n.dir * 16 * dt;
          if (n.t > 0.8) {
            n.state = 'return';
            openCommit(k);
          }
        } else if (n.state === 'return') {
          const dx = n.homeX - n.x;
          if (Math.abs(dx) > 1) {
            n.x += Math.sign(dx) * NPC_SPEED * dt;
            n.dir = Math.sign(dx);
            n.walking = true;
          } else n.state = 'idle';
        }
        if (n.walking) n.anim += dt;
      }
    }

    // câmera
    const top = (inside.n + 1) * FH + 40;
    const view = H - insideBase();
    const target = clamp(P.wy - view * 0.3, 0, Math.max(0, top - view));
    inside.camY += (target - inside.camY) * Math.min(1, dt * 7);
    if (inside.welcome > 0) inside.welcome -= dt;
    if (inside.bumpFx) inside.bumpFx.t -= dt;
  }

  function drawInside() {
    const { P, E, n, p, b } = inside;
    const SW = screenW();
    const W = insideW();
    const ox = insideX();
    const labelW = SW - ox - W - 26; // espaço à direita do prédio para os textos dos andares
    const outside = labelW > 60;
    const sc = shaftC();
    const sy = (wy) => Math.round(H - insideBase() - (wy - inside.camY));
    // céu e rua em volta do prédio
    g.fillStyle = sky;
    g.fillRect(0, 0, SW, H);
    for (let i = 0; i < 70; i++) {
      const y = Math.floor((hash(i, 9) * H * 1.2 + inside.camY * 0.1) % (H * 1.2));
      if (hash(i, Math.floor(time * 1.5 + i)) > 0.15) R(Math.floor(hash(i, 7) * SW), y, 1, 1, hash(i, 3) > 0.8 ? '#fde68a' : '#c7d2fe');
    }
    const farY = H - insideBase() + inside.camY * 0.5;
    if (farY - 100 < H) {
      for (let i = 0; i * 34 < SW; i++) R(i * 34, farY - 26 - hash(i, 22) * 70, 22 + hash(i, 21) * 16, 120, '#2a1740');
    }
    if (sy(0) < H) {
      R(0, sy(0), SW, 4, '#57534e');
      R(0, sy(0) + 4, SW, H, '#1c1917');
    }
    g.save();
    g.translate(ox, 0);
    offX = ox;

    const kmin = Math.max(0, Math.floor(inside.camY / FH) - 1);
    const kmax = Math.min(n, Math.ceil((inside.camY + H) / FH) + 1);

    // andares
    for (let k = kmin; k <= kmax; k++) {
      const yb = sy(k * FH);
      const top = sy((k + 1) * FH) + 4;
      const lobby = k === 0;
      const commit = lobby ? null : p.commits[k - 1];
      const read = inside.read.has(k);
      R(6, top, W - 12, yb - top, lobby ? '#3b3354' : k % 2 ? '#273150' : '#2c365a');
      R(6, yb - 7, W - 12, 7, lobby ? '#2d2742' : k % 2 ? '#222a45' : '#252e4d');
      for (let lx = 30; lx < W - 20; lx += 64) {
        R(lx, top, 12, 1, '#fde68a');
        g.globalAlpha = 0.07;
        R(lx - 8, top + 1, 28, yb - top - 1, '#fde68a');
        g.globalAlpha = 1;
      }
      // janelas laterais
      for (const wx of [8, W - 20]) {
        R(wx, top + 6, 11, 18, '#0f172a');
        R(wx, top + 6, 11, 1, '#64748b');
        if (hash(b.seed, k, wx) > 0.5) R(wx + 3, top + 12, 2, 2, '#fbbf24');
        R(wx + 5, top + 6, 1, 18, '#334155');
      }
      if (lobby) {
        // recepção, porta de saída e nome do prédio
        R(8, yb - 28, 14, 28, '#111827');
        R(9, yb - 27, 12, 27, '#065f46');
        R(9, yb - 33, 12, 4, '#22c55e');
        T('SAÍDA', 15, yb - 32.6, { size: 3, align: 'center', color: '#052e16', shadow: false });
        T(p.name, 26, top + 4, { size: 5, color: '#fde68a', maxW: sc - 42 });
        T(`${fmt(p.start)} → ${fmt(p.end)}`, 26, top + 10.5, { size: 3.4, color: '#e2e8f0', maxW: sc - 42, bold: false });
        drawReception(yb, top, sc);
      } else {
        // móveis e quem trabalha no andar
        const list = getNpcs(k);
        for (const npc of list) {
          const dx = Math.round(npc.homeX + 9);
          R(dx - 7, yb - 9, 16, 2, '#8b5a2b');
          R(dx - 6, yb - 7, 1, 7, '#5b3a1e');
          R(dx + 7, yb - 7, 1, 7, '#5b3a1e');
          R(dx - 3, yb - 15, 8, 6, '#0f172a');
          R(dx - 2, yb - 14, 6, 4, read ? '#4ade80' : '#7dd3fc');
          R(dx, yb - 9, 2, 1, '#0f172a');
          if (!read) {
            R(dx + 5, yb - 13, 4, 4, '#f8fafc');
            R(dx + 5, yb - 11, 4, 1, '#cbd5e1');
          }
        }
        const r = hash(b.seed, k, 99);
        if (r > 0.3) {
          const px = r > 0.65 ? 24 : W - 30;
          R(px, yb - 6, 6, 6, '#92400e');
          R(px - 1, yb - 13, 8, 7, '#16a34a');
          R(px + 1, yb - 16, 4, 3, '#22c55e');
        }
        if (r < 0.5) {
          const fx = r < 0.25 ? sc - 26 : sc + 22;
          R(fx, yb - 14, 8, 14, '#64748b');
          R(fx, yb - 10, 8, 1, '#334155');
          R(fx, yb - 5, 8, 1, '#334155');
        }
        if (hash(b.seed, k, 5) > 0.7) {
          R(sc + 40, top + 6, 12, 8, '#0f172a');
          R(sc + 41, top + 7, 10, 6, ['#f97316', '#38bdf8', '#a3e635'][k % 3]);
        }
        // identificação do andar
        R(sc + 15, top + 4, 15, 9, read ? '#14532d' : '#0b0d17');
        R(sc + 15, top + 4, 15, 1, commit.typeColor);
        T(String(k), sc + 22.5, top + 5.6, { size: 4.6, align: 'center', color: read ? '#86efac' : '#fde68a' });
        const tx = outside ? W + 8 : 24;
        const tw = outside ? labelW : sc - 40;
        const ty = outside ? top + 12 : top + 4;
        if (outside) R(W, ty + 4, 6, 1, commit.typeColor);
        T(`#${k} · ${commit.typeLabel} · ${fmt(commit.date)}${read ? ' ✔' : ''}`, tx, ty, { size: 3.7, color: commit.typeColor, maxW: tw });
        T(commit.title, tx, ty + 5.5, { size: 4, color: k === P.floor ? '#fde68a' : '#f1f5f9', maxW: tw, bold: false });
      }
      // laje com a cor do tipo do commit
      R(0, yb, W, 4, '#141826');
      R(6, yb, W - 12, 1, lobby ? '#a8a29e' : commit.typeColor);
    }
    // telhado
    const roofY = sy((n + 1) * FH) + 4;
    if (roofY > -20) {
      R(0, roofY - 4, W, 4, '#141826');
      R(4, roofY - 8, W - 8, 4, '#1e2336');
      R(sc + 40, roofY - 26, 1, 18, '#64748b');
      if (Math.sin(time * 3) > 0.2) R(sc + 39, roofY - 28, 3, 2, '#ef4444');
      T('TERRAÇO · fim do histórico', sc, roofY - 20, { size: 4, align: 'center', color: '#c4b5fd' });
    }
    // paredes externas
    R(0, Math.min(H, roofY), 6, H, '#151827');
    R(W - 6, Math.min(H, roofY), 6, H, '#151827');
    // poço do elevador (vidro)
    const shaftTop = Math.max(0, sy(n * FH + FH - 4));
    const shaftBot = sy(0);
    R(sc - 13, shaftTop, 26, shaftBot - shaftTop, '#0a0c16');
    R(sc - 6, shaftTop, 1, shaftBot - shaftTop, '#334155');
    R(sc + 5, shaftTop, 1, shaftBot - shaftTop, '#334155');
    for (let k = kmin; k <= kmax; k++) {
      const yb = sy(k * FH);
      R(sc - 14, yb - 36, 28, 2, '#94a3b8');
      R(sc - 14, yb - 36, 1, 36, '#94a3b8');
      R(sc + 13, yb - 36, 1, 36, '#94a3b8');
      R(sc - 2, yb - 39, 4, 2, elevFloor() === k ? '#4ade80' : '#334155');
    }
    // cabine
    const cy = sy(E.y);
    R(sc - 12, cy - 34, 24, 34, '#cbd5e1');
    R(sc - 11, cy - 33, 22, 32, '#fef3c7');
    R(sc - 7, cy - 33, 14, 1, '#ffffff');
    R(sc - 11, cy - 4, 22, 3, '#d6d3d1');
    if (P.inElev) drawPlayer(sc, cy - 1, { dir: P.dir, seed: 1, small: true });
    const open = E.doors;
    const half = 11 * (1 - open);
    R(sc - 11, cy - 33, half, 32, '#94a3b8');
    R(sc + 11 - half, cy - 33, half, 32, '#94a3b8');
    if (half > 1) {
      R(sc - 11 + half - 1, cy - 33, 1, 32, '#64748b');
      R(sc + 11 - half, cy - 33, 1, 32, '#64748b');
    }
    R(sc - 6, cy - 41, 12, 6, '#0b0d17');
    T(String(elevFloor()), sc, cy - 40.5, { size: 4.4, align: 'center', color: '#f87171' });

    // pessoas
    for (let k = Math.max(1, kmin); k <= kmax; k++) {
      const yb = sy(k * FH);
      for (const npc of getNpcs(k)) {
        const carry = !inside.read.has(k) && (npc.state === 'idle' || npc.state === 'approach');
        const tilt = npc.state === 'bump' && npc.t < 0.4;
        drawPerson(npc.x, yb, npc.kind, { dir: npc.dir, walking: npc.walking, anim: npc.anim, carry, seed: npc.seed, alpha: tilt && Math.floor(npc.t * 20) % 2 ? 0.6 : 1 });
        if (npc.state === 'approach' && Math.abs(npc.x - P.x) < 50) balloon(npc.x, yb - 22, npc.line, 4);
        if (npc.state === 'bump' && npc.t < 0.6) balloon(npc.x, yb - 22, 'Opa!', 4.5);
      }
    }
    if (!P.inElev) {
      P.anim += P.walking ? 1 / 60 : 0;
      drawPlayer(P.x, sy(P.wy), { dir: P.dir, walking: P.walking, anim: P.anim, alpha: P.stun > 0 && Math.floor(P.stun * 20) % 2 ? 0.55 : 1 });
      if (P.stun > 0.1) for (let i = 0; i < 3; i++) {
        const a = time * 8 + (i * Math.PI * 2) / 3;
        R(P.x + Math.cos(a) * 5, sy(P.wy) - TOP_H[character] - 3 + Math.sin(a) * 1.5, 1, 1, '#fde68a');
      }
    }
    for (const s of inside.papers) {
      const x = Math.round(s.x);
      const y = sy(s.wy);
      g.globalAlpha = clamp(s.life, 0, 1);
      const phase = Math.floor(((s.rot % 3) + 3) % 3);
      if (s.landed) R(x - 2, y - 1, 5, 1, '#f1f5f9');
      else if (phase === 0) { R(x - 2, y - 2, 5, 3, '#f8fafc'); R(x - 1, y - 1, 3, 1, '#94a3b8'); }
      else if (phase === 1) { R(x - 1, y - 2, 3, 4, '#f1f5f9'); R(x, y - 1, 1, 2, '#94a3b8'); }
      else R(x - 2, y - 1, 5, 1, '#e2e8f0');
      g.globalAlpha = 1;
    }
    if (inside.bumpFx && inside.bumpFx.t > 0) {
      const fx = inside.bumpFx;
      T('POF!', fx.x, sy(fx.wy) - 22 - (0.7 - fx.t) * 10, { size: 6, align: 'center', color: '#fb923c' });
    }
    if (!P.inElev && P.floor === 0) {
      if (atReception()) balloon(receptionX(), sy(0) - 34, 'Espaço: falar comigo', 4);
      else if (inside.welcome > 0) balloon(receptionX(), sy(0) - 34, `Bem-vindo! São ${n} andares.`, 4);
    }
    // letreiro do lado de fora, apontando para o agente
    if (outside && sy(0) > 0) {
      const y = sy(0) - 35;
      const push = Math.round(Math.abs(Math.sin(time * 3)) * 3);
      const bw = Math.min(labelW, 104);
      R(W + 13, y, bw, 25, '#22d3ee');
      R(W + 14, y + 1, bw - 2, 23, '#0b1020');
      for (let i = 0; i < 5; i++) R(W + 12 - i - push, y + 8 + i, 1, 9 - i * 2, '#fde68a');
      T('AGENTE DE IA', W + 18, y + 4, { size: 4.8, color: '#67e8f9', maxW: bw - 8 });
      T('Mais informações', W + 18, y + 11, { size: 4, color: '#f1f5f9', bold: false, maxW: bw - 8 });
      T('sobre o projeto', W + 18, y + 16.5, { size: 4, color: '#f1f5f9', bold: false, maxW: bw - 8 });
    }
    offX = 0;
    g.restore();

    drawMinimap(n, p.commits, inside.read, E.y / FH, P.floor, PAL.player.shirt);
  }

  /** Recepção do térreo: balcão iluminado, letreiro, agente de IA e setas no piso levando até ele. */
  function drawReception(yb, top, sc) {
    const rx = receptionX();
    // setas correndo no rodapé, da entrada até o balcão
    const arrow = (x, y, color) => {
      R(x, y - 2, 1, 5, color);
      R(x + 1, y - 1, 1, 3, color);
      R(x + 2, y, 1, 1, color);
    };
    let i = 0;
    for (let x = 28; x < rx - 24; x += 9, i++) {
      if (Math.abs(x - sc) < 18) continue;
      arrow(x, yb - 4, (Math.floor(time * 8) - i) % 6 === 0 ? '#fde68a' : '#22788c');
    }
    T('Dúvidas? Fale com a IA', 26, top + 15.5, { size: 3.4, color: '#67e8f9', maxW: sc - 42 });
    // painel de luz atrás do agente
    g.globalAlpha = 0.12 + Math.sin(time * 2) * 0.03;
    for (let r = 0; r < 3; r++) R(rx - 24 + r * 4, top + 2 + r * 3, 48 - r * 8, yb - top - 2 - r * 3, '#22d3ee');
    g.globalAlpha = 1;
    drawAgent(rx, yb - 3);
    // balcão
    R(rx - 19, yb - 11, 38, 11, '#0e7490');
    R(rx - 20, yb - 12, 40, 2, '#67e8f9');
    R(rx - 19, yb - 2, 38, 1, '#22d3ee');
    T('RECEPÇÃO · IA', rx, yb - 8.4, { size: 3.8, align: 'center', color: '#ecfeff', maxW: 36 });
    // seta quicando sobre o agente
    const by = top + 1 + Math.round(Math.abs(Math.sin(time * 4)) * 2);
    if (!atReception() && inside.welcome <= 0) {
      R(rx - 1, by, 3, 2, '#fde68a');
      for (let j = 0; j < 3; j++) R(rx - 2 + j, by + 2 + j, 5 - j * 2, 1, '#fde68a');
    }
  }

  // ---------------------------------------------------------- escalada (gorila, visto por fora)
  const facadeX = () => Math.round(Math.max(44, W * 0.27));
  const facadeW = () => clamp(Math.round(W * 0.3), 70, 150);
  const kongX = () => facadeX() - 10;
  const climbSY = (wy) => Math.round(H - 14 - (wy - climb.camY));

  function enterClimb(i) {
    const b = buildings[i];
    scene = 'climb';
    street.seq = null;
    street.taxi = null;
    street.player.climbY = 0;
    climb = {
      b,
      p: b.p,
      n: b.n,
      read: readSets.get(b.p.id),
      K: { y: 0, v: 0, mode: 'idle', target: 0, hold: 0, anim: 0, grab: 0, grabT: 0, grabK: 0, pendingGrab: false, carry: false },
      papers: [],
      camY: 0,
      hover: -1,
    };
    briefing = b.p;
  }

  function exitClimb() {
    if (!climb || fade) return;
    const b = climb.b;
    fade = {
      t: 0,
      dir: 1,
      then: () => {
        scene = 'street';
        climb = null;
        const P = street.player;
        P.x = b.x - 9;
        P.dir = -1;
        P.visible = true;
        P.alpha = 1;
        P.climbY = 0;
        street.follow = true;
      },
    };
  }

  function hitFacade(x, y) {
    if (!climb || x < facadeX() - 16 || x > W - 18) return null;
    const k = Math.floor((H - 14 - y + climb.camY) / CH);
    return k >= 1 && k <= climb.n ? k : null;
  }

  function selectFloor(k) {
    if (!climb || climb.K.mode === 'grab') return;
    const K = climb.K;
    K.target = clamp(k, 0, climb.n);
    K.mode = 'auto';
    K.pendingGrab = K.target > 0;
    play('select');
  }

  function startGrab(k) {
    Object.assign(climb.K, { mode: 'grab', grabK: k, grabT: 0, grab: 0, v: 0, spawned: false, opened: false, carry: false, pendingGrab: false });
  }

  function spawnClimbPapers() {
    play('crash');
    play('papers');
    const K = climb.K;
    const hx = kongX() + 18;
    const hy = K.y + 19;
    for (let i = 0; i < 18; i++) {
      const fly = i % 2 === 0; // metade sai voando com o vento, metade cai rodopiando
      climb.papers.push({
        x: hx + (Math.random() - 0.5) * 6,
        wy: hy + Math.random() * 5,
        vx: fly ? -(40 + Math.random() * 60) : (Math.random() - 0.5) * 50,
        vy: fly ? 25 + Math.random() * 45 : Math.random() * 25,
        grav: fly ? 14 : 60,
        term: fly ? 10 : 32,
        wind: fly ? -(10 + Math.random() * 20) : 0,
        flut: fly ? 20 : 45,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 16,
        landed: false,
        life: 5 + Math.random() * 3,
      });
    }
  }

  function updateClimb(dt) {
    const { K } = climb;
    const maxY = climb.n * CH;
    const dirIn = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);

    for (const s of climb.papers) {
      if (!s.landed) {
        s.vy = Math.max(-s.term, s.vy - s.grav * dt);
        s.vx = (s.vx + s.wind * dt) * (1 - dt * 0.5);
        s.x += s.vx * dt + Math.sin(time * 5 + s.rot) * s.flut * dt;
        s.wy += s.vy * dt;
        s.rot += s.vr * dt;
        if (s.wy <= 0) {
          s.wy = 0;
          s.landed = true;
          s.life = Math.min(s.life, 1.5);
        }
      }
      s.life -= dt;
    }
    climb.papers = climb.papers.filter((s) => s.life > 0 && s.x > -40 && s.x < W + 40);

    if (K.mode === 'grab') {
      K.grabT += dt;
      const t = K.grabT;
      K.grab = t < 0.3 ? t / 0.3 : t < 0.5 ? 1 : t < 0.85 ? 1 - (t - 0.5) / 0.35 : 0;
      if (t >= 0.5 && !K.spawned) {
        K.spawned = true;
        K.carry = true;
        spawnClimbPapers();
      }
      if (t >= 0.95 && !K.opened) {
        K.opened = true;
        climb.read.add(K.grabK);
        play('open');
        cb.onCommit?.(climb.p, K.grabK - 1);
      }
      if (t > 1.3) {
        K.mode = 'idle';
        K.carry = false;
      }
    } else {
      if (dirIn) {
        K.mode = 'manual';
        K.pendingGrab = false;
        K.hold += dt;
      } else if (K.mode === 'manual') {
        const f = K.y / CH;
        K.target = clamp(Math.abs(K.v) < 2 ? Math.round(f) : K.v > 0 ? Math.ceil(f - 0.02) : Math.floor(f + 0.02), 0, climb.n);
        K.mode = 'auto';
        K.hold = 0;
      }
      if (K.mode === 'manual') {
        const maxSp = CH * (2.5 + Math.min(20, K.hold * K.hold * 4));
        K.v = clamp(K.v + dirIn * CH * 16 * dt, -maxSp, maxSp);
        if (Math.sign(K.v) !== dirIn) K.v += dirIn * CH * 30 * dt;
        K.y += K.v * dt;
        if (K.y < 0 || K.y > maxY) {
          K.y = clamp(K.y, 0, maxY);
          K.v = 0;
        }
      } else if (K.mode === 'auto') {
        const dist = K.target * CH - K.y;
        K.v = Math.sign(dist) * Math.min(CH * 24, Math.sqrt(2 * CH * 18 * Math.abs(dist)) + CH * 0.6);
        const stepY = K.v * dt;
        if (Math.abs(stepY) >= Math.abs(dist)) {
          K.y = K.target * CH;
          K.v = 0;
          K.mode = 'idle';
          if (K.pendingGrab && K.target > 0) startGrab(K.target);
          K.pendingGrab = false;
        } else K.y += stepY;
      }
      if (K.mode === 'idle' && just.has('action')) {
        const f = Math.round(K.y / CH);
        if (f > 0) startGrab(f);
        else {
          say('Suba até um andar primeiro (↑)', 1.6);
          play('deny');
        }
      }
    }
    const gripBefore = Math.floor(K.anim);
    K.anim += (Math.abs(K.v) * dt) / 9;
    if (Math.floor(K.anim) !== gripBefore) play('grip');

    const top = (climb.n + 1) * CH + 50;
    const target = clamp(K.y - (H - 14) * 0.35, 0, Math.max(0, top - (H - 14)));
    climb.camY += (target - climb.camY) * Math.min(1, dt * 6);
  }

  function drawClimb() {
    const { K, n, p, b } = climb;
    const sy = climbSY;
    const cam = climb.camY;
    const fx = facadeX();
    const fw = facadeW();
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const y = Math.floor(((hash(i, 9) * H * 2 + cam * 0.15) % (H * 1.2)) - H * 0.1);
      if (hash(i, Math.floor(time * 1.5 + i)) > 0.15) R(Math.floor(hash(i, 7) * W), y, 1, 1, hash(i, 3) > 0.8 ? '#fde68a' : '#c7d2fe');
    }
    // silhueta distante (afunda devagar conforme o gorila sobe)
    const gyFar = H - 14 + cam * 0.55;
    if (gyFar - 110 < H) {
      for (let i = -1; i < W / 40 + 2; i++) {
        const w = 24 + Math.floor(hash(i, 21) * 26);
        const h = 30 + Math.floor(hash(i, 22) * 80);
        R(i * 40, gyFar - h, w, h, '#2a1740');
        for (let wy = gyFar - h + 5; wy < gyFar - 8; wy += 7) for (let wx = i * 40 + 4; wx < i * 40 + w - 4; wx += 6) if (hash(wx, wy | 0) > 0.88) R(wx, wy, 2, 2, '#f59e0b');
      }
    }
    // fachada
    const topWy = (n + 1) * CH;
    const roofY = sy(topWy);
    const groundY = sy(0);
    R(fx, Math.max(-2, roofY), fw, Math.min(H, groundY) - Math.max(-2, roofY), b.color);
    R(fx + fw - 6, Math.max(-2, roofY), 6, Math.min(H, groundY) - Math.max(-2, roofY), shade(b.color, 0.75));
    R(fx, Math.max(-2, roofY), 2, Math.min(H, groundY) - Math.max(-2, roofY), shade(b.color, 1.2));
    const kmin = Math.max(0, Math.floor(cam / CH) - 1);
    const kmax = Math.min(n, Math.ceil((cam + H) / CH) + 1);
    const lx = fx + fw + 8;
    const labelW = W - 22 - lx;
    const cols = Math.max(1, Math.floor((fw - 22) / 12));
    for (let k = kmin; k <= kmax; k++) {
      const yb = sy(k * CH);
      if (k === 0) {
        const cx = fx + fw / 2 - 3;
        R(fx + 4, yb - 26, fw - 14, 9, '#0b1020');
        R(fx + 4, yb - 26, fw - 14, 1, b.accent);
        T(p.name, fx + 4 + (fw - 14) / 2, yb - 24.5, { size: 4.4, align: 'center', color: '#fff', maxW: fw - 18 });
        R(cx - 7, yb - 15, 14, 15, '#111827');
        R(cx - 6, yb - 14, 12, 14, '#475569');
        R(cx, yb - 14, 1, 14, '#1f2937');
        continue;
      }
      const c = p.commits[k - 1];
      const read = climb.read.has(k);
      const hover = climb.hover === k;
      R(fx - 2, yb - 1, fw + 4, 2, shade(b.color, 0.55));
      R(fx - 2, yb - 1, 3, 2, c.typeColor);
      for (let ci = 0; ci < cols; ci++) {
        const wx = fx + 5 + ci * 12;
        const wy = yb - 20;
        const target = ci === 0;
        const grabbing = target && K.mode === 'grab' && K.grabK === k && K.grabT > 0.2;
        let col;
        if (target) col = grabbing ? '#0b0d17' : read ? '#14532d' : '#fde68a';
        else col = hash(b.seed, k * 17 + ci, Math.floor(time / 7 + hash(b.seed, k, ci) * 4)) > 0.45 ? '#fcd34d' : '#1e1b3a';
        R(wx - 1, wy - 1, 10, 15, shade(b.color, 0.6));
        R(wx, wy, 8, 13, col);
        if (target && !read && !grabbing) {
          R(wx + 1, wy + 7, 6, 4, '#f8fafc'); // pilha de papéis na janela
          R(wx + 1, wy + 8, 6, 1, '#cbd5e1');
          R(wx + 1, wy + 10, 6, 1, '#cbd5e1');
        }
        if (grabbing) {
          R(wx - 2, wy - 3, 2, 2, '#bae6fd'); // cacos de vidro
          R(wx + 8, wy + 13, 2, 1, '#bae6fd');
        }
        R(wx + 4, wy, 1, 13, 'rgba(15,23,42,0.5)');
      }
      R(fx + fw - 17, yb - 18, 11, 7, read ? '#14532d' : '#0b0d17');
      T(String(k), fx + fw - 11.5, yb - 17, { size: 3.8, align: 'center', color: read ? '#86efac' : '#fde68a', maxW: 10 });
      if (hover) {
        R(fx - 4, yb - CH, fw + 8, 1, '#fff');
        R(fx - 4, yb, fw + 8, 1, '#fff');
        R(fx - 4, yb - CH, 1, CH, '#fff');
        R(fx + fw + 3, yb - CH, 1, CH, '#fff');
      }
      if (labelW > 34) {
        T(`#${k} · ${c.typeLabel} · ${fmt(c.date)}${read ? ' ✔' : ''}`, lx, yb - 22, { size: 3.6, color: c.typeColor, maxW: labelW });
        T(c.title, lx, yb - 16, { size: 3.9, color: hover ? '#fde68a' : '#e2e8f0', bold: false, maxW: labelW });
      }
    }
    // telhado
    if (roofY > -30) {
      R(fx - 3, roofY - 3, fw + 6, 3, shade(b.color, 0.55));
      R(fx + fw * 0.3, roofY - 18, 1, 15, '#64748b');
      if (Math.sin(time * 3) > 0.3) R(fx + fw * 0.3 - 1, roofY - 20, 3, 2, '#ef4444');
      T('TERRAÇO · fim do histórico', fx + fw / 2, roofY - 12, { size: 3.8, align: 'center', color: '#c4b5fd' });
    }
    // rua
    if (groundY < H) {
      R(0, groundY, W, 4, '#57534e');
      R(0, groundY + 4, W, H, '#1c1917');
      for (let x = 0; x < W; x += 24) R(x, groundY + 12, 12, 1, '#facc15');
    }
    // gorila
    const kx = kongX();
    const ky = sy(K.y);
    const standing = K.y < 1 && K.mode === 'idle';
    drawKong(standing ? kx - 2 : kx, ky, { dir: 1, pose: standing ? 'walk' : K.mode === 'grab' ? 'grab' : 'climb', climbAnim: K.anim, grab: K.grab, carry: K.carry });
    if (K.mode === 'grab' && K.grabT > 0.45 && K.grabT < 1.1) T('CRASH!', kx + 14, ky - 46 - (K.grabT - 0.45) * 12, { size: 6, align: 'center', color: '#fb923c' });
    if (standing && Math.sin(time * 1.2) > 0.5) balloon(kx, ky - 33, 'Qual andar?', 4.2);
    // papéis voando
    for (const s of climb.papers) {
      const x = Math.round(s.x);
      const y = sy(s.wy);
      g.globalAlpha = clamp(s.life, 0, 1);
      const phase = Math.floor(((s.rot % 3) + 3) % 3);
      if (s.landed) R(x - 2, y - 1, 5, 1, '#f1f5f9');
      else if (phase === 0) { R(x - 2, y - 2, 5, 3, '#f8fafc'); R(x - 1, y - 1, 3, 1, '#94a3b8'); }
      else if (phase === 1) { R(x - 1, y - 2, 3, 4, '#f1f5f9'); R(x, y - 1, 1, 2, '#94a3b8'); }
      else R(x - 2, y - 1, 5, 1, '#e2e8f0');
      g.globalAlpha = 1;
    }
    drawMinimap(n, p.commits, climb.read, K.y / CH, Math.round(K.y / CH), '#a16207');
  }

  function exitAny() {
    if (fade) return;
    if (scene === 'inside') exitBuilding();
    else if (scene === 'climb') exitClimb();
    else return;
    play('whoosh');
  }

  // ---------------------------------------------------------- estado para a interface
  let lastState = '';
  function emitState() {
    const st = inside
      ? { scene, project: inside.p.id, name: inside.p.name, floor: inside.P.floor, total: inside.n, read: inside.read.size, inElev: inside.P.inElev }
      : climb
        ? { scene, project: climb.p.id, name: climb.p.name, floor: Math.round(climb.K.y / CH), total: climb.n, read: climb.read.size, grabbing: climb.K.mode === 'grab' }
        : { scene, stage: street.seq?.stage || null };
    st.character = character;
    if (fade) st.transition = true;
    const key = JSON.stringify(st);
    if (key !== lastState) {
      lastState = key;
      cb.onState?.(st);
    }
  }

  function setPaused(v) {
    if (paused && !v) resumeAt = performance.now() + 250;
    paused = v;
    if (v) for (const k in keys) keys[k] = false;
  }

  // ---------------------------------------------------------- laço
  let raf = 0;
  let last = performance.now();
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused) {
      time += dt;
      if (just.has('exit')) exitAny();
      if (scene === 'street') updateStreet(dt);
      else if (scene === 'inside' && inside && !fade) updateInside(dt);
      else if (scene === 'climb' && climb && !fade) updateClimb(dt);
      if (fade) {
        fade.t += dt * fade.dir * 2.6;
        if (fade.dir > 0 && fade.t >= 1) {
          fade.then?.();
          fade.dir = -1;
          fade.t = 1;
        } else if (fade.dir < 0 && fade.t <= 0) {
          fade = null;
          if (briefing) {
            // o personagem só se move depois que a janela do dossiê for fechada (setPaused(false))
            const p = briefing;
            briefing = null;
            say(scene === 'climb' ? 'Clique em um andar · ↑ ↓ escala · Espaço enfia a mão na janela' : '← → anda · ↑ ↓ na porta do elevador · Espaço abre o commit', 4);
            if (cb.onEnter) {
              setPaused(true);
              cb.onEnter(p);
            }
          }
        }
      }
      if (toast) {
        toast.t -= dt;
        if (toast.t <= 0) toast = null;
      }
    }
    just.clear();

    g.imageSmoothingEnabled = false;
    if (scene === 'street') drawStreet();
    else if (scene === 'inside' && inside) drawInside();
    else if (scene === 'climb' && climb) drawClimb();
    if (toast) {
      const w = Math.min(W - 20, toast.msg.length * charW(4.2) + 12);
      g.globalAlpha = 0.85;
      R(W / 2 - w / 2, 6, w, 10, '#0b0d17');
      g.globalAlpha = 1;
      T(toast.msg, W / 2, 8, { size: 4.2, align: 'center', color: '#fde68a', maxW: W - 26 });
    }
    if (fade) {
      g.globalAlpha = clamp(fade.t, 0, 1);
      R(0, 0, W, H, '#000');
      g.globalAlpha = 1;
      texts = texts.filter(() => fade.t < 0.5);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(buf, 0, 0, W, H, 0, 0, W * ps, H * ps);
    flushTexts();
    emitState();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  raf = requestAnimationFrame(frame);

  return {
    select: (i) => startTrip(i),
    exit: () => exitAny(),
    setCharacter(c) {
      if (!CHARACTERS.includes(c) || scene !== 'street' || street.seq || fade) return false;
      character = c;
      Object.assign(street.player, { climbY: 0, alpha: 1, visible: true, walking: false });
      return true;
    },
    press,
    travelTo,
    setPaused,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      canvas.remove();
    },
  };
}
