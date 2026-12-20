import { useEffect } from 'react';
import Modal from './Modal.jsx';
import CommitDetail from './CommitDetail.jsx';
import { fmtDateTime } from '../utils.jsx';

export default function CommitModal({ project, index, onIndexChange, onClose }) {
  const commit = project.commits[index];
  const total = project.commits.length;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowUp' && index < total - 1) onIndexChange(index + 1);
      if (e.key === 'ArrowDown' && index > 0) onIndexChange(index - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [index, total, onIndexChange]);

  return (
    <Modal onClose={onClose} className="commit-modal" labelledBy="commit-title">
      <div className="modal-header">
        <div className="eyebrow">
          🏢 {project.name} · Andar {index + 1} de {total}
        </div>
        <h2 id="commit-title">
          <span className="type-badge" style={{ '--c': commit.typeColor }}>{commit.typeLabel}</span> {commit.title}
        </h2>
        <div className="muted meta-line">
          {commit.avatar && <img className="avatar" src={commit.avatar} alt="" />}
          {commit.author} · {fmtDateTime(commit.date)} · <code>{commit.shortSha}</code>
        </div>
        <p className="lead">{commit.summary}</p>
      </div>
      <div className="modal-body">
        <CommitDetail project={project} commit={commit} />
      </div>
      <div className="modal-footer">
        <button className="btn" disabled={index === 0} onClick={() => onIndexChange(index - 1)}>↓ Andar de baixo</button>
        <span className="muted small">Use ↑ ↓ no teclado para trocar de andar</span>
        <button className="btn" disabled={index === total - 1} onClick={() => onIndexChange(index + 1)}>Andar de cima ↑</button>
      </div>
    </Modal>
  );
}
