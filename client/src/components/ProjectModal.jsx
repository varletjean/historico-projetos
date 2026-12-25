import { useEffect, useMemo, useState } from 'react';
import Modal from './Modal.jsx';
import CommitDetail from './CommitDetail.jsx';
import Screenshots from './Screenshots.jsx';
import Readme from './Readme.jsx';
import StagePipeline from './StagePipeline.jsx';
import { track } from '../usage.js';
import { busiestMonth, duration, fmtDate, fmtDateTime, fmtMonth, langColor, plural, STAGE_META } from '../utils.jsx';

function Overview({ project }) {
  const langs = Object.entries(project.languages || {});
  const langTotal = langs.reduce((s, [, v]) => s + v, 0) || 1;
  const busiest = busiestMonth(project.commits);
  const feats = project.typeSummary.find((t) => t.type === 'feat')?.count || 0;
  const fixes = project.typeSummary.find((t) => t.type === 'fix')?.count || 0;
  const maxType = Math.max(1, ...project.typeSummary.map((t) => t.count));

  return (
    <div className="overview">
      {project.description && <p className="lead">{project.description}</p>}

      <div className="stat-grid">
        <div className="stat"><span>Início</span><strong>{fmtDate(project.start)}</strong></div>
        <div className="stat"><span>Último commit</span><strong>{fmtDate(project.end)}</strong></div>
        <div className="stat"><span>Duração</span><strong>{duration(project.start, project.end)}</strong></div>
        <div className="stat"><span>Commits</span><strong>{project.commitCount}{project.truncated ? '+' : ''}</strong></div>
        <div className="stat"><span>Etapa</span><strong>{STAGE_META[project.stage].icon} {STAGE_META[project.stage].label}</strong></div>
        <div className="stat"><span>Linguagem</span><strong><i className="lang-dot" style={{ background: langColor(project.language) }} /> {project.language || '—'}</strong></div>
      </div>

      <section>
        <h3>Resumo do que foi feito</h3>
        <p>
          O projeto foi desenvolvido ao longo de <strong>{duration(project.start, project.end)}</strong>, com{' '}
          <strong>{plural(project.commitCount, 'commit', 'commits')}</strong>
          {project.contributors.length > 1 ? ` de ${project.contributors.length} pessoas` : ''}.
          {feats > 0 && <> Foram entregues <strong>{plural(feats, 'nova funcionalidade', 'novas funcionalidades')}</strong></>}
          {fixes > 0 && <>{feats > 0 ? ' e' : ' Foram feitas'} <strong>{plural(fixes, 'correção', 'correções')}</strong></>}
          {(feats > 0 || fixes > 0) && '.'}
          {busiest && <> O período de maior atividade foi <strong>{busiest.month}</strong>, com {plural(busiest.count, 'commit', 'commits')}.</>}
        </p>
        <div className="type-bars">
          {project.typeSummary.map((t) => (
            <div key={t.type} className="type-bar">
              <span className="type-name">{t.label}</span>
              <span className="bar"><i style={{ width: `${(t.count / maxType) * 100}%`, background: t.color }} /></span>
              <span className="count">{t.count}</span>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h3>Etapas</h3>
        <StagePipeline project={project} detailed />
      </section>

      {langs.length > 0 && (
        <section>
          <h3>Tecnologias</h3>
          <div className="lang-bar">
            {langs.map(([l, v]) => (
              <i key={l} style={{ flexGrow: v, background: langColor(l) }} title={l} />
            ))}
          </div>
          <div className="lang-legend">
            {langs.map(([l, v]) => (
              <span key={l}><i className="lang-dot" style={{ background: langColor(l) }} /> {l} <span className="muted">{((v / langTotal) * 100).toFixed(1)}%</span></span>
            ))}
          </div>
          {project.topics.length > 0 && (
            <div className="chips">{project.topics.map((t) => <span key={t} className="chip">{t}</span>)}</div>
          )}
        </section>
      )}

      {project.contributors.length > 0 && (
        <section>
          <h3>Quem participou</h3>
          <div className="contributors">
            {project.contributors.slice(0, 12).map((c) => (
              <span key={c.login || c.name} className="contributor">
                {c.avatar ? <img className="avatar" src={c.avatar} alt="" /> : <span className="avatar placeholder">{c.name[0]}</span>}
                {c.name} <span className="muted">· {c.commits}</span>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function CommitList({ project }) {
  const [openSha, setOpenSha] = useState(null);
  const [type, setType] = useState('all');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState('asc');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = project.commits.map((c, i) => ({ ...c, index: i }));
    if (type !== 'all') list = list.filter((c) => c.type === type);
    if (q) list = list.filter((c) => `${c.title} ${c.body} ${c.author}`.toLowerCase().includes(q));
    if (order === 'desc') list.reverse();
    const map = new Map();
    for (const c of list) {
      const k = c.date.slice(0, 7);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(c);
    }
    return [...map.entries()];
  }, [project.commits, type, query, order]);

  const found = groups.reduce((s, [, list]) => s + list.length, 0);
  useEffect(() => {
    if (!query.trim()) return;
    const timer = setTimeout(() => track('commit_search', { project, value: found }), 1000); // quando para de digitar
    return () => clearTimeout(timer);
  }, [query]);
  const filter = (t) => {
    track('commit_filter', { project, detail: t });
    setType(t);
  };

  return (
    <div className="commit-list">
      <div className="toolbar">
        <input type="search" placeholder="Buscar nos commits…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn small ghost" onClick={() => setOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}>
          {order === 'asc' ? '↓ Mais antigos primeiro' : '↑ Mais recentes primeiro'}
        </button>
      </div>
      <div className="chips filter">
        <button className={`chip ${type === 'all' ? 'active' : ''}`} onClick={() => filter('all')}>Todos ({project.commitCount})</button>
        {project.typeSummary.map((t) => (
          <button key={t.type} className={`chip ${type === t.type ? 'active' : ''}`} style={{ '--c': t.color }} onClick={() => filter(t.type)}>
            <i className="dot" /> {t.label} ({t.count})
          </button>
        ))}
      </div>

      {groups.length === 0 && <div className="empty small">Nenhum commit encontrado.</div>}
      {groups.map(([month, commits]) => (
        <div key={month} className="month-group">
          <h4>{fmtMonth(month + '-15')} <span className="muted">· {plural(commits.length, 'commit', 'commits')}</span></h4>
          <ul>
            {commits.map((c) => {
              const open = openSha === c.sha;
              return (
                <li key={c.sha} className={`commit-item ${open ? 'open' : ''}`} style={{ '--c': c.typeColor }}>
                  <button className="commit-row" onClick={() => setOpenSha(open ? null : c.sha)}>
                    <span className="type-badge">{c.typeLabel}</span>
                    <span className="commit-text">
                      <strong>{c.title}</strong>
                      <span className="muted">{c.summary}</span>
                    </span>
                    <span className="commit-meta muted">
                      {fmtDateTime(c.date)}<br />
                      {c.author} · <code>{c.shortSha}</code>
                    </span>
                  </button>
                  {open && <CommitDetail project={project} commit={c} compact />}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function ProjectModal({ project, initialTab = 'overview', onClose }) {
  const [tab, setTab] = useState(initialTab);
  const show = (key) => {
    if (key !== tab) track('project_tab', { project, detail: key });
    setTab(key);
  };
  const tabs = [
    { key: 'overview', label: 'Visão geral' },
    { key: 'commits', label: `O que foi feito (${project.commitCount})` },
    { key: 'prints', label: `Prints (${project.screenshots.length})` },
    ...(project.hasReadme ? [{ key: 'readme', label: 'README' }] : []),
  ];

  return (
    <Modal onClose={onClose} className="project-modal" labelledBy="project-title">
      <div className="modal-header" style={{ '--c': langColor(project.language) }}>
        <div className="eyebrow">
          {project.repo} {project.isPrivate && <span className="chip small">privado</span>} {project.archived && <span className="chip small">arquivado</span>}
        </div>
        <h2 id="project-title">{project.name}</h2>
        <div className="muted meta-line">
          {fmtDate(project.start)} → {fmtDate(project.end)} · {duration(project.start, project.end)}
          {project.stars > 0 && <> · ★ {project.stars}</>}
        </div>
        <div className="header-links">
          {project.url && <a className="btn small" href={project.url} target="_blank" rel="noreferrer" onClick={() => track('link_open', { project, detail: 'github' })}>GitHub ↗</a>}
          {project.homepage && <a className="btn small primary" href={project.homepage} target="_blank" rel="noreferrer" onClick={() => track('link_open', { project, detail: 'site' })}>Ver online ↗</a>}
        </div>
        <nav className="subtabs">
          {tabs.map((t) => (
            <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => show(t.key)}>{t.label}</button>
          ))}
        </nav>
      </div>
      <div className="modal-body">
        {tab === 'overview' && <Overview project={project} />}
        {tab === 'commits' && <CommitList project={project} />}
        {tab === 'prints' && <Screenshots shots={project.screenshots} onOpen={() => track('print_open', { project })} />}
        {tab === 'readme' && <Readme project={project} />}
      </div>
    </Modal>
  );
}
