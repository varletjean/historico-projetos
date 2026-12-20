// "Sobe & Desce" — jogo original em pixel-art (Canvas 2D).
// Rua: o personagem espera, chama um táxi e vai até o prédio escolhido.
// Prédio: cada andar é um commit; secretárias e estagiários entregam a pilha de papéis (detalhes do commit).

const FH = 44; // altura de um andar (pixels virtuais)
const WALK = 62;
const NPC_SPEED = 40;

const PAL = {
  player: { hair: '#3b2a20', skin: '#f2c29b', shirt: '#14b8a6', shade: '#0f766e', legs: '#334155', shoes: '#111827', acc: '#fb923c' },
  secretaria: { hair: '#7c2d12', skin: '#e8b48f', shirt: '#a855f7', shade: '#7e22ce', legs: '#1e293b', shoes: '#be123c', acc: '#111827' },
  estagiario: { hair: '#111827', skin: '#c68a5e', shirt: '#22c55e', shade: '#15803d', legs: '#475569', shoes: '#f8fafc', acc: '#ef4444' },
  recepcao: { hair: '#facc15', skin: '#f5d0b0', shirt: '#0ea5e9', shade: '#0369a1', legs: '#1e293b', shoes: '#111827', acc: '#111827' },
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
  let paused = false;
  let resumeAt = 0; // ignora teclas logo após fechar um modal (ex.: o Esc que fechou o modal)
  let time = 0;

  // ---------------------------------------------------------- desenho básico
  const R = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const T = (str, x, y, o = {}) => texts.push({ str: String(str), x, y, size: 5, color: '#fff', align: 'left', ...o });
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
    const bx = Math.round(clamp(x - w / 2, 2, W - w - 2));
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
    } else if (kind === 'recepcao') {
      R(-1, -19 + bob, 1, 3, '#111827');
      R(0, -16 + bob, 2, 1, '#111827');
    }
    g.restore();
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
  let scene = 'street';
  let inside = null;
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
      canvas.style.cursor = hitMinimap(p.x, p.y) != null ? 'pointer' : 'default';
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
    const P = street.player;
    if (Math.abs(P.x - doorX) < 4) {
      street.seq = { stage: 'enter', t: 0, i, doorX, dir: 1 };
      return;
    }
    const dir = doorX >= P.x ? 1 : -1;
    street.seq = { stage: 'call', t: 0, i, doorX, dir };
    street.follow = true;
    P.dir = dir;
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
          s.stage = 'board';
          s.t = 0;
        }
      } else if (s.stage === 'board') {
        P.alpha = Math.max(0, 1 - s.t * 3);
        if (s.t > 0.45) {
          P.visible = false;
          s.stage = 'ride';
          s.t = 0;
        }
      } else if (s.stage === 'ride') {
        if (moveTaxi(s.doorX + s.dir * 24, 230)) {
          P.x = s.doorX + s.dir * 12;
          P.dir = -s.dir;
          P.visible = true;
          P.alpha = 1;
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
      } else if (s.stage === 'enter') {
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
    if (P.visible) drawPerson(P.x - cam, gy + 3, 'player', { dir: P.dir, walking: P.walking, anim: P.anim, alpha: P.alpha });
    const s = street.seq;
    if (s && s.stage === 'call') balloon(P.x - cam, gy - 20, 'TÁXI!', 6);
    if (!s && scene === 'street' && Math.sin(time * 1.2) > 0.6) balloon(P.x - cam, gy - 20, 'Qual prédio?', 4.2);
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
      welcome: 3,
    };
    say('← → anda · ↑ ↓ na porta do elevador · Espaço abre o commit', 4);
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

  const shaftC = () => Math.round(W / 2);
  const elevFloor = () => Math.round(inside.E.y / FH);

  function getNpcs(k) {
    let list = inside.npcs.get(k);
    if (list) return list;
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
  }

  function openCommit(k) {
    if (k < 1 || k > inside.n) return;
    inside.read.add(k);
    cb.onCommit?.(inside.p, k - 1);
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
      return;
    }
    callElev(k);
  }

  function hitMinimap(x, y) {
    if (!inside || inside.n < 1) return null;
    const top = 12;
    const bottom = H - 14;
    if (x < W - 16 || x > W - 2 || y < top || y > bottom) return null;
    return clamp(Math.round(((bottom - y) / (bottom - top)) * inside.n), 0, inside.n);
  }

  function updateInside(dt) {
    const { P, E } = inside;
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
        P.x += mv * WALK * dt;
        P.dir = mv;
        P.walking = true;
      }
      P.x = clamp(P.x, 13, W - 22);
      if (P.floor === 0 && P.x <= 13 && keys.left) return exitBuilding();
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
      if (just.has('action') && P.floor > 0) openCommit(P.floor);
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
        } else E.y += stepY;
      }
    } else {
      E.doors = Math.min(1, E.doors + dt * 3);
    }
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
            if (Math.abs(dx) > 6) {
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
    const target = clamp(P.wy - (H - 14) * 0.3, 0, Math.max(0, top - (H - 14)));
    inside.camY += (target - inside.camY) * Math.min(1, dt * 7);
    if (inside.welcome > 0) inside.welcome -= dt;
    if (inside.bumpFx) inside.bumpFx.t -= dt;
  }

  function drawInside() {
    const { P, E, n, p, b } = inside;
    const sc = shaftC();
    const sy = (wy) => Math.round(H - 14 - (wy - inside.camY));
    g.fillStyle = '#0b1026';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) R(Math.floor(hash(i, 1) * W), Math.floor(hash(i, 2) * H), 1, 1, '#475569');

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
        const rx = Math.round(W * 0.78);
        drawPerson(rx + 4, yb, 'recepcao', { dir: -1, seed: 3 });
        R(rx - 14, yb - 12, 26, 12, '#7c4a2d');
        R(rx - 14, yb - 12, 26, 2, '#a16207');
        R(sc - 70 < 30 ? 30 : sc - 70, top + 4, 1, 1, 'transparent');
        T(p.name, (sc + 26 + W - 24) / 2, top + 5, { size: 5.5, align: 'center', color: '#fde68a', maxW: W - sc - 60 });
        T(`${fmt(p.start)} → ${fmt(p.end)} · ${n} andares`, (sc + 26 + W - 24) / 2, top + 12, { size: 3.6, align: 'center', color: '#e2e8f0', maxW: W - sc - 60, bold: false });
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
        T(`#${k} · ${commit.typeLabel} · ${fmt(commit.date)}${read ? ' ✔' : ''}`, 24, top + 4, { size: 3.7, color: commit.typeColor, maxW: sc - 40 });
        T(commit.title, 24, top + 9.5, { size: 3.9, color: '#f1f5f9', maxW: sc - 40, bold: false });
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
    if (P.inElev) drawPerson(sc, cy - 1, 'player', { dir: P.dir, seed: 1 });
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
      drawPerson(P.x, sy(P.wy), 'player', { dir: P.dir, walking: P.walking, anim: P.anim, alpha: P.stun > 0 && Math.floor(P.stun * 20) % 2 ? 0.55 : 1 });
      if (P.stun > 0.1) for (let i = 0; i < 3; i++) {
        const a = time * 8 + (i * Math.PI * 2) / 3;
        R(P.x + Math.cos(a) * 5, sy(P.wy) - 25 + Math.sin(a) * 1.5, 1, 1, '#fde68a');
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
    if (inside.welcome > 0 && !P.inElev && P.floor === 0) balloon(Math.round(W * 0.78) + 4, sy(0) - 22, `Bem-vindo! São ${n} andares.`, 4);

    // minimapa
    if (n >= 1) {
      const top = 12;
      const bottom = H - 14;
      R(W - 13, top - 2, 9, bottom - top + 4, '#0b0d17');
      const segH = (bottom - top) / (n + 1);
      for (let k = 1; k <= n; k++) {
        const y0 = bottom - (k + 1) * segH;
        g.globalAlpha = inside.read.has(k) ? 1 : 0.45;
        R(W - 11, y0, 5, Math.max(1, segH), p.commits[k - 1].typeColor);
      }
      g.globalAlpha = 1;
      const my = bottom - (E.y / FH + 0.5) * segH;
      R(W - 16, my - 1, 3, 3, '#ffffff');
      const py = bottom - (P.floor + 0.5) * segH;
      R(W - 4, py - 1, 2, 3, PAL.player.shirt);
    }
  }

  // ---------------------------------------------------------- estado para a interface
  let lastState = '';
  function emitState() {
    const st = inside
      ? { scene, project: inside.p.id, name: inside.p.name, floor: inside.P.floor, total: inside.n, read: inside.read.size, inElev: inside.P.inElev }
      : { scene, stage: street.seq?.stage || null };
    if (fade) st.transition = true;
    const key = JSON.stringify(st);
    if (key !== lastState) {
      lastState = key;
      cb.onState?.(st);
    }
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
      if (just.has('exit') && scene === 'inside') exitBuilding();
      if (scene === 'street') updateStreet(dt);
      else if (inside && !fade) updateInside(dt);
      if (fade) {
        fade.t += dt * fade.dir * 2.6;
        if (fade.dir > 0 && fade.t >= 1) {
          fade.then?.();
          fade.dir = -1;
          fade.t = 1;
        } else if (fade.dir < 0 && fade.t <= 0) fade = null;
      }
      if (toast) {
        toast.t -= dt;
        if (toast.t <= 0) toast = null;
      }
    }
    just.clear();

    g.imageSmoothingEnabled = false;
    if (scene === 'street') drawStreet();
    else if (inside) drawInside();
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
    exit: () => exitBuilding(),
    press,
    travelTo,
    setPaused(v) {
      if (paused && !v) resumeAt = performance.now() + 250;
      paused = v;
      if (v) for (const k in keys) keys[k] = false;
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      canvas.remove();
    },
  };
}
