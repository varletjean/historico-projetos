import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listProjects, getReadme, getCommitDetail, getProjectWithReadme, requireListed } from './projects.js';
import { ghRaw } from './github.js';
import { dbStatus } from './db.js';
import { ask, parseQuestion } from './agent.js';
import { isAdmin, recordChat, recordEvents, usageReport } from './usage.js';
import { startGeo } from './geo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const app = express();
app.set('trust proxy', 'loopback, uniquelocal'); // atrás do Caddy, o IP do visitante vem no X-Forwarded-For

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req));
  } catch (e) {
    console.error('[api]', e.message);
    res.status(e.status && e.status >= 400 ? e.status : 500).json({ error: e.message });
  }
};
const repoOf = (req) => requireListed(`${req.params.owner}/${req.params.repo}`);

app.get('/api/health', (req, res) => res.json({ ok: true, db: dbStatus() }));
app.get('/api/projects', wrap((req) => listProjects({ refresh: req.query.refresh === '1' })));
app.get('/api/projects/:owner/:repo/readme', wrap(async (req) => getReadme(await repoOf(req))));
app.get('/api/projects/:owner/:repo/commits/:sha', wrap(async (req) => getCommitDetail(await repoOf(req), req.params.sha)));

// Pergunta ao agente de IA da recepção
app.post('/api/projects/:owner/:repo/ask', express.json({ limit: '32kb' }), wrap(async (req) => {
  const messages = parseQuestion(req.body);
  const repo = await repoOf(req);
  const log = { usage: req.body.usage, ip: req.ip, project: repo, question: messages.at(-1).content };
  const start = Date.now();
  try {
    const result = await ask({ messages, ip: req.ip, load: () => getProjectWithReadme(repo) });
    recordChat({ ...log, answer: result.answer, ms: Date.now() - start });
    return result;
  } catch (e) {
    // recusadas pelo limite ou com a IA desligada ficam de fora: qualquer um poderia encher o registro com elas
    if (e.status !== 429 && e.status !== 503) recordChat({ ...log, error: e.message, ms: Date.now() - start });
    throw e;
  }
}));

// Eventos de uso: a página envia, o painel lê
app.post('/api/usage/events', express.json({ limit: '32kb' }), wrap(async (req) => {
  await recordEvents({ body: req.body, ip: req.ip, userAgent: req.get('user-agent') });
  return { ok: true };
}));
// O resumo é público; IP, cidade e conversas com a IA só vêm com a chave de administrador (USAGE_KEY)
app.get('/api/usage', wrap((req) => usageReport(req.query.days, isAdmin(req.get('x-usage-key'), req.ip))));

// Proxy de imagens para repositórios privados (usa o GTOKEN do servidor). Nenhum outro tipo de arquivo é entregue.
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
app.get('/api/projects/:owner/:repo/raw/*file', async (req, res) => {
  try {
    const file = [].concat(req.params.file).join('/');
    const type = IMAGE_TYPES[file.match(/\.(\w+)$/)?.[1].toLowerCase()];
    // ".." na URL sairia do repositório e alcançaria outros endereços da API
    const unsafe = file.split(/[\\/]/).some((part) => part === '..' || part === '.' || part === '');
    if (!type || unsafe) return res.status(404).end();
    const { buffer } = await ghRaw(await repoOf(req), file);
    res.set('Content-Type', type);
    res.set('X-Content-Type-Options', 'nosniff');
    // um SVG aberto direto no navegador não pode executar scripts no domínio do site
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (e) {
    res.status(e.status || 500).end();
  }
});

// Em produção, serve o front-end compilado.
const dist = process.env.CLIENT_DIST || path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

startGeo();
app.listen(PORT, () => {
  console.log(`API rodando em http://localhost:${PORT}`);
  if (!process.env.GTOKEN) console.log('Dica: defina GTOKEN no .env para evitar o limite de 60 req/h do GitHub.');
});
