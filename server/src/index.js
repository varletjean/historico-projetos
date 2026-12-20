import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listProjects, getReadme, getCommitDetail } from './projects.js';
import { ghRaw } from './github.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const app = express();

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req));
  } catch (e) {
    console.error('[api]', e.message);
    res.status(e.status && e.status >= 400 ? e.status : 500).json({ error: e.message });
  }
};
const repoOf = (req) => `${req.params.owner}/${req.params.repo}`;

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/projects', wrap((req) => listProjects({ refresh: req.query.refresh === '1' })));
app.get('/api/projects/:owner/:repo/readme', wrap((req) => getReadme(repoOf(req))));
app.get('/api/projects/:owner/:repo/commits/:sha', wrap((req) => getCommitDetail(repoOf(req), req.params.sha)));

// Proxy de imagens para repositórios privados (usa o GITHUB_TOKEN do servidor).
app.get('/api/projects/:owner/:repo/raw/*file', async (req, res) => {
  try {
    const file = [].concat(req.params.file).join('/');
    const { buffer, contentType } = await ghRaw(repoOf(req), file);
    const ext = file.split('.').pop().toLowerCase();
    const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
    res.set('Content-Type', types[ext] || contentType || 'application/octet-stream');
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

app.listen(PORT, () => {
  console.log(`API rodando em http://localhost:${PORT}`);
  if (!process.env.GITHUB_TOKEN) console.log('Dica: defina GITHUB_TOKEN no .env para evitar o limite de 60 req/h do GitHub.');
});
