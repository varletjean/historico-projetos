import { useEffect, useMemo, useRef, useState } from 'react';
import { DAY, duration, fmtDate, langColor, plural, STAGE_META } from '../utils.jsx';
import { track } from '../usage.js';

const LABEL_W = 220;
const ROW_H = 64;

const monthStart = (t) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
};
const addMonths = (t, n) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
};

export default function Timeline({ projects, onSelect }) {
  const wrapRef = useRef(null);
  const scrollRef = useRef(null);
  const [width, setWidth] = useState(1000);
  const [zoom, setZoom] = useState(1);
  const [sort, setSort] = useState('start');
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  const lastZoom = useRef(zoom);
  useEffect(() => {
    if (zoom === lastZoom.current) return;
    const timer = setTimeout(() => {
      lastZoom.current = zoom;
      track('timeline_zoom');
    }, 1000); // um registro por ajuste, não por passo
    return () => clearTimeout(timer);
  }, [zoom]);

  const rows = useMemo(() => {
    const list = projects.map((p) => ({ ...p, s: new Date(p.start).getTime(), e: new Date(p.end).getTime() }));
    if (sort === 'start') list.sort((a, b) => a.s - b.s);
    if (sort === 'end') list.sort((a, b) => b.e - a.e);
    if (sort === 'duration') list.sort((a, b) => b.e - b.s - (a.e - a.s));
    if (sort === 'commits') list.sort((a, b) => b.commitCount - a.commitCount);
    return list;
  }, [projects, sort]);

  const now = Date.now();
  const min = addMonths(monthStart(Math.min(...rows.map((r) => r.s))), -1);
  const max = addMonths(monthStart(Math.max(now, ...rows.map((r) => r.e))), 2);
  const totalDays = (max - min) / DAY;
  const trackW = Math.max(400, (width - LABEL_W - 24) * zoom);
  const pxDay = trackW / totalDays;
  const x = (t) => ((t - min) / DAY) * pxDay;

  // Marcas do eixo
  const months = [];
  for (let t = min; t < max; t = addMonths(t, 1)) months.push(t);
  const pxMonth = 30.44 * pxDay;
  const monthStep = pxMonth > 55 ? 1 : pxMonth > 28 ? 3 : pxMonth > 14 ? 6 : 12;
  const years = [];
  for (let y = new Date(min).getFullYear(); y <= new Date(max).getFullYear(); y++) {
    const s = Math.max(min, new Date(y, 0, 1).getTime());
    const e = Math.min(max, new Date(y + 1, 0, 1).getTime());
    if (e > s) years.push({ y, s, e });
  }

  useEffect(() => {
    const el = scrollRef.current;
    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => Math.min(20, Math.max(1, z * Math.exp(-e.deltaY * 0.002))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div className="timeline" ref={wrapRef}>
      <div className="toolbar">
        <div className="toolbar-group">
          <span className="muted">Ordenar:</span>
          {[
            ['start', 'Início'],
            ['end', 'Mais recentes'],
            ['duration', 'Duração'],
            ['commits', 'Commits'],
          ].map(([k, l]) => (
            <button key={k} className={`chip ${sort === k ? 'active' : ''}`} onClick={() => { track('timeline_sort', { detail: k }); setSort(k); }}>{l}</button>
          ))}
        </div>
        <div className="toolbar-group">
          <span className="muted">Zoom:</span>
          <button className="btn small" onClick={() => setZoom((z) => Math.max(1, z / 1.5))}>−</button>
          <input type="range" min="1" max="20" step="0.1" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          <button className="btn small" onClick={() => setZoom((z) => Math.min(20, z * 1.5))}>+</button>
          <span className="muted small">Ctrl + rolagem também dá zoom</span>
        </div>
      </div>

      <div className="tl-scroll" ref={scrollRef}>
        <div className="tl-grid" style={{ width: LABEL_W + trackW, '--label-w': `${LABEL_W}px` }}>
          {/* Eixo */}
          <div className="tl-axis">
            <div className="tl-corner">Projeto</div>
            <div className="tl-axis-track" style={{ width: trackW }}>
              {years.map((y) => (
                <div key={y.y} className="tl-year" style={{ left: x(y.s), width: x(y.e) - x(y.s) }}>{y.y}</div>
              ))}
              {months.map((t) => {
                const d = new Date(t);
                if (d.getMonth() % monthStep !== 0) return null;
                return (
                  <div key={t} className="tl-month" style={{ left: x(t) }}>
                    {monthStep < 12 ? d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') : ''}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Linhas */}
          <div className="tl-body" style={{ height: rows.length * ROW_H }}>
            <div className="tl-bg" style={{ left: LABEL_W, width: trackW }}>
              {years.map((y, i) => (
                <div key={y.y} className={`tl-year-band ${i % 2 ? 'odd' : ''}`} style={{ left: x(y.s), width: x(y.e) - x(y.s) }} />
              ))}
              {months.map((t) => new Date(t).getMonth() % monthStep === 0 && <div key={t} className="tl-gridline" style={{ left: x(t) }} />)}
              <div className="tl-today" style={{ left: x(now) }}><span>hoje</span></div>
            </div>

            {rows.map((p, i) => {
              const left = x(p.s);
              const w = Math.max(10, x(p.e) - left);
              const color = langColor(p.language);
              // histograma de commits (picos de atividade) dentro da barra
              const bins = Math.max(1, Math.floor(w / 4));
              const hist = new Array(bins).fill(0);
              for (const c of p.commits) {
                const t = new Date(c.date).getTime();
                hist[Math.min(bins - 1, Math.floor(((t - p.s) / Math.max(1, p.e - p.s)) * bins))]++;
              }
              const peak = Math.max(1, ...hist);
              const labelInside = w > 170;
              return (
                <div key={p.id} className="tl-row" style={{ top: i * ROW_H, height: ROW_H }}>
                  <button className="tl-label" style={{ width: LABEL_W }} onClick={() => onSelect(p)}>
                    <i className="lang-dot" style={{ background: color }} />
                    <span>
                      <strong>{p.name}</strong>
                      <span className="muted small">{STAGE_META[p.stage].icon} {STAGE_META[p.stage].label}</span>
                    </span>
                  </button>
                  <div
                    className="tl-bar"
                    style={{ left: LABEL_W + left, width: w, '--c': color, animationDelay: `${i * 70}ms` }}
                    onClick={() => onSelect(p)}
                    onMouseMove={(e) => setHover({ p, x: e.clientX, y: e.clientY })}
                    onMouseLeave={() => setHover(null)}
                  >
                    <svg className="tl-hist" width={w} height="100%" viewBox={`0 0 ${bins} 10`} preserveAspectRatio="none">
                      {hist.map((h, b) => h > 0 && <rect key={b} x={b + 0.15} width="0.7" y={10 - (h / peak) * 9} height={(h / peak) * 9} />)}
                    </svg>
                    <span className="tl-cap start" />
                    <span className="tl-cap end" />
                    {labelInside && (
                      <span className="tl-bar-label">{p.name} · {duration(p.start, p.end)}</span>
                    )}
                  </div>
                  {!labelInside && (
                    <span className="tl-bar-label outside" style={{ left: LABEL_W + left + w + 8 }}>{duration(p.start, p.end)}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {hover && (
        <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <strong>{hover.p.name}</strong>
          <div>{fmtDate(hover.p.start)} → {fmtDate(hover.p.end)}</div>
          <div>{duration(hover.p.start, hover.p.end)} · {plural(hover.p.commitCount, 'commit', 'commits')}</div>
          <div className="muted">Clique para ver os detalhes</div>
        </div>
      )}
      <p className="muted small hint">As barras vão do primeiro ao último commit de cada projeto; os riscos internos mostram a intensidade de commits ao longo do tempo.</p>
    </div>
  );
}
