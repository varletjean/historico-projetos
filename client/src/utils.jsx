export const DAY = 86400000;

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : '—');
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const fmtMonth = (d) => new Date(d).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

export function duration(start, end) {
  const days = Math.max(0, Math.round((new Date(end) - new Date(start)) / DAY));
  if (days < 1) return 'menos de 1 dia';
  if (days < 45) return `${days} dia${days > 1 ? 's' : ''}`;
  const months = Math.round(days / 30.44);
  if (months < 12) return `${months} meses`;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return `${y} ano${y > 1 ? 's' : ''}${m ? ` e ${m} ${m > 1 ? 'meses' : 'mês'}` : ''}`;
}

export const STAGE_META = {
  inicio: { label: 'Início', icon: '🌱', color: '#34d399' },
  desenvolvimento: { label: 'Desenvolvimento', icon: '🛠️', color: '#60a5fa' },
  testes: { label: 'Testes', icon: '🧪', color: '#facc15' },
  validacao: { label: 'Validação', icon: '✅', color: '#a78bfa' },
  producao: { label: 'Deploy em produção', icon: '🚀', color: '#f472b6' },
};
export const STAGE_ORDER = Object.keys(STAGE_META);

const LANG_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219', 'C#': '#178600',
  PHP: '#4F5D95', Ruby: '#701516', Go: '#00ADD8', Rust: '#dea584', HTML: '#e34c26', CSS: '#563d7c',
  SCSS: '#c6538c', Vue: '#41b883', Kotlin: '#A97BFF', Swift: '#F05138', Dart: '#00B4AB', Shell: '#89e051',
  'C++': '#f34b7d', C: '#555555', Svelte: '#ff3e00', 'Jupyter Notebook': '#DA5B0B', Dockerfile: '#384d54',
  Astro: '#ff5a03', Elixir: '#6e4a7e', Lua: '#000080', R: '#198CE7',
};
export const langColor = (l) => LANG_COLORS[l] || '#8b949e';

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Mês com mais commits de um projeto. */
export function busiestMonth(commits) {
  const counts = {};
  for (const c of commits) {
    const k = c.date.slice(0, 7);
    counts[k] = (counts[k] || 0) + 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? { month: fmtMonth(best[0] + '-15'), count: best[1] } : null;
}

/** Converte **negrito** simples em elementos (para textos gerados pelo servidor). */
export function richText(text) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part
  );
}
