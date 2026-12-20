// Cidade noturna 2D em three.js: cada prédio é um projeto e cada andar é um commit.
import * as THREE from 'three';

export const FLOOR_H = 16;
const ENTRANCE_H = 96;
const GAP = 80;
const SIDEWALK_H = 12;
const ROAD_H = 70;
const LANES = [
  { y: -SIDEWALK_H - 20, dir: 1 },
  { y: -SIDEWALK_H - 50, dir: -1 },
];
const PALETTE = ['#1e2540', '#24203d', '#1b2a3a', '#2a2238', '#1f2b33', '#262a45', '#2b2636'];
const CAR_COLORS = ['#e11d48', '#2563eb', '#f59e0b', '#10b981', '#e5e7eb', '#7c3aed', '#0ea5e9', '#f97316'];

// ------------------------------------------------------------ utilidades

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function seeded(seed) {
  let s = seed || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
}
const hexRgb = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixHex = (a, b, t) => {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const shade = (hex, f) => '#' + hexRgb(hex).map((v) => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0')).join('');
// cor "crua" (sem conversão de espaço de cor) para uniforms de shader
const rawVec3 = (hex) => new THREE.Vector3(...hexRgb(hex).map((v) => v / 255));
const easeOut = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
const fmt = (d) => new Date(d).toLocaleDateString('pt-BR');

function canvasTexture(w, h, draw, scale = 4) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const glowTex = canvasTexture(64, 64, (ctx) => {
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
}, 1);

function glowSprite(color, size, opacity = 0.6) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  m.scale.set(size, size, 1);
  return m;
}

function rect(w, h, color, opts = {}) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, ...opts }));
}

// ------------------------------------------------------------ shaders

const BUILDING_VERT = /* glsl */ `
  uniform vec2 uSize;
  varying vec2 vPos;
  void main() {
    vPos = position.xy + uSize * 0.5;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BUILDING_FRAG = /* glsl */ `
  precision highp float;
  uniform vec2 uSize;
  uniform float uFH, uFloors, uTime, uHover, uReveal, uSeed, uCols;
  uniform vec3 uBase;
  uniform sampler2D uTypes;
  varying vec2 vPos;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  void main() {
    if (vPos.y > uReveal) discard;
    float fi = floor(vPos.y / uFH);
    float fy = fract(vPos.y / uFH);
    bool hovered = abs(fi - uHover) < 0.5;

    vec3 col = uBase * (mod(fi, 2.0) < 1.0 ? 1.0 : 0.92);
    float sideStart = uSize.x * 0.84;
    bool side = vPos.x > sideStart;
    if (side) col *= 0.7;
    if (fy < 0.1) col *= 0.55; // laje entre andares

    // faixa colorida com o tipo do commit
    float stripeW = 5.0;
    vec3 tcol = texture2D(uTypes, vec2((fi + 0.5) / uFloors, 0.5)).rgb;
    if (vPos.x < stripeW && fy >= 0.1) col = tcol * (hovered ? 1.25 : 0.9);

    // janelas
    float left = stripeW + 6.0;
    float usable = sideStart - left - 4.0;
    float lx = vPos.x - left;
    if (fy > 0.28 && fy < 0.82) {
      if (lx > 0.0 && lx < usable) {
        float cw = usable / uCols;
        float ci = floor(lx / cw);
        float wx = fract(lx / cw);
        if (wx > 0.16 && wx < 0.84) {
          float h = hash(vec2(ci, fi) + uSeed);
          float period = floor(uTime * (0.03 + h * 0.08) + h * 37.0);
          float lit = step(0.42, hash(vec2(ci * 1.7 + period, fi * 3.1 + uSeed)));
          vec3 warm = mix(vec3(1.0, 0.80, 0.45), vec3(0.62, 0.85, 1.0), step(0.82, h));
          warm *= 1.0 - 0.25 * step(0.9, h) * (0.5 + 0.5 * sin(uTime * (4.0 + h * 6.0) + h * 40.0));
          vec3 w = mix(vec3(0.07, 0.09, 0.16), warm, lit);
          w += 0.06 * (1.0 - fy);
          if (hovered) w = mix(w, vec3(1.0, 0.95, 0.72), 0.65);
          col = w;
        }
      } else if (side && vPos.x > sideStart + 4.0 && vPos.x < uSize.x - 4.0) {
        float h = hash(vec2(fi, uSeed * 0.3));
        col = mix(col, vec3(0.55, 0.45, 0.3), step(0.7, h) * 0.6);
      }
    }
    if (hovered) col = mix(col, vec3(1.0, 0.85, 0.4), 0.18);
    // brilho na borda que está "subindo" durante a construção
    col += vec3(1.0, 0.8, 0.4) * smoothstep(6.0, 0.0, uReveal - vPos.y) * step(uReveal, uSize.y - 1.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SKYLINE_VERT = /* glsl */ `
  attribute vec2 aLocal;
  attribute float aSeed;
  varying vec2 vLocal;
  varying float vSeed;
  void main() {
    vLocal = aLocal;
    vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKYLINE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uWin, uTime;
  varying vec2 vLocal;
  varying float vSeed;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 col = uColor;
    vec2 cell = floor(vLocal / vec2(9.0, 13.0));
    vec2 f = fract(vLocal / vec2(9.0, 13.0));
    float h = hash(cell + vSeed);
    float on = step(0.88, h) * step(0.3, hash(cell + floor(uTime * 0.05 + h * 9.0)));
    if (vLocal.x > 4.0 && f.x > 0.3 && f.x < 0.7 && f.y > 0.3 && f.y < 0.72) col = mix(col, vec3(1.0, 0.82, 0.5), on * uWin);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERT = /* glsl */ `
  uniform vec2 uRes, uOffset;
  uniform float uTime, uPR;
  attribute float aSize, aPhase, aDepth;
  varying float vAlpha;
  void main() {
    vec2 p = mod(position.xy * uRes - uOffset * aDepth, uRes);
    vAlpha = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (0.8 + aPhase) + aPhase * 30.0));
    gl_PointSize = aSize * uPR;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
  }
