(() => {
  'use strict';

  const CATS = {
    juegos: ['Videojuegos', '--sky'], tech: ['Tecnología', '--lilac'], motor: ['Motor', '--orange'],
    deporte: ['Deportes', '--lime'], cine: ['Cine y series', '--pink'], cocina: ['Cocina', '--mustard'],
    musica: ['Música', '--teal'], barra: ['La Barra', '--tomato'],
  };
  const PAGE = 20;
  const state = {
    signed: false, hidden: new Set(), mode: 'trend', hours: 168,
    tag: new URLSearchParams(location.search).get('tag'),
    posts: [], hasMore: false, requestId: 0,
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const { esc, fmt, plural, ago, avatar, userLink, linkText, imageHTML } = FP;

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  const ICON = {
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    link: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
  };

  const voteHTML = (p) => `
    <button type="button" data-vote="1" aria-pressed="${p.my_vote === 1}" aria-label="Votar a favor">${ICON.up}</button>
    <span class="score">${fmt(p.score)}</span>
    <button type="button" data-vote="-1" aria-pressed="${p.my_vote === -1}" aria-label="Votar en contra">${ICON.down}</button>`;

  function postHTML(p, i) {
    const [name, color] = CATS[p.category_id] || CATS.barra;
    const url = `index.html?hilo=${encodeURIComponent(p.id)}`;
    return `<article class="post" data-id="${esc(p.id)}" style="--c:var(${color});animation-delay:${Math.min(i, 8) * 30}ms">
      <div class="post-rank" aria-label="Puesto ${i + 1}">${i + 1}</div>
      <div>
        <div class="post-meta">${avatar(p.author, p.author_avatar)}${userLink(p.author, p.author_name)}<span>· ${ago(p.created_at)}</span>${p.edited_at ? '<span class="edited">editado</span>' : ''}<span class="tag">${esc(name)}</span></div>
        ${p.title ? `<a class="post-title" href="${url}">${esc(p.title)}</a>` : ''}
        <p class="post-text${p.title ? '' : ' post-main'}">${linkText(esc(p.body))}</p>
        ${p.image_path ? imageHTML(p.image_path) : ''}
        <div class="post-actions">
          <span class="vote-group" style="display:contents">${voteHTML(p)}</span>
          <a href="${url}" aria-label="${plural(p.reply_count, 'respuesta', 'respuestas')}">${ICON.chat}${fmt(p.reply_count)}</a>
          <span class="spacer"></span>
          <button type="button" data-share aria-label="Copiar enlace">${ICON.link}</button>
        </div>
      </div>
    </article>`;
  }

  function renderPosts(html) {
    $('#posts').innerHTML = html ?? (state.posts.length
      ? state.posts.filter((p) => !state.hidden.has(p.author)).map(postHTML).join('')
      : `<div class="empty"><b>${state.tag ? 'Nadie ha usado esa etiqueta.' : 'Por aquí todo tranquilo.'}</b><p>${state.hours < 720 ? 'Prueba con un periodo más largo o' : 'Puedes ser'} ${state.hours < 720 ? 'abre' : 'la primera persona en abrir'} un hilo en la portada.</p></div>`);
    $('#more').hidden = !state.hasMore;
  }

  function renderTag() {
    $('#tagBar').hidden = !state.tag;
    if (state.tag) $('#tagName').textContent = `#${state.tag.replace(/^#/, '')}`;
  }

  async function load(append = false) {
    if (!API.configured) {
      renderPosts('<div class="empty"><b>Estamos colocando las sillas.</b><p>El foro abrirá muy pronto.</p></div>');
      return;
    }
    const req = ++state.requestId;
    if (!append) { state.posts = []; state.hasMore = false; renderPosts('<div class="skeleton"></div>'.repeat(4)); }
    try {
      const rows = await API.trending({
        mode: state.mode, hours: state.hours, tag: state.tag,
        limit: PAGE + 1, offset: append ? state.posts.length : 0,
      });
      if (req !== state.requestId) return;
      state.hasMore = rows.length > PAGE;
      const page = rows.slice(0, PAGE);
      const seen = new Set(state.posts.map((p) => p.id));
      state.posts = append ? [...state.posts, ...page.filter((p) => !seen.has(p.id))] : page;
      renderPosts();
    } catch (e) {
      if (req !== state.requestId) return;
      if (append) toast('No se han podido cargar más.');
      else renderPosts('<div class="empty"><b>Se nos ha caído la bandeja.</b><p>No hemos podido cargar las tendencias.</p><button class="btn btn-ghost" type="button" data-reload>Reintentar</button></div>');
    }
  }

  async function loadTopics() {
    if (!API.configured) return;
    let rows = [];
    try { rows = await API.topics(state.hours); } catch (e) { /* el panel queda vacío */ }
    const current = state.tag?.replace(/^#/, '').toLowerCase();
    $('#topics').innerHTML = rows.length
      ? rows.map((t) => `<li><a href="tendencias.html?tag=${encodeURIComponent(t.tag)}"${t.tag === current ? ' aria-current="true"' : ''}><b>#${esc(t.tag)}</b><small>${plural(t.threads, 'publicación', 'publicaciones')}</small></a></li>`).join('')
      : '<li class="no-replies">Escribe un #hashtag en tu hilo y estrena la lista.</li>';
  }

  function loadLeaders() {
    if (!API.configured) return;
    API.leaders().then((list) => {
      $('#leaders').innerHTML = list.length
        ? list.map((l, i) => `<li><span class="rank">${i + 1}</span>${avatar(l.username, l.avatar_path)}<div>${userLink(l.username, l.display_name)}</div><span class="karma">${fmt(l.points)}</span></li>`).join('')
        : '<li class="no-replies">El puesto número uno sigue libre.</li>';
    }).catch(() => {});
  }

  const voting = new Set();
  async function vote(card, dir) {
    if (!state.signed) { location.href = 'index.html?entrar=1'; return; }
    const p = state.posts.find((x) => x.id === card.dataset.id);
    if (voting.has(p.id)) return; // Evita que dos clics rápidos lleguen desordenados.
    voting.add(p.id);
    const prev ={ score: p.score, my_vote: p.my_vote };
    const next = p.my_vote === dir ? 0 : dir;
    const group = card.querySelector('.vote-group');
    p.score += next - p.my_vote;
    p.my_vote = next;
    group.innerHTML = voteHTML(p);
    try {
      Object.assign(p, await API.voteThread(p.id, next));
    } catch (e) {
      Object.assign(p, prev);
      toast(e.message === 'RATE_LIMIT' ? 'Vas muy rápido. Espera un rato.' : e.message === 'BANNED' ? 'Tu cuenta está suspendida.' : 'No se ha podido guardar el voto.');
    } finally {
      voting.delete(p.id);
    }
    group.innerHTML = voteHTML(p);
  }

  document.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-reload]')) { load(); return; }

    const mode = t.closest('[data-mode]');
    if (mode) {
      state.mode = mode.dataset.mode;
      $$('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b === mode));
      load();
      return;
    }
    const hours = t.closest('[data-hours]');
    if (hours) {
      state.hours = Number(hours.dataset.hours);
      $$('[data-hours]').forEach((b) => b.setAttribute('aria-pressed', b === hours));
      load();
      loadTopics();
      return;
    }
    const card = t.closest('.post');
    if (!card) return;
    const v = t.closest('[data-vote]');
    if (v) { vote(card, Number(v.dataset.vote)); return; }
    if (t.closest('[data-share]')) {
      const url = new URL(`index.html?hilo=${card.dataset.id}`, location.href).href;
      try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } catch (x) { toast(url); }
    }
  });

  $('#more').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    await load(true);
    b.disabled = false;
  });

  $('#clearTag').addEventListener('click', () => {
    state.tag = null;
    history.replaceState(null, '', location.pathname);
    renderTag();
    load();
    loadTopics();
  });

  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('foropayos.theme', next); } catch (e) { /* sin persistencia */ }
  });

  renderTag();
  if (API.configured) {
    let lastUser;
    API.onAuth((event, session) => {
      const uid = session?.user?.id || null;
      state.signed = !!uid;
      if (uid !== lastUser) {
        lastUser = uid;
        state.hidden = new Set();
        load();
        if (uid) API.myBlocks().then((l) => { state.hidden = new Set(l.map((b) => b.username)); if (state.posts.length) renderPosts(); }).catch(() => {});
      }
    });
    loadTopics();
    loadLeaders();
  } else {
    load();
  }
})();
