// Navegador, sistema operacional e tipo de aparelho a partir do User-Agent.

// a ordem importa: quase todos os navegadores também se dizem Chrome ou Safari
const BROWSERS = [
  ['Instagram', /Instagram ([\d.]+)/],
  ['Facebook', /FB(?:AV|SV)\/([\d.]+)|FBA[NV]/],
  ['LinkedIn', /LinkedInApp(?:\/([\d.]+))?/],
  ['Edge', /(?:Edg|EdgA|EdgiOS|Edge)\/([\d.]+)/],
  ['Opera', /(?:OPR|OPT|OPiOS)\/([\d.]+)/],
  ['Samsung Internet', /SamsungBrowser\/([\d.]+)/],
  ['Vivaldi', /Vivaldi\/([\d.]+)/],
  ['Firefox', /(?:Firefox|FxiOS)\/([\d.]+)/],
  ['Chrome', /(?:Chrome|CriOS|Chromium)\/([\d.]+)/],
  ['Safari', /Version\/([\d.]+).*Safari\//],
];

const SYSTEMS = [
  ['iPadOS', /iPad.*? OS ([\d_]+)/],
  ['iOS', /(?:iPhone|iPod).*? OS ([\d_]+)/],
  ['Android', /Android(?: ([\d.]+))?/],
  ['Windows', /Windows NT ([\d.]+)/],
  ['ChromeOS', /CrOS/],
  ['macOS', /Macintosh/], // a versão no User-Agent é congelada em 10.15
  ['Linux', /Linux|X11/],
];
// o Windows 11 também se apresenta como NT 10.0
const WINDOWS = { '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7' };

function match(list, ua) {
  for (const [name, re] of list) {
    const m = ua.match(re);
    if (m) return { name, version: m[1] || null };
  }
  return { name: null, version: null };
}

/** `device` é o que a página percebeu; ela distingue casos que o User-Agent esconde (o iPad se apresenta como Mac). */
export function parseUserAgent(ua = '', { device = 'computador', brave = false } = {}) {
  ua = ua.slice(0, 1000);
  const browser = match(BROWSERS, ua);
  const system = match(SYSTEMS, ua);
  if (system.name === 'macOS' && device !== 'computador') system.name = device === 'celular' ? 'iOS' : 'iPadOS';
  if (system.name === 'Windows') system.version = WINDOWS[system.version] || null;
  else if (system.version) system.version = system.version.replaceAll('_', '.').split('.').slice(0, 2).join('.');
  if (system.name === 'iOS') device = 'celular';
  else if (system.name === 'iPadOS') device = 'tablet';
  else if (system.name === 'Android') device = /Mobile/.test(ua) ? 'celular' : 'tablet';
  return {
    device,
    browser: brave && browser.name === 'Chrome' ? 'Brave' : browser.name,
    browser_version: browser.version?.split('.')[0].slice(0, 10) || null,
    os: system.name,
    os_version: system.version?.slice(0, 10) || null,
  };
}
