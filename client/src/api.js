async function get(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

export const fetchProjects = (refresh = false) => get(`/api/projects${refresh ? '?refresh=1' : ''}`);
export const fetchReadme = (repo) => get(`/api/projects/${repo}/readme`);
export const askAgent = (repo, question, history) =>
  get(`/api/projects/${repo}/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, history: history.slice(-6) }),
  });
export const fetchCommit = (repo, sha) => get(`/api/projects/${repo}/commits/${sha}`);
export const fetchUsage = (days) => get(`/api/usage?days=${days}`);
export const sendUsage = (batch) =>
  get('/api/usage/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
    keepalive: true, // termina o envio mesmo com a página fechando
  });
