import { useEffect, useRef, useState } from 'react';
import { createArcade, CHARACTERS } from '../arcade/game.js';
import { createSound } from '../arcade/sound.js';
import { track } from '../usage.js';

const CHAR_INFO = {
  taxi: { icon: '🚕', label: 'Táxi', hint: 'Escolha um prédio: o personagem chama um táxi e vai até lá.' },
  kong: { icon: '🦍', label: 'Gorila gigante', hint: 'Escolha um prédio: o gorila escala por fora e arranca os papéis das janelas.' },
  horse: { icon: '🐴', label: 'Cavalo', hint: 'Escolha um prédio: o personagem vai a cavalo e entra montado.' },
  pogo: { icon: '🦘', label: 'Pula-pula', hint: 'Escolha um prédio: o personagem vai pulando no pula-pula.' },
};
const CHAR_KEY = 'arcade-character';
const MUTE_KEY = 'arcade-muted';
const store = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* sem armazenamento */
  }
};
const savedMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
};
const savedCharacter = () => {
  try {
    const c = localStorage.getItem(CHAR_KEY);
    return CHARACTERS.includes(c) ? c : 'taxi';
  } catch {
    return 'taxi';
  }
};

const PAD = [
  { key: 'left', label: '◀' },
  { key: 'up', label: '▲' },
  { key: 'down', label: '▼' },
  { key: 'right', label: '▶' },
];

export default function Arcade({ projects, paused, onCommit, onEnter, onReception }) {
  const containerRef = useRef(null);
  const gameRef = useRef(null);
  const cbRef = useRef({});
  const [character, setCharacter] = useState(savedCharacter);
  const [state, setState] = useState({ scene: 'street' });
  const charRef = useRef(character);
  charRef.current = character;
  const [muted, setMuted] = useState(savedMuted);
  const soundRef = useRef(null);
  if (!soundRef.current) soundRef.current = createSound({ muted });

  useEffect(() => () => soundRef.current?.dispose(), []);

  const toggleMute = (e) => {
    const v = !muted;
    soundRef.current.unlock();
    soundRef.current.setMuted(v);
    setMuted(v);
    store(MUTE_KEY, v ? '1' : '0');
    if (!v) soundRef.current.play('select');
    e.currentTarget.blur();
  };
  const [error, setError] = useState(null);

  cbRef.current = { onCommit, onEnter, onReception };

  useEffect(() => {
    let game;
    try {
      game = createArcade(containerRef.current, projects, {
        character: charRef.current,
        sound: soundRef.current,
        onState: setState,
        onCommit: (p, i) => cbRef.current.onCommit(p, i),
        onEnter: (p) => cbRef.current.onEnter(p),
        onReception: (p) => cbRef.current.onReception(p),
      });
    } catch (e) {
      console.error(e);
      track('error', { detail: 'arcade' });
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
      soundRef.current.unlock();
      gameRef.current?.press(key, true);
    },
    onPointerUp: () => gameRef.current?.press(key, false),
    onPointerLeave: () => gameRef.current?.press(key, false),
    onPointerCancel: () => gameRef.current?.press(key, false),
  });

  const chooseCharacter = (c) => {
    soundRef.current.unlock();
    if (gameRef.current?.setCharacter(c) === false) return;
    soundRef.current.play('select');
    if (c !== character) track('arcade_character', { detail: c });
    setCharacter(c);
    store(CHAR_KEY, c);
  };

  const climbing = state.scene === 'climb';
  const insideBuilding = state.scene === 'inside' || climbing;
  const busy = !!state.stage || !!state.transition;

  return (
    <div className="arcade">
      <div className="arcade-canvas" ref={containerRef} />
      {error && <div className="banner error city-error">{error}</div>}

      <div className="arcade-hud top-left">
        <div className="arcade-title-row">
          <strong className="arcade-title">SOBE &amp; DESCE</strong>
          <button className="sound-toggle" onClick={toggleMute} title={muted ? 'Ligar o som' : 'Desligar o som'} aria-pressed={!muted}>
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
        {climbing ? (
          <>
            <span className="hud-line">🦍 {state.name}</span>
            <span className="hud-line">
              Andar <b>{state.floor}</b> / {state.total} {state.grabbing && <em>· arrancando papéis</em>}
            </span>
            <span className="hud-line">📄 Papéis arrancados: <b>{state.read}</b> / {state.total}</span>
          </>
        ) : insideBuilding ? (
          <>
            <span className="hud-line">🏢 {state.name}</span>
            <span className="hud-line">
              Andar <b>{state.floor}</b> / {state.total} {state.inElev && <em>· no elevador</em>}
            </span>
            <span className="hud-line">📄 Papéis recebidos: <b>{state.read}</b> / {state.total}</span>
          </>
        ) : (
          <span className="hud-line muted">{CHAR_INFO[character].hint}</span>
        )}
      </div>

      <div className="arcade-hud top-right">
        {!insideBuilding ? (
          <>
          <div className="char-picker" role="radiogroup" aria-label="Personagem">
            {CHARACTERS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={character === c}
                className={character === c ? 'active' : ''}
                disabled={busy}
                title={CHAR_INFO[c].label}
                onClick={(e) => {
                  chooseCharacter(c);
                  e.currentTarget.blur();
                }}
              >
                <span>{CHAR_INFO[c].icon}</span>
                <small>{CHAR_INFO[c].label}</small>
              </button>
            ))}
          </div>
          <select
            value=""
            disabled={busy}
            onChange={(e) => {
              soundRef.current.unlock();
              if (e.target.value !== '') {
                track('building_focus', { project: projects[e.target.value] });
                gameRef.current?.select(Number(e.target.value));
              }
              e.target.blur();
            }}
          >
            <option value="">Ir até o prédio…</option>
            {projects.map((p, i) => (
              <option key={p.id} value={i}>{p.name} ({p.commitCount} andares)</option>
            ))}
          </select>
          </>
        ) : (
          <button className="btn small" onClick={() => gameRef.current?.exit()}>
            {climbing ? '⬇️ Descer do prédio' : '🚪 Sair do prédio'}
          </button>
        )}
      </div>

      <div className="arcade-hud bottom-left help">
        {climbing ? (
          <>
            <span>Clique em um andar (ou na barra à direita): o gorila vai até lá e arranca os papéis</span>
            <span><kbd>↑</kbd><kbd>↓</kbd> escala (segure para acelerar)</span>
            <span><kbd>Espaço</kbd> enfia a mão na janela</span>
            <span><kbd>Esc</kbd> desce</span>
          </>
        ) : insideBuilding ? (
          <>
            <span><kbd>←</kbd><kbd>→</kbd> andar</span>
            <span><kbd>↑</kbd><kbd>↓</kbd> elevador (segure para acelerar)</span>
            <span><kbd>Espaço</kbd> {state.floor === 0 ? 'fala com o agente na recepção' : 'abre o commit do andar'}</span>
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
          <button className="pad-action" {...hold('action')} aria-label="abrir commit ou falar com o agente">📄</button>
        </div>
      )}
    </div>
  );
}
