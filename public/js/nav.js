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
