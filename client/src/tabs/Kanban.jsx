import { useState } from 'react';
import StagePipeline from '../components/StagePipeline.jsx';
import { duration, fmtDate, langColor, plural, STAGE_META, STAGE_ORDER } from '../utils.jsx';

function Card({ project, onSelect, index }) {
  const [imgOk, setImgOk] = useState(true);
  const shot = project.screenshots[0];
  const lastCommit = project.commits.at(-1);
  return (
    <article
      className="k-card"
      style={{ '--c': langColor(project.language), animationDelay: `${index * 60}ms` }}
      onClick={() => onSelect(project)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(project)}
      tabIndex={0}
      role="button"
    >
      {shot && imgOk && <img className="k-thumb" src={shot.url} alt="" loading="lazy" onError={() => setImgOk(false)} />}
      <div className="k-body">
        <h3>{project.name}</h3>
        {project.description && <p className="k-desc">{project.description}</p>}
        <div className="k-meta">
          <span><i className="lang-dot" style={{ background: langColor(project.language) }} /> {project.language || '—'}</span>
          <span>🗓️ {fmtDate(project.start)}</span>
          <span>⏱️ {duration(project.start, project.end)}</span>
          <span>🔨 {plural(project.commitCount, 'commit', 'commits')}</span>
        </div>
        {project.topics.length > 0 && (
          <div className="chips">{project.topics.slice(0, 4).map((t) => <span key={t} className="chip small">{t}</span>)}</div>
        )}
        {lastCommit && <div className="k-last muted small" title={lastCommit.title}>Último: {lastCommit.title}</div>}
        <StagePipeline project={project} />
      </div>
    </article>
  );
}

export default function Kanban({ projects, onSelect }) {
  return (
    <div className="kanban">
      {STAGE_ORDER.map((key) => {
        const meta = STAGE_META[key];
        const items = projects.filter((p) => p.stage === key);
        return (
          <section key={key} className="k-col" style={{ '--c': meta.color }}>
            <header>
              <span>{meta.icon}</span>
              <h2>{meta.label}</h2>
              <span className="count">{items.length}</span>
            </header>
            <div className="k-list">
              {items.map((p, i) => <Card key={p.id} project={p} index={i} onSelect={onSelect} />)}
              {!items.length && <div className="k-empty">Nenhum projeto nesta etapa</div>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
