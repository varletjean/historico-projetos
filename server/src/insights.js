// Descobre o produto, as tecnologias e as integrações de um repositório lendo o código-fonte.
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { cacheGet, cacheSet } from './cache.js';
import { ghTarball } from './github.js';
import { FLOW_XML, listFlows, parseFlow } from './flows.js';

const gunzip = promisify(zlib.gunzip);
const VERSION = 4; // aumente ao mudar as regras, para refazer a leitura
const MAX_FILE = 400_000;
const MAX_FLOW = 4_000_000;
const MAX_UNPACKED = 300_000_000;

const CODE = /\.(m?[jt]sx?|cjs|vue|svelte|php|py|java|cs|go|rb|kt|dart|html?|ftl|ya?ml|properties)$/i;
const MANIFEST = /(^|\/)(package\.json|composer\.json|requirements\.txt|pom\.xml)$/i;
const THIRD_PARTY = /(^|\/)(node_modules|vendor|dist|build|target|libs?|\.resources|\.github|coverage)\/|\.min\.|jquery|bootstrap|(^|\/)package-lock/i;

// ------------------------------------------------------------ regras

// dependência (npm, composer, pip, maven) → [nome, categoria]; "tech" entra em tecnologias
const DEPS = [
  [/^react$/, 'React', 'tech'], [/^react-native$/, 'React Native', 'tech'], [/^expo$/, 'Expo', 'tech'],
  [/^vue$/, 'Vue', 'tech'], [/^@angular\/core$/, 'Angular', 'tech'], [/^svelte$/, 'Svelte', 'tech'],
  [/^next$/, 'Next.js', 'tech'], [/^nuxt$/, 'Nuxt', 'tech'], [/^express$/, 'Express', 'tech'],
  [/^fastify$/, 'Fastify', 'tech'], [/^@nestjs\/core$/, 'NestJS', 'tech'], [/^three$/, 'three.js', 'tech'],
  [/^vite$/, 'Vite', 'tech'], [/^tailwindcss$/, 'Tailwind CSS', 'tech'], [/^electron$/, 'Electron', 'tech'],
  [/^laravel\/framework$/, 'Laravel', 'tech'], [/^django$/i, 'Django', 'tech'], [/^flask$/i, 'Flask', 'tech'],
  [/^fastapi$/i, 'FastAPI', 'tech'], [/^spring-boot/, 'Spring Boot', 'tech'],
  [/^(mysql2?|pymysql|mysql-connector.*)$/i, 'MySQL', 'Banco de dados'],
  [/^(pg|psycopg2?.*|postgresql)$/i, 'PostgreSQL', 'Banco de dados'],
  [/^(mongodb|mongoose|pymongo)$/i, 'MongoDB', 'Banco de dados'], [/^(redis|ioredis)$/i, 'Redis', 'Banco de dados'],
  [/^(mssql|tedious|pyodbc)$/i, 'SQL Server', 'Banco de dados'], [/^better-sqlite3$|^sqlite3$/i, 'SQLite', 'Banco de dados'],
  [/^(nodemailer|phpmailer\/phpmailer|swiftmailer\/swiftmailer|symfony\/mailer)$/i, 'E-mail (SMTP)', 'Serviço externo'],
  [/^stripe/i, 'Stripe', 'Serviço externo'], [/^mercadopago/i, 'Mercado Pago', 'Serviço externo'],
  [/^firebase/i, 'Firebase', 'Serviço externo'], [/^(aws-sdk|@aws-sdk\/.*|boto3)$/i, 'AWS', 'Serviço externo'],
  [/^openai$/i, 'OpenAI', 'Serviço externo'], [/^(@google\/genai|@google\/generative-ai|google-generativeai)$/i, 'Google Gemini', 'Serviço externo'],
  [/^(@anthropic-ai\/sdk|anthropic)$/i, 'Claude', 'Serviço externo'], [/^twilio$/i, 'Twilio', 'Serviço externo'],
  [/^(mqtt|paho-mqtt)$/i, 'MQTT', 'Mensageria'], [/^(amqplib|pika)$/i, 'RabbitMQ', 'Mensageria'], [/^kafkajs$/i, 'Kafka', 'Mensageria'],
];

