import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Modal from './Modal.jsx';
import FlowImage from './FlowImage.jsx';
import { askAgent } from '../api.js';
import { track, usageIds } from '../usage.js';

// a conversa de cada projeto continua de onde parou enquanto a página estiver aberta
const conversations = new Map();

const SUGGESTIONS = ['O que este projeto faz?', 'Com quais sistemas ele se integra?', 'O que mudou nos commits mais recentes?', 'Quais tecnologias foram usadas?'];

/** A mesma capivara da recepção, em pixels. */
function Capybara() {
  const px = [
    [6, 13, 19, 9, '#80532f'], [6, 13, 17, 3, '#a8744a'], [17, 2, 3, 3, '#80532f'], [3, 4, 17, 12, '#a8744a'], [4, 4, 15, 1, '#c08a5c'],
    [0, 7, 5, 9, '#a8744a'], [0, 8, 2, 3, '#3b2416'], [1, 14, 6, 1, '#5b3a22'], [7, 8, 3, 1, '#2b1a10'], [7, 9, 2, 1, '#2b1a10'],
    [13, 3, 2, 5, '#0e7490'], [12, 8, 5, 5, '#22d3ee'], [13, 9, 3, 3, '#0c1a33'], [8, 12, 4, 1, '#67e8f9'], [6, 11, 2, 2, '#f472b6'],
    [6, 0, 5, 4, '#fb923c'], [7, 0, 2, 1, '#fdba74'],
  ];
  return (
    <svg className="agent-avatar" viewBox="0 0 25 22" shapeRendering="crispEdges" aria-hidden>
      {px.map(([x, y, w, h, c], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={c} />)}
    </svg>
  );
}

export default function AgentChat({ project, onDossier, onClose }) {
  const [messages, setMessages] = useState(() => conversations.get(project.id) || []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    inputRef.current?.focus();
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    // com chaves: em navegadores novos scrollIntoView devolve uma Promise, que o React trataria como limpeza
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy, error]);

  const flows = project.flows || [];
  const showFlow = () => {
    track('agent_flow', { project });
    const done = [
      ...messages,
      { role: 'user', content: flows.length > 1 ? 'Mostre os fluxos BPMN' : 'Mostre o fluxo BPMN' },
      { role: 'assistant', content: flows.length > 1 ? `Este projeto tem ${flows.length} processos no Fluig:` : 'Este é o fluxo do processo no Fluig:', flows: flows.map((f) => f.id) },
    ];
    conversations.set(project.id, done);
    setMessages(done);
  };

  const send = async (question, kind = 'sugestao') => {
    question = question.trim();
    if (!question || busy) return;
    track('agent_question', { project, detail: kind });
    const next = [...messages, { role: 'user', content: question }];
    setMessages(next);
    setText('');
    setError(null);
    setBusy(true);
    try {
      const { answer, flows: shown } = await askAgent(project.repo, question, messages.map(({ role, content }) => ({ role, content })), usageIds());
      const done = [...next, { role: 'assistant', content: answer, flows: shown }];
      conversations.set(project.id, done);
      if (alive.current) setMessages(done);
    } catch (e) {
      track('error', { detail: 'agente' });
      if (!alive.current) return;
      setMessages(messages); // a pergunta volta para o campo, pronta para tentar de novo
      setText(question);
      setError(e.message);
    } finally {
      if (alive.current) {
        setBusy(false);
        inputRef.current?.focus();
      }
    }
  };

  return (
    <Modal onClose={onClose} className="agent" labelledBy="agent-title">
      <header className="agent-header">
        <Capybara />
        <div>
          <h2 id="agent-title">Capivara da recepção</h2>
          <p>Pergunte o que quiser sobre {project.name}</p>
        </div>
      </header>
      <div className="agent-messages" role="log" aria-live="polite">
        <div className="agent-msg assistant">Oi! Conheço o README, os commits e as integrações deste projeto. O que você quer saber?</div>
        {messages.map((m, i) => (
          <div key={i} className={`agent-msg ${m.role} ${m.flows?.length ? 'with-flow' : ''}`}>
            {m.role === 'user' ? m.content : (
              <div className="markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]} disallowedElements={['img']}
                  components={{ a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}>
                  {m.content}
                </ReactMarkdown>
              </div>
            )}
            {flows.filter((f) => m.flows?.includes(f.id)).map((f) => <FlowImage key={f.id} repo={project.repo} flow={f} />)}
          </div>
        ))}
        {busy && <div className="agent-msg assistant thinking">Mastigando a pergunta…</div>}
        {!messages.length && !busy && (
          <div className="agent-suggestions">
            {flows.length > 0 && <button className="btn small primary" onClick={showFlow}>{flows.length > 1 ? 'Ver os fluxos BPMN' : 'Ver o fluxo BPMN'}</button>}
            {flows.length > 0 && <button className="btn small" onClick={() => send('Explique o fluxo do processo passo a passo')}>Explique o fluxo do processo</button>}
            {SUGGESTIONS.map((s) => <button key={s} className="btn small" onClick={() => send(s)}>{s}</button>)}
          </div>
        )}
        {error && <div className="banner error" role="alert">{error}</div>}
        <div ref={endRef} />
      </div>
      <form className="agent-form" onSubmit={(e) => { e.preventDefault(); send(text, 'livre'); }}>
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Escreva sua pergunta" aria-label="Sua pergunta" />
        <button className="btn primary" disabled={busy || !text.trim()}>Perguntar</button>
      </form>
      <footer className="agent-note">
        <span>Respostas geradas por IA; podem conter erros. As conversas ficam registradas.</span>
        <span className="agent-links">
          {flows.length > 0 && messages.length > 0 && <button className="btn small ghost" onClick={showFlow} disabled={busy}>Ver o fluxo BPMN</button>}
          <button className="btn small ghost" onClick={onDossier}>Ver o dossiê</button>
        </span>
      </footer>
    </Modal>
  );
}
