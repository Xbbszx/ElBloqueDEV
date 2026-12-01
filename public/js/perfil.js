(() => {
  'use strict';
  const { esc, fmt, plural, ago, avatar, linkText, imageError } = FP;
  const BADGES = {
    fundador: 'Socio fundador', habitual: 'Cliente habitual', abridor: 'Abridor de hilos',
    tertuliano: 'Tertuliano', dueno: 'Dueño de la barra',
  };
  const PAGE = 20;
  const ROLES = { admin: 'Administración', moderator: 'Moderación' };
  const ACCENTS = ['tomato', 'mustard', 'lime', 'teal', 'sky', 'lilac', 'pink', 'orange'];
  const CATS = {
    juegos: ['Videojuegos', '--sky'], tech: ['Tecnología', '--lilac'], motor: ['Motor', '--orange'],
    deporte: ['Deportes', '--lime'], cine: ['Cine y series', '--pink'], cocina: ['Cocina', '--mustard'],
    musica: ['Música', '--teal'], barra: ['La Barra', '--tomato'],
  };
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const ICON = {
    dots: svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
    pin: svg('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>'),
    link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    cal: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
    camera: svg('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  };
  const ERRORS = {
    INVALID_NAME: 'El nombre puede tener hasta 40 caracteres.',
    INVALID_WEBSITE: 'Esa web no es válida. Usa una dirección como https://tuweb.es',
    BANNED: 'Tu cuenta está suspendida.',
    INVALID: 'Revisa los campos: alguno es demasiado largo.',
  };
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const state = {
    username: new URLSearchParams(location.search).get('u'),
    profile: null, signed: false, block: null, kind: 'threads', posts: [], hasMore: false, requestId: 0,
  };

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    ($('dialog[open]') || document.body).append(el);
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  function showMessage(title, text) {
    $('#profileCard').innerHTML = `<div class="empty"><b>${esc(title)}</b><p>${esc(text)}</p></div>`;
    $('#profilePosts').hidden = true;
  }

  // Acepta «tuweb.es» y lo completa; rechaza cualquier cosa que no sea http(s) con dominio.
  function normalizeWebsite(value) {
    let v = value.trim();
    if (!v) return null;
    if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
    let url;
    try { url = new URL(v); } catch (e) { return undefined; }
    if (!/^https?:$/.test(url.protocol) || !/\.[a-z]{2,}$/i.test(url.hostname) || url.username || url.password) return undefined;
    return url.href.length <= 200 ? url.href : undefined;
  }

  function websiteHTML(href) {
    let url;
    try { url = new URL(href); } catch (e) { return ''; }
    const text = url.host + (url.pathname.length > 1 ? url.pathname.replace(/\/$/, '') : '');
    return `<li>${ICON.link}<a href="${esc(url.href)}" target="_blank" rel="nofollow ugc noopener noreferrer">${esc(text)}</a></li>`;
  }

  function renderCard() {
    const p = state.profile;
    const name = p.display_name || p.username;
    const since = new Date(p.created_at).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    const card = $('#profileCard');
    card.style.setProperty('--c', `var(--${ACCENTS.includes(p.accent) ? p.accent : 'tomato'})`);
    card.innerHTML = `
      <div class="profile-cover">${p.cover_path ? `<img src="${esc(API.mediaUrl(p.cover_path))}" alt="">` : ''}
        ${p.is_me ? `<div class="cover-tools">
          <label class="overlay-btn">${ICON.camera}<span>${p.cover_path ? 'Cambiar portada' : 'Añadir portada'}</span><input class="sr" id="coverInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
          ${p.cover_path ? `<button class="overlay-btn icon-only" type="button" data-cover-remove aria-label="Quitar portada" title="Quitar portada">${ICON.close}</button>` : ''}
        </div>` : ''}
      </div>
      <div class="profile-head">
        <div class="avatar-wrap">
          ${avatar(p.username, p.avatar_path)}
          ${p.is_me ? `<label class="avatar-edit" title="Cambiar foto de perfil"><span class="sr">Cambiar foto de perfil</span>${ICON.camera}<input class="sr" id="photoInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>` : ''}
        </div>
        <div class="profile-id">
          <h1>${esc(name)}</h1>
          <p class="profile-handle">@${esc(p.username)}${p.pronouns ? `<span class="pronouns">${esc(p.pronouns)}</span>` : ''}</p>
        </div>
        ${p.is_me
          ? '<button class="btn btn-ghost follow-btn" type="button" data-profile-edit>Editar perfil</button>'
          : `${state.block === 'block' ? '' : `<button class="btn ${p.is_following ? 'btn-ghost' : 'btn-primary'} follow-btn" type="button" data-follow-profile aria-pressed="${!!p.is_following}">${p.is_following ? 'Siguiendo' : 'Seguir'}</button>`}
            ${state.signed ? `<div class="profile-more${state.block === 'block' ? ' alone' : ''}">
              <button class="icon-btn" type="button" data-profile-more aria-haspopup="true" aria-expanded="false" aria-label="Más opciones">${ICON.dots}</button>
              <div class="profile-menu" hidden>
                ${state.block !== 'mute' ? `<button type="button" data-block="mute">Silenciar a @${esc(p.username)}</button>` : ''}
                ${state.block !== 'block' ? `<button type="button" data-block="block">Bloquear a @${esc(p.username)}</button>` : ''}
                ${state.block ? `<button type="button" data-block="none">${state.block === 'block' ? 'Desbloquear' : 'Dejar de silenciar'}</button>` : ''}
              </div>
            </div>` : ''}`}
      </div>
      ${state.block ? `<p class="notice block-note">${state.block === 'block'
        ? 'Has bloqueado a esta cuenta: no ves sus mensajes en el foro y no puede seguirte, ni responder en tus hilos, ni citarte.'
        : 'Has silenciado a esta cuenta: no ves sus mensajes en el foro ni recibes sus avisos. No se entera.'}</p>` : ''}
      <p class="profile-meta">${ROLES[p.role] ? `<span class="tag" style="--c:var(--mustard)">${ROLES[p.role]}</span>` : ''}
        ${p.badges?.length ? p.badges.map((b) => `<span class="badge">${esc(BADGES[b] || b)}</span>`).join('') : ''}</p>
      <p class="profile-bio">${p.bio ? esc(p.bio) : (p.is_me ? 'Aún no has escrito tu biografía.' : 'Sin biografía todavía.')}</p>
      <ul class="profile-facts">
        ${p.location ? `<li>${ICON.pin}<span>${esc(p.location)}</span></li>` : ''}
        ${p.website ? websiteHTML(p.website) : ''}
        <li>${ICON.cal}<span>En la mesa desde ${esc(since)}</span></li>
      </ul>
      <dl class="stats">
        <div><dt>Hilos</dt><dd>${fmt(p.threads)}</dd></div>
        <div><dt>Respuestas</dt><dd>${fmt(p.replies)}</dd></div>
        <div><dt>Puntos</dt><dd>${fmt(p.points)}</dd></div>
        <div><dt>Seguidores</dt><dd data-stat="followers">${fmt(p.followers || 0)}</dd></div>
        <div><dt>Siguiendo</dt><dd data-stat="following">${fmt(p.following || 0)}</dd></div>
      </dl>`;
    document.title = `${name} (@${p.username}) · Foropayos`;
  }

  function postHTML(p, i) {
    const [name, color] = CATS[p.category_id] || CATS.barra;
    const isReply = p.kind === 'reply';
    const url = `index.html?hilo=${encodeURIComponent(p.thread_id)}${isReply ? `#r-${encodeURIComponent(p.id)}` : ''}`;
    return `<article class="post post-plain" style="--c:var(${color});animation-delay:${Math.min(i, 8) * 30}ms">
      <div>
        <div class="post-meta"><span class="tag">${esc(name)}</span><span>${ago(p.created_at)}</span></div>
        ${isReply || p.title ? `<a class="post-title" href="${url}">${isReply ? `En «${esc(p.title || 'una publicación')}»` : esc(p.title)}</a>` : ''}
        <p class="post-text">${linkText(esc(p.body))}</p>
        ${isReply ? '' : `<p class="post-stats">${plural(p.score, 'punto', 'puntos')} · ${plural(p.reply_count, 'respuesta', 'respuestas')}</p>`}
      </div>
    </article>`;
  }

  function renderPosts(html) {
    const empty = state.kind === 'threads' ? 'Todavía no ha abierto ningún hilo.' : 'Todavía no ha respondido en ningún hilo.';
    $('#posts').innerHTML = html ?? (state.posts.length ? state.posts.map(postHTML).join('') : `<div class="empty"><b>Nada por aquí.</b><p>${empty}</p></div>`);
    $('#more').hidden = !state.hasMore;
  }

  async function loadPosts(append = false) {
    const req = ++state.requestId;
    if (!append) { state.posts = []; state.hasMore = false; renderPosts('<div class="skeleton"></div>'.repeat(3)); }
    try {
      const rows = await API.userPosts(state.profile.username, state.kind, PAGE + 1, append ? state.posts.length : 0);
      if (req !== state.requestId) return;
      state.hasMore = rows.length > PAGE;
      const page = rows.slice(0, PAGE);
      const seen = new Set(state.posts.map((p) => p.id));
      state.posts = append ? [...state.posts, ...page.filter((p) => !seen.has(p.id))] : page;
      renderPosts();
    } catch (e) {
      if (req !== state.requestId) return;
      if (append) toast('No se han podido cargar más.');
      else renderPosts('<div class="empty"><b>Se nos ha caído la bandeja.</b><p>No hemos podido cargar las publicaciones.</p><button class="btn btn-ghost" type="button" data-reload>Reintentar</button></div>');
    }
  }

  async function loadProfile() {
    if (!state.username) {
      let me = null;
      try { me = await API.me(); } catch (e) { /* se trata como sin sesión */ }
      if (!me) { showMessage('¿De quién es este perfil?', 'Entra en tu cuenta o abre el perfil de alguien desde el foro.'); return; }
      state.username = me.username;
      history.replaceState(null, '', `perfil.html?u=${encodeURIComponent(me.username)}`);
    }
    try {
      state.profile = await API.profile(state.username);
    } catch (e) {
      $('#profileCard').innerHTML = '<div class="empty"><b>Se nos ha caído la bandeja.</b><p>No hemos podido cargar este perfil.</p><button class="btn btn-ghost" type="button" data-reload-profile>Reintentar</button></div>';
      return;
    }
    if (!state.profile) { showMessage('Aquí no se ha sentado nadie.', 'Ese usuario no existe o ha eliminado su cuenta.'); return; }
    state.block = null;
    if (state.signed && !state.profile.is_me) {
      try {
        const name = state.profile.username.toLowerCase();
        state.block = (await API.myBlocks()).find((b) => b.username.toLowerCase() === name)?.kind || null;
      } catch (e) { /* sin estado de bloqueo */ }
    }
    renderCard();
    $('#profilePosts').hidden = false;
    loadPosts();
  }

  /* ---------- Edición ---------- */
  const dlg = $('#profileDialog');
  const form = $('#profileForm');
  $('#accentPicker').innerHTML = ACCENTS.map((a) => `<label class="swatch" style="--c:var(--${a})"><input type="radio" name="accent" value="${a}"><span class="sr">${a}</span></label>`).join('');

  function updateBioCount() {
    $('#bioCount').textContent = `${form.elements.bio.value.length}/160`;
  }

  function openEdit() {
    const p = state.profile;
    const f = form.elements;
    f.display_name.value = p.display_name || '';
    f.pronouns.value = p.pronouns || '';
    f.bio.value = p.bio || '';
    f.location.value = p.location || '';
    f.website.value = p.website || '';
    $$('[name=accent]').forEach((r) => { r.checked = r.value === (p.accent || 'tomato'); });
    $('[data-photo-remove]').hidden = !p.avatar_path;
    $('#profileError').textContent = '';
    updateBioCount();
    dlg.showModal();
    f.display_name.focus();
  }

  form.addEventListener('input', (e) => { if (e.target.name === 'bio') updateBioCount(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const err = $('#profileError');
    const website = normalizeWebsite(f.website.value);
    if (website === undefined) { err.textContent = ERRORS.INVALID_WEBSITE; f.website.focus(); return; }
    const data = {
      display_name: f.display_name.value.trim() || null,
      bio: f.bio.value.trim() || null,
      pronouns: f.pronouns.value.trim() || null,
      location: f.location.value.trim() || null,
      website,
      accent: form.querySelector('[name=accent]:checked')?.value || null,
    };
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await API.setProfile(data);
      Object.assign(state.profile, data);
      dlg.close();
      renderCard();
      toast('Perfil actualizado.');
    } catch (x) {
      err.textContent = ERRORS[x.message] || 'No se ha podido guardar. Inténtalo de nuevo.';
    } finally {
      btn.disabled = false;
    }
  });

  // Cerrar con [data-close] o con un clic que empiece y acabe fuera de la caja.
  let startedOutside = false;
  const outside = (e) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dlg.addEventListener('mousedown', (e) => { startedOutside = e.target === dlg && outside(e); });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || (e.target === dlg && startedOutside && outside(e))) dlg.close();
    startedOutside = false;
  });

  /* ---------- Acciones ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target;
    const kind = t.closest('[data-kind]');
    if (kind) {
      state.kind = kind.dataset.kind;
      $$('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b === kind));
      loadPosts();
    } else if (t.closest('[data-reload]')) loadPosts();
    else if (t.closest('[data-reload-profile]')) loadProfile();
    else if (t.closest('[data-profile-edit]')) openEdit();
    else if (t.closest('[data-photo-remove]')) savePhoto(null);
    else if (t.closest('[data-cover-remove]')) saveCover(null);
    else if (t.closest('[data-follow-profile]')) toggleFollow(t.closest('[data-follow-profile]'));
    else if (t.closest('[data-profile-more]')) {
      const b = t.closest('[data-profile-more]');
      const menu = b.nextElementSibling;
      menu.hidden = !menu.hidden;
      b.setAttribute('aria-expanded', String(!menu.hidden));
    } else if (t.closest('[data-block]')) setBlock(t.closest('[data-block]').dataset.block);
    else {
      const menu = $('.profile-menu');
      if (menu && !menu.hidden && !t.closest('.profile-more')) { menu.hidden = true; $('[data-profile-more]').setAttribute('aria-expanded', 'false'); }
    }
  });
  document.addEventListener('keydown', (e) => {
    const menu = $('.profile-menu');
    if (e.key === 'Escape' && menu && !menu.hidden) { menu.hidden = true; $('[data-profile-more]').focus(); }
  });

  async function setBlock(kind) {
    const p = state.profile;
    const name = `@${p.username}`;
    try {
      await API.setBlock(p.username, kind);
      state.block = kind === 'none' ? null : kind;
      if (kind === 'block' && p.is_following) { p.is_following = false; p.followers = Math.max(0, (p.followers || 0) - 1); }
      renderCard();
      toast({ mute: `Has silenciado a ${name}.`, block: `Has bloqueado a ${name}.`, none: `Vuelves a ver a ${name}.` }[kind]);
    } catch (e) {
      toast(e.message === 'BANNED' ? 'Tu cuenta está suspendida.' : 'No se ha podido completar.');
    }
  }

  async function toggleFollow(btn) {
    if (!state.signed) { location.href = 'index.html?entrar=1'; return; }
    const p = state.profile;
    const next = !p.is_following;
    btn.disabled = true;
    try {
      await API.follow(p.username, next);
      p.is_following = next;
      p.followers = Math.max(0, (p.followers || 0) + (next ? 1 : -1));
      renderCard();
      const name = p.display_name || p.username;
      toast(next ? `Ahora sigues a ${name}.` : `Has dejado de seguir a ${name}.`);
    } catch (e) {
      btn.disabled = false;
      toast(e.message === 'BANNED' ? 'Tu cuenta está suspendida.' : e.message === 'BLOCKED' ? 'No puedes seguir a esta cuenta.' : 'No se ha podido completar.');
    }
  }

  async function savePhoto(path) {
    try {
      await API.setAvatar(path);
      state.profile.avatar_path = path;
      $('[data-photo-remove]').hidden = !path;
      renderCard();
      toast(path ? 'Foto actualizada.' : 'Foto eliminada.');
    } catch (e) { toast('No se ha podido cambiar la foto.'); }
  }

  async function saveCover(path) {
    try {
      await API.setCover(path);
      state.profile.cover_path = path;
      renderCard();
      toast(path ? 'Portada actualizada.' : 'Portada eliminada.');
    } catch (e) { toast('No se ha podido cambiar la portada.'); }
  }

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'photoInput' && e.target.id !== 'coverInput') return;
    const file = e.target.files[0];
    if (!file) return;
    const problem = imageError(file);
    if (problem) { toast(problem); e.target.value = ''; return; }
    const isCover = e.target.id === 'coverInput';
    let path;
    try { path = await FP.upload(file); } catch (x) { toast(x.message.replace(/^UPLOAD: /, '')); e.target.value = ''; return; }
    if (isCover) saveCover(path); else savePhoto(path);
  });

  $('#more').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    await loadPosts(true);
    b.disabled = false;
  });

  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('foropayos.theme', next); } catch (e) { /* sin persistencia */ }
  });

  if (!API.configured) {
    showMessage('Estamos colocando las sillas.', 'El foro abrirá muy pronto.');
  } else {
    let lastUser;
    API.onAuth((event, session) => {
      const uid = session?.user?.id || null;
      state.signed = !!uid;
      if (uid !== lastUser) { lastUser = uid; loadProfile(); }
    });
  }
})();