// trechos de código que revelam uma integração
const PATTERNS = [
  [/\b(wsDataServer|wsConsultaSQL|RealizarConsultaSQL\w*|_wsSQL)\b/i, 'TOTVS RM', 'Sistema corporativo'],
  [/\/api\/public\/(ecm|bpm|social|2\.0)|\/ecm-forms\/api|\/process-management\/api/i, 'API REST do Fluig', 'Sistema corporativo'],
  [/\bnew mysqli\b|\bmysqli_connect\b|mysql:host=/i, 'MySQL', 'Banco de dados'],
  [/\bpgsql:host=|\bpg_connect\b/i, 'PostgreSQL', 'Banco de dados'],
  [/\bsqlsrv_connect\b|\bsqlsrv:server=/i, 'SQL Server', 'Banco de dados'],
];

// domínio → nome amigável
const HOSTS = [
  [/vertsign/i, 'VertSign (assinatura)'], [/bcb\.gov\.br$/i, 'Banco Central'], [/viacep/i, 'ViaCEP'],
  [/brasilapi/i, 'BrasilAPI'], [/receitaws/i, 'ReceitaWS'], [/^api\.github\.com$/i, 'GitHub'],
  [/whatsapp|graph\.facebook/i, 'WhatsApp / Meta'], [/^maps\.google/i, 'Google Maps'],
  [/generativelanguage\.googleapis/i, 'Google Gemini'], [/^api\.openai/i, 'OpenAI'], [/^api\.anthropic/i, 'Claude'],
  [/servicodados\.ibge/i, 'IBGE'], [/nominatim|openstreetmap/i, 'OpenStreetMap'],
];
// documentação, CDNs, licenças e endereços de exemplo não são integrações
const NOT_INTEGRATION = /(^|\.)(github\.com|raw\.githubusercontent\.com|w3\.org|jsfiddle\.net|jsdelivr\.(com|net)|unpkg\.com|cdnjs\.cloudflare\.com|cloudflare\.com|jquery\.com|getbootstrap\.com|bootstrapcdn\.com|opensource\.org|stackoverflow\.com|mozilla\.org|schema\.org|xmlsoap\.org|apache\.org|npmjs\.(com|org)|shields\.io|fontawesome\.com|(fonts|ajax)\.(googleapis|gstatic)\.com|gnu\.org|style\.fluig\.com|yarnpkg\.com|react\.dev|exemplo\.com(\.br)?|example\.(com|org))$|^localhost$|^127\.|^0\.0\.0\.0$|seudominio|seu-dominio/i;
const PRIVATE_HOST = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.(local|lan|intranet|internal)$|^[^.]+$/i;
const CALL_LINE = /fetch|axios|ajax|\burl\b|uri|\.open\(|curl|file_get_contents|requests\.|httpclient|endpoint|base_?url|webservice|wsdl|\bapi\b|host/i;

// ------------------------------------------------------------ leitura do pacote

/** Percorre um .tar em memória e devolve os arquivos de texto que interessam. */
export function readTar(buf) {
  const files = [];
  let longName = null;
  for (let at = 0; at + 512 <= buf.length; ) {
    const str = (from, len) => buf.toString('utf8', at + from, at + from + len).replace(/\0[\s\S]*$/, '');
    const short = str(0, 100);
    if (!short) break;
    const size = parseInt(str(124, 12).trim(), 8) || 0;
    const kind = str(156, 1);
    const body = at + 512;
    if (kind === 'x') longName = buf.toString('utf8', body, body + size).match(/ path=([^\n]+)/)?.[1] || null;
    else if (kind !== 'g') {
      const prefix = str(345, 155);
      const path = (longName || (prefix ? `${prefix}/${short}` : short)).replace(/^[^/]+\//, '');
      longName = null;
      const wanted = FLOW_XML.test(path) ? size <= MAX_FLOW : size <= MAX_FILE && !THIRD_PARTY.test(path) && (CODE.test(path) || MANIFEST.test(path));
      if ((kind === '0' || kind === '') && wanted) {
        files.push({ path, text: buf.toString('utf8', body, body + size) });
      }
    }
    at = body + Math.ceil(size / 512) * 512;
  }
  return files;
}

function dependencies({ path, text }) {
  try {
    if (/package\.json$/i.test(path)) {
      const j = JSON.parse(text);
      return Object.keys({ ...j.dependencies, ...j.devDependencies });
    }
    if (/composer\.json$/i.test(path)) return Object.keys(JSON.parse(text).require || {});
  } catch {
    return [];
  }
  if (/pom\.xml$/i.test(path)) return [...text.matchAll(/<artifactId>([^<]+)</g)].map((m) => m[1]);
  return text.split('\n').map((l) => l.trim().match(/^[\w.-]+/)?.[0]).filter(Boolean);
}

const withoutComments = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|#|\*)/.test(l));

/** Analisa os arquivos lidos: devolve tecnologias (além das linguagens), integrações e fluxos do Fluig. */
export function scanSource(sources) {
  const tech = new Set();
  const found = new Map();
  const flows = {};
  const add = (name, kind, path) => {
    const key = name.toLowerCase();
    const cur = found.get(key) || { name, kind, files: new Set() };
    cur.files.add(path);
    found.set(key, cur);
  };

  for (const file of sources) {
    const flowId = file.path.match(FLOW_XML)?.[1];
    if (flowId) {
      flows[flowId] = parseFlow(file.text);
      continue;
    }
    if (MANIFEST.test(file.path)) {
      for (const dep of dependencies(file)) {
        const rule = DEPS.find(([re]) => re.test(dep));
        if (rule?.[2] === 'tech') tech.add(rule[1]);
        else if (rule) add(rule[1], rule[2], file.path);
      }
      continue;
    }
    if (file.text.length / (file.text.split('\n').length || 1) > 400) continue; // minificado
    const lines = withoutComments(file.text);
    const code = lines.join('\n');

    for (const [re, name, kind] of PATTERNS) if (re.test(code)) add(name, kind, file.path);
    for (const m of code.matchAll(/DatasetFactory\.getDataset\(\s*["'`]([\w.-]+)["'`]/g)) add(m[1], 'Dataset Fluig', file.path);
    for (const m of code.matchAll(/ServiceManager\.getService(?:Instance)?\(\s*["'`]([^"'`]+)["'`]/g)) add(m[1], 'Serviço do Fluig', file.path);
    for (const m of code.matchAll(/["']?serviceCode["']?\s*:\s*["'`]([^"'`]+)["'`]/g)) add(m[1], 'Serviço do Fluig', file.path);
    for (const m of code.matchAll(/java:\/?(?:comp\/env\/)?jdbc\/(\w+)/g)) add(`JDBC ${m[1]}`, 'Banco de dados', file.path);

    if (/\.(ya?ml|properties)$/i.test(file.path)) continue; // em configuração, URLs costumam ser só documentação
    for (const line of lines) {
      for (const m of line.matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) {
        const host = m[1].replace(/\.+$/, '');
        const known = HOSTS.find(([re]) => re.test(host))?.[1];
        if (!known && (!host || NOT_INTEGRATION.test(host) || !CALL_LINE.test(line))) continue; // link comum, não uma chamada
        // endereços internos não são expostos na página
        add(PRIVATE_HOST.test(host) ? 'Serviço em rede interna' : known || host.replace(/^www\./, ''), 'Serviço externo', file.path);
      }
    }
  }
  const integrations = [...found.values()]
    .map((i) => ({ name: i.name, kind: i.kind, files: i.files.size }))
    .sort((a, b) => a.kind.localeCompare(b.kind) || b.files - a.files || a.name.localeCompare(b.name));
  return { tech: [...tech], integrations, flows };
}

// ------------------------------------------------------------ produto

const distinct = (files, re) => new Set(files.map((f) => f.match(re)?.[1]).filter(Boolean)).size;

export function detectProduct(files, tech = [], language = null) {
  const has = (re) => files.some((f) => re.test(f));
  const parts = [
    ['formulário', 'formulários', distinct(files, /(?:^|\/)forms\/([^/]+)\//)],
    ['processo', 'processos', distinct(files, /(?:^|\/)workflow\/diagrams\/([^/]+)\.process$/)],
    ['dataset', 'datasets', distinct(files, /(?:^|\/)datasets\/(?:.*\/)?([^/]+)\.js$/)],
    ['widget', 'widgets', distinct(files, /(?:^|\/)wcm\/widget\/([^/]+)\//)],
  ]
    .filter(([, , n]) => n)
    .map(([one, many, count]) => ({ label: count === 1 ? one : many, count }));
  if (parts.length && has(/(^|\/)(workflow\/(scripts|diagrams)|wcm\/widget|datasets)\//)) {
    return { name: 'TOTVS Fluig', icon: '🧩', kind: 'Solução para a plataforma Fluig', parts };
  }
  const t = new Set(tech);
  const make = (name, icon, kind) => ({ name, icon, kind, parts: [] });
  if (t.has('React Native') || t.has('Expo') || has(/(^|\/)pubspec\.yaml$/)) return make('Aplicativo móvel', '📱', 'App para celular');
  if (t.has('Electron')) return make('Aplicativo desktop', '🖥️', 'Programa para computador');
  const front = ['React', 'Vue', 'Angular', 'Svelte', 'Next.js', 'Nuxt'].some((x) => t.has(x));
  const back = ['Express', 'Fastify', 'NestJS', 'Laravel', 'Django', 'Flask', 'FastAPI', 'Spring Boot'].some((x) => t.has(x));
  if (front && back) return make('Aplicação web completa', '🌐', 'Interface e servidor no mesmo projeto');
  if (front) return make('Aplicação web', '🌐', 'Interface no navegador');
  if (back) return make('API / serviço', '🔌', 'Serviço de back-end');
  if (language === 'PHP') return make('Sistema web em PHP', '🐘', 'Páginas geradas no servidor');
  if (has(/\.html?$/i)) return make('Site', '📄', 'Páginas estáticas');
  return make('Projeto de software', '📦', language ? `Escrito principalmente em ${language}` : 'Código-fonte');
}

const FILE_TECH = [
  [/(^|\/)(Dockerfile|docker-compose[\w.-]*\.ya?ml)$/i, 'Docker'], [/(^|\/)(k8s|kubernetes|helm)\//i, 'Kubernetes'],
  [/^\.github\/workflows\//, 'GitHub Actions'], [/(^|\/)Caddyfile/, 'Caddy'],
];
export const techFromFiles = (files) => FILE_TECH.filter(([re]) => files.some((f) => re.test(f))).map(([, name]) => name);

// ------------------------------------------------------------ entrada principal

let queue = Promise.resolve(); // um pacote por vez, para não encher a memória

export async function analyzeRepo({ repo, branch, headSha, files, language }) {
  let scan = { tech: [], integrations: [] };
  if (headSha) {
    const key = `insights:v${VERSION}:${repo}:${headSha}`;
    scan = await cacheGet(key, Infinity);
    if (!scan) {
      const job = queue.then(async () => scanSource(readTar(await gunzip(await ghTarball(repo, branch), { maxOutputLength: MAX_UNPACKED }))));
      queue = job.catch(() => {});
      try {
        scan = await job;
        await cacheSet(key, scan);
      } catch (e) {
        console.warn(`[insights] ${repo}: ${e.message}`);
        scan = { tech: [], integrations: null }; // null = não foi possível ler o código
      }
    }
  }
  const tech = [...scan.tech, ...techFromFiles(files)];
  return { product: detectProduct(files, scan.tech, language), tech, integrations: scan.integrations, flows: listFlows(files, scan.flows) };
}
