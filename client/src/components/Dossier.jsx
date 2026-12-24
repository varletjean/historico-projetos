import { useEffect, useMemo, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import Readme from './Readme.jsx';
import { busiestMonth, DAY, duration, fmtDate, langColor, plural, STAGE_META } from '../utils.jsx';

const COLS = 12;
const LIGHT_MS = 1800; // tempo para o prédio acender por inteiro
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Conta de 0 até o valor, no mesmo ritmo em que o prédio acende. */
function CountUp({ value }) {
  const [n, setN] = useState(() => (calm() ? value : 0));
  useEffect(() => {
    if (calm()) return setN(value);
    let raf;
    const t0 = performance.now();
    const tick = (now) => {
      const k = Math.min(1, Math.max(0, now - t0) / LIGHT_MS);
      setN(Math.round(value * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{n.toLocaleString('pt-BR')}</>;
}

const dayKey = (d) => {
  const x = new Date(d);
  return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / DAY;
};

/** Dias em que houve commit e a maior sequência de dias seguidos. */
function activity(commits) {
  const days = [...new Set(commits.map((c) => dayKey(c.date)))].sort((a, b) => a - b);
  let best = days.length ? 1 : 0;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = days[i] === days[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { days: days.length, streak: best };
}

/** Divide a vida do projeto em janelas iguais; cada uma guarda os commits daquele período. */
function buildWindows(project) {
  const { commits } = project;
  const rows = Math.min(11, Math.max(5, Math.ceil(commits.length / 14) + 4));
  const total = rows * COLS;
  const start = new Date(project.start).getTime();
  const span = Math.max(1, new Date(project.end).getTime() - start);
  const windows = Array.from({ length: total }, (_, i) => ({ from: start + (span * i) / total, to: start + (span * (i + 1)) / total, count: 0, types: {} }));
  for (const c of commits) {
    const w = windows[Math.min(total - 1, Math.floor(((new Date(c.date).getTime() - start) / span) * total))];
    w.count++;
    w.types[c.typeColor] = (w.types[c.typeColor] || 0) + 1;
  }
  const max = Math.max(1, ...windows.map((w) => w.count));
  return windows.map((w, i) => ({
    ...w,
    row: rows - Math.floor(i / COLS), // o histórico começa no primeiro andar e sobe
    col: (i % COLS) + 1,
    delay: Math.round((i / total) * LIGHT_MS),
    light: w.count ? 0.55 + 0.45 * (w.count / max) : 0,
    color: Object.entries(w.types).sort((a, b) => b[1] - a[1])[0]?.[0],
  }));
}

function Facade({ project }) {
  const windows = useMemo(() => buildWindows(project), [project]);
  return (
    <figure className="dossier-facade">
      <div className="facade-roof"><i /></div>
      <div className="facade-body" role="img" aria-label={`Atividade do projeto de ${fmtDate(project.start)} a ${fmtDate(project.end)}`}>
        {windows.map((w, i) => (
          <i
            key={i}
            className={w.count ? 'lit' : ''}
            style={{ gridRow: w.row, gridColumn: w.col, '--c': w.color, '--o': w.light, '--d': `${w.delay}ms` }}
            title={`${fmtDate(w.from)} – ${fmtDate(w.to)}: ${w.count ? plural(w.count, 'commit', 'commits') : 'sem commits'}`}
          />
        ))}
      </div>
      <div className="facade-door"><span>{project.name}</span></div>
      <figcaption>Cada janela é um período do projeto, do térreo ao topo. Acesa = houve commits.</figcaption>
    </figure>
  );
}

const GROUP_LIMIT = 6;

function Integrations({ items }) {
  const [open, setOpen] = useState(false);
  if (items == null) return <p className="muted">Não foi possível ler o código para contar as integrações.</p>;
  if (!items.length) return <p className="muted">Nenhuma integração com outros sistemas encontrada no código.</p>;
  const groups = Object.entries(items.reduce((acc, i) => ({ ...acc, [i.kind]: [...(acc[i.kind] || []), i] }), {}));
  const hidden = groups.reduce((s, [, l]) => s + Math.max(0, l.length - GROUP_LIMIT), 0);
  return (
    <>
      {groups.map(([kind, list]) => (
        <div key={kind} className="dossier-group">
          <span className="muted">{kind} · {list.length}</span>
          <div className="chips">
            {(open ? list : list.slice(0, GROUP_LIMIT)).map((i) => (
              <span key={i.name} className="chip small" title={`Encontrada em ${plural(i.files, 'arquivo', 'arquivos')}`}>{i.name}</span>
            ))}
          </div>
        </div>
      ))}
      {hidden > 0 && <button className="btn small" onClick={() => setOpen(!open)}>{open ? 'Mostrar menos' : `Mostrar mais ${hidden}`}</button>}
    </>
  );
}

/** Janela exibida ao entrar no prédio: resumo do projeto + README. */
export default function Dossier({ project, fromReception, inside, onClose }) {
  const enterRef = useRef(null);
  useEffect(() => {
    enterRef.current?.focus({ preventScroll: true });
  }, []);

  const act = useMemo(() => activity(project.commits), [project]);
  const busiest = useMemo(() => busiestMonth(project.commits), [project]);
  const langs = Object.entries(project.languages || {}).sort((a, b) => b[1] - a[1]);
  const langTotal = langs.reduce((s, [, v]) => s + v, 0) || 1;
  const { product, tech = [], integrations } = project;
  const first = project.commits[0];
  const last = project.commits.at(-1);
  const stage = STAGE_META[project.stage];

  return (
    <Modal onClose={onClose} className="dossier" labelledBy="dossier-title">
      <div className="dossier-scroll">
        <header className="dossier-hero">
          <Facade project={project} />
          <div className="dossier-intro">
            <h2 id="dossier-title">{project.name}</h2>
            {project.description && <p className="lead">{project.description}</p>}
            {fromReception && (
              <p className="dossier-agent"><strong>Capivara da recepção:</strong> ainda estou em treinamento. Em breve vou responder perguntas sobre este projeto; por enquanto, aqui está o dossiê dele.</p>
            )}
            <dl className="dossier-stats">
              <div>
                <dt>Commits</dt>
                <dd><CountUp value={project.commitCount} />{project.truncated ? '+' : ''}</dd>
                <small>{plural(project.contributors.length, 'autor', 'autores')}</small>
              </div>
              <div>
                <dt>Tempo de atuação</dt>
                <dd>{duration(project.start, project.end)}</dd>
                <small>{plural(act.days, 'dia com commits', 'dias com commits')}{act.streak > 1 ? `, até ${act.streak} seguidos` : ''}</small>
              </div>
              <div>
                <dt>Período</dt>
                <dd className="period">{fmtDate(project.start)} <span>até</span> {fmtDate(project.end)}</dd>
                {busiest && <small>auge em {busiest.month}</small>}
              </div>
              <div>
                <dt>Integrações</dt>
                <dd>{integrations ? <CountUp value={integrations.length} /> : '—'}</dd>
                <small>encontradas no código</small>
              </div>
            </dl>
          </div>
        </header>

        <div className="dossier-columns">
          <aside>
            {product && (
              <section>
                <h3>Produto</h3>
                <p className="dossier-product"><span aria-hidden>{product.icon}</span><strong>{product.name}</strong><small>{product.kind}</small></p>
                {product.parts.length > 0 && (
                  <div className="chips">{product.parts.map((x) => <span key={x.label} className="chip"><strong>{x.count}</strong> {x.label}</span>)}</div>
                )}
              </section>
            )}
            <section>
              <h3>Tecnologias</h3>
              {langs.length > 0 && (
                <>
                  <div className="lang-bar">{langs.map(([l, v]) => <i key={l} style={{ flexGrow: v, background: langColor(l) }} title={l} />)}</div>
                  <div className="lang-legend">
                    {langs.slice(0, 5).map(([l, v]) => (
                      <span key={l}><i className="lang-dot" style={{ background: langColor(l) }} /> {l} <span className="muted">{((v / langTotal) * 100).toFixed(0)}%</span></span>
                    ))}
                  </div>
                </>
              )}
              {tech.length > 0 && <div className="chips">{tech.map((t) => <span key={t} className="chip small">{t}</span>)}</div>}
              {!langs.length && !tech.length && <p className="muted">Nenhuma tecnologia identificada.</p>}
            </section>
            <section>
              <h3>Integrações</h3>
              <Integrations items={integrations} />
            </section>
            <section>
              <h3>Linha da obra</h3>
              <ol className="dossier-works">
                {first && <li><small>Pedra fundamental · {fmtDate(first.date)}</small>{first.title}</li>}
                {last && last !== first && <li><small>Obra mais recente · {fmtDate(last.date)}</small>{last.title}</li>}
                <li><small>Situação atual</small>{stage.icon} {stage.label}</li>
              </ol>
            </section>
          </aside>
          <article className="dossier-readme">
            <h3>README</h3>
            <Readme project={project} />
          </article>
        </div>
      </div>
      <footer className="modal-footer">
        <span className="muted">{plural(project.commitCount, 'andar', 'andares')}, um para cada commit</span>
        <button ref={enterRef} className="btn primary" onClick={onClose}>{fromReception || inside ? 'Voltar ao prédio' : 'Explorar os andares'}</button>
      </footer>
    </Modal>
  );
}
