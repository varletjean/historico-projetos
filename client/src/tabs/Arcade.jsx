import { useEffect, useRef, useState } from 'react';
import { createArcade } from '../arcade/game.js';

const PAD = [
  { key: 'left', label: '◀' },
  { key: 'up', label: '▲' },
  { key: 'down', label: '▼' },
  { key: 'right', label: '▶' },
];

export default function Arcade({ projects, paused, onCommit }) {
  const containerRef = useRef(null);
  const gameRef = useRef(null);
  const cbRef = useRef({});
  const [state, setState] = useState({ scene: 'street' });
  const [error, setError] = useState(null);

  cbRef.current = { onCommit };

  useEffect(() => {
    let game;
    try {
      game = createArcade(containerRef.current, projects, {
        onState: setState,
        onCommit: (p, i) => cbRef.current.onCommit(p, i),
      });
    } catch (e) {
      console.error(e);
      setError('Não foi possível iniciar o jogo neste navegador.');
      return;
    }
    gameRef.current = game;
    return () => {
      game.dispose();
      gameRef.current = null;
    };
  }, [projects]);

  useEffect(() => {
    gameRef.current?.setPaused(paused);
  }, [paused]);

  const hold = (key) => ({
    onPointerDown: (e) => {
      e.preventDefault();
      gameRef.current?.press(key, true);
    },
    onPointerUp: () => gameRef.current?.press(key, false),
    onPointerLeave: () => gameRef.current?.press(key, false),
    onPointerCancel: () => gameRef.current?.press(key, false),
  });

  const insideBuilding = state.scene === 'inside';

  return (
    <div className="arcade">
      <div className="arcade-canvas" ref={containerRef} />
      {error && <div className="banner error city-error">{error}</div>}

      <div className="arcade-hud top-left">
        <strong className="arcade-title">SOBE &amp; DESCE</strong>
        {insideBuilding ? (
          <>
            <span className="hud-line">🏢 {state.name}</span>
            <span className="hud-line">
              Andar <b>{state.floor}</b> / {state.total} {state.inElev && <em>· no elevador</em>}
            </span>
            <span className="hud-line">📄 Papéis recebidos: <b>{state.read}</b> / {state.total}</span>
          </>
        ) : (
          <span className="hud-line muted">Escolha um prédio: o personagem chama um táxi e vai até lá.</span>
        )}
      </div>

      <div className="arcade-hud top-right">
        {!insideBuilding ? (
          <select
            value=""
            disabled={!!state.stage}
            onChange={(e) => {
              if (e.target.value !== '') gameRef.current?.select(Number(e.target.value));
              e.target.blur();
            }}
          >
            <option value="">Ir até o prédio…</option>
            {projects.map((p, i) => (
              <option key={p.id} value={i}>{p.name} ({p.commitCount} andares)</option>
            ))}
          </select>
        ) : (
          <button className="btn small" onClick={() => gameRef.current?.exit()}>🚪 Sair do prédio</button>
        )}
      </div>

      <div className="arcade-hud bottom-left help">
        {insideBuilding ? (
          <>
            <span><kbd>←</kbd><kbd>→</kbd> andar</span>
            <span><kbd>↑</kbd><kbd>↓</kbd> elevador (segure para acelerar)</span>
            <span><kbd>Espaço</kbd> abre o commit do andar</span>
            <span>Clique na barra à direita para viajar · <kbd>Esc</kbd> sai</span>
          </>
        ) : (
          <span>Clique em um prédio · arraste ou role para ver a rua</span>
        )}
      </div>

      {insideBuilding && (
        <div className="arcade-pad">
          {PAD.map((b) => (
            <button key={b.key} className={`pad-${b.key}`} {...hold(b.key)} aria-label={b.key}>{b.label}</button>
          ))}
          <button className="pad-action" {...hold('action')} aria-label="abrir commit">📄</button>
        </div>
      )}
    </div>
  );
}
