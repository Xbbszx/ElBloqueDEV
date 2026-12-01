// Panel del equipo. El servidor comprueba el rol y la verificación en dos pasos en cada llamada;
// aquí solo se decide qué enseñar.
(() => {
  'use strict';
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const { esc, fmt, plural, ago, avatar } = FP;

  const CATEGORIES = { juegos: 'Videojuegos', tech: 'Tecnología', motor: 'Motor', deporte: 'Deportes', cine: 'Cine y series', cocina: 'Cocina', musica: 'Música', barra: 'La Barra' };
  const REASONS = { spam: 'Spam', acoso: 'Acoso o insultos', ilegal: 'Contenido ilegal', otro: 'Otro' };
  const ROLES = { user: 'Usuario', moderator: 'Moderación', admin: 'Administración' };
  const ACTIONS = {
    'thread:pin': 'fijó el hilo', 'thread:unpin': 'desfijó el hilo', 'thread:lock': 'cerró el hilo', 'thread:unlock': 'abrió el hilo',
    'thread:hide': 'ocultó el hilo', 'thread:unhide': 'restauró el hilo', 'thread:auto_hide': 'se ocultó por denuncias el hilo',
    'thread:remove_image': 'quitó la foto del hilo', 'thread:move': 'cambió de mesa el hilo',
    'reply:hide': 'ocultó la respuesta', 'reply:unhide': 'restauró la respuesta', 'reply:auto_hide': 'se ocultó por denuncias la respuesta',
    'reply:remove_image': 'quitó la foto de la respuesta',
    'user:ban': 'suspendió a', 'user:unban': 'readmitió a', 'user:role': 'cambió el rol de',
    'avatar:remove_image': 'quitó la foto de perfil de', 'cover:remove_image': 'quitó la portada de',
    'report:resolved': 'resolvió una denuncia sobre', 'report:dismissed': 'descartó una denuncia sobre',
    'term:add': 'añadió al filtro', 'term:remove': 'quitó del filtro',
    'poll:create': 'creó la encuesta', 'poll:activate': 'puso en portada una encuesta', 'poll:clear': 'quitó la encuesta de portada',
    'announce:set': 'publicó el anuncio', 'announce:clear': 'quitó el anuncio',
  };
  const ERRORS = {
    FORBIDDEN: 'No tienes permiso para hacer eso.', NOT_FOUND: 'Eso ya no existe.', INVALID: 'Revisa los datos: hay algo que no vale.',
    INVALID_POLL: 'La encuesta necesita una pregunta de 5 a 140 caracteres y de 2 a 6 opciones.',
    MFA_REQUIRED: 'Falta tu código de verificación. Entra de nuevo desde la portada.',
    MFA_SETUP_REQUIRED: 'Activa la verificación en dos pasos en «Mi cuenta» para usar el panel.',
    AUTH_REQUIRED: 'Tu sesión ha caducado. Vuelve a entrar.',
  };
  const errorText = (e) => {
    const m = (e && e.message) || '';
    if (ERRORS[m]) return ERRORS[m];
    console.error('[Foropayos] Error en el panel:', e);
    return m ? `Algo ha fallado (${m.slice(0, 120)}).` : 'Algo ha fallado. Inténtalo de nuevo.';
  };

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    ($('dialog[open]') || document.body).append(el);
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3400);
  }
  async function busy(btn, fn) {
    if (btn.disabled) return undefined;
    btn.disabled = true;
    try { return await fn(); } finally { btn.disabled = false; }
  }
  const state = { me: null, loaded: {}, reports: [], rview: 'open', rOffset: 0, uFilter: 'all', uOffset: 0, logOffset: 0, tDays: 30, eview: 'open', eOffset: 0 };
  const PAGE = 30;

  /* ---------- Diálogos ---------- */
  const outsideBox = (d, e) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  $$('dialog').forEach((d) => {
    let startedOutside = false;
    d.addEventListener('mousedown', (e) => { startedOutside = e.target === d && outsideBox(d, e); });
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]') || (e.target === d && startedOutside && outsideBox(d, e))) d.close();
      startedOutside = false;
    });
  });

  const confirmDlg = $('#confirmDialog');
  const ICONS = {
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
    door: '<svg viewBox="0 0 24 24"><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5M10 17l5-5-5-5M15 12H3"/></svg>',
  };
  let confirmResolve = null;
  function settleConfirm(value) {
    if (!confirmResolve) return;
    const resolve = confirmResolve;
    confirmResolve = null;
    if (confirmDlg.open) confirmDlg.close();
    resolve(value);
  }
  $('#confirmOk').addEventListener('click', () => settleConfirm(true));
  $('#confirmCancel').addEventListener('click', () => settleConfirm(false));
  confirmDlg.addEventListener('close', () => settleConfirm(false));
  function askConfirm({ title, text, ok, icon = 'trash' }) {
    settleConfirm(false);
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    $('#confirmOk').textContent = ok;
    $('#confirmIcon').innerHTML = ICONS[icon] || ICONS.trash;
    confirmDlg.showModal();
    $('#confirmCancel').focus();
    return new Promise((resolve) => { confirmResolve = resolve; });
  }

  const banDlg = $('#banDialog');
  let banResolve = null;
  function settleBan(value) {
    if (!banResolve) return;
    const resolve = banResolve;
    banResolve = null;
    if (banDlg.open) banDlg.close();
    resolve(value);
  }
  banDlg.addEventListener('close', () => settleBan(null));
  $('#banForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const reason = f.reason.value.trim();
    if (!reason) { $('#banError').textContent = 'Escribe el motivo: la persona lo verá.'; f.reason.focus(); return; }
    settleBan({ days: f.days.value ? Number(f.days.value) : null, reason });
  });
  function askBan(who) {
    settleBan(null);
    $('#banTitle').textContent = `¿Echamos a ${who} del bar?`;
    $('#banForm').reset();
    $('#banError').textContent = '';
    banDlg.showModal();
    $('#banForm').elements.reason.focus();
    return new Promise((resolve) => { banResolve = resolve; });
  }

  /* ---------- Pestañas ---------- */
  const TABS = ['resumen', 'denuncias', 'usuarios', 'registro', 'contenido', 'anuncio', 'filtro', 'visitas', 'errores'];
  const LOADERS = {
    resumen: loadOverview, denuncias: () => loadReports(false), usuarios: () => loadUsers(false),
    registro: () => loadLog(false), contenido: loadPolls, anuncio: loadAnnouncement, filtro: loadTerms,
    visitas: loadTraffic, errores: () => loadErrors(false),
  };
  function showTab(name, focus) {
    const tab = TABS.includes(name) ? name : 'resumen';
    $$('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.setAttribute('aria-selected', String(on));
      b.setAttribute('aria-pressed', String(on));
      b.tabIndex = on ? 0 : -1;
    });
    $$('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== tab; });
    if (location.hash.slice(1) !== tab) history.replaceState(null, '', `#${tab}`);
    if (focus) $(`[data-tab="${tab}"]`).focus();
    if (!state.loaded[tab]) { state.loaded[tab] = true; LOADERS[tab](); }
  }
  $('.admin-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });
  $('.admin-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TABS.indexOf($('[data-tab][aria-selected="true"]').dataset.tab);
    showTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length], true);
  });
  window.addEventListener('hashchange', () => { if (!$('#panel').hidden) showTab(location.hash.slice(1)); });

  /* ---------- Resumen ---------- */
  const TILES = [
    ['members', 'Miembros'], ['active_7d', 'Activos en 7 días'], ['new_7d', 'Altas en 7 días'], ['open_reports', 'Denuncias pendientes'],
    ['threads', 'Hilos visibles'], ['replies', 'Respuestas visibles'], ['banned', 'Suspendidos ahora'], ['auto_hidden_7d', 'Ocultados por denuncias (7 días)'],
  ];
  const SERIES = [['signups', 'Altas'], ['threads', 'Hilos'], ['replies', 'Respuestas'], ['reports', 'Denuncias']];
  const dayLabel = (d, opts) => new Date(`${d}T12:00:00`).toLocaleDateString('es-ES', opts);

  async function loadOverview() {
    $('#tiles').innerHTML = '<p class="no-replies">Cargando…</p>';
    try {
      const o = await API.adminOverview();
      $('#tiles').innerHTML = TILES.map(([k, label]) => `<div class="stat-tile${k === 'open_reports' && o[k] ? ' warn' : ''}"><b>${fmt(o[k] || 0)}</b><span>${label}</span></div>`).join('');
      setOpenCount(o.open_reports);
      const days = o.days || [];
      $('#charts').innerHTML = SERIES.map(([k, label]) => barChart(days, k, label, label.toLowerCase().replace(/s$/, ''), label.toLowerCase())).join('');
      $('#daysTable').innerHTML = `<thead><tr><th scope="col">Día</th>${SERIES.map(([, l]) => `<th scope="col">${l}</th>`).join('')}</tr></thead>
        <tbody>${days.slice().reverse().map((d) => `<tr><th scope="row">${esc(dayLabel(d.day, { weekday: 'short', day: 'numeric', month: 'short' }))}</th>${SERIES.map(([k]) => `<td>${fmt(d[k])}</td>`).join('')}</tr>`).join('')}</tbody>`;
    } catch (e) {
      $('#tiles').innerHTML = `<p class="no-replies">${esc(errorText(e))}</p>`;
    }
  }
  // Barras por día con una sola serie; cada barra se explica al pasar el ratón o con el teclado.
  function barChart(days, key, label, one, many) {
    const max = Math.max(1, ...days.map((d) => d[key]));
    const total = days.reduce((s, d) => s + d[key], 0);
    const cols = days.map((d, i) => {
      const tipText = `${dayLabel(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${plural(d[key], one, many)}`;
      return `<span class="col${i < 3 ? ' tip-left' : ''}${i > days.length - 4 ? ' tip-right' : ''}" tabindex="0" data-tip="${esc(tipText)}" aria-label="${esc(tipText)}"><span class="bar" style="--h:${d[key] ? Math.max(4, Math.round((d[key] / max) * 100)) : 0}%"></span></span>`;
    }).join('');
    return `<figure class="mini-chart">
      <figcaption><span>${esc(label)}</span><b>${fmt(total)}</b></figcaption>
      <div class="bars" role="group" aria-label="${esc(`${label} por día`)}"><span class="bars-max" aria-hidden="true">${fmt(max)}</span>${cols}</div>
      <div class="bars-axis" aria-hidden="true"><span>${esc(days[0] ? dayLabel(days[0].day, { day: 'numeric', month: 'short' }) : '')}</span><span>Hoy</span></div>
    </figure>`;
  }
  // Una sola etiqueta flotante para todas las barras, al pasar el ratón o con el teclado.
  const tip = $('#chartTip');
  function showTip(col) {
    tip.textContent = col.dataset.tip;
    tip.hidden = false;
    const r = col.getBoundingClientRect();
    const w = tip.offsetWidth;
    tip.style.left = `${Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.top + window.scrollY - tip.offsetHeight - 8}px`;
  }
  $$('#charts, #trafficChart').forEach((el) => {
    el.addEventListener('pointerover', (e) => { const c = e.target.closest('.col'); if (c) showTip(c); });
    el.addEventListener('pointerleave', () => { tip.hidden = true; });
    el.addEventListener('focusin', (e) => { const c = e.target.closest('.col'); if (c) showTip(c); });
    el.addEventListener('focusout', () => { tip.hidden = true; });
  });

  function setOpenCount(n) {
    $('#openCount').hidden = !n;
    $('#openCount').textContent = n ? fmt(n) : '';
  }

  /* ---------- Denuncias ---------- */
  function reportHTML(r) {
    const head = `<p class="thread-meta"><span class="tag" style="--c:var(--mustard)">${esc(REASONS[r.reason] || r.reason)}</span>${r.reports > 1 ? `<span class="tag" style="--c:var(--tomato)">${fmt(r.reports)} denuncias</span>` : ''}${r.content_hidden ? '<span class="tag" style="--c:var(--lilac)">Oculto</span>' : ''}${r.status ? `<span class="tag" style="--c:var(${r.status === 'resolved' ? '--lime' : '--sky'})">${r.status === 'resolved' ? 'Resuelta' : 'Descartada'}</span>` : ''}<span>${r.kind === 'thread' ? 'Hilo' : 'Respuesta'} de <b class="who">${esc(r.author)}</b> · denuncia de ${esc(r.reporter)} · ${ago(r.created_at)}</span></p>`;
    const body = `<p class="queue-text">${esc(r.excerpt || '')}</p>${r.details ? `<p class="queue-note">${esc(r.details)}</p>` : ''}`;
    if (r.status) {
      return `<div class="queue-item">${head}${body}<p class="queue-note">${r.resolver ? `Por ${esc(r.resolver)}` : 'Gestionada'}${r.resolved_at ? ` · ${ago(r.resolved_at)}` : ''} · <a class="link-btn" href="index.html?hilo=${esc(r.thread_id)}" target="_blank" rel="noopener">Ver hilo</a></p></div>`;
    }
    return `<div class="queue-item" data-report="${esc(r.id)}" data-kind="${esc(r.kind)}" data-content="${esc(r.content_id)}" data-author="${esc(r.author_id || '')}" data-hidden="${!!r.content_hidden}">${head}${body}
      <div class="acts">
        <a class="act" href="index.html?hilo=${esc(r.thread_id)}" target="_blank" rel="noopener">Ver hilo</a>
        ${r.content_hidden
          ? '<button type="button" class="act" data-queue="keep">Mantener oculto</button><button type="button" class="act" data-queue="restore">Volver a mostrar</button>'
          : '<button type="button" class="act" data-queue="hide">Ocultar</button><button type="button" class="act" data-queue="dismiss">Descartar</button>'}
        ${r.image_path ? '<button type="button" class="act" data-queue="image">Quitar foto</button>' : ''}
        ${r.author_id ? '<button type="button" class="act" data-queue="ban">Ocultar y suspender…</button><button type="button" class="act" data-queue="user">Ficha</button>' : ''}
      </div></div>`;
  }
  function renderReports() {
    const reason = $('#reasonFilter').value;
    const rows = state.reports.filter((r) => !reason || r.reason === reason);
    $('#reports').innerHTML = rows.length ? rows.map(reportHTML).join('')
      : `<p class="no-replies">${state.rview === 'open' ? 'No hay denuncias pendientes. La barra está tranquila.' : 'Todavía no hay denuncias gestionadas.'}</p>`;
  }
  async function loadReports(append) {
    if (!append) { state.reports = []; state.rOffset = 0; $('#reports').innerHTML = '<p class="no-replies">Cargando…</p>'; }
    try {
      if (state.rview === 'open') {
        state.reports = await API.listReports();
        setOpenCount(state.reports.length);
        $('#reportsMore').hidden = true;
      } else {
        const rows = await API.reportHistory($('#statusFilter').value || null, PAGE + 1, state.rOffset);
        state.reports = [...state.reports, ...rows.slice(0, PAGE)];
        state.rOffset += PAGE;
        $('#reportsMore').hidden = rows.length <= PAGE;
      }
      renderReports();
    } catch (e) {
      $('#reports').innerHTML = `<p class="no-replies">${esc(errorText(e))}</p>`;
    }
  }
  $$('[data-rview]').forEach((b) => b.addEventListener('click', () => {
    state.rview = b.dataset.rview;
    $$('[data-rview]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('#statusFilterWrap').hidden = state.rview === 'open';
    loadReports(false);
  }));
  $('#reasonFilter').addEventListener('change', renderReports);
  $('#statusFilter').addEventListener('change', () => loadReports(false));
  $('#reportsMore').addEventListener('click', (e) => busy(e.target, () => loadReports(true)));

  $('#reports').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-queue]');
    if (!b) return;
    const item = b.closest('.queue-item');
    const { report, kind, content, author } = item.dataset;
    const hidden = item.dataset.hidden === 'true';
    const action = b.dataset.queue;
    if (action === 'user') { openUser(author); return; }
    let ban = null;
    if (action === 'ban') {
      ban = await askBan(item.querySelector('.who')?.textContent || 'esta persona');
      if (!ban) return;
    }
    if (action === 'image' && !(await askConfirm({ title: '¿Retiramos la foto?', text: 'Se borra del servidor para siempre. El mensaje se queda, sin la imagen.', ok: 'Sí, quitarla' }))) return;
    try {
      if (action === 'image') {
        toast(await API.modRemoveImage(kind, content) ? 'Foto retirada y borrada.' : 'Foto retirada, pero el archivo no se ha podido borrar.');
        loadReports(false);
        return;
      }
      if ((action === 'hide' || action === 'ban') && !hidden) await API.moderate(kind, content, 'hide');
      if (action === 'restore') await API.moderate(kind, content, 'unhide');
      if (action === 'ban') await API.ban(author, true, ban.days, ban.reason);
      await API.resolveReport(report, action === 'dismiss' || action === 'restore' ? 'dismissed' : 'resolved');
      toast('Denuncia gestionada.');
      state.loaded.registro = false;
      loadReports(false);
    } catch (err) { toast(errorText(err)); }
  });

  /* ---------- Usuarios ---------- */
  const roleTag = (u) => (u.role !== 'user' ? `<span class="tag" style="--c:var(--sky)">${ROLES[u.role]}</span>` : '');
  const banTag = (u) => (u.is_banned ? `<span class="tag" style="--c:var(--tomato)">Suspendido${u.banned_until ? ` hasta el ${esc(new Date(u.banned_until).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }))}` : ''}</span>` : '');
  const mfaTag = (u) => (u.role !== 'user' ? `<span class="tag" style="--c:var(${u.has_mfa ? '--lime' : '--mustard'})">${u.has_mfa ? 'Con 2FA' : 'Sin 2FA'}</span>` : '');
  function userRow(u) {
    return `<li class="user-row">
      ${avatar(u.username, u.avatar_path)}
      <div class="user-main">
        <p class="user-name"><b>${esc(u.display_name || u.username)}</b> <span class="handle">@${esc(u.username)}</span> ${roleTag(u)}${banTag(u)}${mfaTag(u)}</p>
        <p class="user-facts">${plural(Number(u.threads), 'hilo', 'hilos')} · ${plural(Number(u.replies), 'respuesta', 'respuestas')} · ${plural(Number(u.reports_against), 'denuncia recibida', 'denuncias recibidas')} · alta ${ago(u.created_at)}</p>
      </div>
      <button class="btn btn-ghost btn-sm" type="button" data-user="${esc(u.id)}">Ficha</button>
    </li>`;
  }
  async function loadUsers(append) {
    if (!append) { state.uOffset = 0; $('#users').innerHTML = '<li class="no-replies">Cargando…</li>'; }
    const q = $('#userSearch').value.trim();
    const req = (state.userReq = (state.userReq || 0) + 1);
    try {
      const rows = await API.adminUsers(q, state.uFilter, PAGE + 1, state.uOffset);
      if (req !== state.userReq) return;
      const html = rows.slice(0, PAGE).map(userRow).join('');
      if (append) $('#users').insertAdjacentHTML('beforeend', html);
      else $('#users').innerHTML = html || '<li class="no-replies">Nadie coincide con eso.</li>';
      state.uOffset += PAGE;
      $('#usersMore').hidden = rows.length <= PAGE;
    } catch (e) {
      $('#users').innerHTML = `<li class="no-replies">${esc(errorText(e))}</li>`;
    }
  }
  let userTimer;
  $('#userSearch').addEventListener('input', () => { clearTimeout(userTimer); userTimer = setTimeout(() => loadUsers(false), 300); });
  $('#userFilters').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ufilter]');
    if (!b) return;
    state.uFilter = b.dataset.ufilter;
    $$('[data-ufilter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    loadUsers(false);
  });
  $('#usersMore').addEventListener('click', (e) => busy(e.target, () => loadUsers(true)));
  $('#users').addEventListener('click', (e) => { const b = e.target.closest('[data-user]'); if (b) openUser(b.dataset.user); });

  const userDlg = $('#userDialog');
  let currentUser = null;
  async function openUser(id) {
    currentUser = null;
    $('#userDialogTitle').textContent = 'Ficha';
    $('#userDetail').innerHTML = '<p class="no-replies">Cargando…</p>';
    if (!userDlg.open) userDlg.showModal();
    try {
      const u = await API.adminUser(id);
      currentUser = u;
      renderUser(u);
    } catch (e) {
      $('#userDetail').innerHTML = `<p class="no-replies">${esc(errorText(e))}</p>`;
    }
  }
  function renderUser(u) {
    const isAdmin = state.me.role === 'admin';
    const self = u.username === state.me.username;
    $('#userDialogTitle').textContent = u.display_name || u.username;
    const posts = u.posts.length ? u.posts.map((p) => `<li><a href="index.html?hilo=${esc(p.thread_id)}${p.kind === 'reply' ? `#r-${esc(p.id)}` : ''}" target="_blank" rel="noopener">${esc(p.text)}</a>
        <small>${p.kind === 'thread' ? 'Hilo' : 'Respuesta'} · ${ago(p.created_at)}${p.hidden ? ' · <b>oculto</b>' : ''}</small></li>`).join('')
      : '<li class="no-replies">Sin mensajes.</li>';
    const reports = u.reports.length ? u.reports.map((r) => `<li><span>${esc(r.excerpt || '')}</span>
        <small>${esc(REASONS[r.reason] || r.reason)} · de ${esc(r.reporter)} · ${ago(r.created_at)} · ${r.status === 'open' ? 'pendiente' : r.status === 'resolved' ? 'resuelta' : 'descartada'}</small></li>`).join('')
      : '<li class="no-replies">Nadie le ha denunciado.</li>';
    const log = u.log.length ? u.log.map((l) => `<li><span><b>${esc(l.actor)}</b> ${esc(ACTIONS[l.action] || l.action)}${l.details ? ` · ${esc(l.details)}` : ''}</span><small>${ago(l.created_at)}</small></li>`).join('')
      : '<li class="no-replies">Sin actuaciones del equipo.</li>';
    $('#userDetail').innerHTML = `
      <div class="user-card">
        ${avatar(u.username, u.avatar_path)}
        <div>
          <p class="user-name"><b>${esc(u.display_name || u.username)}</b> <span class="handle">@${esc(u.username)}</span> ${roleTag(u)}${banTag(u)}${mfaTag(u)}</p>
          <p class="user-facts">Alta ${ago(u.created_at)}${u.bio ? ` · ${esc(u.bio)}` : ''}</p>
          ${u.is_banned && u.ban_reason ? `<p class="user-facts">Motivo de la suspensión: ${esc(u.ban_reason)}</p>` : ''}
        </div>
      </div>
      <div class="account-row">
        <a class="btn btn-ghost btn-sm" href="perfil.html?u=${encodeURIComponent(u.username)}" target="_blank" rel="noopener">Ver perfil</a>
        ${u.role === 'user' ? (u.is_banned
          ? '<button class="btn btn-ghost btn-sm" type="button" data-uact="unban">Readmitir</button>'
          : '<button class="btn btn-ghost btn-sm" type="button" data-uact="ban">Suspender…</button>') : ''}
        ${u.avatar_path ? '<button class="btn btn-ghost btn-sm" type="button" data-uact="avatar">Quitar foto de perfil</button>' : ''}
        ${u.cover_path ? '<button class="btn btn-ghost btn-sm" type="button" data-uact="cover">Quitar portada</button>' : ''}
      </div>
      ${isAdmin && !self ? `<form class="inline-form role-form" id="roleForm">
        <label class="field field-narrow"><span>Rol</span><select name="role">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}"${k === u.role ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <button class="btn btn-ghost" type="submit">Cambiar rol</button>
      </form>` : ''}
      <h3 class="admin-sub">Últimos mensajes</h3><ul class="detail-list">${posts}</ul>
      <h3 class="admin-sub">Denuncias recibidas</h3><ul class="detail-list">${reports}</ul>
      <h3 class="admin-sub">Historial con el equipo</h3><ul class="detail-list">${log}</ul>`;
  }
  $('#userDetail').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-uact]');
    if (!b || !currentUser) return;
    const u = currentUser;
    const who = `@${u.username}`;
    try {
      if (b.dataset.uact === 'ban') {
        const ban = await askBan(who);
        if (!ban) return;
        await API.ban(u.id, true, ban.days, ban.reason);
        toast(`${who} queda suspendido.`);
      } else if (b.dataset.uact === 'unban') {
        if (!(await askConfirm({ title: `¿Readmitimos a ${who}?`, text: 'Podrá volver a publicar, responder y votar desde ya.', ok: 'Sí, que pase', icon: 'door' }))) return;
        await API.ban(u.id, false);
        toast(`${who} vuelve a la barra.`);
      } else {
        const kind = b.dataset.uact;
        if (!(await askConfirm({ title: kind === 'avatar' ? '¿Quitamos su foto de perfil?' : '¿Quitamos su portada?', text: 'Se borra del servidor para siempre.', ok: 'Sí, quitarla' }))) return;
        toast(await API.modRemoveImage(kind, u.id) ? 'Imagen retirada y borrada.' : 'Imagen retirada, pero el archivo no se ha podido borrar.');
      }
      state.loaded.registro = false;
      if (!userDlg.open) userDlg.showModal();
      await openUser(u.id);
      if (state.loaded.usuarios) loadUsers(false);
    } catch (err) { toast(errorText(err)); }
  });
  $('#userDetail').addEventListener('submit', async (e) => {
    if (e.target.id !== 'roleForm' || !currentUser) return;
    e.preventDefault();
    const role = e.target.elements.role.value;
    if (role === currentUser.role) return;
    const sure = await askConfirm({
      title: `¿${ROLES[role]} para @${currentUser.username}?`,
      text: role === 'user' ? 'Perderá las herramientas del equipo.' : 'Podrá moderar en cuanto active la verificación en dos pasos.',
      ok: 'Sí, cambiarlo',
      icon: 'door',
    });
    if (!sure) return;
    try {
      await API.setRole(currentUser.id, role);
      toast('Rol cambiado.');
      state.loaded.registro = false;
      if (!userDlg.open) userDlg.showModal();
      await openUser(currentUser.id);
      if (state.loaded.usuarios) loadUsers(false);
    } catch (err) { toast(errorText(err)); }
  });

  /* ---------- Registro ---------- */
  function logRow(l) {
    const kind = l.action.split(':')[0];
    let target = l.target_label ? esc(l.target_label) : '';
    if (target && kind === 'thread') target = `<a href="index.html?hilo=${esc(l.target)}" target="_blank" rel="noopener">${target}</a>`;
    if (target && ['user', 'avatar', 'cover'].includes(kind) && l.target_label.startsWith('@')) target = `<a href="perfil.html?u=${encodeURIComponent(l.target_label.slice(1))}" target="_blank" rel="noopener">${target}</a>`;
    return `<li><p><b>${esc(l.actor || 'Automático')}</b> ${esc(ACTIONS[l.action] || l.action)} ${target}${l.details && !['term:add', 'term:remove', 'announce:set', 'poll:create'].includes(l.action) ? ` <span class="log-detail">· ${esc(l.details)}</span>` : ''}${['term:add', 'term:remove', 'announce:set', 'poll:create'].includes(l.action) ? ` «${esc(l.details || '')}»` : ''}</p><small>${ago(l.created_at)}</small></li>`;
  }
  async function loadLog(append) {
    if (!append) { state.logOffset = 0; $('#log').innerHTML = '<li class="no-replies">Cargando…</li>'; }
    try {
      const rows = await API.modLog($('#logFilter').value || null, PAGE + 1, state.logOffset);
      const html = rows.slice(0, PAGE).map(logRow).join('');
      if (append) $('#log').insertAdjacentHTML('beforeend', html);
      else $('#log').innerHTML = html || '<li class="no-replies">Todavía no hay nada apuntado.</li>';
      state.logOffset += PAGE;
      $('#logMore').hidden = rows.length <= PAGE;
    } catch (e) {
      $('#log').innerHTML = `<li class="no-replies">${esc(errorText(e))}</li>`;
    }
  }
  $('#logFilter').addEventListener('change', () => loadLog(false));
  $('#logMore').addEventListener('click', (e) => busy(e.target, () => loadLog(true)));

  /* ---------- Contenido: mover hilos ---------- */
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  $('#threadSearch').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.elements.q.value.trim();
    if (!q) return;
    busy($('button', e.target), async () => {
      const box = $('#threadResults');
      try {
        const id = q.match(UUID)?.[0];
        const rows = await API.listThreads(id ? { thread: id, limit: 1, offset: 0, sort: 'new' } : { q, sort: 'new', limit: 10, offset: 0 });
        box.innerHTML = rows.length ? rows.map((t) => `<li data-thread="${esc(t.id)}">
            <div><a href="index.html?hilo=${esc(t.id)}" target="_blank" rel="noopener">${esc(t.title || t.body.slice(0, 80))}</a>
            <small>de @${esc(t.author)} · ${ago(t.created_at)}${t.hidden ? ' · oculto' : ''}</small></div>
            <label class="field-inline"><span class="sr">Mesa</span><select>${Object.entries(CATEGORIES).map(([k, n]) => `<option value="${k}"${k === t.category_id ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
            <button class="btn btn-ghost btn-sm" type="button" data-move>Mover</button>
          </li>`).join('') : '<li class="no-replies">No hay hilos con eso.</li>';
      } catch (err) { box.innerHTML = `<li class="no-replies">${esc(errorText(err))}</li>`; }
    });
  });
  $('#threadResults').addEventListener('click', (e) => {
    const b = e.target.closest('[data-move]');
    if (!b) return;
    const li = b.closest('[data-thread]');
    const cat = $('select', li).value;
    busy(b, async () => {
      try {
        await API.moveThread(li.dataset.thread, cat);
        toast(`Hilo movido a ${CATEGORIES[cat]}.`);
        state.loaded.registro = false;
      } catch (err) { toast(errorText(err)); }
    });
  });

  /* ---------- Contenido: encuestas de portada ---------- */
  async function loadPolls() {
    const box = $('#polls');
    box.innerHTML = '<li class="no-replies">Cargando…</li>';
    try {
      const polls = await API.adminPolls();
      box.innerHTML = polls.length ? polls.map((p) => {
        const total = p.options.reduce((s, o) => s + Number(o.votes), 0);
        return `<li data-poll="${esc(p.id)}" class="${p.active ? 'is-active' : ''}">
          <p><b>${esc(p.question)}</b> ${p.active ? '<span class="tag" style="--c:var(--lime)">En portada</span>' : ''}</p>
          <p class="user-facts">${p.options.map((o) => `${esc(o.label)}: ${fmt(Number(o.votes))}`).join(' · ')} · ${plural(total, 'voto', 'votos')}</p>
          <button class="btn btn-ghost btn-sm" type="button" data-poll-act="${p.active ? 'clear' : 'activate'}">${p.active ? 'Quitar de portada' : 'Poner en portada'}</button>
        </li>`;
      }).join('') : '<li class="no-replies">Aún no hay encuestas de portada.</li>';
    } catch (e) { box.innerHTML = `<li class="no-replies">${esc(errorText(e))}</li>`; }
  }
  $('#polls').addEventListener('click', (e) => {
    const b = e.target.closest('[data-poll-act]');
    if (!b) return;
    busy(b, async () => {
      try {
        await API.setActivePoll(b.dataset.pollAct === 'clear' ? null : Number(b.closest('[data-poll]').dataset.poll));
        toast(b.dataset.pollAct === 'clear' ? 'La portada se queda sin encuesta.' : 'Encuesta en portada.');
        state.loaded.registro = false;
        loadPolls();
      } catch (err) { toast(errorText(err)); }
    });
  });
  $('#pollForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const question = f.question.value.trim();
    const options = [...f.opt].map((i) => i.value.trim()).filter(Boolean);
    if (question.length < 5) { $('#pollError').textContent = 'La pregunta necesita al menos 5 caracteres.'; return; }
    if (options.length < 2) { $('#pollError').textContent = 'Pon al menos dos opciones.'; return; }
    busy($('button[type=submit]', e.target), async () => {
      try {
        await API.createFrontPoll(question, options, f.activate.checked);
        $('#pollError').textContent = '';
        e.target.reset();
        $('#newPollBox').open = false;
        toast('Encuesta creada.');
        state.loaded.registro = false;
        loadPolls();
      } catch (err) { $('#pollError').textContent = errorText(err); }
    });
  });

  /* ---------- Anuncio ---------- */
  const TONES = { info: 'Información', warn: 'Aviso', party: 'Celebración' };
  async function loadAnnouncement() {
    const box = $('#currentAnnounce');
    try {
      const a = await API.announcement();
      box.innerHTML = a ? `<div class="announce announce-${TONES[a.tone] ? a.tone : 'info'} announce-preview"><p><b>Ahora mismo:</b> ${esc(a.body)}${a.ends_at ? ` <small>(hasta el ${esc(new Date(a.ends_at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))})</small>` : ''}</p>
          <button class="btn btn-ghost btn-sm" type="button" id="clearAnnounce">Quitar anuncio</button></div>`
        : '<p class="no-replies">No hay ningún anuncio publicado.</p>';
    } catch (e) { box.innerHTML = `<p class="no-replies">${esc(errorText(e))}</p>`; }
  }
  $('#currentAnnounce').addEventListener('click', async (e) => {
    if (e.target.id !== 'clearAnnounce') return;
    try {
      await API.clearAnnouncement();
      toast('Anuncio retirado.');
      state.loaded.registro = false;
      loadAnnouncement();
    } catch (err) { toast(errorText(err)); }
  });
  const aBody = $('#announceForm').elements.body;
  aBody.addEventListener('input', () => { $('#announceCount').textContent = `${aBody.value.length}/280`; });
  $('#announceForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const body = f.body.value.trim();
    if (body.length < 3) { $('#announceError').textContent = 'Escribe el anuncio.'; return; }
    busy($('button[type=submit]', e.target), async () => {
      try {
        await API.setAnnouncement(body, f.tone.value, f.hours.value ? Number(f.hours.value) : null);
        $('#announceError').textContent = '';
        e.target.reset();
        $('#announceCount').textContent = '0/280';
        toast('Anuncio publicado en todas las páginas.');
        state.loaded.registro = false;
        loadAnnouncement();
      } catch (err) { $('#announceError').textContent = errorText(err); }
    });
  });

  /* ---------- Filtro ---------- */
  async function loadTerms() {
    try {
      const terms = await API.blockedTerms();
      const list = (kind) => terms.filter((t) => t.kind === kind).map((t) => `<li><span>${esc(t.term)}</span><button class="icon-btn" type="button" data-term="${esc(t.term)}" aria-label="Quitar ${esc(t.term)} del filtro"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></li>`).join('')
        || '<li class="no-replies">Ninguna todavía.</li>';
      $('#wordList').innerHTML = list('word');
      $('#domainList').innerHTML = list('domain');
    } catch (e) { $('#wordList').innerHTML = `<li class="no-replies">${esc(errorText(e))}</li>`; }
  }
  $('#termForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const term = f.term.value.trim();
    if (term.length < 2) { $('#termError').textContent = 'Escribe al menos dos letras.'; return; }
    busy($('button', e.target), async () => {
      try {
        const saved = await API.addBlockedTerm(term, f.kind.value);
        $('#termError').textContent = '';
        f.term.value = '';
        toast(`«${saved}» añadido al filtro.`);
        state.loaded.registro = false;
        loadTerms();
      } catch (err) {
        $('#termError').textContent = err.message === 'INVALID'
          ? (f.kind.value === 'domain' ? 'Eso no parece una web. Escribe algo como «ejemplo.com».' : 'Esa palabra no vale: usa letras o números.')
          : errorText(err);
      }
    });
  });
  $('.term-cols').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-term]');
    if (!b) return;
    if (!(await askConfirm({ title: `¿Quitamos «${b.dataset.term}» del filtro?`, text: 'Se podrá volver a publicar.', ok: 'Sí, quitarla' }))) return;
    try {
      await API.removeBlockedTerm(b.dataset.term);
      toast('Quitado del filtro.');
      state.loaded.registro = false;
      loadTerms();
    } catch (err) { toast(errorText(err)); }
  });

  /* ---------- Visitas ---------- */
  const PAGE_NAMES = { '/': 'Portada', '/hilo': 'Hilos abiertos', '/tendencias': 'Tendencias', '/perfil': 'Perfiles' };
  function rankList(rows, label, empty) {
    if (!rows.length) return `<li class="no-replies">${empty}</li>`;
    const max = Math.max(1, ...rows.map((r) => r.views));
    return rows.map((r) => `<li><span class="rank-label">${esc(label(r))}</span><b>${fmt(r.views)}</b><span class="rank-bar" style="--w:${Math.max(2, Math.round((r.views / max) * 100))}%" aria-hidden="true"></span></li>`).join('');
  }
  async function loadTraffic() {
    $('#trafficTiles').innerHTML = '<p class="no-replies">Cargando…</p>';
    try {
      const tr = await API.adminTraffic(state.tDays);
      const days = tr.days || [];
      setErrorCount(tr.errors_open);
      const tiles = [
        ['Páginas vistas', fmt(tr.views)], ['Visitas', fmt(tr.entries)],
        ['Páginas al día', fmt(days.length ? Math.round(tr.views / days.length) : 0)],
        ['Desde el móvil', `${fmt(tr.views ? Math.round((tr.mobile / tr.views) * 100) : 0)} %`],
      ];
      $('#trafficTiles').innerHTML = tiles.map(([label, v]) => `<div class="stat-tile"><b>${v}</b><span>${label}</span></div>`).join('');
      $('#trafficChart').innerHTML = barChart(days, 'views', 'Páginas vistas', 'página vista', 'páginas vistas');
      $('#trafficTable').innerHTML = `<thead><tr><th scope="col">Día</th><th scope="col">Páginas vistas</th><th scope="col">Visitas</th></tr></thead>
        <tbody>${days.slice().reverse().map((d) => `<tr><th scope="row">${esc(dayLabel(d.day, { weekday: 'short', day: 'numeric', month: 'short' }))}</th><td>${fmt(d.views)}</td><td>${fmt(d.entries)}</td></tr>`).join('')}</tbody>`;
      $('#topPages').innerHTML = rankList(tr.pages || [], (r) => PAGE_NAMES[r.path] || r.path, 'Todavía no hay visitas.');
      $('#topRefs').innerHTML = rankList(tr.referrers || [], (r) => (r.host === 'otras' ? 'Otras webs' : r.host), 'Nadie ha llegado todavía desde otra web.');
    } catch (e) {
      $('#trafficTiles').innerHTML = `<p class="no-replies">${esc(errorText(e))}</p>`;
    }
  }
  $$('[data-tdays]').forEach((b) => b.addEventListener('click', () => {
    state.tDays = Number(b.dataset.tdays);
    $$('[data-tdays]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    loadTraffic();
  }));

  /* ---------- Fallos ---------- */
  function setErrorCount(n) {
    $('#errorCount').hidden = !n;
    $('#errorCount').textContent = n ? fmt(n) : '';
  }
  function errorRow(e) {
    const facts = [plural(e.count, 'vez', 'veces'), `la última ${ago(e.last_seen)}`];
    if (e.count > 1) facts.push(`la primera ${ago(e.first_seen)}`);
    if (e.page) facts.push(e.page);
    if (e.browser) facts.push(e.browser);
    if (e.resolved_at) facts.push(`arreglado ${ago(e.resolved_at)}`);
    const tech = [e.source, e.stack].filter(Boolean).join('\n');
    return `<li class="error-item" data-error="${esc(e.id)}">
      <p class="error-msg">${esc(e.message)}</p>
      <p class="user-facts">${facts.map(esc).join(' · ')}</p>
      ${tech ? `<details class="error-tech"><summary>Detalle técnico</summary><pre>${esc(tech)}</pre></details>` : ''}
      ${e.resolved_at ? '' : '<button class="btn btn-ghost btn-sm" type="button" data-resolve>Arreglado</button>'}
    </li>`;
  }
  async function loadErrors(append) {
    if (!append) { state.eOffset = 0; $('#errors').innerHTML = '<li class="no-replies">Cargando…</li>'; }
    try {
      const rows = await API.clientErrors(state.eview, PAGE + 1, state.eOffset);
      const html = rows.slice(0, PAGE).map(errorRow).join('');
      if (append) $('#errors').insertAdjacentHTML('beforeend', html);
      else $('#errors').innerHTML = html || `<li class="no-replies">${state.eview === 'open' ? 'Ningún fallo pendiente. Todo en orden.' : 'Todavía no has marcado ninguno como arreglado.'}</li>`;
      state.eOffset += PAGE;
      $('#errorsMore').hidden = rows.length <= PAGE;
      $('#resolveAll').hidden = state.eview !== 'open' || !$('#errors [data-error]');
      if (state.eview === 'open' && !append && rows.length <= PAGE) setErrorCount(rows.length);
    } catch (e) {
      $('#errors').innerHTML = `<li class="no-replies">${esc(errorText(e))}</li>`;
    }
  }
  $$('[data-eview]').forEach((b) => b.addEventListener('click', () => {
    state.eview = b.dataset.eview;
    $$('[data-eview]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    loadErrors(false);
  }));
  $('#errorsMore').addEventListener('click', (e) => busy(e.target, () => loadErrors(true)));
  $('#errors').addEventListener('click', (e) => {
    const b = e.target.closest('[data-resolve]');
    if (!b) return;
    const li = b.closest('[data-error]');
    busy(b, async () => {
      try {
        await API.resolveClientError(Number(li.dataset.error));
        li.remove();
        toast('Marcado como arreglado.');
        const left = $$('#errors [data-error]').length;
        if (!left) loadErrors(false);
        else if ($('#errorsMore').hidden) setErrorCount(left);
      } catch (err) { toast(errorText(err)); }
    });
  });
  $('#resolveAll').addEventListener('click', async (e) => {
    if (!(await askConfirm({ title: '¿Los marcamos todos como arreglados?', text: 'Si alguno vuelve a pasar, regresará a pendientes.', ok: 'Sí, todos', icon: 'check' }))) return;
    busy(e.target, async () => {
      try {
        const n = await API.resolveClientError(null);
        toast(n === 1 ? '1 fallo marcado como arreglado.' : `${fmt(n)} fallos marcados como arreglados.`);
        setErrorCount(0);
        loadErrors(false);
      } catch (err) { toast(errorText(err)); }
    });
  });

  /* ---------- Acceso ---------- */
  function gate(html) {
    $('#gate').hidden = false;
    $('#gate').innerHTML = html;
    $('#panel').hidden = true;
  }
  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('foropayos.theme', next); } catch (e) { /* sin persistencia */ }
  });

  if (!API.configured) { gate('<h1>Panel del equipo</h1><p>El foro todavía no está conectado.</p>'); return; }
  let lastUser;
  API.onAuth(async (event, session) => {
    const uid = session?.user?.id || null;
    if (uid === lastUser && event !== 'MFA_CHALLENGE_VERIFIED') return;
    lastUser = uid;
    if (!uid) {
      gate('<h1>Panel del equipo</h1><p>Esta zona es solo para el equipo de Foropayos.</p><a class="btn btn-primary" href="index.html?entrar=1">Entrar</a>');
      return;
    }
    let me = null;
    try { me = await API.me(); } catch (e) { /* se trata como sin sesión */ }
    state.me = me;
    if (!me) { gate('<h1>Panel del equipo</h1><p>No se ha podido comprobar tu cuenta. Recarga la página.</p>'); return; }
    if (me.has_mfa && me.aal !== 'aal2') {
      gate('<h1>Panel del equipo</h1><p>Falta tu código de verificación en dos pasos.</p><a class="btn btn-primary" href="index.html?entrar=1">Escribir el código</a>');
      return;
    }
    if (!['moderator', 'admin'].includes(me.role)) {
      gate('<h1>Panel del equipo</h1><p>Esta zona es solo para el equipo de Foropayos.</p><a class="btn btn-ghost" href="index.html">Volver a la portada</a>');
      return;
    }
    if (me.aal !== 'aal2') {
      gate('<h1>Panel del equipo</h1><p>Para usar el panel tienes que activar la <b>verificación en dos pasos</b>. Así, aunque alguien consiga tu contraseña, no podrá moderar en tu nombre.</p><a class="btn btn-primary" href="index.html?cuenta=1">Activarla en «Mi cuenta»</a>');
      return;
    }
    $('#gate').hidden = true;
    $('#panel').hidden = false;
    $('#adminWho').innerHTML = `Has entrado como <b>@${esc(me.username)}</b> · ${ROLES[me.role]}`;
    state.loaded = {};
    showTab(location.hash.slice(1));
    // El contador de pendientes se ve desde cualquier pestaña.
    if (!['resumen', 'denuncias'].includes(location.hash.slice(1))) API.listReports().then((r) => setOpenCount(r.length)).catch(() => {});
    if (!['visitas', 'errores'].includes(location.hash.slice(1))) API.clientErrors('open', 100, 0).then((r) => setErrorCount(r.length)).catch(() => {});
  });
})();
