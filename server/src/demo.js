// Dados fictícios usados enquanto nenhum repositório for configurado em projects.json.
import crypto from 'node:crypto';
import { parseCommit, explainCommitDetail } from './explain.js';
import { buildPayload } from './projects.js';
import { detectProduct, techFromFiles } from './insights.js';

// tópicos dos projetos fictícios → tecnologia ou integração
const TOPIC_TECH = { react: 'React', 'react-native': 'React Native', expo: 'Expo', vue: 'Vue', express: 'Express', fastapi: 'FastAPI', threejs: 'three.js' };
const TOPIC_INTEGRATION = {
  stripe: ['Stripe', 'Serviço externo'], postgres: ['PostgreSQL', 'Banco de dados'], mqtt: ['MQTT', 'Mensageria'],
  websocket: ['WebSocket', 'Mensageria'], 'socket.io': ['Socket.IO', 'Mensageria'],
};
function demoInsights(def) {
  const tech = def.topics.map((t) => TOPIC_TECH[t]).filter(Boolean);
  return {
    product: detectProduct(def.files, tech, def.language),
    tech: [...tech, ...techFromFiles(def.files)],
    integrations: def.topics.filter((t) => TOPIC_INTEGRATION[t]).map((t) => ({ name: TOPIC_INTEGRATION[t][0], kind: TOPIC_INTEGRATION[t][1], files: 1 })),
  };
}

