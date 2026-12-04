// Avisa al equipo de los fallos que tiene el navegador y cuenta las páginas vistas.
// Sin cookies ni almacenamiento: no se envía quién eres, ni tu IP, ni nada que te identifique.
(() => {
  'use strict';
  // Para fallos del servidor que la web no sabe traducir: el usuario ve un mensaje genérico
  // y el detalle llega al equipo en la pestaña «Fallos» del panel.
  window.FPMonitor = { server() {} };
  if (!window.API || !API.configured) return;

  /* ---------- Fallos ---------- */
  const IGNORE = /ResizeObserver loop|^Script error\.?$|Failed to fetch|NetworkError|Load failed|network ?error|AbortError|aborted|cancel(l)?ed|Importing a module script failed|AUTH_REQUIRED/i;
  const MAX_PER_PAGE = 5;
  const sent = new Set();

  // Quita la dirección de la web, los parámetros (pueden llevar ids o códigos) y cualquier correo.
  const clean = (s, max) => String(s || '')
    .split(location.origin).join('')
    .replace(/\?[^\s:)'"]+/g, '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[correo]')
    .slice(0, max);

  function browser() {
    const ua = navigator.userAgent;
    const name = [['Edg/', 'Edge'], ['OPR/', 'Opera'], ['SamsungBrowser/', 'Samsung'], ['Firefox/', 'Firefox'], ['CriOS/', 'Chrome'], ['FxiOS/', 'Firefox'], ['Chrome/', 'Chrome'], ['Version/', 'Safari']]
      .find(([k]) => ua.includes(k));
    const version = name ? (ua.split(name[0])[1] || '').split(/[.\s]/)[0] : '';
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Otro';
    return `${name ? `${name[1]} ${version}` : 'Otro'} · ${os}`;
  }

  function page() {
    const file = location.pathname.split('/').pop() || 'index.html';
    return file === 'index.html' && new URLSearchParams(location.search).has('hilo') ? 'index.html?hilo' : file;
  }

  function report(message, source, stack) {
    const msg = clean(message, 300).trim();
    if (!msg || IGNORE.test(msg) || sent.size >= MAX_PER_PAGE || sent.has(msg)) return;
    // Lo que viene de extensiones del navegador o de otras webs no es cosa nuestra.
    if (/extension:\/\/|^(?!\/)\w+:\/\//.test(clean(source, 300)) || /extension:\/\//.test(String(stack || ''))) return;
    sent.add(msg);
    API.logClientError({ message: msg, source: clean(source, 200), stack: clean(stack, 1200), page: page(), browser: browser() }).catch(() => {});
  }

  window.FPMonitor.server = (message, stack) => report(`Servidor · ${message || 'sin mensaje'}`, '', stack);

  window.addEventListener('error', (e) => {
    if (!e.message && !e.error) return; // una imagen o un script que no ha cargado
    const where = e.filename ? `${e.filename}:${e.lineno || 0}:${e.colno || 0}` : '';
    if (e.filename && !e.filename.startsWith(location.origin)) return;
    report(e.error?.message ? `${e.error.name || 'Error'}: ${e.error.message}` : e.message, where, e.error?.stack);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (!navigator.onLine) return;
    const msg = r instanceof Error ? `${r.name}: ${r.message}` : typeof r === 'string' ? r : '';
    report(msg ? `Promesa sin capturar · ${msg}` : '', '', r?.stack);
  });

  /* ---------- Visitas ---------- */
  const PATHS = { '': '/', 'index.html': '/', 'tendencias.html': '/tendencias', 'perfil.html': '/perfil' };
  let path = PATHS[location.pathname.split('/').pop()];
  if (path === '/' && new URLSearchParams(location.search).has('hilo')) path = '/hilo';
  const nav = performance.getEntriesByType?.('navigation')[0];
  const bot = navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(navigator.userAgent);
  const optOut = navigator.globalPrivacyControl || navigator.doNotTrack === '1';
  // Solo cuenta al abrir la página: recargar o volver atrás no suma.
  if (path && !bot && !optOut && (!nav || nav.type === 'navigate')) {
    let entry = true, ref = null;
    try {
      const r = document.referrer ? new URL(document.referrer) : null;
      if (r) {
        entry = r.host !== location.host;
        if (entry && /^https?:$/.test(r.protocol)) ref = r.hostname.replace(/^www\./, '');
      }
    } catch (e) { /* procedencia ilegible: se cuenta sin ella */ }
    const mobile = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
    setTimeout(() => API.trackView(path, ref, entry, mobile).catch(() => {}), 600);
  }
})();
