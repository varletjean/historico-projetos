import { useEffect, useState } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { fetchReadme } from '../api.js';
import { track } from '../usage.js';

const isAbsolute = (u) => /^([a-z]+:|\/\/|#|\/)/i.test(u);

export default function Readme({ project }) {
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    let alive = true;
    fetchReadme(project.repo)
      .then((d) => alive && setState({ data: d }))
      .catch((e) => {
        if (!alive) return;
        if (project.hasReadme) track('error', { detail: 'readme' }); // não ter README não é falha
        setState({ error: e.message });
      });
    return () => {
      alive = false;
    };
  }, [project.repo, project.hasReadme]);

  if (state.loading) return <div className="loading small"><div className="spinner" /> Carregando README…</div>;
  if (state.error) return <div className="empty small">{state.error}</div>;

  const { markdown, rawBase, blobBase } = state.data;
  const transform = (url, key, node) => {
    if (isAbsolute(url) || url.startsWith('data:')) return defaultUrlTransform(url);
    const clean = url.replace(/^\.\//, '');
    return node.tagName === 'img' ? rawBase + clean : blobBase + clean;
  };

  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={transform}
        components={{ a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
