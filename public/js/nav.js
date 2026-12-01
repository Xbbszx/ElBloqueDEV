// Navegación principal: menú en la cabecera (escritorio) y barra inferior (móvil).
(() => {
  'use strict';
  const page = document.body.dataset.page;
  const here = page === 'inicio' && new URLSearchParams(location.search).get('vista') === 'guardados' ? 'guardados' : page;
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    inicio: svg('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
    tendencias: svg('<path d="M12 22c4.4 0 7-2.9 7-6.6 0-3-1.7-5.2-3.4-7.1-.4 1.6-1.2 2.6-2.3 3.2.2-3.1-1-6.5-4-9.5.1 3.3-1.4 5.1-2.7 6.9C5.4 10.6 5 12.6 5 15.4 5 19.1 7.6 22 12 22z"/>'),
    guardados: svg('<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>'),
    perfil: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
    publicar: svg('<path d="M12 5v14M5 12h14"/>'),
  };
  const ITEMS = [
    ['inicio', 'Inicio', 'index.html'],
    ['tendencias', 'Tendencias', 'tendencias.html'],
    ['guardados', 'Guardados', 'index.html?vista=guardados'],
    ['perfil', 'Perfil', 'perfil.html'],
  ];
  const link = ([id, label, href]) => `<a href="${href}" data-nav="${id}"${here === id ? ' aria-current="page"' : ''}>${ICONS[id]}<span>${label}</span></a>`;

  const top = document.createElement('nav');
  top.className = 'mainnav';
  top.setAttribute('aria-label', 'Principal');
  top.innerHTML = ITEMS.map(link).join('');
  document.querySelector('.brand')?.after(top);

  // En la portada abre el formulario; desde otras páginas lleva a la portada a publicar.
  const publish = page === 'inicio'
    ? `<button type="button" class="nav-publish" data-open-composer aria-label="Publicar">${ICONS.publicar}</button>`
    : `<a class="nav-publish" href="index.html?publicar=1" aria-label="Publicar">${ICONS.publicar}</a>`;
  const bottom = document.createElement('nav');
  bottom.className = 'bottomnav';
  bottom.setAttribute('aria-label', 'Principal');
  bottom.innerHTML = [link(ITEMS[0]), link(ITEMS[1]), publish, link(ITEMS[2]), link(ITEMS[3])].join('');
  document.body.append(bottom);

  // Anuncio fijo del equipo. Cada persona puede cerrarlo; uno nuevo vuelve a salir.
  const TONES = ['info', 'warn', 'party'];
  const ANNOUNCE_ICONS = {
    info: svg('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
    warn: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>'),
    party: svg('<path d="M5.8 11.3 2 22l10.7-3.8M4 3h.01M22 8h.01M15 2h.01M22 20h.01M22 2l-2.2.7a2.9 2.9 0 0 0-1.9 3.2c.1.9-.6 1.6-1.4 1.6h-.4c-.9 0-1.6.7-1.7 1.5L14 10M22 13l-.8-.3c-.8-.3-1.7.1-2 .9-.3.9-1.2 1.4-2.1 1.2L16 14.6M11 2l.3.8c.3.8-.1 1.7-.9 2-.9.3-1.4 1.2-1.2 2.1l.2.9"/><path d="M11 13c1.9 1.9 2.8 4.2 2 5s-3.1-.1-5-2-2.8-4.2-2-5 3.1.1 5 2z"/>'),
  };
  if (window.API?.configured && API.announcement && page !== 'admin') {
    API.announcement().then((a) => {
      if (!a || FP.storeGet('announce.closed', null) === a.id) return;
      const tone = TONES.includes(a.tone) ? a.tone : 'info';
      const bar = document.createElement('div');
      bar.className = `announce announce-${tone}`;
      bar.setAttribute('role', 'status');
      bar.innerHTML = `<div class="wrap announce-in">${ANNOUNCE_ICONS[tone]}<p>${FP.esc(a.body)}</p>
        <button type="button" class="icon-btn" aria-label="Cerrar el aviso">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>`;
      bar.querySelector('button').addEventListener('click', () => { FP.storeSet('announce.closed', a.id); bar.remove(); });
      (document.querySelector('.topbar') || document.body.firstElementChild).after(bar);
    }).catch(() => { /* sin anuncio */ });
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => { /* la web funciona igual sin él */ });
  }

  // Chrome y Android ofrecen instalar; Safari lo hace desde «Compartir > Añadir a pantalla de inicio».
  let installEvent = null;
  const installBtn = document.getElementById('installBtn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    if (installBtn) installBtn.hidden = false;
  });
  installBtn?.addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    await installEvent.userChoice.catch(() => null);
    installEvent = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { if (installBtn) installBtn.hidden = true; });
})();
