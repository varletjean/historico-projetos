import { STAGE_META } from '../utils.jsx';

export default function StagePipeline({ project, detailed = false }) {
  return (
    <ol className={`pipeline ${detailed ? 'detailed' : ''}`}>
      {project.stages.map((s) => {
        const meta = STAGE_META[s.key];
        const current = s.key === project.stage;
        return (
          <li key={s.key} className={`${s.reached ? 'reached' : ''} ${current ? 'current' : ''}`} style={{ '--c': meta.color }} title={`${meta.label}: ${s.reason}`}>
            <span className="dot">{detailed ? meta.icon : ''}</span>
            {detailed && (
              <div>
                <strong>{meta.label}</strong>
                <span className="muted">{s.reason}</span>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
