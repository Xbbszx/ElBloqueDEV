// Campana de notificaciones, común a todas las páginas con cabecera.
(() => {
  'use strict';
  if (!API.configured) return;
  const { esc, ago, avatar, plain } = FP;
  const POLL_MS = 60000;
  const VERBS = {
    reply: 'ha respondido en tu hilo',
    quote: 'ha citado tu mensaje en',
    mention: 'te ha mencionado en',
    vote: 'ha votado a favor de tu hilo',
    follow: 'ha empezado a seguirte',
    thread: 'ha respondido en un hilo que sigues:',
  };

  let bell = null, panel = null, timer = null, unsubscribe = null;

  const targetUrl = (n) => n.kind === 'follow' ? `perfil.html?u=${encodeURIComponent(n.actor)}` : `index.html?hilo=${encodeURIComponent(n.thread_id)}${n.reply_id ? `#r-${encodeURIComponent(n.reply_id)}` : ''}`;

  function setBadge(count) {
    if (!bell) return;
    const badge = bell.querySelector('.bell-count');
    badge.hidden = !count;
    badge.textContent = count > 9 ? '9+' : String(count);
    bell.setAttribute('aria-label', count ? `Notificaciones: ${count} sin leer` : 'Notificaciones');
  }

  async function refreshCount() {
    if (document.hidden || !bell) return;
    try { setBadge(await API.unreadNotifications()); } catch (e) { /* se reintenta en el siguiente ciclo */ }
  }

  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    bell.setAttribute('aria-expanded', 'false');
  }

  async function openPanel() {
    panel.hidden = false;
    bell.setAttribute('aria-expanded', 'true');
    const list = panel.querySelector('.notif-list');
    list.innerHTML = '<p class="no-replies">Cargando…</p>';
    try {
      const rows = await API.listNotifications();
      list.innerHTML = rows.length ? rows.map((n) => `
        <a class="notif${n.is_read ? '' : ' unread'}" href="${targetUrl(n)}" data-notif="${esc(n.id)}">
          ${avatar(n.actor, n.actor_avatar)}
          <span class="notif-body">
            <span><b>${esc(n.actor_name || n.actor)}</b> ${VERBS[n.kind] || ''}${n.thread_title ? ` <b>${esc(plain(n.thread_title))}</b>` : ''}</span>
            ${n.kind === 'vote' || n.kind === 'follow' ? '' : `<small class="notif-excerpt">${esc(plain(n.excerpt))}</small>`}
            <small>${ago(n.created_at)}</small>
          </span>
        </a>`).join('') : '<p class="no-replies">Todo tranquilo. Cuando te respondan, aparecerá aquí.</p>';
      panel.querySelector('[data-read-all]').hidden = !rows.some((n) => !n.is_read);
    } catch (e) {
      list.innerHTML = '<p class="no-replies">No se han podido cargar.</p>';
    }
  }

  function mount() {
    if (bell) return;
    bell = document.createElement('button');
    bell.type = 'button';
    bell.className = 'icon-btn bell';
    bell.setAttribute('aria-expanded', 'false');
    bell.setAttribute('aria-label', 'Notificaciones');
    bell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/></svg><span class="bell-count" hidden></span>';
    document.querySelector('.top-actions').prepend(bell);

    panel = document.createElement('section');
    panel.className = 'notif-panel';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Notificaciones');
    panel.innerHTML = '<header><h2>Notificaciones</h2><button class="link-btn" type="button" data-read-all hidden>Marcar todas</button></header><div class="notif-list"></div>';
    document.body.append(panel);

    bell.addEventListener('click', () => { if (panel.hidden) openPanel(); else closePanel(); });

    panel.querySelector('[data-read-all]').addEventListener('click', async (e) => {
      try {
        await API.markNotificationsRead();
        e.target.hidden = true;
        panel.querySelectorAll('.notif.unread').forEach((n) => n.classList.remove('unread'));
        setBadge(0);
      } catch (x) { /* el contador seguirá igual */ }
    });

    panel.querySelector('.notif-list').addEventListener('click', async (e) => {
      const link = e.target.closest('[data-notif]');
      if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      const url = new URL(link.getAttribute('href'), location.href);
      try { await API.markNotificationsRead(link.dataset.notif); } catch (x) { /* navega igualmente */ }
      const samePage = url.pathname === location.pathname && url.search === location.search;
      location.href = url.href;
      if (samePage) location.reload();
    });

    refreshCount();
    timer = setInterval(refreshCount, POLL_MS);
    // En tiempo real: el contador sube en cuanto llega el aviso, sin esperar a la consulta periódica.
    if (API.subscribeNotifications) {
      unsubscribe = API.subscribeNotifications(() => {
        refreshCount();
        if (panel && !panel.hidden) openPanel();
      });
    }
  }

  function unmount() {
    if (!bell) return;
    clearInterval(timer);
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    bell.remove();
    panel.remove();
    bell = panel = null;
  }

  document.addEventListener('click', (e) => {
    if (panel && !panel.hidden && !panel.contains(e.target) && !bell.contains(e.target)) closePanel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel && !panel.hidden) { closePanel(); bell.focus(); }
  });
  document.addEventListener('visibilitychange', refreshCount);

  API.onAuth((event, session) => { if (session?.user) mount(); else unmount(); });
})();