`;
const STAR_FRAG = /* glsl */ `
  precision highp float;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), a * vAlpha);
  }
`;

// ------------------------------------------------------------ texturas desenhadas

function facadeTexture(project, w, h, base, accent) {
  return canvasTexture(w, h, (ctx) => {
    const front = w * 0.84;
    ctx.fillStyle = shade(base, 0.9);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = shade(base, 0.62);
    ctx.fillRect(front, 0, w - front, h);
    // tijolos discretos
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.5;
    for (let y = 50; y < h; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(front, y);
      ctx.stroke();
    }

    // letreiro
    const sx = 7;
    const sy = 7;
    const sw = front - 14;
    const sh = 38;
    ctx.fillStyle = '#080b17';
    ctx.beginPath();
    ctx.roundRect(sx, sy, sw, sh, 4);
    ctx.fill();
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 6;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    let size = 14;
    ctx.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    while (ctx.measureText(project.name).width > sw - 10 && size > 7) {
      size -= 0.5;
      ctx.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.shadowBlur = 8;
    ctx.fillText(project.name, sx + sw / 2, sy + 14);
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 7.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`Início ${fmt(project.start)}  •  Fim ${fmt(project.end)}`, sx + sw / 2, sy + 29);

    // porta
    const dw = 24;
    const dh = 34;
    const dx = front / 2 - dw / 2;
    const dy = h - dh - 3;
    const g = ctx.createLinearGradient(0, dy, 0, dy + dh);
    g.addColorStop(0, '#ffd98a');
    g.addColorStop(1, '#f59e0b');
    ctx.fillStyle = '#0b0d16';
    ctx.fillRect(dx - 2, dy - 2, dw + 4, dh + 2);
    ctx.fillStyle = g;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(dx + dw / 2 - 0.5, dy, 1, dh);
    // toldo
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(dx - 7, dy - 3);
    ctx.lineTo(dx + dw + 7, dy - 3);
    ctx.lineTo(dx + dw + 4, dy - 9);
    ctx.lineTo(dx - 4, dy - 9);
    ctx.fill();

    // vitrines
    const vw = Math.max(10, (front - dw) / 2 - 18);
    for (const vx of [9, front - 9 - vw]) {
      const vg = ctx.createLinearGradient(0, dy + 6, 0, dy + 28);
      vg.addColorStop(0, 'rgba(255,210,140,0.85)');
      vg.addColorStop(1, 'rgba(200,120,60,0.6)');
      ctx.fillStyle = '#0b0d16';
      ctx.fillRect(vx - 1.5, dy + 4.5, vw + 3, 25);
      ctx.fillStyle = vg;
      ctx.fillRect(vx, dy + 6, vw, 22);
    }
    // degrau
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(dx - 6, h - 3, dw + 12, 3);
  });
}

function moonTexture() {
  return canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(54, 50, 8, 64, 64, 62);
    g.addColorStop(0, '#fffbe8');
    g.addColorStop(1, '#d9d4bd');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(150,145,120,0.35)';
    for (const [x, y, r] of [[44, 48, 11], [82, 40, 7], [76, 80, 14], [40, 86, 6], [60, 66, 5], [92, 66, 5]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2);
}

function cloudTexture() {
  return canvasTexture(256, 96, (ctx) => {
    ctx.filter = 'blur(8px)';
    ctx.fillStyle = 'rgba(180,170,220,1)';
    for (const [x, y, r] of [[70, 58, 30], [110, 44, 38], [155, 54, 32], [190, 62, 22], [130, 66, 34]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 1);
}

function carTexture(color) {
  return canvasTexture(48, 20, (ctx) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(3, 15);
    ctx.lineTo(3, 10);
    ctx.quadraticCurveTo(4, 8, 10, 7.5);
    ctx.lineTo(15, 3);
    ctx.quadraticCurveTo(17, 2, 30, 2);
    ctx.lineTo(36, 7.5);
    ctx.quadraticCurveTo(45, 8, 46, 11);
    ctx.lineTo(46, 15);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(160,200,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(16.5, 4);
    ctx.lineTo(23, 4);
    ctx.lineTo(23, 7.5);
    ctx.lineTo(13, 7.5);
    ctx.closePath();
    ctx.moveTo(24.5, 4);
    ctx.lineTo(30, 4);
    ctx.lineTo(34, 7.5);
    ctx.lineTo(24.5, 7.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(43.5, 9.5, 2.5, 2);
    ctx.fillStyle = '#ff3b3b';
    ctx.fillRect(3, 9.5, 1.8, 2);
    for (const x of [12, 37]) {
      ctx.fillStyle = '#0a0a0f';
      ctx.beginPath();
      ctx.arc(x, 15.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b7280';
      ctx.beginPath();
      ctx.arc(x, 15.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

const beamTex = canvasTexture(128, 32, (ctx) => {
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(255,240,190,0.9)');
  g.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 14);
  ctx.lineTo(128, 0);
  ctx.lineTo(128, 32);
  ctx.lineTo(0, 18);
  ctx.fill();
}, 1);

// ------------------------------------------------------------ cena

export function createCity(container, projects, callbacks = {}) {
  let width = container.clientWidth || 800;
  let height = container.clientHeight || 600;
  const pr = Math.min(window.devicePixelRatio || 1, 2);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(pr);
  renderer.setSize(width, height);
  renderer.autoClear = false;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';

  const disposables = [glowTex, beamTex];
  const track = (o) => (disposables.push(o), o);

  // ---------- fundo (coordenadas de tela)
  const bgScene = new THREE.Scene();
  bgScene.background = track(canvasTexture(4, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#03040c');
    g.addColorStop(0.45, '#0b1433');
    g.addColorStop(0.8, '#2a1a4a');
    g.addColorStop(1, '#5a2d5c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
  }, 1));
  const bgCam = new THREE.OrthographicCamera(0, width, height, 0, -10, 10);

  const STAR_N = 420;
  const sr = seeded(42);
  const starGeo = new THREE.BufferGeometry();
  const sp = new Float32Array(STAR_N * 3);
  const ss = new Float32Array(STAR_N);
  const sph = new Float32Array(STAR_N);
  const sd = new Float32Array(STAR_N);
  for (let i = 0; i < STAR_N; i++) {
    sp[i * 3] = sr();
    sp[i * 3 + 1] = sr();
    ss[i] = 1 + sr() * sr() * 2.8;
    sph[i] = sr() * 3;
    sd[i] = 0.3 + sr() * 0.7;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(ss, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
  starGeo.setAttribute('aDepth', new THREE.BufferAttribute(sd, 1));
  const starMat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uRes: { value: new THREE.Vector2(width, height) }, uOffset: { value: new THREE.Vector2() }, uTime: { value: 0 }, uPR: { value: pr } },
  });
  const stars = new THREE.Points(track(starGeo), track(starMat));
  stars.frustumCulled = false;
  bgScene.add(stars);

  const moon = rect(64, 64, 0xffffff, { map: track(moonTexture()), transparent: true });
  const moonGlow = glowSprite(0xfff1c1, 300, 0.32);
  bgScene.add(moonGlow, moon);

  const cloudT = track(cloudTexture());
  const clouds = Array.from({ length: 5 }, (_, i) => {
    const c = rect(260, 96, 0xffffff, { map: cloudT, transparent: true, opacity: 0.07 + sr() * 0.07, depthWrite: false });
    c.userData = { base: sr() * 2000, y: 0.55 + sr() * 0.35, speed: 4 + sr() * 8, s: 0.8 + sr() * 1.2 };
    c.scale.setScalar(c.userData.s);
    bgScene.add(c);
    return c;
  });

  const shooting = rect(140, 2, 0xffffff, { map: track(canvasTexture(64, 4, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 4);
  }, 1)), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  shooting.rotation.z = -0.45;
  bgScene.add(shooting);
  let shootingState = { next: 3, start: 0, x: 0, y: 0 };

  // ---------- mundo
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  camera.position.z = 500;

  // layout dos prédios
  let x = 0;
  const buildings = projects.map((p, i) => {
    const r = seeded(hashStr(p.id));
    const w = 150 + Math.floor(r() * 3) * 20;
    const n = Math.min(p.commits.length, 4096);
    const accent = langAccent(p.language);
    const base = mixHex(PALETTE[Math.floor(r() * PALETTE.length)], accent, 0.14);
    const b = { project: p, index: i, x, w, n, base, accent, r, reveal: 0, delay: 0.25 + i * 0.18, dur: Math.min(2.6, 1.1 + n * 0.006) };
    x += w + GAP;
    return b;
  });
  const cityW = Math.max(0, x - GAP);
  const maxFloors = Math.max(1, ...buildings.map((b) => b.n));
  const cityCenter = cityW / 2;

  function langAccent(lang) {
    const map = { JavaScript: '#facc15', TypeScript: '#60a5fa', Python: '#38bdf8', Vue: '#34d399', Java: '#f97316', 'C#': '#a3e635', PHP: '#a78bfa', Ruby: '#f87171', Go: '#22d3ee', Rust: '#fb923c', HTML: '#fb7185', CSS: '#c084fc', Dart: '#2dd4bf', Kotlin: '#c084fc', Swift: '#fb923c' };
    return map[lang] || '#f472b6';
  }

  // skylines de fundo (paralaxe)
  function makeSkyline(seed, color, minH, maxH, win, z) {
    const r = seeded(seed);
    const pos = [];
    const local = [];
    const seeds = [];
    const idx = [];
    let sx = -2500;
    let v = 0;
    while (sx < cityW + 2500) {
      const w = 40 + r() * 80;
      const h = minH + r() * r() * (maxH - minH) + r() * 40;
      const y0 = -200;
      pos.push(sx, y0, 0, sx + w, y0, 0, sx + w, h, 0, sx, h, 0);
      local.push(0, y0, w, y0, w, h, 0, h);
      const s = r() * 100;
      seeds.push(s, s, s, s);
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
      sx += w + r() * 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aLocal', new THREE.Float32BufferAttribute(local, 2));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKYLINE_VERT,
      fragmentShader: SKYLINE_FRAG,
      uniforms: { uColor: { value: rawVec3(color) }, uWin: { value: win }, uTime: { value: 0 } },
    });
    const mesh = new THREE.Mesh(track(geo), track(mat));
    mesh.position.z = z;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  }
  const farSky = makeSkyline(7, '#141634', 120, 420, 0.35, -40);
  const midSky = makeSkyline(11, '#0e1026', 80, 300, 0.6, -30);

  // chão e rua
  const ground = rect(cityW + 20000, 4000, 0x07080f);
  ground.position.set(cityCenter, -SIDEWALK_H - ROAD_H - 2000, 4);
  const sidewalk = rect(cityW + 20000, SIDEWALK_H, 0x2a2d3f);
  sidewalk.position.set(cityCenter, -SIDEWALK_H / 2, 5);
  const curb = rect(cityW + 20000, 2, 0x4b5068);
  curb.position.set(cityCenter, -SIDEWALK_H, 5.1);
  const road = rect(cityW + 20000, ROAD_H, 0x14151f);
  road.position.set(cityCenter, -SIDEWALK_H - ROAD_H / 2, 5);
  const dashTex = track(canvasTexture(64, 4, (ctx) => {
    ctx.fillStyle = 'rgba(250,204,21,0.75)';
    ctx.fillRect(0, 0, 30, 4);
  }, 1));
  dashTex.wrapS = THREE.RepeatWrapping;
  dashTex.repeat.set((cityW + 20000) / 64, 1);
  const dashes = rect(cityW + 20000, 2, 0xffffff, { map: dashTex, transparent: true });
  dashes.position.set(cityCenter, -SIDEWALK_H - ROAD_H / 2, 5.2);
  scene.add(ground, sidewalk, curb, road, dashes);

  // postes
  const lamps = [];
  const lampXs = [-GAP / 2, ...buildings.map((b) => b.x + b.w + GAP / 2)];
  for (const lx of lampXs) {
    const g = new THREE.Group();
    const pole = rect(2.5, 78, 0x394058);
    pole.position.set(0, 39, 0);
    const arm = rect(14, 2, 0x394058);
    arm.position.set(6, 77, 0);
    const head = rect(10, 3.5, 0xffe9b0);
    head.position.set(12, 75, 0.1);
    const glow = glowSprite(0xffd27a, 90, 0.5);
    glow.position.set(12, 72, 0.2);
    const pool = glowSprite(0xffd27a, 1, 0.25);
    pool.scale.set(110, 18, 1);
    pool.position.set(12, -4, 0.2);
    g.add(pole, arm, head, glow, pool);
    g.position.set(lx, 0, 7);
    g.userData = { glow, phase: Math.random() * 10 };
    scene.add(g);
    lamps.push(g);
  }

  // prédios
  for (const b of buildings) {
    const p = b.project;
    const group = new THREE.Group();
    group.position.set(b.x + b.w / 2, 0, 0);
    scene.add(group);
    b.group = group;

    const facade = rect(b.w, ENTRANCE_H, 0xffffff, { map: track(facadeTexture(p, b.w, ENTRANCE_H, b.base, b.accent)) });
    facade.position.set(0, ENTRANCE_H / 2, 1);
    group.add(facade);
    const neon = glowSprite(new THREE.Color(b.accent), b.w * 1.1, 0.18);
    neon.scale.set(b.w * 1.2, 70, 1);
    neon.position.set(-b.w * 0.08, ENTRANCE_H - 26, 1.5);
    group.add(neon);
    b.neon = neon;

    if (b.n > 0) {
      const data = new Uint8Array(b.n * 4);
      p.commits.slice(0, b.n).forEach((c, k) => {
        const [r, g, bl] = hexRgb(c.typeColor || '#9ca3af');
        data.set([r, g, bl, 255], k * 4);
      });
      const typesTex = track(new THREE.DataTexture(data, b.n, 1, THREE.RGBAFormat));
      typesTex.magFilter = THREE.NearestFilter;
      typesTex.minFilter = THREE.NearestFilter;
      typesTex.needsUpdate = true;
      const H = b.n * FLOOR_H;
      const mat = track(new THREE.ShaderMaterial({
        vertexShader: BUILDING_VERT,
        fragmentShader: BUILDING_FRAG,
        uniforms: {
          uSize: { value: new THREE.Vector2(b.w, H) },
          uFH: { value: FLOOR_H },
          uFloors: { value: b.n },
          uTime: { value: 0 },
          uHover: { value: -1 },
          uReveal: { value: 0 },
          uSeed: { value: b.r() * 100 },
          uCols: { value: Math.max(2, Math.round((b.w * 0.84 - 15) / 22)) },
          uBase: { value: rawVec3(b.base) },
          uTypes: { value: typesTex },
        },
      }));
      const body = new THREE.Mesh(track(new THREE.PlaneGeometry(b.w, H)), mat);
      body.position.set(0, ENTRANCE_H + H / 2, 1);
      group.add(body);
      b.mat = mat;
    }

    // telhado
    const roof = new THREE.Group();
    const cap = rect(b.w + 6, 6, shade(b.base, 0.6));
    cap.position.set(0, 3, 0);
    roof.add(cap);
    if (b.n >= 15 || b.r() > 0.5) {
      const antH = 18 + Math.min(40, b.n * 0.2);
      const ant = rect(2, antH, 0x4b5068);
      ant.position.set(b.w * 0.22, 6 + antH / 2, 0);
      const light = glowSprite(0xff3344, 22, 0.9);
      light.position.set(b.w * 0.22, 6 + antH, 0.1);
      const dotL = rect(3, 3, 0xff4455);
      dotL.position.copy(light.position);
      roof.add(ant, light, dotL);
      b.blink = light;
    }
    if (b.r() > 0.45) {
      const tank = rect(22, 16, shade(b.base, 0.75));
      tank.position.set(-b.w * 0.2, 18, 0);
      const l1 = rect(2, 8, 0x394058);
      l1.position.set(-b.w * 0.2 - 8, 8, 0);
      const l2 = l1.clone();
      l2.position.x = -b.w * 0.2 + 8;
      roof.add(tank, l1, l2);
    }
    roof.position.set(0, ENTRANCE_H, 1.2);
    group.add(roof);
    b.roof = roof;
  }

  // carros
  const cars = Array.from({ length: Math.max(6, Math.round(cityW / 220)) }, (_, i) => {
    const lane = LANES[i % 2];
    const color = CAR_COLORS[i % CAR_COLORS.length];
    const g = new THREE.Group();
    const body = rect(48, 20, 0xffffff, { map: track(carTexture(color)), transparent: true });
    body.position.set(0, 10, 0.2);
    const beam = rect(80, 20, 0xffffff, { map: beamTex, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
    beam.position.set(24 + 40, 9, 0.1);
    const tail = glowSprite(0xff2233, 14, 0.7);
    tail.position.set(-23, 10, 0.3);
    g.add(beam, body, tail);
    g.scale.x = lane.dir;
    g.position.set(-400 + Math.random() * (cityW + 800), lane.y - 8, 6 + i * 0.01);
    g.userData = { dir: lane.dir, speed: 40 + Math.random() * 60 };
    scene.add(g);
    return g;
  });

  // ---------- câmera e interação
  const view = { cx: cityCenter, cy: 200, zoom: 1 };
  const target = { ...view };
  let animating = false;

  const zoomLimits = () => {
    const min = Math.min(width / (cityW + 1200), height / (ENTRANCE_H + maxFloors * FLOOR_H + 600), 0.6);
    return [min, 8];
  };
  function clampView(v) {
    const [zmin, zmax] = zoomLimits();
    v.zoom = Math.min(zmax, Math.max(zmin, v.zoom));
    v.cx = Math.min(cityW + 400, Math.max(-400, v.cx));
    const halfH = height / 2 / v.zoom;
    const top = ENTRANCE_H + maxFloors * FLOOR_H + 300;
    v.cy = Math.max(-SIDEWALK_H - ROAD_H - 120 + halfH, Math.min(top - halfH, v.cy));
    if (top - (-SIDEWALK_H - ROAD_H - 120) < 2 * halfH) v.cy = (top + (-SIDEWALK_H - ROAD_H - 120)) / 2;
  }
  function applyCamera() {
    const hw = width / 2 / view.zoom;
    const hh = height / 2 / view.zoom;
    camera.left = -hw;
    camera.right = hw;
    camera.top = hh;
    camera.bottom = -hh;
    camera.position.x = view.cx;
    camera.position.y = view.cy;
    camera.updateProjectionMatrix();
  }
  function flyTo(v) {
    Object.assign(target, v);
    clampView(target);
    animating = true;
  }

  // full = true enquadra a cidade inteira; false mantém um zoom legível com a rua embaixo
  function fitAll(instant = false, full = false) {
    const top = ENTRANCE_H + maxFloors * FLOOR_H + 120;
    const bottom = -SIDEWALK_H - ROAD_H - 20;
    const fitWidth = width / (cityW + GAP * 2 + 60);
    let zoom = Math.min(fitWidth, height / (top - bottom));
    if (!full) zoom = Math.min(Math.max(fitWidth, 0.5), Math.max(zoom, 0.85));
    const halfH = height / 2 / zoom;
    const cy = top - bottom <= halfH * 2 ? (top + bottom) / 2 : bottom + halfH;
    const v = { cx: cityCenter, cy, zoom };
    if (instant) {
      Object.assign(view, v);
      clampView(view);
      Object.assign(target, view);
      applyCamera();
    } else flyTo(v);
  }

  function focusBuilding(i) {
    const b = buildings[i];
    if (!b) return;
    const H = ENTRANCE_H + b.n * FLOOR_H + 80;
    const bottom = -SIDEWALK_H - ROAD_H - 10;
    let zoom = Math.min(width / (b.w + 260), height / (H - bottom));
    zoom = Math.max(zoom, 0.8);
    const halfH = height / 2 / zoom;
    flyTo({ cx: b.x + b.w / 2, cy: bottom + halfH, zoom });
  }

  const toWorld = (clientX, clientY) => {
    const r = renderer.domElement.getBoundingClientRect();
    return { x: view.cx + (clientX - r.left - width / 2) / view.zoom, y: view.cy - (clientY - r.top - height / 2) / view.zoom };
  };

  function hitTest(clientX, clientY) {
    const { x: wx, y: wy } = toWorld(clientX, clientY);
    for (const b of buildings) {
      if (wx < b.x || wx > b.x + b.w) continue;
      if (wy >= 0 && wy < ENTRANCE_H) return { kind: 'facade', building: b };
      if (wy >= ENTRANCE_H && wy < ENTRANCE_H + b.reveal) {
        const index = Math.min(b.n - 1, Math.floor((wy - ENTRANCE_H) / FLOOR_H));
        return { kind: 'floor', building: b, index };
      }
    }
    return null;
  }

  let hovered = null;
  function setHover(hit, e) {
    const key = hit ? `${hit.kind}:${hit.building.index}:${hit.index ?? ''}` : '';
    const prevKey = hovered ? `${hovered.kind}:${hovered.building.index}:${hovered.index ?? ''}` : '';
    if (key !== prevKey) {
      if (hovered?.building.mat) hovered.building.mat.uniforms.uHover.value = -1;
      if (hit?.kind === 'floor' && hit.building.mat) hit.building.mat.uniforms.uHover.value = hit.index;
      hovered = hit;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }
    callbacks.onHover?.(
      hit && {
        kind: hit.kind,
        project: hit.building.project,
        index: hit.index,
        commit: hit.kind === 'floor' ? hit.building.project.commits[hit.index] : null,
      },
      e?.clientX,
      e?.clientY
    );
  }

  const pointers = new Map();
  let drag = null;
  let pinch = null;

  function onPointerDown(e) {
    renderer.domElement.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, moved: 0, cx: view.cx, cy: view.cy };
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
      drag = null;
    }
  }
  function onPointerMove(e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      view.zoom = pinch.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
      clampView(view);
      Object.assign(target, view);
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      if (drag.moved > 4) {
        animating = false;
        view.cx = drag.cx - dx / view.zoom;
        view.cy = drag.cy + dy / view.zoom;
        clampView(view);
        Object.assign(target, view);
        renderer.domElement.style.cursor = 'grabbing';
        callbacks.onHover?.(null);
        return;
      }
    }
    setHover(hitTest(e.clientX, e.clientY), e);
  }
  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (drag && drag.moved <= 4 && e.type === 'pointerup') {
      const hit = hitTest(e.clientX, e.clientY);
      if (hit?.kind === 'floor') callbacks.onFloorClick?.(hit.building.project, hit.index);
      if (hit?.kind === 'facade') callbacks.onFacadeClick?.(hit.building.project);
    }
    drag = null;
    renderer.domElement.style.cursor = hovered ? 'pointer' : 'grab';
  }
  function onLeave() {
    if (!drag) setHover(null);
  }
  function onWheel(e) {
    e.preventDefault();
    const before = toWorld(e.clientX, e.clientY);
    view.zoom *= Math.exp(-e.deltaY * 0.0015);
    clampView(view);
    const r = renderer.domElement.getBoundingClientRect();
    view.cx = before.x - (e.clientX - r.left - width / 2) / view.zoom;
    view.cy = before.y + (e.clientY - r.top - height / 2) / view.zoom;
    clampView(view);
    Object.assign(target, view);
    animating = false;
  }

  const el = renderer.domElement;
  el.style.cursor = 'grab';
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointercancel', onPointerUp);
  el.addEventListener('pointerleave', onLeave);
  el.addEventListener('wheel', onWheel, { passive: false });

  function resize() {
    width = container.clientWidth || width;
    height = container.clientHeight || height;
    renderer.setSize(width, height);
    bgCam.right = width;
    bgCam.top = height;
    bgCam.updateProjectionMatrix();
    starMat.uniforms.uRes.value.set(width, height);
    moon.position.set(width * 0.84, height * 0.8, 1);
    moonGlow.position.set(width * 0.84, height * 0.8, 0.5);
    clampView(view);
    applyCamera();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();
  fitAll(true);

  // ---------- loop
  const clock = new THREE.Clock();
  let raf = 0;
  let last = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const t = clock.getElapsedTime();
    const dt = Math.min(0.05, t - last);
    last = t;

    if (animating) {
      const k = 1 - Math.pow(0.0015, dt);
      view.cx += (target.cx - view.cx) * k;
      view.cy += (target.cy - view.cy) * k;
      view.zoom += (target.zoom - view.zoom) * k;
      if (Math.abs(target.zoom - view.zoom) < 0.001 && Math.abs(target.cx - view.cx) < 0.5 && Math.abs(target.cy - view.cy) < 0.5) {
        Object.assign(view, target);
        animating = false;
      }
    }
    applyCamera();

    // paralaxe
    farSky.position.x = (view.cx - cityCenter) * 0.55;
    midSky.position.x = (view.cx - cityCenter) * 0.3;
    farSky.material.uniforms.uTime.value = t;
    midSky.material.uniforms.uTime.value = t;
    starMat.uniforms.uTime.value = t;
    starMat.uniforms.uOffset.value.set(view.cx * 0.04, view.cy * 0.04);
    for (const c of clouds) {
      const span = width + 600;
      const cx = ((((c.userData.base + t * c.userData.speed - view.cx * 0.08) % span) + span) % span) - 300;
      c.position.set(cx, height * c.userData.y, 0.4);
    }

    // estrela cadente
    if (t > shootingState.next && !shootingState.start) {
      shootingState = { start: t, x: width * (0.2 + Math.random() * 0.6), y: height * (0.75 + Math.random() * 0.2), next: 0 };
    }
    if (shootingState.start) {
      const p = (t - shootingState.start) / 0.9;
      if (p >= 1) {
        shooting.material.opacity = 0;
        shootingState = { start: 0, next: t + 5 + Math.random() * 9 };
      } else {
        shooting.position.set(shootingState.x + p * 260, shootingState.y - p * 125, 0.6);
        shooting.material.opacity = Math.sin(p * Math.PI) * 0.9;
      }
    }

    // prédios
    for (const b of buildings) {
      const p = easeOut((t - b.delay) / b.dur);
      b.reveal = b.n * FLOOR_H * p;
      if (b.mat) {
        b.mat.uniforms.uTime.value = t;
        b.mat.uniforms.uReveal.value = b.reveal;
      }
      b.roof.position.y = ENTRANCE_H + b.reveal;
      b.roof.visible = p > 0.02 || b.n === 0;
      if (b.blink) b.blink.material.opacity = Math.sin(t * 2.6 + b.index) > 0.55 ? 0.95 : 0.12;
      b.neon.material.opacity = 0.15 + 0.05 * Math.sin(t * 3 + b.index * 1.3) + (Math.random() > 0.995 ? -0.1 : 0);
    }
    for (const l of lamps) l.userData.glow.material.opacity = 0.48 + 0.04 * Math.sin(t * 7 + l.userData.phase);

    for (const c of cars) {
      c.position.x += c.userData.dir * c.userData.speed * dt;
      if (c.userData.dir > 0 && c.position.x > cityW + 500) c.position.x = -500;
      if (c.userData.dir < 0 && c.position.x < -500) c.position.x = cityW + 500;
    }

    renderer.clear();
    renderer.render(bgScene, bgCam);
    renderer.clearDepth();
    renderer.render(scene, camera);
  }
  frame();

  return {
    fitAll: () => fitAll(false, true),
    focusBuilding,
    zoomBy(f) {
      flyTo({ ...view, zoom: view.zoom * f });
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('wheel', onWheel);
      for (const s of [scene, bgScene]) {
        s.traverse((o) => {
          o.geometry?.dispose();
          if (o.material) {
            o.material.map?.dispose();
            o.material.dispose();
          }
        });
      }
      disposables.forEach((d) => d !== glowTex && d !== beamTex && d.dispose?.());
      renderer.dispose();
      el.remove();
    },
  };
}
