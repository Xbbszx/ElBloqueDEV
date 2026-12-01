// Amplía el backend falso con los avisos de fallos y las visitas.
(() => {
  const ss = (k, d) => JSON.parse(sessionStorage.getItem(`mock.${k}`) || JSON.stringify(d));
  const sset = (k, v) => sessionStorage.setItem(`mock.${k}`, JSON.stringify(v));
  const log = (name, ...args) => { (window.__calls ||= []).push([name, ...args]); };
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  API.logClientError = async (e) => { sset('errors', [...ss('errors', []), e]); };
  API.trackView = async (path, ref, entry, mobile) => { sset('views', [...ss('views', []), { path, ref, entry, mobile }]); };
  API.adminTraffic = async (days) => {
    log('adminTraffic', days);
    const list = Array.from({ length: days }, (_, i) => ({ day: day(days - 1 - i), views: i % 5 ? 10 + i : 0, entries: i % 5 ? 4 : 0 }));
    const views = list.reduce((s, d) => s + d.views, 0);
    return {
      days: list, views, entries: list.reduce((s, d) => s + d.entries, 0), mobile: Math.round(views * 0.6),
      pages: [{ path: '/', views: 300 }, { path: '/hilo', views: 150 }, { path: '/raro<b>', views: 3 }],
      referrers: [{ host: 'google.com', views: 40 }, { host: 'otras', views: 2 }, { host: '<img src=x>.com', views: 1 }],
      errors_open: 2,
    };
  };
  const errors = [
    { id: 1, message: "TypeError: Cannot read properties of null (reading '<b>x</b>')", source: '/js/app.js:120:7', stack: 'TypeError: …\n    at render (/js/app.js:120:7)', page: 'index.html', browser: 'Chrome 131 · Android', count: 14, first_seen: new Date(Date.now() - 864e5 * 3).toISOString(), last_seen: new Date().toISOString(), resolved_at: null },
    { id: 2, message: 'Promesa sin capturar · Error: NOT_FOUND', source: null, stack: null, page: 'perfil.html', browser: 'Safari 18 · iOS', count: 1, first_seen: new Date().toISOString(), last_seen: new Date().toISOString(), resolved_at: null },
    { id: 3, message: 'ReferenceError: foo is not defined', source: '/js/nav.js:3:1', stack: null, page: 'tendencias.html', browser: 'Firefox 133 · Windows', count: 2, first_seen: new Date().toISOString(), last_seen: new Date().toISOString(), resolved_at: new Date().toISOString() },
  ];
  API.clientErrors = async (status, limit, offset) => {
    log('clientErrors', status);
    return JSON.parse(JSON.stringify(errors.filter((e) => (status === 'open') === !e.resolved_at))).slice(offset, offset + limit);
  };
  API.resolveClientError = async (id) => {
    log('resolveClientError', id);
    const hit = errors.filter((e) => !e.resolved_at && (id == null || e.id === id));
    hit.forEach((e) => { e.resolved_at = new Date().toISOString(); });
    return hit.length;
  };
})();
