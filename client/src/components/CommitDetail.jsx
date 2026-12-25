import { useEffect, useState } from 'react';
import { fetchCommit } from '../api.js';
import { richText } from '../utils.jsx';
import { track } from '../usage.js';
import { FileDiff } from './DiffView.jsx';

const cache = new Map();

export default function CommitDetail({ project, commit, compact = false }) {
  const key = `${project.repo}@${commit.sha}`;
  const [state, setState] = useState(() => (cache.has(key) ? { data: cache.get(key) } : { loading: true }));

  // só conta quem parou no commit, não quem passou por ele trocando de andar
  useEffect(() => {
    const timer = setTimeout(() => track('commit_open', { project, detail: commit.sha }), 600);
    return () => clearTimeout(timer);
  }, [project, commit.sha]);

  useEffect(() => {
    if (cache.has(key)) {
      setState({ data: cache.get(key) });
      return;
    }
    let alive = true;
    setState({ loading: true });
    fetchCommit(project.repo, commit.sha)
      .then((data) => {
        cache.set(key, data);
        alive && setState({ data });
      })
      .catch((e) => {
        if (!alive) return;
        track('error', { detail: 'commit' });
        setState({ error: e.message });
      });
    return () => {
      alive = false;
    };
  }, [key, project.repo, commit.sha]);

  if (state.loading) return <div className="loading small"><div className="spinner" /> Analisando o commit…</div>;
  if (state.error) return <div className="banner error">Não foi possível carregar o commit: {state.error}</div>;

  const { explanation: ex } = state.data;
  const total = ex.stats.additions + ex.stats.deletions || 1;

  return (
    <div className={`commit-detail ${compact ? 'compact' : ''}`}>
      <div className="explain">
        <div className="explain-head">
          <span className="explain-icon">💡</span>
          <strong>O que mudou</strong>
          <span className={`size size-${ex.size.key}`}>{ex.size.label}</span>
        </div>
        {ex.paragraphs.map((p, i) => (
          <p key={i}>{richText(p)}</p>
        ))}
      </div>

      {ex.areas.length > 0 && (
        <div className="areas">
          <div className="area-bar">
            {ex.areas.map((a) => (
              <span key={a.key} className={`area-seg area-${a.key}`} style={{ flexGrow: Math.max(1, a.additions + a.deletions) }} title={`${a.label}: ${a.files} arquivo(s)`} />
            ))}
          </div>
          <div className="area-legend">
            {ex.areas.map((a) => (
              <span key={a.key}>
                <i className={`area-dot area-${a.key}`} /> {a.label} <span className="muted">({Math.round(((a.additions + a.deletions) / total) * 100)}%)</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="files">
        <div className="files-head">
          <strong>Arquivos alterados</strong>
          <span className="muted">
            {ex.stats.files} arquivo(s) · <span className="add">+{ex.stats.additions}</span> <span className="del">−{ex.stats.deletions}</span>
          </span>
        </div>
        {ex.files.map((f, i) => (
          <FileDiff key={f.filename + i} file={f} defaultOpen={ex.files.length <= 2 && i === 0} />
        ))}
      </div>
      {commit.url && (
        <a className="link" href={commit.url} target="_blank" rel="noreferrer" onClick={() => track('link_open', { project, detail: 'commit' })}>
          Ver commit no GitHub ↗
        </a>
      )}
    </div>
  );
}
