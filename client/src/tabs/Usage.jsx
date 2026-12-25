import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchUsage } from '../api.js';
import { flush } from '../usage.js';
import { fmtDateTime, plural } from '../utils.jsx';

const PERIODS = [7, 30, 90];
const TAB_LABEL = { timeline: 'Timeline', kanban: 'Kanban', cidade: 'Cidade', arcade: 'Arcade' };
const DEPTH_LABEL = {
  visit: 'Visitaram o site',
  project: 'Abriram um projeto',
  commit: 'Leram um commit',
  agent: 'Perguntaram à capivara',
  link: 'Clicaram em um link externo',
};
const ACTION_LABEL = {
  project_open: 'Abrir projeto',
  dossier_open: 'Abrir dossiê',
  project_tab: 'Trocar de seção no projeto',
  commit_open: 'Ler commit',
  print_open: 'Ampliar print',
  commit_search: 'Buscar nos commits',
  commit_filter: 'Filtrar commits por tipo',
  agent_open: 'Falar com a capivara',
  agent_question: 'Perguntar à capivara',
  agent_flow: 'Ver fluxo BPMN',
  link_open: 'Abrir link externo',
  building_focus: 'Escolher prédio na lista',
  timeline_sort: 'Ordenar a timeline',
  timeline_zoom: 'Dar zoom na timeline',
  arcade_character: 'Trocar de personagem',
  refresh: 'Atualizar os dados',
};
const ERROR_LABEL = {
  projetos: 'Falha ao carregar os projetos',
  commit: 'Falha ao abrir um commit',
  readme: 'Falha ao carregar o README',
  agente: 'A capivara não respondeu',
  cidade: 'A cidade não iniciou',
  arcade: 'O arcade não iniciou',
};
const DETAIL_LABEL = {
  overview: 'Visão geral', commits: 'O que foi feito', prints: 'Prints', readme: 'README',
  taxi: 'Táxi', kong: 'Gorila gigante', horse: 'Cavalo', pogo: 'Pula-pula',
};
const SORT_LABEL = { start: 'início', end: 'mais recentes', duration: 'duração', commits: 'número de commits' };
const DEVICE = { computador: 'Computador', celular: 'Celular', tablet: 'Tablet' };

