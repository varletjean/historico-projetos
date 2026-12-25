import { useEffect, useRef, useState } from 'react';
import { createCity } from '../city/scene.js';
import { fmtDate, fmtDateTime } from '../utils.jsx';
import { track } from '../usage.js';

export default function City({ projects, types, onFloorClick, onFacadeClick }) {
  const containerRef = useRef(null);
  const cityRef = useRef(null);
  const cbRef = useRef({});
  const [hover, setHover] = useState(null);
  const [error, setError] = useState(null);
  const [showInfo, setShowInfo] = useState(() => window.innerWidth > 1100);

  cbRef.current = { onFloorClick, onFacadeClick };

  useEffect(() => {
    let city;
    try {
      city = createCity(containerRef.current, projects, {
        onHover: (info, x, y) => setHover(info ? { ...info, x, y } : null),
        onFloorClick: (p, i) => {
          setHover(null);
          cbRef.current.onFloorClick(p, i);
        },
        onFacadeClick: (p) => {
          setHover(null);
          cbRef.current.onFacadeClick(p);
        },
      });
    } catch (e) {
      console.error(e);
      track('error', { detail: 'cidade' });
      setError('Seu navegador não conseguiu iniciar o WebGL necessário para a cidade 3D.');
      return;
    }
    cityRef.current = city;
    return () => {
      city.dispose();
      cityRef.current = null;
    };
  }, [projects]);

  const usedTypes = Object.entries(types).filter(([k]) => projects.some((p) => p.typeSummary.some((t) => t.type === k)));

  return (
    <div className="city">
      <div className="city-canvas" ref={containerRef} />
      {error && <div className="banner error city-error">{error}</div>}

      <div className={`city-panel top-left ${showInfo ? '' : 'collapsed'}`}>
        <button className="panel-toggle" onClick={() => setShowInfo((s) => !s)} title={showInfo ? 'Recolher' : 'Mostrar legenda'}>
          <strong>🌃 Cidade dos projetos</strong>
          <span className="muted">{showInfo ? '▴' : '▾'}</span>
        </button>
        {showInfo && (<>
        <span className="muted small">Cada prédio é um projeto e cada andar é um commit (o térreo é o primeiro).</span>
        <span className="muted small">Arraste para mover · role para dar zoom · clique em um andar ou na fachada</span>
        <div className="legend">
          <span className="muted small">Faixa lateral de cada andar = tipo do commit</span>
          <div className="legend-items">
            {usedTypes.map(([k, t]) => (
              <span key={k}><i style={{ background: t.color }} /> {t.label}</span>
            ))}
          </div>
        </div>
        </>)}
      </div>

      <div className="city-panel top-right controls">
        <select
          value=""
          onChange={(e) => {
            if (e.target.value === '') return;
            track('building_focus', { project: projects[e.target.value] });
            cityRef.current?.focusBuilding(Number(e.target.value));
          }}
        >
          <option value="">Ir até o prédio…</option>
          {projects.map((p, i) => (
            <option key={p.id} value={i}>{p.name} ({p.commitCount} andares)</option>
          ))}
        </select>
        <button className="btn small" onClick={() => cityRef.current?.zoomBy(1.4)} title="Aproximar">＋</button>
        <button className="btn small" onClick={() => cityRef.current?.zoomBy(1 / 1.4)} title="Afastar">－</button>
        <button className="btn small" onClick={() => cityRef.current?.fitAll()}>Ver tudo</button>
      </div>

      {hover && hover.x != null && (
        <div
          className="tooltip city-tooltip"
          style={{
            left: Math.min(hover.x + 16, window.innerWidth - 300),
            top: Math.min(hover.y + 16, window.innerHeight - 130),
          }}
        >
          {hover.kind === 'floor' && hover.commit ? (
            <>
              <div className="eyebrow">{hover.project.name} · andar {hover.index + 1}</div>
              <span className="type-badge" style={{ '--c': hover.commit.typeColor }}>{hover.commit.typeLabel}</span>
              <strong className="tt-title">{hover.commit.title}</strong>
              <div className="muted small">{fmtDateTime(hover.commit.date)} · {hover.commit.author}</div>
            </>
          ) : (
            <>
              <div className="eyebrow">Entrada do prédio</div>
              <strong className="tt-title">{hover.project.name}</strong>
              <div className="muted small">{fmtDate(hover.project.start)} → {fmtDate(hover.project.end)} · {hover.project.commitCount} andares</div>
              <div className="muted small">Clique para ver os detalhes do projeto</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