function rng(seedStr) {
  let s = crypto.createHash('md5').update(seedStr).digest().readUInt32LE(0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const DEFS = [
  {
    name: 'loja-virtual', title: 'Loja Virtual', language: 'JavaScript', languages: { JavaScript: 61000, CSS: 14000, HTML: 3000 },
    start: '2023-02-06', end: '2023-08-28', commits: 64, stage: 'producao', homepage: 'https://loja-virtual.exemplo.com',
    description: 'E-commerce completo com catálogo, carrinho, checkout e painel administrativo.', topics: ['react', 'node', 'ecommerce', 'stripe'],
    features: ['catálogo de produtos', 'carrinho de compras', 'checkout com cartão', 'filtro por categoria', 'painel administrativo', 'cupom de desconto', 'cálculo de frete', 'login com Google'],
    files: ['src/components/ProductCard.jsx', 'src/components/Cart.jsx', 'src/pages/Checkout.jsx', 'src/pages/Admin.jsx', 'server/routes/orders.js', 'server/routes/products.js', 'server/models/Order.js', 'src/styles/cart.css', 'tests/cart.test.js', 'package.json'],
  },
  {
    name: 'app-financas', title: 'App de Finanças', language: 'TypeScript', languages: { TypeScript: 48000, JavaScript: 4000 },
    start: '2023-09-11', end: '2024-03-15', commits: 52, stage: 'validacao',
    description: 'Aplicativo mobile para controle de gastos pessoais com gráficos e metas.', topics: ['react-native', 'expo', 'finance'],
    features: ['cadastro de despesas', 'gráfico mensal', 'metas de economia', 'categorias personalizadas', 'exportação para CSV', 'modo escuro'],
    files: ['src/screens/Home.tsx', 'src/screens/Goals.tsx', 'src/components/Chart.tsx', 'src/services/storage.ts', 'src/hooks/useExpenses.ts', '__tests__/expenses.test.ts', '.github/workflows/ci.yml', 'package.json'],
  },
  {
    name: 'api-agendamentos', title: 'API de Agendamentos', language: 'JavaScript', languages: { JavaScript: 39000, Dockerfile: 600 },
    start: '2024-01-08', end: '2024-06-20', commits: 47, stage: 'producao', homepage: 'https://agenda.exemplo.com/docs',
    description: 'API REST para agendamento de serviços com notificações por e-mail e WhatsApp.', topics: ['express', 'postgres', 'api', 'docker'],
    features: ['cadastro de horários', 'notificação por e-mail', 'integração com WhatsApp', 'autenticação JWT', 'relatório de atendimentos', 'cancelamento automático'],
    files: ['src/routes/appointments.js', 'src/controllers/appointmentController.js', 'src/services/notification.js', 'src/models/Appointment.js', 'migrations/001_create_tables.sql', 'tests/appointments.test.js', 'Dockerfile', 'package.json'],
  },
  {
    name: 'dashboard-iot', title: 'Dashboard IoT', language: 'Vue', languages: { Vue: 30000, TypeScript: 18000, SCSS: 6000 },
    start: '2024-05-13', end: '2024-11-29', commits: 58, stage: 'testes',
    description: 'Painel em tempo real para monitorar sensores de temperatura e umidade via MQTT.', topics: ['vue', 'mqtt', 'iot', 'websocket'],
    features: ['gráfico em tempo real', 'alertas de temperatura', 'mapa de sensores', 'histórico por período', 'conexão MQTT'],
    files: ['src/components/SensorCard.vue', 'src/components/LiveChart.vue', 'src/views/Dashboard.vue', 'src/services/mqtt.ts', 'src/styles/theme.scss', 'tests/unit/sensor.spec.ts', 'package.json'],
  },
  {
    name: 'chatbot-atendimento', title: 'Chatbot de Atendimento', language: 'Python', languages: { Python: 42000, HTML: 2000 },
    start: '2025-01-20', end: '2025-07-10', commits: 71, stage: 'producao', homepage: 'https://bot.exemplo.com',
    description: 'Chatbot para atendimento ao cliente com base de conhecimento e transferência para humano.', topics: ['python', 'fastapi', 'nlp'],
    features: ['base de conhecimento', 'transferência para atendente', 'histórico de conversas', 'painel de métricas', 'respostas rápidas'],
    files: ['app/main.py', 'app/routes/chat.py', 'app/services/knowledge.py', 'app/models/conversation.py', 'tests/test_chat.py', 'requirements.txt', 'Dockerfile'],
  },
  {
    name: 'portfolio-3d', title: 'Portfólio 3D', language: 'JavaScript', languages: { JavaScript: 22000, CSS: 5000, HTML: 1500 },
    start: '2025-09-02', end: '2026-12-12', commits: 38, stage: 'desenvolvimento',
    description: 'Site pessoal interativo com cenas em three.js e animações ao rolar a página.', topics: ['threejs', 'gsap', 'portfolio'],
    features: ['cena 3D inicial', 'animação ao rolar', 'seção de projetos', 'formulário de contato', 'carregamento progressivo'],
    files: ['src/scene/World.js', 'src/scene/Camera.js', 'src/sections/Projects.js', 'src/styles/main.css', 'index.html', 'package.json'],
  },
  {
    name: 'jogo-quiz', title: 'Jogo de Quiz', language: 'TypeScript', languages: { TypeScript: 6000, CSS: 1200 },
    start: '2026-11-03', end: '2026-12-16', commits: 9, stage: 'inicio',
    description: 'Quiz multiplayer em tempo real (projeto recém-iniciado).', topics: ['socket.io', 'game'],
    features: ['sala de jogo', 'placar', 'perguntas aleatórias'],
    files: ['src/game/Room.ts', 'src/game/Score.ts', 'src/ui/Lobby.tsx', 'package.json'],
  },
];

const TEMPLATES = {
  feat: ['feat: adiciona {f}', 'feat({s}): implementa {f}', 'Adiciona {f}', 'feat: cria tela de {f}'],
  fix: ['fix: corrige erro em {f}', 'fix({s}): resolve bug ao salvar {f}', 'Corrige layout de {f}', 'fix: trata valor nulo em {f}'],
  refactor: ['refactor: reorganiza módulo de {f}', 'refactor({s}): extrai componente de {f}'],
  style: ['style: ajusta responsividade de {f}', 'style: melhora visual de {f}'],
  docs: ['docs: atualiza README', 'docs: documenta {f}'],
  test: ['test: adiciona testes de {f}', 'test({s}): cobre casos de erro de {f}'],
  build: ['build: atualiza dependências', 'chore(deps): adiciona biblioteca para {f}'],
  perf: ['perf: otimiza carregamento de {f}'],
  ci: ['ci: configura pipeline de testes', 'ci: adiciona deploy automático'],
};
const WEIGHTS = [['feat', 34], ['fix', 22], ['refactor', 10], ['style', 9], ['docs', 6], ['test', 8], ['build', 6], ['perf', 3], ['ci', 2]];
const AUTHORS = [{ name: 'Você', login: 'voce' }, { name: 'Colega Dev', login: 'colega-dev' }];

function weighted(r) {
  const total = WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [k, w] of WEIGHTS) if ((x -= w) < 0) return k;
  return 'feat';
}

function shotSvg(title, subtitle, hue) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,22%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360},55%,12%)"/></linearGradient></defs>
<rect width="960" height="600" fill="url(#g)"/><rect x="40" y="40" width="880" height="40" rx="8" fill="rgba(255,255,255,.08)"/>
<circle cx="64" cy="60" r="7" fill="#f87171"/><circle cx="88" cy="60" r="7" fill="#facc15"/><circle cx="112" cy="60" r="7" fill="#4ade80"/>
<rect x="40" y="110" width="240" height="450" rx="12" fill="rgba(255,255,255,.06)"/>
<rect x="310" y="110" width="610" height="210" rx="12" fill="rgba(255,255,255,.1)"/>
<rect x="310" y="350" width="290" height="210" rx="12" fill="rgba(255,255,255,.07)"/><rect x="630" y="350" width="290" height="210" rx="12" fill="rgba(255,255,255,.07)"/>
<text x="615" y="205" text-anchor="middle" font-family="Segoe UI,Arial" font-size="38" font-weight="700" fill="#fff">${title}</text>
<text x="615" y="250" text-anchor="middle" font-family="Segoe UI,Arial" font-size="22" fill="rgba(255,255,255,.7)">${subtitle}</text></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

