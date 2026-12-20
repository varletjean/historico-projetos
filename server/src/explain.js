// Gera explicações em português para commits, a partir da mensagem e dos arquivos alterados.

export const TYPE_INFO = {
  init: { label: 'Início', verb: 'cria a estrutura inicial do projeto', color: '#34d399' },
  feat: { label: 'Nova funcionalidade', verb: 'adiciona uma nova funcionalidade', color: '#4ade80' },
  fix: { label: 'Correção', verb: 'corrige um problema', color: '#f87171' },
  refactor: { label: 'Refatoração', verb: 'reorganiza o código sem mudar o comportamento', color: '#a78bfa' },
  style: { label: 'Estilo/Layout', verb: 'ajusta estilos, layout ou formatação', color: '#f472b6' },
  docs: { label: 'Documentação', verb: 'atualiza a documentação', color: '#60a5fa' },
  test: { label: 'Testes', verb: 'adiciona ou ajusta testes automatizados', color: '#facc15' },
  perf: { label: 'Desempenho', verb: 'melhora o desempenho', color: '#fb923c' },
  build: { label: 'Build/Dependências', verb: 'altera o processo de build ou as dependências', color: '#94a3b8' },
  ci: { label: 'CI/CD', verb: 'altera a integração ou entrega contínua', color: '#22d3ee' },
  chore: { label: 'Manutenção', verb: 'realiza tarefas de manutenção', color: '#cbd5e1' },
  revert: { label: 'Reversão', verb: 'desfaz uma alteração anterior', color: '#e11d48' },
  merge: { label: 'Merge', verb: 'integra outra branch ao código principal', color: '#818cf8' },
  update: { label: 'Atualização', verb: 'atualiza o projeto', color: '#9ca3af' },
};

const ALIASES = {
  feat: 'feat', feature: 'feat', add: 'feat',
  fix: 'fix', bugfix: 'fix', hotfix: 'fix',
  refactor: 'refactor', refact: 'refactor',
  style: 'style', ui: 'style',
  docs: 'docs', doc: 'docs',
  test: 'test', tests: 'test',
  perf: 'perf',
  build: 'build', deps: 'build',
  ci: 'ci',
  chore: 'chore',
  revert: 'revert',
  wip: 'update',
};

const KEYWORDS = [
  ['merge', /^merge\b/i],
  ['revert', /^revert\b/i],
  ['init', /initial commit|first commit|primeiro commit|commit inicial|^init\b|setup inicial|estrutura inicial/i],
  ['fix', /\b(fix|fixe[sd]|corrig\w*|correção|bug|erro|problema|hotfix|resolve[sd]?)\b/i],
  ['test', /\b(test\w*|spec|jest|vitest|cypress|pytest)\b/i],
  ['docs', /\b(readme|docs?|documenta\w*|changelog)\b/i],
  ['style', /\b(css|scss|style\w*|estilo\w*|layout|tema|theme|visual|responsiv\w*|ui)\b/i],
  ['refactor', /\b(refactor\w*|refator\w*|reorganiz\w*|clean\w*|limpeza|melhoria de código)\b/i],
  ['perf', /\b(perf\w*|desempenho|otimiz\w*|optimi\w*|cache)\b/i],
  ['ci', /\b(ci|pipeline|workflow|github actions|deploy\w*)\b/i],
  ['build', /\b(deps?|dependenc\w*|depend\w*|package|bump|upgrade|npm|yarn|webpack|vite|docker\w*)\b/i],
  ['feat', /\b(add\w*|adicion\w*|cri[aeo]\w*|implement\w*|nov[ao]s?|feature|create\w*|new|inclu\w*|permite)\b/i],
];

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Converte um commit da API (lista) em um objeto enxuto com explicação. */
export function parseCommit(raw) {
  const message = (raw.commit?.message || '').trim();
  const [titleLine = '', ...rest] = message.split('\n');
  const title = titleLine.trim();
  const body = rest.join('\n').trim();

  let type = null;
  let scope = null;
  let subject = title;
  let breaking = false;

  const m = title.match(/^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/);
  if (m && ALIASES[m[1].toLowerCase()]) {
    type = ALIASES[m[1].toLowerCase()];
    scope = m[2] || null;
    breaking = !!m[3] || /BREAKING CHANGE/.test(body);
    subject = m[4];
  } else {
    type = (KEYWORDS.find(([, re]) => re.test(title)) || ['update'])[0];
  }

  const info = TYPE_INFO[type];
  let summary = `${cap(info.verb)}${scope ? ` na área “${scope}”` : ''}: ${subject.replace(/\.$/, '')}.`;
  if (type === 'merge') summary = `Integra alterações de outra branch: ${subject}.`;
  if (breaking) summary += ' ⚠️ Contém alteração incompatível com versões anteriores.';

  const author = raw.commit?.author || {};
  return {
    sha: raw.sha,
    shortSha: raw.sha?.slice(0, 7),
    title,
    body,
    type,
    typeLabel: info.label,
    typeColor: info.color,
    scope,
    breaking,
    summary,
    date: author.date || raw.commit?.committer?.date,
    author: author.name || raw.author?.login || 'desconhecido',
    login: raw.author?.login || null,
    avatar: raw.author?.avatar_url || null,
    url: raw.html_url || null,
  };
}

