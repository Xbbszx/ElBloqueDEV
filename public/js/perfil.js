(() => {
  'use strict';
  const { esc, fmt, plural, ago, avatar, linkText, imageError } = FP;
  const BADGES = {
    fundador: 'Socio fundador', habitual: 'Cliente habitual', abridor: 'Abridor de hilos',
    tertuliano: 'Tertuliano', dueno: 'Dueño de la barra',
  };
  const PAGE = 20;
  const ROLES = { admin: 'Administración', moderator: 'Moderación' };
  const CATS = {
    juegos: ['Videojuegos', '--sky'], tech: ['Tecnología', '--lilac'], motor: ['Motor', '--orange'],
    deporte: ['Deportes', '--lime'], cine: ['Cine y series', '--pink'], cocina: ['Cocina', '--mustard'],
    musica: ['Música', '--teal'], barra: ['La Barra', '--tomato'],
  };
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const state = {
    username: new URLSearchParams(location.search).get('u'),
    profile: null, signed: false, kind: 'threads', posts: [], hasMore: false, requestId: 0,
  };

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  function showMessage(title, text) {
    $('#profileCard').innerHTML = `<div class="empty"><b>${esc(title)}</b><p>${esc(text)}</p></div>`;
    $('#profilePosts').hidden = true;
  }

  function renderCard(editing = false) {
    const p = state.profile;
    const since = new Date(p.created_at).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
    const bio = editing
      ? `<form id="bioForm" class="bio-form">
           <label class="sr" for="bioInput">Tu biografía</label>
           <textarea id="bioInput" name="bio" rows="3" maxlength="160" placeholder="Cuéntanos algo de ti">${esc(p.bio || '')}</textarea>
           <div class="bio-actions">
             <button class="btn btn-ghost" type="button" data-bio-cancel>Cancelar</button>
             <button class="btn btn-primary" type="submit">Guardar</button>
           </div>
         </form>`
      : `<p class="profile-bio">${p.bio ? esc(p.bio) : (p.is_me ? 'Aún no has escrito tu biografía.' : 'Sin biografía todavía.')}</p>
         ${p.is_me ? '<button class="link-btn" type="button" data-bio-edit>Editar biografía</button>' : ''}`;
    $('#profileCard').innerHTML = `
      <div class="profile-head">
        ${avatar(p.username, p.avatar_path)}
        <div>
          <h1>${esc(p.username)}</h1>
          <p class="profile-meta">${ROLES[p.role] ? `<span class="tag" style="--c:var(--mustard)">${ROLES[p.role]}</span>` : ''}<span>En la mesa desde ${esc(since)}</span></p>
          ${p.badges?.length ? `<p class="badges">${p.badges.map((b) => `<span class="badge">${esc(BADGES[b] || b)}</span>`).join('')}</p>` : ''}
        </div>
      </div>
      ${p.is_me ? '' : `<button class="btn ${p.is_following ? 'btn-ghost' : 'btn-primary'} follow-btn" type="button" data-follow-profile aria-pressed="${!!p.is_following}">${p.is_following ? 'Siguiendo' : 'Seguir'}</button>`}
      ${p.is_me ? `<div class="photo-tools">
        <label class="link-btn photo-label">Cambiar foto<input class="sr" id="photoInput" type="file" accept="image/jpeg,image/png,image/webp,image/gif"></label>
        ${p.avatar_path ? '<button class="link-btn" type="button" data-photo-remove>Quitar foto</button>' : ''}
      </div>` : ''}
      <div class="profile-bio-wrap">${bio}</div>
      <dl class="stats">
        <div><dt>Hilos</dt><dd>${fmt(p.threads)}</dd></div>
        <div><dt>Respuestas</dt><dd>${fmt(p.replies)}</dd></div>
        <div><dt>Puntos</dt><dd>${fmt(p.points)}</dd></div>
        <div><dt>Seguidores</dt><dd data-stat="followers">${fmt(p.followers || 0)}</dd></div>
        <div><dt>Siguiendo</dt><dd data-stat="following">${fmt(p.following || 0)}</dd></div>
      </dl>`;
    if (editing) $('#bioInput').focus();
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
    document.title = `${state.profile.username} · Foropayos`;
    renderCard();
    $('#profilePosts').hidden = false;
    loadPosts();
  }

  document.addEventListener('click', (e) => {
    const t = e.target;
    const kind = t.closest('[data-kind]');
    if (kind) {
      state.kind = kind.dataset.kind;
      $$('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b === kind));
      loadPosts();
    } else if (t.closest('[data-reload]')) loadPosts();
    else if (t.closest('[data-reload-profile]')) loadProfile();
    else if (t.closest('[data-bio-edit]')) renderCard(true);
    else if (t.closest('[data-bio-cancel]')) renderCard();
    else if (t.closest('[data-photo-remove]')) savePhoto(null);
    else if (t.closest('[data-follow-profile]')) toggleFollow(t.closest('[data-follow-profile]'));
  });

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
      toast(next ? `Ahora sigues a ${p.username}.` : `Has dejado de seguir a ${p.username}.`);
    } catch (e) {
      btn.disabled = false;
      toast(e.message === 'BANNED' ? 'Tu cuenta está suspendida.' : 'No se ha podido completar.');
    }
  }

  async function savePhoto(path) {
    try {
      await API.setAvatar(path);
      state.profile.avatar_path = path;
      renderCard();
      toast(path ? 'Foto actualizada.' : 'Foto eliminada.');
    } catch (e) { toast('No se ha podido cambiar la foto.'); }
  }

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'photoInput') return;
    const file = e.target.files[0];
    if (!file) return;
    const problem = imageError(file);
    if (problem) { toast(problem); e.target.value = ''; return; }
    try {
      await savePhoto(await API.upload(file));
    } catch (x) { toast('No se ha podido subir la foto.'); }
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'bioForm') return;
    e.preventDefault();
    const btn = e.target.querySelector('[type=submit]');
    btn.disabled = true;
    const bio = e.target.elements.bio.value.trim();
    try {
      await API.setBio(bio);
      state.profile.bio = bio || null;
      renderCard();
      toast('Biografía guardada.');
    } catch (x) {
      btn.disabled = false;
      toast(x.message === 'BANNED' ? 'Tu cuenta está suspendida.' : 'No se ha podido guardar.');
    }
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
