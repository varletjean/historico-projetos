// Fluxos BPMN dos projetos Fluig: imagem exportada pelo Fluig Studio e descrição das etapas.
export const FLOW_XML = /(?:^|\/)workflow\/\.resources\/([^/]+)\.ecm30\.xml$/;
const FLOW_IMAGE = /(?:^|\/)workflow\/\.resources\/([^/]+)\.png$/;
const DIAGRAM = /(?:^|\/)workflow\/diagrams\/([^/]+)\.process$/;

const ENTITIES = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescape = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name] || m));
const field = (block, tag) => unescape(block.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] || '').replace(/\s+/g, ' ').trim();
const blocks = (xml, tag) => [...xml.matchAll(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, 'g'))].map((m) => m[0]);

/** Resume o processo exportado (.ecm30.xml): nome, raias e, para cada etapa, para onde ela segue. */
export function parseFlow(xml) {
  const all = blocks(xml, 'SwimLane').map((b) => ({ name: field(b, 'stateName'), pool: field(b, 'type') === '1', y: Number(field(b, 'positionY')), h: Number(field(b, 'height')) }));
  // a piscina (tipo 1) envolve todas as raias: só vale quando não há raias dentro dela
  const lanes = (all.some((l) => !l.pool) ? all.filter((l) => !l.pool) : all).sort((a, b) => a.y - b.y);
  const next = new Map(); // etapa → destino → rótulo da ligação
  const connect = (from, to, label) => {
    if (!next.has(from)) next.set(from, new Map());
    const targets = next.get(from);
    if (to && to !== '0' && !targets.get(to)) targets.set(to, label);
  };
  for (const b of blocks(xml, 'ProcessLink')) connect(field(b, 'initialStateSequence'), field(b, 'finalStateSequence'), field(b, 'actionLabel') || field(b, 'name'));
  const gateways = new Set();
  for (const b of blocks(xml, 'ConditionProcessState')) {
    gateways.add(field(b, 'sequence'));
    connect(field(b, 'sequence'), field(b, 'destinationSequenceId'), '');
  }
  const states = blocks(xml, 'ProcessState').map((b) => {
    const y = Number(field(b, 'positionY'));
    return { id: field(b, 'sequence'), name: field(b, 'stateName') || field(b, 'stateDescription'), start: field(b, 'initialState') === 'true', lane: lanes.find((l) => y >= l.y && y < l.y + l.h)?.name };
  });
  const byId = new Map(states.map((s) => [s.id, s]));
  // segue as ligações a partir do início, para a lista sair na ordem em que o processo acontece
  const ordered = new Set(states.filter((s) => s.start).map((s) => s.id));
  for (const id of ordered) for (const to of next.get(id)?.keys() || []) if (byId.has(to)) ordered.add(to);
  for (const s of states) ordered.add(s.id);
  const steps = [...ordered].map((id) => {
    const s = byId.get(id);
    const targets = [...(next.get(s.id) || [])].map(([to, label]) => `${to} ${byId.get(to)?.name || ''}${label ? ` [${label}]` : ''}`.trim());
    const kind = s.start ? 'início' : gateways.has(s.id) ? 'decisão' : targets.length ? '' : 'fim';
    const info = [kind, s.lane && `raia ${s.lane}`].filter(Boolean).join(', ');
    return `${s.id}. ${s.name}${info ? ` (${info})` : ''}${targets.length ? ` -> ${targets.join(' | ')}` : ''}`;
  });
  return { title: field(xml, 'processDescription'), lanes: lanes.map((l) => l.name).filter(Boolean), steps };
}

/** Une as imagens do repositório às descrições. Sobras de processos renomeados (sem .process) ficam de fora. */
export function listFlows(files, parsed = {}) {
  const diagrams = new Set(files.map((f) => f.match(DIAGRAM)?.[1]).filter(Boolean));
  const seen = new Set();
  return files.flatMap((path) => {
    const id = path.match(FLOW_IMAGE)?.[1];
    if (!id || seen.has(id) || (diagrams.size && !diagrams.has(id))) return [];
    seen.add(id);
    const p = parsed[id];
    const readable = id.replace(/^(proc|sub|wf)_/i, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
    // no Studio, a descrição costuma ficar igual ao código do processo
    const title = p?.title && p.title !== id ? p.title : readable[0].toUpperCase() + readable.slice(1);
    return [{ id, title, image: path, lanes: p?.lanes || [], steps: p?.steps || [] }];
  });
}