function generate(def, idx) {
  const r = rng(def.name);
  const start = new Date(def.start + 'T09:00:00Z').getTime();
  const end = new Date(def.end + 'T18:00:00Z').getTime();
  const repo = `demo/${def.name}`;

  const times = [start, end];
  for (let i = 2; i < def.commits; i++) {
    // concentra commits em "rajadas" para a timeline ficar interessante
    const center = start + (end - start) * Math.pow(r(), 0.9);
    times.push(Math.min(end, Math.max(start, center + (r() - 0.5) * 6 * 86400000)));
  }
  times.sort((a, b) => a - b);

  const commits = times.map((t, i) => {
    let type;
    let title;
    const f = pick(r, def.features);
    if (i === 0) title = 'Initial commit';
    else if (i === times.length - 1 && def.stage === 'producao') title = 'ci: deploy da versão 1.0.0 em produção';
    else {
      type = weighted(r);
      title = pick(r, TEMPLATES[type]).replace('{f}', f).replace('{s}', f.split(' ')[0]);
    }
    const sha = crypto.createHash('sha1').update(`${repo}:${i}`).digest('hex');
    const a = r() < 0.8 ? AUTHORS[0] : AUTHORS[1];
    const body = r() < 0.25 ? `Detalhes: ajustes relacionados a ${f}, incluindo validações e mensagens para o usuário.` : '';
    return parseCommit({
      sha,
      html_url: null,
      commit: { message: body ? `${title}\n\n${body}` : title, author: { name: a.name, date: new Date(t).toISOString() } },
      author: { login: a.login, avatar_url: null },
    });
  });

  const hue = (idx * 53 + 200) % 360;
  return buildPayload({
    id: repo,
    repo,
    owner: 'demo',
    name: def.title,
    description: def.description,
    url: null,
    homepage: def.homepage || null,
    language: def.language,
    languages: def.languages,
    topics: def.topics,
    stars: Math.floor(r() * 40),
    forks: Math.floor(r() * 8),
    isPrivate: false,
    archived: false,
    defaultBranch: 'main',
    createdAt: new Date(start).toISOString(),
    truncated: false,
    stage: def.stage,
    stages: demoStages(def, commits),
    screenshots: [
      { url: shotSvg(def.title, 'Tela inicial', hue), caption: 'Tela inicial', source: 'demo' },
      { url: shotSvg(def.title, def.features[0], hue + 25), caption: def.features[0], source: 'demo' },
      { url: shotSvg(def.title, def.features[1] || 'Detalhes', hue + 50), caption: def.features[1] || 'Detalhes', source: 'demo' },
    ],
    hasReadme: true,
    rawBase: '',
    ...demoInsights(def),
    commits,
    _def: def,
  });
}

function demoStages(def, commits) {
  const order = ['inicio', 'desenvolvimento', 'testes', 'validacao', 'producao'];
  const idx = order.indexOf(def.stage);
  const reasons = {
    inicio: `Primeiro commit em ${new Date(commits[0].date).toLocaleDateString('pt-BR')}`,
    desenvolvimento: `${commits.length} commits de desenvolvimento`,
    testes: 'Arquivos de teste encontrados',
    validacao: 'Pipeline de CI configurado',
    producao: def.homepage ? `Publicado em ${def.homepage}` : 'Configuração de deploy encontrada',
  };
  return order.map((key, i) => ({ key, reached: i <= idx, reason: i <= idx ? reasons[key] : 'Etapa ainda não alcançada' }));
}

let cache = null;
function all() {
  return (cache ||= DEFS.map(generate));
}

export function getProjects() {
  return all().map(({ _def, ...p }) => p);
}

export function getReadme(repo) {
  const p = all().find((x) => x.repo === repo);
  if (!p) throw Object.assign(new Error('Projeto não encontrado'), { status: 404 });
  const d = p._def;
  const markdown = `# ${d.title}\n\n${d.description}\n\n## Funcionalidades\n\n${d.features.map((f) => `- ${f[0].toUpperCase() + f.slice(1)}`).join('\n')}\n\n## Tecnologias\n\n${d.topics.map((t) => `\`${t}\``).join(' · ')}\n\n## Como rodar\n\n\`\`\`bash\nnpm install\nnpm run dev\n\`\`\`\n\n> Projeto de demonstração gerado automaticamente.`;
  return { markdown, path: 'README.md', rawBase: '', blobBase: '' };
}