const num = (n) => n.toLocaleString('pt-BR');
const percent = (n, total) => `${total ? Math.round((n / total) * 100) : 0}%`;
const fmtDay = (day) => day.split('-').reverse().slice(0, 2).join('/');
function fmtTime(s) {
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** Descreve um evento do registro em uma frase curta. */
function describe(e, nameOf) {
  const project = e.project && nameOf(e.project);
  const detail = DETAIL_LABEL[e.detail] || e.detail;
  switch (e.event) {
    case 'session_start': return e.detail === 'direto' ? 'Entrou no site' : `Entrou no site, vindo de ${e.detail}`;
    case 'tab_view': return `Foi para a aba ${TAB_LABEL[e.tab]}`;
    case 'project_open': return `Abriu o projeto ${project}`;
    case 'project_tab': return `Viu a seção ${detail} de ${project}`;
    case 'dossier_open': return `Abriu o dossiê de ${project}`;
    case 'commit_open': return `Leu o commit ${e.detail.slice(0, 7)} de ${project}`;
    case 'print_open': return `Ampliou um print de ${project}`;
    case 'commit_search': return `Buscou nos commits de ${project}: ${plural(e.value ?? 0, 'resultado', 'resultados')}`;
    case 'commit_filter': return e.detail === 'all' ? `Mostrou todos os commits de ${project}` : `Filtrou os commits de ${project} por tipo (${e.detail})`;
    case 'agent_open': return `Falou com a capivara de ${project}`;
    case 'agent_question': return `Fez uma pergunta ${e.detail === 'livre' ? 'própria' : 'sugerida'} sobre ${project}`;
    case 'agent_flow': return `Viu o fluxo BPMN de ${project}`;
    case 'link_open': return `Abriu ${{ github: 'o GitHub', site: 'o site', commit: 'um commit no GitHub' }[e.detail]} de ${project}`;
    case 'building_focus': return `Escolheu o prédio ${project} na lista`;
    case 'timeline_sort': return `Ordenou a timeline por ${SORT_LABEL[e.detail]}`;
    case 'timeline_zoom': return 'Ajustou o zoom da timeline';
    case 'arcade_character': return `Escolheu o personagem ${detail}`;
    case 'refresh': return 'Atualizou os dados do GitHub';
    case 'repeated_click': return `Clicou várias vezes em algo que não responde (${e.detail === 'janela' ? 'em uma janela' : 'na página'})`;
    case 'error': return ERROR_LABEL[e.detail] || 'Encontrou um erro';
    default: return e.event;
  }
}

function Card({ title, note, wide, children }) {
  return (
    <section className={`usage-card ${wide ? 'wide' : ''}`}>
      <h2>{title}</h2>
      {note && <p className="muted small">{note}</p>}
      {children}
    </section>
  );
}

/** Barras horizontais; o texto à direita é o valor, então nada depende do mouse. */
function Bars({ items, max = Math.max(1, ...items.map((i) => i.value)), empty = 'Nada registrado neste período.' }) {
  if (!items.length) return <p className="muted usage-none">{empty}</p>;
  return (
    <ul className="usage-bars">
      {items.map((i) => (
        <li key={i.key} title={i.title}>
          <span className="usage-bar-label">{i.label}</span>
          <span className="usage-bar-value">{i.text ?? num(i.value)}</span>
          <span className="usage-bar-track"><i style={{ width: `${(i.value / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

function axis(max) {
  const raw = Math.max(1, max / 3);
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * base).find((s) => s >= raw);
  const top = Math.max(1, Math.ceil(max / step)) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/** Colunas verticais com dica ao passar o mouse e a mesma informação em tabela. */
function Columns({ items, labelEvery, heading }) {
  const [hover, setHover] = useState(null);
  const ticks = axis(Math.max(...items.map((i) => i.value)));
  const top = ticks.at(-1);
  const active = hover !== null && items[hover];
  return (
    <>
      <div className="usage-plot" onPointerLeave={() => setHover(null)}>
        {ticks.map((t) => <div key={t} className="usage-tick" style={{ bottom: `${(t / top) * 100}%` }}><span>{num(t)}</span></div>)}
        <div className="usage-columns" aria-hidden>
          {items.map((i, n) => (
            <div key={i.key} className={hover === n ? 'on' : ''} onPointerEnter={() => setHover(n)} onPointerDown={() => setHover(n)}>
              <i style={{ height: `${(i.value / top) * 100}%` }} />
              {n % labelEvery === 0 && <span>{i.label}</span>}
            </div>
          ))}
        </div>
        {active && (
          <div className="usage-tip" style={{ left: `${Math.min(88, Math.max(12, ((hover + 0.5) / items.length) * 100))}%` }}>
            <strong>{plural(active.value, 'sessão', 'sessões')}</strong> {active.tip}
          </div>
        )}
      </div>
      <details className="usage-table">
        <summary>Ver em tabela</summary>
        <div>
          <table>
            <thead><tr><th>{heading}</th><th>Sessões</th></tr></thead>
            <tbody>{items.map((i) => <tr key={i.key}><td>{i.tip}</td><td>{num(i.value)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function Friction({ friction }) {
  const items = [
    ...friction.errors.map((e) => ({ key: `e-${e.key}`, icon: '⛔', label: ERROR_LABEL[e.key] || e.key, count: e.count })),
    ...friction.repeatedClicks.map((c) => ({ key: `c-${c.key}`, icon: '🖱️', label: `Cliques repetidos sem resposta na aba ${TAB_LABEL[c.key]}`, count: c.count })),
    ...(friction.emptySearches ? [{ key: 'busca', icon: '🔎', label: 'Buscas de commits sem resultado', count: friction.emptySearches }] : []),
  ].sort((a, b) => b.count - a.count);
  if (!items.length) return <p className="muted usage-none">Nenhum erro ou dificuldade neste período.</p>;
  return (
    <ul className="usage-friction">
      {items.map((i) => <li key={i.key}><span aria-hidden>{i.icon}</span> {i.label} <strong>{num(i.count)}</strong></li>)}
    </ul>
  );
}

function Sessions({ list, nameOf }) {
  return (
    <div className="usage-sessions">
      {list.map((s) => {
        const steps = s.steps.filter((e) => e.event !== 'session_start').length + s.hidden;
        return (
          <details key={s.id}>
            <summary>
              <strong>Visitante {s.visitor}</strong>
              <span className="muted">{fmtDateTime(s.start)}</span>
              <span className="muted">{DEVICE[s.device]}</span>
              <span className="muted">{fmtTime(s.seconds)} de uso</span>
              <span className="muted">{plural(steps, 'evento', 'eventos')}</span>
            </summary>
            <ol>
              {s.steps.map((e, i) => (
                <li key={i} className={e.event === 'error' || e.event === 'repeated_click' ? 'bad' : ''}>
                  <time dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleTimeString('pt-BR')}</time>
                  <span>{describe(e, nameOf)}</span>
                </li>
              ))}
              {s.hidden > 0 && <li><span className="muted">e mais {plural(s.hidden, 'evento', 'eventos')}</span></li>}
            </ol>
          </details>
        );
      })}
    </div>
  );
}

export default function Usage({ projects }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);

  const load = useCallback(async (period) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      await flush(); // inclui o que esta própria visita acabou de fazer
      const report = await fetchUsage(period);
      if (id === request.current) setData(report);
    } catch (e) {
      if (id === request.current) setError(e.message);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(days);
  }, [load, days]);

  const nameOf = (repo) => projects.find((p) => p.repo === repo)?.name || repo;

  return (
    <div className="usage">
      <div className="toolbar">
        <div className="toolbar-group">
          <span className="muted">Período:</span>
          {PERIODS.map((d) => (
            <button key={d} className={`chip ${days === d ? 'active' : ''}`} aria-pressed={days === d} onClick={() => setDays(d)}>{d} dias</button>
          ))}
        </div>
        <button className="btn small" onClick={() => load(days)} disabled={loading}>{loading ? 'Carregando…' : 'Atualizar painel'}</button>
      </div>

      {error && <div className="banner error usage-error" role="alert">Não foi possível carregar o painel: {error}</div>}
      {loading && !data && <div className="loading"><div className="spinner" /> Somando os eventos…</div>}
      {data && (data.totals.sessions === 0 ? (
        <div className="empty">Nenhum uso registrado neste período. Navegue pelas outras abas e volte aqui.</div>
      ) : (
        <Report data={data} nameOf={nameOf} loading={loading} />
      ))}
    </div>
  );
}

function Report({ data, nameOf, loading }) {
  const { totals } = data;
  return (
    <div className={`usage-report ${loading ? 'stale' : ''}`} aria-busy={loading}>
      <div className="stat-grid">
        <div className="stat"><span>Visitantes</span><strong>{num(totals.visitors)}</strong></div>
        <div className="stat"><span>Sessões</span><strong>{num(totals.sessions)}</strong></div>
        <div className="stat"><span>Tempo médio por sessão</span><strong>{fmtTime(totals.seconds)}</strong></div>
        <div className="stat"><span>Saíram sem interagir</span><strong>{percent(totals.idle, totals.sessions)}</strong></div>
      </div>
      {data.truncated && <div className="banner warn usage-error">Há eventos demais neste período: os números consideram só os mais recentes.</div>}

      <div className="usage-grid">
        <Card title="Sessões por dia" wide>
          <Columns heading="Dia" labelEvery={{ 7: 1, 30: 5, 90: 15 }[data.days]} items={data.byDay.map((d) => ({ key: d.day, label: fmtDay(d.day), tip: `em ${fmtDay(d.day)}`, value: d.count }))} />
        </Card>
        <Card title="Até onde os visitantes chegam" note="Parte das sessões que fez cada coisa ao menos uma vez.">
          <Bars max={totals.sessions} items={data.depth.map((d) => ({ key: d.key, label: DEPTH_LABEL[d.key], value: d.count, text: percent(d.count, totals.sessions), title: plural(d.count, 'sessão', 'sessões') }))} />
        </Card>
        <Card title="Tempo de uso por aba" note="Conta só enquanto a pessoa está mexendo na página.">
          <Bars
            items={[...data.tabs].sort((a, b) => b.seconds - a.seconds).map((t) => ({
              key: t.tab, label: TAB_LABEL[t.tab], value: t.seconds, text: fmtTime(t.seconds),
              title: `${plural(t.sessions, 'sessão', 'sessões')}, ${plural(t.actions, 'ação', 'ações')}`,
            }))}
          />
        </Card>
        <Card title="Projetos mais procurados" wide>
          {data.projects.length ? (
            <div className="usage-scroll">
              <table>
                <thead><tr><th>Projeto</th><th>Sessões</th><th>Aberturas</th><th>Commits lidos</th><th>Perguntas</th><th>Links externos</th></tr></thead>
                <tbody>
                  {data.projects.map((p) => (
                    <tr key={p.repo}><td>{nameOf(p.repo)}</td><td>{num(p.sessions)}</td><td>{num(p.opens)}</td><td>{num(p.commits)}</td><td>{num(p.questions)}</td><td>{num(p.links)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted usage-none">Nenhum projeto aberto neste período.</p>}
        </Card>
        <Card title="Ações mais usadas">
          <Bars items={data.actions.map((a) => ({ key: a.key, label: ACTION_LABEL[a.key] || a.key, value: a.count }))} />
        </Card>
        <Card title="Dificuldades" note="Erros e momentos em que o site não respondeu como a pessoa esperava.">
          <Friction friction={data.friction} />
        </Card>
        <Card title="Horário das visitas" note="Hora de início das sessões, no horário de Brasília." wide>
          <Columns heading="Hora" labelEvery={3} items={data.byHour.map((count, h) => ({ key: h, label: `${h}h`, tip: `às ${h}h`, value: count }))} />
        </Card>
        <Card title="De onde vieram">
          <Bars items={data.origins.map((o) => ({ key: o.key, label: o.key === 'direto' ? 'Acesso direto' : o.key, value: o.count }))} />
        </Card>
        <Card title="Dispositivos">
          <Bars items={data.devices.map((d) => ({ key: d.key, label: DEVICE[d.key], value: d.count }))} />
        </Card>
        <Card title="Últimas sessões" note="Abra uma sessão para ver o passo a passo." wide>
          <Sessions list={data.recent} nameOf={nameOf} />
        </Card>
      </div>
      <p className="muted small hint">O registro é anônimo: um código aleatório por navegador, sem IP e sem o texto das buscas e perguntas. Os eventos são apagados depois de 180 dias. Consultar esta aba não conta como uso.</p>
    </div>
  );
}
