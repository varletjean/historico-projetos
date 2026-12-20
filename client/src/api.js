async function get(url) {
  const res = await fetch(url);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

export const fetchProjects = (refresh = false) => get(`/api/projects${refresh ? '?refresh=1' : ''}`);
export const fetchReadme = (repo) => get(`/api/projects/${repo}/readme`);
export const fetchCommit = (repo, sha) => get(`/api/projects/${repo}/commits/${sha}`);
