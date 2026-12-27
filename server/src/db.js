// Armazenamento em MySQL dos dados extraídos dos repositórios.
// Sem DB_HOST (ou com o banco fora do ar) o app continua funcionando só com o cache em disco.
import mysql from 'mysql2/promise';

const CHECK_MS = 5_000;
const RETRY_MS = 30_000;
const READ_MS = 3_000; // espera máxima por uma leitura: passou disso, o app segue sem o banco
const WRITE_MS = 20_000;
export const dbEnabled = !!process.env.DB_HOST;
let pool = null;
let ready = null;
let lastFailure = 0;
let status = dbEnabled ? 'conectando' : 'desligado';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS projects (
    repo               VARCHAR(200) NOT NULL PRIMARY KEY,
    name               VARCHAR(255) NOT NULL,
    language           VARCHAR(80)  NULL,
    product            VARCHAR(120) NULL,
    stage              VARCHAR(40)  NOT NULL,
    commit_count       INT NOT NULL,
    integration_count  INT NULL,
    first_commit_at    DATETIME NULL,
    last_commit_at     DATETIME NULL,
    data               JSON NOT NULL COMMENT 'demais dados do projeto, exceto commits e README',
    config_hash        CHAR(40) NOT NULL,
    synced_at          DATETIME(3) NOT NULL
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS commits (
    repo          VARCHAR(200) NOT NULL,
    sha           CHAR(40) NOT NULL,
    position      INT NOT NULL COMMENT 'ordem no histórico = andar do prédio - 1',
    committed_at  DATETIME NOT NULL,
    type          VARCHAR(20) NOT NULL,
    author        VARCHAR(255) NULL,
    title         TEXT NOT NULL,
    data          JSON NOT NULL COMMENT 'commit já interpretado',
    detail        JSON NULL COMMENT 'arquivos e diff; preenchido na primeira vez que o commit é aberto',
    PRIMARY KEY (repo, sha),
    KEY idx_commits_date (repo, committed_at),
    CONSTRAINT fk_commits_project FOREIGN KEY (repo) REFERENCES projects (repo) ON DELETE CASCADE
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS readmes (
    repo       VARCHAR(200) NOT NULL PRIMARY KEY,
    path       VARCHAR(500) NOT NULL,
    markdown   MEDIUMTEXT NOT NULL,
    raw_base   VARCHAR(500) NOT NULL,
    blob_base  VARCHAR(500) NOT NULL,
    CONSTRAINT fk_readmes_project FOREIGN KEY (repo) REFERENCES projects (repo) ON DELETE CASCADE
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS usage_events (
    id        CHAR(36) NOT NULL PRIMARY KEY,
    at        DATETIME(3) NOT NULL,
    visitor   CHAR(16) NOT NULL COMMENT 'código aleatório do navegador',
    session   CHAR(16) NOT NULL,
    device    VARCHAR(20) NOT NULL,
    event     VARCHAR(40) NOT NULL,
    tab       VARCHAR(20) NOT NULL,
    project   VARCHAR(200) NULL,
    detail    VARCHAR(100) NULL,
    value     INT NULL,
    KEY idx_usage_at (at)
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS usage_sessions (
    session          CHAR(16) NOT NULL PRIMARY KEY,
    at               DATETIME(3) NOT NULL,
    visitor          CHAR(16) NOT NULL,
    device           VARCHAR(20) NOT NULL,
    browser          VARCHAR(40) NULL,
    browser_version  VARCHAR(10) NULL,
    os               VARCHAR(20) NULL,
    os_version       VARCHAR(10) NULL,
    screen           VARCHAR(12) NULL COMMENT 'largura x altura em pixels CSS',
    pixel_ratio      DOUBLE NULL COMMENT 'escala da tela',
    ip               VARCHAR(45) NOT NULL,
    country          CHAR(2) NULL COMMENT 'localização aproximada do IP',
    region           VARCHAR(100) NULL,
    city             VARCHAR(100) NULL,
    latitude         DOUBLE NULL,
    longitude        DOUBLE NULL,
    KEY idx_sessions_at (at)
  ) DEFAULT CHARSET = utf8mb4`,
  `CREATE TABLE IF NOT EXISTS agent_logs (
    id        CHAR(36) NOT NULL PRIMARY KEY,
    at        DATETIME(3) NOT NULL,
    visitor   CHAR(16) NULL,
    session   CHAR(16) NULL,
    ip        VARCHAR(45) NOT NULL,
    project   VARCHAR(200) NOT NULL,
    question  TEXT NOT NULL,
    answer    MEDIUMTEXT NULL,
    error     VARCHAR(255) NULL COMMENT 'preenchido quando a IA não respondeu',
    ms        INT NOT NULL COMMENT 'tempo até a resposta',
    KEY idx_agent_at (at)
  ) DEFAULT CHARSET = utf8mb4`,
];

export const dbStatus = () => status;

let checkedAt = 0;
let checking = null;

/**
 * Devolve o pool se o banco responder. A verificação é uma só para todas as chamadas simultâneas:
 * com o banco fora do ar, várias buscas de DNS ao mesmo tempo travariam o resto do app.
 */
function connect() {
  if (status === 'ok' && Date.now() - checkedAt < CHECK_MS) return Promise.resolve(pool);
  checking ||= open()
    .then(async (p) => {
      if (p) await p.query('SELECT 1');
      checkedAt = Date.now();
      return p;
    })
    .finally(() => (checking = null));
  return checking;
}

async function open() {
  if (!dbEnabled) return null;
  if (!ready) {
    if (Date.now() - lastFailure < RETRY_MS) return null;
    ready = (async () => {
      pool ||= mysql.createPool({
        host: process.env.DB_HOST,
        port: Number(process.env.DB_PORT) || 3306,
        user: process.env.DB_USER || 'historico',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'historico',
        connectionLimit: 8,
        connectTimeout: 5000,
        timezone: 'Z',
        ssl: { rejectUnauthorized: false }, // cifra a conexão; o certificado do MySQL é autoassinado
      });
      for (const sql of TABLES) await pool.query(sql);
      status = 'ok';
      console.log('[db] MySQL conectado');
      return pool;
    })().catch((e) => {
      // inclusive senha recusada: sem isto, a falha ficaria guardada e o app só voltaria ao banco reiniciando
      status = 'erro';
      ready = null;
      lastFailure = Date.now();
      throw e;
    });
  }
  return ready;
}

/** Executa uma operação no banco; se ele falhar, registra o erro e devolve null para o app seguir sem banco. */
async function safe(what, fn, limit = READ_MS) {
  let timer;
  try {
    const work = connect().then((p) => (p ? fn(p) : null));
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`sem resposta em ${limit / 1000} s`)), limit);
    });
    return await Promise.race([work, timeout]);
  } catch (e) {
    console.warn(`[db] ${what}: ${e.message}`);
    // erro de conexão: tenta de novo mais tarde; erro de SQL não derruba a conexão
    if (e.fatal || !e.sqlState) {
      status = 'erro';
      ready = null;
      lastFailure = Date.now();
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const json = (v) => (typeof v === 'string' ? JSON.parse(v) : v);

export const loadProject = (repo) =>
  safe('ler projeto', async (p) => {
    const [[row]] = await p.query('SELECT data, config_hash, synced_at FROM projects WHERE repo = ?', [repo]);
    if (!row) return null;
    const [commits] = await p.query('SELECT data FROM commits WHERE repo = ? ORDER BY position', [repo]);
    return {
      configHash: row.config_hash,
      syncedAt: row.synced_at.getTime(),
      project: { ...json(row.data), commits: commits.map((c) => json(c.data)) },
    };
  });

export const saveProject = (project, readme, configHash) =>
  safe('gravar projeto', async (p) => {
    const { commits, ...data } = project;
    const conn = await p.getConnection();
    try {
      await conn.beginTransaction();
      const row = {
        repo: project.repo,
        name: project.name,
        language: project.language,
        product: project.product?.name || null,
        stage: project.stage,
        commit_count: commits.length,
        integration_count: project.integrations?.length ?? null,
        first_commit_at: commits.length ? new Date(commits[0].date) : null,
        last_commit_at: commits.length ? new Date(commits.at(-1).date) : null,
        data: JSON.stringify(data),
        config_hash: configHash,
        synced_at: new Date(),
      };
      await conn.query('INSERT INTO projects SET ? ON DUPLICATE KEY UPDATE ?', [row, row]);

      // commits que sumiram do histórico (rebase, force push) saem do banco
      if (commits.length) {
        await conn.query('DELETE FROM commits WHERE repo = ? AND sha NOT IN (?)', [project.repo, commits.map((c) => c.sha)]);
        // "detail" fica de fora do UPDATE para preservar os diffs já guardados
        await conn.query(
          `INSERT INTO commits (repo, sha, position, committed_at, type, author, title, data) VALUES ? AS novo
           ON DUPLICATE KEY UPDATE position = novo.position, committed_at = novo.committed_at, type = novo.type,
             author = novo.author, title = novo.title, data = novo.data`,
          [commits.map((c, i) => [project.repo, c.sha, i, new Date(c.date), c.type, c.author, c.title, JSON.stringify(c)])]
        );
      } else await conn.query('DELETE FROM commits WHERE repo = ?', [project.repo]);

      if (readme) {
        const r = { repo: project.repo, path: readme.path, markdown: readme.markdown, raw_base: readme.rawBase, blob_base: readme.blobBase };
        await conn.query('INSERT INTO readmes SET ? ON DUPLICATE KEY UPDATE ?', [r, r]);
      } else await conn.query('DELETE FROM readmes WHERE repo = ?', [project.repo]);
      await conn.commit();
      return true;
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
  }, WRITE_MS);

export const loadReadme = (repo) =>
  safe('ler README', async (p) => {
    const [[r]] = await p.query('SELECT path, markdown, raw_base AS rawBase, blob_base AS blobBase FROM readmes WHERE repo = ?', [repo]);
    return r || null;
  });

export const loadCommitDetail = (repo, sha) =>
  safe('ler commit', async (p) => {
    const [[r]] = await p.query('SELECT detail FROM commits WHERE repo = ? AND sha LIKE ? AND detail IS NOT NULL LIMIT 1', [repo, `${sha}%`]);
    return r ? json(r.detail) : null;
  });

/** Só grava se o commit pertencer a um projeto já sincronizado. */
export const saveCommitDetail = (repo, raw) =>
  safe('gravar commit', (p) => p.query('UPDATE commits SET detail = ? WHERE repo = ? AND sha = ?', [JSON.stringify(raw), repo, raw.sha]));

// registros de uso; todos têm a data em "at"
const LOG_FIELDS = {
  usage_events: ['id', 'at', 'visitor', 'session', 'device', 'event', 'tab', 'project', 'detail', 'value'],
  usage_sessions: [
    'session', 'at', 'visitor', 'device', 'browser', 'browser_version', 'os', 'os_version', 'screen', 'pixel_ratio',
    'ip', 'country', 'region', 'city', 'latitude', 'longitude',
  ],
  agent_logs: ['id', 'at', 'visitor', 'session', 'ip', 'project', 'question', 'answer', 'error', 'ms'],
};
const columns = (table) => LOG_FIELDS[table].map((c) => `\`${c}\``).join(', ');

/** O IGNORE evita duplicar linhas reenviadas depois de uma gravação que demorou a responder. */
export const saveRows = (table, rows) =>
  safe(`gravar ${table}`, async (p) => {
    await p.query(`INSERT IGNORE INTO ${table} (${columns(table)}) VALUES ?`, [rows.map((r) => LOG_FIELDS[table].map((c) => (c === 'at' ? new Date(r.at) : r[c] ?? null)))]);
    return true;
  }, WRITE_MS);

/** As linhas mais recentes do período, da mais antiga à mais nova. */
export const loadRows = (table, since, limit) =>
  safe(`ler ${table}`, async (p) => {
    const [rows] = await p.query(`SELECT ${columns(table)} FROM ${table} WHERE at >= ? ORDER BY at DESC LIMIT ?`, [new Date(since), limit]);
    return rows.reverse().map((r) => ({ ...r, at: r.at.getTime() }));
  }, WRITE_MS);

export const purgeRows = (table, before) => safe(`limpar ${table}`, (p) => p.query(`DELETE FROM ${table} WHERE at < ?`, [new Date(before)]), WRITE_MS);
