import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchProjects } from './api.js';
import { fmtDate, plural } from './utils.jsx';
import Timeline from './tabs/Timeline.jsx';
import Kanban from './tabs/Kanban.jsx';
import City from './tabs/City.jsx';
import Arcade from './tabs/Arcade.jsx';
import ProjectModal from './components/ProjectModal.jsx';
import CommitModal from './components/CommitModal.jsx';
import Dossier from './components/Dossier.jsx';
import AgentChat from './components/AgentChat.jsx';

const TABS = [
  { key: 'timeline', label: 'Timeline', icon: '🕒' },
  { key: 'kanban', label: 'Kanban', icon: '📋' },
  { key: 'cidade', label: 'Cidade', icon: '🌃' },
  { key: 'arcade', label: 'Arcade', icon: '🕹️' },
];

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(() => (TABS.some((t) => `#${t.key}` === location.hash) ? location.hash.slice(1) : 'timeline'));
  const [projectModal, setProjectModal] = useState(null); // { project, initialTab }
  const [commitModal, setCommitModal] = useState(null); // { project, index }
  const [dossier, setDossier] = useState(null); // { project, fromReception }

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchProjects(refresh));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    history.replaceState(null, '', `#${tab}`);
  }, [tab]);

  const projects = data?.projects || [];
  const stats = useMemo(() => {
    if (!projects.length) return null;
    const commits = projects.reduce((s, p) => s + p.commitCount, 0);
    const start = projects.reduce((m, p) => (p.start < m ? p.start : m), projects[0].start);
    const end = projects.reduce((m, p) => (p.end > m ? p.end : m), projects[0].end);
    return { commits, start, end };
  }, [projects]);

  const openProject = (project, initialTab = 'overview') => setProjectModal({ project, initialTab });
  const openDossier = (project, fromReception = false) => setDossier({ project, fromReception });
  const [chat, setChat] = useState(null); // projeto da conversa com o agente da recepção
  const closeChat = useCallback(() => setChat(null), []);
  const closeDossier = useCallback(() => setDossier(null), []);
  const openCommit = (project, index) => setCommitModal({ project, index });

  return (
    <div className={`app tab-${tab}`}>
      <header className="app-header">
        <div className="brand">
          <span className="brand-logo">🏙️</span>
          <div>
            <h1>Histórico de Projetos</h1>
            {stats && (
              <p className="muted">
                {plural(projects.length, 'projeto', 'projetos')} · {plural(stats.commits, 'commit', 'commits')} · {fmtDate(stats.start)} — {fmtDate(stats.end)}
              </p>
            )}
          </div>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>
              <span aria-hidden>{t.icon}</span> {t.label}
            </button>
          ))}
        </nav>
        <button className="btn ghost" onClick={() => load(true)} disabled={loading} title="Buscar dados novamente no GitHub">
          {loading ? 'Carregando…' : '↻ Atualizar'}
        </button>
      </header>

      {data?.mode === 'demo' && (
        <div className="banner info">
          <strong>Modo demonstração.</strong> Os projetos abaixo são fictícios. Para exibir os seus, liste os repositórios em <code>projects.json</code> e clique em Atualizar.
        </div>
      )}
      {data?.warnings?.length > 0 && (
        <div className="banner warn">
          {data.warnings.map((w, i) => (
            <div key={i}>⚠️ {w}</div>
          ))}
        </div>
      )}
      {error && (
        <div className="banner error">
          Não foi possível carregar os projetos: {error} <button className="btn small" onClick={() => load()}>Tentar novamente</button>
        </div>
      )}

      <main className="content">
        {loading && !data && <div className="loading"><div className="spinner" /> Lendo repositórios do GitHub…</div>}
        {data && !projects.length && !loading && <div className="empty">Nenhum projeto para exibir.</div>}
        {projects.length > 0 && (
          <>
            {tab === 'timeline' && <Timeline projects={projects} onSelect={(p) => openProject(p)} />}
            {tab === 'kanban' && <Kanban projects={projects} onSelect={(p) => openProject(p, 'commits')} />}
            {tab === 'cidade' && (
              <City projects={projects} types={data.types} onFloorClick={openCommit} onFacadeClick={(p) => openProject(p)} />
            )}
            {tab === 'arcade' && (
              <Arcade
                projects={projects}
                paused={!!commitModal || !!projectModal || !!dossier || !!chat}
                onCommit={openCommit}
                onEnter={openDossier}
                onReception={(p) => (data.agent ? setChat(p) : openDossier(p, true))}
              />
            )}
          </>
        )}
      </main>

      {projectModal && (
        <ProjectModal
          project={projectModal.project}
          initialTab={projectModal.initialTab}
          types={data.types}
          onClose={() => setProjectModal(null)}
        />
      )}
      {chat && (
        <AgentChat
          project={chat}
          onClose={closeChat}
          onDossier={() => {
            setChat(null);
            setDossier({ project: chat, inside: true });
          }}
        />
      )}
      {dossier && <Dossier {...dossier} onClose={closeDossier} />}
      {commitModal && (
        <CommitModal
          project={commitModal.project}
          index={commitModal.index}
          onIndexChange={(index) => setCommitModal((m) => ({ ...m, index }))}
          onClose={() => setCommitModal(null)}
        />
      )}
    </div>
  );
}