function fakePatch(r, file, commit, status) {
  const ext = file.split('.').pop();
  const word = commit.title.split(' ').slice(-1)[0].replace(/\W/g, '') || 'item';
  const Name = word[0].toUpperCase() + word.slice(1);
  const lines = [];
  const add = 2 + Math.floor(r() * 14);
  const del = status === 'added' ? 0 : Math.floor(r() * 6);
  lines.push(`@@ -${status === 'added' ? 0 : 10},${del} +${status === 'added' ? 1 : 10},${add} @@`);
  if (ext === 'json') {
    lines.push(' "dependencies": {');
    if (del) lines.push('-    "axios": "^1.5.0",');
    lines.push('+    "axios": "^1.7.2",', `+    "${pick(r, ['zod', 'dayjs', 'lodash', 'chart.js', 'socket.io-client'])}": "^${1 + Math.floor(r() * 4)}.${Math.floor(r() * 9)}.0",`);
    return lines.join('\n');
  }
  if (ext === 'py') {
    for (let i = 0; i < del; i++) lines.push(`-    return None  # TODO`);
    lines.push(`+def handle_${word.toLowerCase()}(data):`, '+    """Processa a requisição e valida os campos."""', '+    if not data:', '+        raise ValueError("dados obrigatórios")', '+    return service.save(data)');
    return lines.join('\n');
  }
  if (['css', 'scss'].includes(ext)) {
    for (let i = 0; i < del; i++) lines.push('-  padding: 8px;');
    lines.push(`+.${word.toLowerCase()} {`, '+  display: grid;', '+  gap: 12px;', '+  padding: 16px;', '+}');
    return lines.join('\n');
  }
  for (let i = 0; i < del; i++) lines.push(`-  const result = old${Name}(value);`);
  if (/\.(jsx|tsx|vue)$/.test(file)) {
    lines.push(`+export function ${Name}Panel({ items }) {`, '+  const [open, setOpen] = useState(false);', `+  return <section className="${word.toLowerCase()}">{items.map(render${Name})}</section>;`, '+}');
  } else if (/test|spec/.test(file)) {
    lines.push(`+describe('${word}', () => {`, `+  it('deve funcionar com dados válidos', () => {`, `+    expect(${word}(input)).toBeTruthy();`, '+  });', '+});');
  } else {
    lines.push(`+export async function ${word}${Name ? 'Handler' : ''}(req, res) {`, '+  const data = validate(req.body);', '+  const saved = await repository.save(data);', '+  res.status(201).json(saved);', '+}');
  }
  return lines.join('\n');
}

export function getCommitDetail(repo, sha) {
  const p = all().find((x) => x.repo === repo);
  const commit = p?.commits.find((c) => c.sha.startsWith(sha));
  if (!commit) throw Object.assign(new Error('Commit não encontrado'), { status: 404 });
  const r = rng(sha);
  const def = p._def;
  const idx = p.commits.indexOf(commit);
  let chosen;
  if (idx === 0) chosen = ['README.md', 'package.json', '.gitignore', ...def.files.slice(0, 3)];
  else {
    const n = 1 + Math.floor(r() * 4);
    const pool = [...def.files].sort(() => r() - 0.5);
    chosen = pool.slice(0, n);
    if (commit.type === 'test') chosen = [def.files.find((f) => /test|spec/.test(f)) || pool[0]];
    if (commit.type === 'docs') chosen = ['README.md'];
    if (commit.type === 'build') chosen = [def.files.find((f) => /package\.json|requirements/.test(f)) || 'package.json'];
  }
  const files = [...new Set(chosen)].map((filename) => {
    const status = idx === 0 ? 'added' : r() < 0.15 ? 'added' : 'modified';
    let patch = fakePatch(r, filename, commit, status);
    if (filename === 'README.md') patch = `@@ -1,3 +1,8 @@\n # ${def.title}\n+\n+${def.description}\n+\n+## Como rodar\n+npm install && npm run dev`;
    if (filename === '.gitignore') patch = '@@ -0,0 +1,3 @@\n+node_modules\n+dist\n+.env';
    const additions = patch.split('\n').filter((l) => l.startsWith('+')).length;
    const deletions = patch.split('\n').filter((l) => l.startsWith('-')).length;
    return { filename, status, additions, deletions, patch };
  });
  return { commit, explanation: explainCommitDetail(commit, files) };
}