// ---------------------------------------------------------------- arquivos

const AREAS = {
  test: 'Testes',
  docs: 'Documentação',
  style: 'Estilos (CSS)',
  frontend: 'Interface (front-end)',
  backend: 'Back-end / API',
  database: 'Banco de dados',
  config: 'Configuração e infraestrutura',
  assets: 'Imagens e recursos',
  source: 'Código-fonte',
};

export function classifyFile(path) {
  const p = path.toLowerCase();
  const ext = p.split('.').pop();
  if (/(^|\/)tests?\.\w+$/.test(p) || /(^|\/)(__tests__|tests?|spec|e2e|cypress)\//.test(p) || /\.(test|spec)\.\w+$/.test(p) || /(^|\/)test_\w+\.py$/.test(p)) return 'test';
  if (ext === 'md' || ext === 'mdx' || ext === 'txt' || /(^|\/)docs?\//.test(p)) return 'docs';
  if (['css', 'scss', 'sass', 'less', 'styl'].includes(ext)) return 'style';
  if (/(^|\/)(migrations?|prisma|db|database)\//.test(p) || ext === 'sql' || ext === 'prisma') return 'database';
  if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'woff', 'woff2', 'ttf', 'mp3', 'mp4', 'glb', 'gltf'].includes(ext)) return 'assets';
  if (
    /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml|dockerfile|docker-compose\.ya?ml|\.env[\w.]*|\.gitignore|\.eslintrc[\w.]*|\.prettierrc[\w.]*|tsconfig[\w.]*\.json|requirements\.txt|pyproject\.toml|pom\.xml|build\.gradle|makefile|procfile)$/.test(p) ||
    /(^|\/)\.github\//.test(p) || /(^|\/)k8s\//.test(p) ||
    /\.config\.\w+$/.test(p) || ['yml', 'yaml', 'toml', 'ini', 'lock'].includes(ext)
  ) return 'config';
  if (/(^|\/)(server|api|backend|routes?|controllers?|models?|services?|middlewares?)\//.test(p) || ['py', 'go', 'java', 'rb', 'php', 'cs', 'rs', 'kt', 'scala'].includes(ext)) return 'backend';
  if (['jsx', 'tsx', 'vue', 'svelte', 'html', 'astro'].includes(ext) || /(^|\/)(components?|pages|views|screens|client|frontend|public|ui)\//.test(p)) return 'frontend';
  return 'source';
}

const STATUS_LABEL = {
  added: 'criado', removed: 'removido', modified: 'modificado', renamed: 'renomeado',
  copied: 'copiado', changed: 'alterado', unchanged: 'sem alteração',
};

const GENERATED = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|composer\.lock|Cargo\.lock)$|\.min\.(js|css)$/;

const SYMBOL_PATTERNS = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/,
  /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
  /^\s*(?:public|private|protected|internal)\s+(?:static\s+)?(?:async\s+)?[\w<>[\],\s]+?\s+([A-Za-z_]\w*)\s*\(/,
];
const IGNORED_DEP_KEYS = new Set(['version', 'name', 'node', 'npm', 'main', 'type', 'license', 'description']);

function scanPatch(filename, patch, acc) {
  const isPkg = /(^|\/)package\.json$/.test(filename);
  const isReq = /(^|\/)requirements[\w-]*\.txt$/.test(filename);
  for (const line of patch.split('\n')) {
    const sign = line[0];
    if ((sign !== '+' && sign !== '-') || line.startsWith('+++') || line.startsWith('---')) continue;
    const text = line.slice(1);
    const bucket = sign === '+' ? 'added' : 'removed';
    if (isPkg) {
      const d = text.match(/^\s*"([^"]+)":\s*"([\^~>=<]*\d[^"]*|latest|\*)"/);
      if (d && !IGNORED_DEP_KEYS.has(d[1])) acc.deps[bucket].set(d[1], d[2]);
    } else if (isReq) {
      const d = text.match(/^\s*([A-Za-z0-9_.-]+)\s*(?:[=<>~!]=?\s*([\w.]+))?/);
      if (d && !text.trim().startsWith('#')) acc.deps[bucket].set(d[1], d[2] || '');
    } else {
      for (const re of SYMBOL_PATTERNS) {
        const s = text.match(re);
        if (s && !['if', 'for', 'while', 'switch', 'return', 'catch'].includes(s[1])) {
          acc.symbols[bucket].add(s[1]);
          break;
        }
      }
    }
  }
}

function truncatePatch(patch, maxLines) {
  const lines = patch.split('\n');
  if (lines.length <= maxLines) return { patch, truncated: false };
  return { patch: lines.slice(0, maxLines).join('\n'), truncated: true };
}

const listNames = (arr, max = 6) =>
  arr.length <= max ? arr.join(', ') : `${arr.slice(0, max).join(', ')} e mais ${arr.length - max}`;

/** Monta a explicação detalhada de um commit a partir dos arquivos alterados. */
export function explainCommitDetail(commit, rawFiles = []) {
  const acc = {
    deps: { added: new Map(), removed: new Map() },
    symbols: { added: new Set(), removed: new Set() },
  };
  const areaStats = {};
  let totalLines = 0;
  let budget = 4000;

  const files = rawFiles.map((f) => {
    const area = classifyFile(f.filename);
    const changes = (f.additions || 0) + (f.deletions || 0);
    totalLines += changes;
    const a = (areaStats[area] ||= { key: area, label: AREAS[area], files: 0, additions: 0, deletions: 0 });
    a.files++;
    a.additions += f.additions || 0;
    a.deletions += f.deletions || 0;

    let patch = null;
    let note = null;
    let truncated = false;
    if (GENERATED.test(f.filename)) note = 'Arquivo gerado automaticamente — diferenças omitidas.';
    else if (!f.patch) note = 'Arquivo binário ou grande demais para exibir as diferenças.';
    else {
      scanPatch(f.filename, f.patch, acc);
      if (budget > 0) {
        const t = truncatePatch(f.patch, Math.min(300, budget));
        patch = t.patch;
        truncated = t.truncated;
        budget -= patch.split('\n').length;
      } else note = 'Diferenças omitidas para manter a página leve.';
    }
    return {
      filename: f.filename,
      previousFilename: f.previous_filename || null,
      status: f.status,
      statusLabel: STATUS_LABEL[f.status] || f.status,
      additions: f.additions || 0,
      deletions: f.deletions || 0,
      area,
      areaLabel: AREAS[area],
      patch,
      truncated,
      note,
    };
  });

  const additions = files.reduce((s, f) => s + f.additions, 0);
  const deletions = files.reduce((s, f) => s + f.deletions, 0);
  const areas = Object.values(areaStats).sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions) || b.files - a.files);
  const info = TYPE_INFO[commit.type] || TYPE_INFO.update;

  let size;
  if (totalLines < 10) size = { key: 'xs', label: 'Ajuste pontual' };
  else if (totalLines < 100) size = { key: 's', label: 'Mudança pequena' };
  else if (totalLines < 500) size = { key: 'm', label: 'Mudança moderada' };
  else if (totalLines < 2000) size = { key: 'l', label: 'Mudança grande' };
  else size = { key: 'xl', label: 'Mudança muito grande' };

  const paragraphs = [];
  paragraphs.push(
    `Este commit ${info.verb}. Foram alterados ${plural(files.length, 'arquivo', 'arquivos')}, ` +
      `com ${plural(additions, 'linha adicionada', 'linhas adicionadas')} e ${plural(deletions, 'linha removida', 'linhas removidas')} (${size.label.toLowerCase()}).`
  );

  if (areas.length) {
    const main = areas[0];
    const pct = totalLines ? Math.round(((main.additions + main.deletions) / totalLines) * 100) : 100;
    let p = `A maior parte do trabalho aconteceu em **${main.label}**`;
    p += areas.length > 1 ? ` (${pct}% das linhas alteradas)` : '';
    if (areas.length > 1) p += `, com mudanças também em ${listNames(areas.slice(1).map((a) => a.label.toLowerCase()), 4)}`;
    paragraphs.push(p + '.');
  }

  const created = files.filter((f) => f.status === 'added').map((f) => f.filename.split('/').pop());
  const removed = files.filter((f) => f.status === 'removed').map((f) => f.filename.split('/').pop());
  const renamed = files.filter((f) => f.status === 'renamed');
  if (created.length) paragraphs.push(`Arquivos criados: ${listNames(created)}.`);
  if (removed.length) paragraphs.push(`Arquivos removidos: ${listNames(removed)}.`);
  if (renamed.length) paragraphs.push(`Arquivos renomeados/movidos: ${listNames(renamed.map((f) => `${f.previousFilename?.split('/').pop()} → ${f.filename.split('/').pop()}`), 4)}.`);

  const depAdded = [...acc.deps.added.keys()].filter((k) => !acc.deps.removed.has(k));
  const depRemoved = [...acc.deps.removed.keys()].filter((k) => !acc.deps.added.has(k));
  const depUpdated = [...acc.deps.added.keys()].filter((k) => acc.deps.removed.has(k) && acc.deps.removed.get(k) !== acc.deps.added.get(k));
  if (depAdded.length) paragraphs.push(`Novas dependências instaladas: ${listNames(depAdded, 8)}.`);
  if (depUpdated.length) paragraphs.push(`Dependências atualizadas: ${listNames(depUpdated.map((k) => `${k} (${acc.deps.removed.get(k)} → ${acc.deps.added.get(k)})`), 5)}.`);
  if (depRemoved.length) paragraphs.push(`Dependências removidas: ${listNames(depRemoved, 8)}.`);

  const symAdded = [...acc.symbols.added].filter((s) => !acc.symbols.removed.has(s));
  const symRemoved = [...acc.symbols.removed].filter((s) => !acc.symbols.added.has(s));
  const symChanged = [...acc.symbols.added].filter((s) => acc.symbols.removed.has(s));
  if (symAdded.length) paragraphs.push(`Funções, componentes ou classes criados: ${listNames(symAdded, 8)}.`);
  if (symChanged.length) paragraphs.push(`Funções/componentes alterados: ${listNames(symChanged, 8)}.`);
  if (symRemoved.length) paragraphs.push(`Funções/componentes removidos: ${listNames(symRemoved, 8)}.`);

  if (commit.body) paragraphs.push(`Descrição deixada pelo autor: “${commit.body.replace(/\s+/g, ' ').slice(0, 600)}”`);

  return {
    summary: commit.summary,
    size,
    stats: { files: files.length, additions, deletions },
    paragraphs,
    areas,
    dependencies: { added: depAdded, updated: depUpdated, removed: depRemoved },
    symbols: { added: symAdded, changed: symChanged, removed: symRemoved },
    files,
  };
}
