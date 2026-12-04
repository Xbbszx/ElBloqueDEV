(() => {
  'use strict';

  const CATEGORIES = [
    { id: 'juegos', name: 'Videojuegos', desc: 'Partidas, mandos y rencores', color: '--sky',
      icon: '<line x1="6" x2="10" y1="12" y2="12"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="15" x2="15.01" y1="13" y2="13"/><line x1="18" x2="18.01" y1="11" y2="11"/><rect width="20" height="12" x="2" y="6" rx="2"/>' },
    { id: 'tech', name: 'Tecnología', desc: 'Cacharros y pantallazos azules', color: '--lilac',
      icon: '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>' },
    { id: 'motor', name: 'Motor', desc: 'Gasolina, ITV y talleres', color: '--orange',
      icon: '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>' },
    { id: 'deporte', name: 'Deportes', desc: 'Aquí todos somos entrenadores', color: '--lime',
      icon: '<circle cx="12" cy="12" r="10"/><path d="m12 7 4.5 3.3-1.7 5.2H9.2l-1.7-5.2zM12 7V2M16.5 10.3l5-1.6M14.8 15.5l3 4.1M9.2 15.5l-3 4.1M7.5 10.3l-5-1.6"/>' },
    { id: 'cine', name: 'Cine y series', desc: 'Con aviso de spoilers, por favor', color: '--pink',
      icon: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4"/>' },
    { id: 'cocina', name: 'Cocina', desc: 'Recetas y crímenes culinarios', color: '--mustard',
      icon: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>' },
    { id: 'musica', name: 'Música', desc: 'Vinilos, festis y guilty pleasures', color: '--teal',
      icon: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>' },
    { id: 'barra', name: 'La Barra', desc: 'De todo y de nada en particular', color: '--tomato',
      icon: '<path d="M17 8h1a4 4 0 1 1 0 8h-1M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4ZM6 2v2M10 2v2M14 2v2"/>' },
  ];
  const catById = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

  const PAGE = 20;
  const STATS_MIN_MEMBERS = 50; // Por debajo, las cifras de portada restan más que suman.
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const ERRORS = {
    AUTH_REQUIRED: 'Tienes que entrar en tu cuenta para hacer eso.',
    BANNED: 'Tu cuenta está suspendida. Si crees que es un error, escríbenos.',
    RATE_LIMIT: 'Vas muy rápido. Espera un rato y vuelve a intentarlo.',
    LOCKED: 'Este hilo está cerrado.',
    NOT_FOUND: 'Ese contenido ya no existe.',
    FORBIDDEN: 'No tienes permiso para hacer eso.',
    ALREADY_REPORTED: 'Ya habías denunciado este contenido. Gracias.',
    USERNAME_TAKEN: 'Ese nombre ya está cogido.',
    INVALID_USERNAME: 'El nombre debe tener de 3 a 20 letras, números o guiones bajos.',
    'Invalid login credentials': 'Correo o contraseña incorrectos.',
    'Email not confirmed': 'Confirma tu correo antes de entrar. Revisa tu bandeja de entrada.',
    'Database error saving new user': 'Ese nombre no está disponible. Prueba con otro.',
    'New password should be different from the old password.': 'La contraseña nueva debe ser distinta de la anterior.',
    'Signups not allowed for this instance': 'El registro está cerrado por ahora.',
    NEW_ACCOUNT_LINKS: 'Las cuentas nuevas solo pueden poner un enlace por mensaje durante el primer día.',
    NEW_ACCOUNT_LIMIT: 'Las cuentas nuevas pueden abrir tres hilos el primer día. Vuelve mañana.',
    TOO_MANY_LINKS: 'Demasiados enlaces en un mismo mensaje.',
    DUPLICATE: 'Ese mensaje ya lo has publicado hace un momento.',
    INVALID_IMAGE: 'No se ha podido usar esa imagen.',
    INVALID_POLL: 'La encuesta necesita de 2 a 4 opciones, de hasta 60 caracteres.',
    MFA_REQUIRED: 'Falta tu código de verificación en dos pasos. Pulsa «Entrar» y escríbelo.',
    MFA_SETUP_REQUIRED: 'Para moderar tienes que activar la verificación en dos pasos en «Mi cuenta».',
    BLOCKED: 'No puedes hacer eso: hay un bloqueo entre esta cuenta y la tuya.',
    BLOCKED_TERM: 'Tu mensaje lleva una palabra o una web que no se permiten en Foropayos.',
    'Invalid TOTP code entered': 'Ese código no vale. Mira la app y escribe el que sale ahora.',
    'A user with this email address has already been registered': 'Ese correo ya lo usa otra cuenta.',
  };
  // Contraseñas nuevas largas: una frase de varias palabras es más fácil de recordar y más difícil de adivinar.
  const MIN_PASSWORD = 12;
  const PASSWORD_HINT = 'La contraseña debe tener al menos 12 caracteres. Una frase de varias palabras sirve.';
  // Tras 5 fallos seguidos al entrar, espera creciente (30 s, 1 min, 2 min… hasta 15 min).
  // Supabase además limita los intentos por conexión; esto evita machacar el botón desde aquí.
  function loginFailed() {
    const s = FP.storeGet('loginFails', { n: 0, until: 0 });
    s.n += 1;
    if (s.n >= 5) s.until = Date.now() + Math.min(30000 * 2 ** (s.n - 5), 15 * 60000);
    FP.storeSet('loginFails', s);
  }
  function loginWait() {
    const ms = FP.storeGet('loginFails', { until: 0 }).until - Date.now();
    if (ms <= 0) return '';
    const s = Math.ceil(ms / 1000);
    return s < 60 ? `${s} segundos` : `${Math.ceil(s / 60)} minutos`;
  }
  function errorText(e) {
    const msg = (e && e.message) || '';
    if (ERRORS[msg]) return ERRORS[msg];
    if (/rate limit|too many|for security purposes/i.test(msg)) return ERRORS.RATE_LIMIT;
    if (/captcha/i.test(msg)) return 'Completa la verificación e inténtalo de nuevo.';
    if (/row-level security|violates/i.test(msg)) return 'Has subido demasiadas imágenes. Espera un rato.';
    if (/exceeded|too large|mime/i.test(msg)) return 'Esa imagen no es válida o pasa de 2 MB.';
    if (msg.startsWith('UPLOAD: ')) return msg.slice(8);
    if (/^(Solo se admiten|Los GIF|Esa imagen|Las fotos HEIC)/.test(msg)) return msg;
    if (/insufficient_aal|aal2/i.test(msg)) return ERRORS.MFA_REQUIRED;
    if (/reauthenticat/i.test(msg)) return 'Por seguridad, sal y vuelve a entrar antes de cambiar la contraseña.';
    if (/totp|invalid.*code|challenge/i.test(msg)) return ERRORS['Invalid TOTP code entered'];
    if (/password/i.test(msg)) return 'Esa contraseña no es válida. Prueba con otra más larga y difícil de adivinar.';
    if (/email address|invalid format/i.test(msg)) return 'Ese correo no parece válido.';
    if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.';
    // Nunca se enseña el detalle interno: llega al equipo en «Fallos» del panel.
    console.error('[Foropayos] Error sin traducir:', e);
    window.FPMonitor?.server(msg, e?.stack);
    return 'Algo ha fallado. Inténtalo de nuevo en un momento; si sigue pasando, avísanos.';
  }

  const state = {
    me: null, sort: 'hot', cat: null, q: '', single: null,
    threads: [], hasMore: false, loading: true, error: false, stats: null, poll: null,
    open: new Set(), replies: {}, requestId: 0, reportTarget: null,
    feed: 'all', saved: new Set(), polls: {},
    extras: {}, pendingImg: {}, replySort: {}, seen: FP.storeGet('seen', {}), editing: null,
    quoting: {}, mfaPending: false, blocks: new Map(), blockList: [], showMuted: new Set(), threadFollows: new Set(), flash: location.hash.startsWith('#r-') ? location.hash.slice(3) : null, flashed: false,
  };

  /* ---------- Utilidades ---------- */
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const { esc, fmt, plural, ago, avatar, userLink, linkText, plain, imageHTML, imageError, storeGet, storeSet } = FP;
  const isStaffRole = () => !!state.me && ['moderator', 'admin'].includes(state.me.role);
  // El equipo solo modera con la verificación en dos pasos hecha (el servidor lo exige igual).
  const isStaff = () => isStaffRole() && state.me.aal === 'aal2';
  const findThread = (id) => state.threads.find((t) => t.id === id);

  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    // Un diálogo modal tapa todo lo que esté fuera de él, así que el aviso va dentro.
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

  function requireAuth() {
    if (!API.configured) { toast('El foro todavía no está conectado.'); return false; }
    if (state.me) return true;
    openAuth(state.mfaPending ? 'mfa' : 'login');
    return false;
  }

  /* ---------- Plantillas ---------- */
  const ICON = {
    up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/></svg>',
  };

  // Las publicaciones rápidas no tienen título: se usa el principio del texto.
  const titleOf = (t) => t.title || plain(t.body).replace(/\s+/g, ' ').slice(0, 70);

  function voteHTML(t) {
    return `
      <button class="up" type="button" data-vote="1" aria-pressed="${t.my_vote === 1}" aria-label="Votar a favor">${ICON.up}</button>
      <span class="score">${fmt(t.score)}</span>
      <button class="down" type="button" data-vote="-1" aria-pressed="${t.my_vote === -1}" aria-label="Votar en contra">${ICON.down}</button>`;
  }

  const act = (action, label, extra = '') => `<button type="button" class="act ${extra}" data-act="${action}">${label}</button>`;

  function quoteHTML(rep) {
    if (!rep.quote_id) return '';
    if (!rep.quote_excerpt) return '<blockquote class="quote quote-gone">Mensaje retirado</blockquote>';
    return `<a class="quote" href="#r-${esc(rep.quote_id)}"><b>${esc(rep.quote_author_name || rep.quote_author)}</b><span>${esc(plain(rep.quote_excerpt))}</span></a>`;
  }

  const REACTIONS = [['hilazo', '¡Hilazo!'], ['salseo', 'Salseo'], ['risas', 'Me parto']];

  function reactionsHTML(threadId, target) {
    const list = state.extras[threadId]?.reactions;
    if (!list) return '';
    return `<div class="reacts">${REACTIONS.map(([key, label]) => {
      const r = list.find((x) => x.target === target && x.reaction === key);
      return `<button type="button" class="react" data-react="${key}" data-target="${esc(target)}" aria-pressed="${!!r?.mine}">${label}${r ? ` <b>${fmt(r.n)}</b>` : ''}</button>`;
    }).join('')}</div>`;
  }

  function threadPollHTML(t) {
    const p = state.polls[t.id] ?? state.extras[t.id]?.poll;
    if (!p) return '';
    const voted = p.my_vote !== null;
    const total = voted ? p.options.reduce((s, o) => s + o.votes, 0) : 0;
    return `<div class="panel-poll thread-poll">${p.options.map((o) => {
      const pct = voted && total ? Math.round((o.votes / total) * 100) : 0;
      return `<button class="poll-opt" type="button" data-tpoll="${esc(o.id)}" aria-pressed="${p.my_vote === o.id}"><span class="bar" style="--w:${pct}%"></span><span>${esc(o.label)}</span>${voted ? `<span>${pct}%</span>` : ''}</button>`;
    }).join('')}<p class="poll-total">${voted ? plural(total, 'voto', 'votos') : 'Vota para ver los resultados'}</p></div>`;
  }

  const editedTag = (x) => (x.edited_at ? '<span class="edited">editado</span>' : '');

  function replyHTML(rep, t) {
    if (state.blocks.has(rep.author) && !state.showMuted.has(rep.id)) {
      return `<div class="reply muted-reply" id="r-${esc(rep.id)}" data-reply-id="${esc(rep.id)}"><p>Respuesta de una cuenta que has ${state.blocks.get(rep.author) === 'block' ? 'bloqueado' : 'silenciado'}. <button type="button" class="link-btn" data-act="show-muted">Mostrar</button></p></div>`;
    }
    const actions = [];
    if (rep.is_mine && !rep.hidden && (!t.locked || isStaff())) actions.push(act('edit-reply', 'Editar'));
    if (state.me && !rep.hidden && (!t.locked || isStaff())) actions.push(act('quote-reply', 'Citar'));
    if (state.me && !rep.is_mine && !rep.hidden) actions.push(act('report-reply', 'Denunciar'));
    if (rep.is_mine && !rep.hidden) actions.push(act('delete-reply', 'Eliminar'));
    if (isStaff()) actions.push(act(rep.hidden ? 'unhide-reply' : 'hide-reply', rep.hidden ? 'Restaurar' : 'Ocultar'));
    if (isStaff() && rep.image_path) actions.push(act('mod-image-reply', 'Quitar foto'));
    return `<div class="reply${rep.hidden ? ' is-hidden' : ''}${rep.id === state.flash ? ' flash' : ''}" id="r-${esc(rep.id)}" data-reply-id="${esc(rep.id)}">${avatar(rep.author, rep.author_avatar)}<div class="reply-body">
      <header>${userLink(rep.author, rep.author_name)}<span>${ago(rep.created_at)}</span>${editedTag(rep)}</header>
      ${quoteHTML(rep)}
      <p>${linkText(esc(rep.body))}</p>
      ${rep.image_path ? imageHTML(rep.image_path) : ''}
      <div class="reply-tools">
        <span class="rvote">
          <button type="button" data-rvote="1" aria-pressed="${rep.my_vote === 1}" aria-label="Votar a favor">${ICON.up}</button>
          <span>${fmt(rep.score || 0)}</span>
          <button type="button" data-rvote="-1" aria-pressed="${rep.my_vote === -1}" aria-label="Votar en contra">${ICON.down}</button>
        </span>
        ${rep.hidden ? '' : reactionsHTML(t.id, rep.id)}
      </div>
      ${actions.length ? `<div class="acts">${actions.join('')}</div>` : ''}</div></div>`;
  }

  function repliesHTML(t) {
    const reps = state.replies[t.id];
    let list;
    if (reps === undefined) list = '<p class="no-replies">Cargando respuestas…</p>';
    else if (reps === null) list = `<p class="no-replies">No se han podido cargar. <button type="button" class="link-btn" data-act="retry-replies">Reintentar</button></p>`;
    else if (!reps.length) list = '<p class="no-replies">Nadie ha contestado todavía. Rompe el hielo.</p>';
    else {
      const best = state.replySort[t.id] === 'best';
      const sorted = best ? [...reps].sort((a, b) => (b.score || 0) - (a.score || 0)) : reps;
      const sortBar = reps.length > 1 ? `<div class="reply-sort" role="group" aria-label="Ordenar respuestas">
        <button type="button" class="act" data-reply-sort="old" aria-pressed="${!best}">Por orden</button>
        <button type="button" class="act" data-reply-sort="best" aria-pressed="${best}">Mejores</button>
      </div>` : '';
      list = sortBar + sorted.map((r) => replyHTML(r, t)).join('');
    }

    let form;
    if (t.locked && !isStaff()) form = '<p class="no-replies"><b>Hilo cerrado.</b> Ya no admite respuestas.</p>';
    else if (!state.me) form = `<p class="no-replies"><button type="button" class="link-btn" data-act="login">Entra en tu cuenta</button> para responder.</p>`;
    else form = `${state.quoting[t.id] ? `<div class="quoting">
          <span>Citando a <b>${esc(state.quoting[t.id].author)}</b>: ${esc(plain(state.quoting[t.id].body).slice(0, 80))}</span>
          <button type="button" class="act" data-act="cancel-quote">Quitar</button>
        </div>` : ''}${state.pendingImg[t.id] ? `<div class="quoting">
          <span>Imagen: <b>${esc(state.pendingImg[t.id].name)}</b></span>
          <button type="button" class="act" data-act="remove-image">Quitar</button>
        </div>` : ''}<form class="reply-form" data-reply>
        <label class="sr" for="reply-${esc(t.id)}">Tu respuesta</label>
        <textarea id="reply-${esc(t.id)}" name="text" rows="1" maxlength="2000" placeholder="Di la tuya… usa @ para mencionar" required>${esc(storeGet(`draft.r.${t.id}`, ''))}</textarea>
        <label class="attach" title="Añadir imagen"><span class="sr">Añadir imagen</span><input class="sr" type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-reply-image><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/></svg></label>
        <button class="btn btn-primary" type="submit">Responder</button>
      </form>`;
    return `<div class="replies">${list}${form}</div>`;
  }

  function threadHTML(t, i = 0) {
    const cat = catById[t.category_id] || CATEGORIES[7];
    const isOpen = state.open.has(t.id);
    const actions = [];
    if (state.me && !t.is_mine && !t.hidden) actions.push(act('follow-thread', state.threadFollows.has(t.id) ? 'Dejar de seguir' : 'Seguir hilo'));
    if (state.me && !t.is_mine) actions.push(act('report-thread', 'Denunciar'));
    if (t.is_mine && !t.hidden && (!t.locked || isStaff())) actions.push(act('edit-thread', 'Editar'));
    if (t.is_mine && !t.hidden) actions.push(act('delete-thread', 'Eliminar'));
    if (isStaff()) {
      actions.push(act(t.pinned ? 'unpin' : 'pin', t.pinned ? 'Desfijar' : 'Fijar'));
      actions.push(act(t.locked ? 'unlock' : 'lock', t.locked ? 'Abrir' : 'Cerrar'));
      actions.push(act(t.hidden ? 'unhide' : 'hide', t.hidden ? 'Restaurar' : 'Ocultar'));
      if (t.image_path) actions.push(act('mod-image', 'Quitar foto'));
    }
    const fresh = t.id in state.seen ? t.reply_count - state.seen[t.id] : 0;
    const saved = state.saved.has(t.id);
    const face = avatar(t.author, t.author_avatar);
    const profile = /^[A-Za-z0-9_]{3,20}$/.test(t.author) ? `perfil.html?u=${encodeURIComponent(t.author)}` : null;
    return `
    <article class="thread${isOpen ? ' open' : ''}${t.hidden ? ' is-hidden' : ''}${t.title ? '' : ' no-title'}" data-id="${esc(t.id)}" style="--c:var(${cat.color});animation-delay:${Math.min(i, 8) * 35}ms">
      <div class="t-side">${profile ? `<a href="${profile}" tabindex="-1" aria-hidden="true">${face}</a>` : face}</div>
      <div class="t-main">
        <div class="thread-meta">
          ${userLink(t.author, t.author_name)}<span>· ${ago(t.created_at)}</span>${editedTag(t)}
          <button class="tag" type="button" data-filter="${esc(cat.id)}">${esc(cat.name)}</button>
          ${t.pinned ? '<span class="pin">Fijado</span>' : ''}
          ${t.locked ? '<span class="pin">Cerrado</span>' : ''}
          ${t.hidden ? '<span class="pin">Oculto</span>' : ''}
          ${fresh > 0 && !isOpen ? `<span class="new-badge">${plural(fresh, 'nueva', 'nuevas')}</span>` : ''}
        </div>
        ${t.title ? `<h3><button class="thread-title" type="button" data-toggle aria-expanded="${isOpen}">${esc(t.title)}</button></h3>` : ''}
        <p class="excerpt">${linkText(esc(t.body))}</p>
        ${t.image_path ? imageHTML(t.image_path) : ''}
        ${threadPollHTML(t)}
        <div class="t-actions">
          <button class="stat" type="button" data-toggle aria-expanded="${isOpen}" aria-label="${plural(t.reply_count, 'respuesta', 'respuestas')}">${ICON.chat}${fmt(t.reply_count)}</button>
          <span class="vote">${voteHTML(t)}</span>
          <button class="stat" type="button" data-bookmark aria-pressed="${saved}" aria-label="${saved ? 'Quitar de guardados' : 'Guardar'}">${ICON.bookmark}</button>
          <button class="stat" type="button" data-act="share" aria-label="Copiar enlace">${ICON.share}</button>
        </div>
        ${isOpen && actions.length ? `<div class="acts thread-acts">${actions.join('')}</div>` : ''}
        ${isOpen && !t.hidden ? reactionsHTML(t.id, t.id) : ''}
        ${isOpen ? repliesHTML(t) : ''}
      </div>
    </article>`;
  }

  /* ---------- Render ---------- */
  function renderFeed() {
    const feed = $('#feed');
    if (!API.configured) {
      feed.innerHTML = '<div class="empty"><b>Estamos colocando las sillas.</b><p>El foro abrirá muy pronto.</p></div>';
    } else if (state.feed !== 'all' && !state.me) {
      feed.innerHTML = `<div class="empty"><b>Entra para ver esto.</b><p>${state.feed === 'saved' ? 'Tus hilos guardados aparecen' : 'Lo que publica la gente que sigues aparece'} aquí cuando entras en tu cuenta.</p><button class="btn btn-primary" type="button" data-act-global="login">Entrar</button></div>`;
    } else if (!state.loading && !state.error && !state.threads.length && state.feed === 'following') {
      feed.innerHTML = '<div class="empty"><b>Aún no sigues a nadie.</b><p>Entra en el perfil de alguien y pulsa «Seguir», o mira las sugerencias de «A quién seguir».</p></div>';
    } else if (!state.loading && !state.error && !state.threads.length && state.feed === 'saved') {
      feed.innerHTML = '<div class="empty"><b>Nada guardado todavía.</b><p>Pulsa el marcador de cualquier hilo para tenerlo a mano aquí.</p></div>';
    } else if (state.loading && !state.threads.length) {
      feed.innerHTML = '<div class="skeleton"></div>'.repeat(4);
    } else if (state.error && !state.threads.length) {
      feed.innerHTML = '<div class="empty"><b>Se nos ha caído la bandeja.</b><p>No hemos podido cargar los hilos.</p><button class="btn btn-ghost" type="button" data-act-global="reload">Reintentar</button></div>';
    } else if (!state.threads.length) {
      const filtered = state.q || state.cat;
      feed.innerHTML = `<div class="empty"><b>${filtered ? 'Aquí no hay ni el camarero.' : 'Sé la primera persona en hablar.'}</b><p>${filtered ? 'Ningún hilo coincide. Prueba con otra búsqueda o abre tú el debate.' : 'La mesa está puesta y todavía no hay ningún hilo.'}</p><button class="btn btn-primary" type="button" data-open-composer>Abrir un hilo</button></div>`;
    } else {
      // Los hilos de cuentas silenciadas no salen en la lista (sí si se abren por enlace).
      feed.innerHTML = state.threads.filter((t) => state.single === t.id || !state.blocks.has(t.author)).map(threadHTML).join('');
    }
    if (state.single || state.feed !== 'all' || !state.q.trim()) $('#searchExtras').hidden = true;
    $('#more').hidden = !state.hasMore;
    $('#singleBar').hidden = !state.single;
    $('#savedBar').hidden = state.feed !== 'saved' || !!state.single;
    $('#feedHead').hidden = !!state.single || state.feed === 'saved';
    $('#catChips').hidden = !!state.single || state.feed !== 'all';
    $('#quickForm').hidden = !state.me || !!state.single || state.feed === 'saved';
  }

  function updateTabs() {
    $$('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', state.feed === 'all' && b.dataset.sort === state.sort));
    $$('[data-feed]').forEach((b) => b.setAttribute('aria-pressed', state.feed === b.dataset.feed));
  }

  // Filtrar o buscar siempre se hace sobre todo el foro.
  function leaveFeedView() {
    if (state.feed === 'all') return;
    if (state.feed === 'saved') history.replaceState(null, '', location.pathname);
    state.feed = 'all';
    updateTabs();
  }

  function rerenderCard(id, focusSel) {
    const el = $(`.thread[data-id="${CSS.escape(id)}"]`);
    const t = findThread(id);
    if (!el || !t) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = threadHTML(t).trim();
    const fresh = tpl.content.firstElementChild;
    fresh.style.animation = 'none';
    const draft = $('textarea', el)?.value;
    el.replaceWith(fresh);
    if (draft && $('textarea', fresh)) $('textarea', fresh).value = draft;
    if (focusSel) $(focusSel, fresh)?.focus();
  }

  function renderCats() {
    const counts = state.stats?.categories || {};
    $('#cats').innerHTML = CATEGORIES.map((c) => `
      <button class="cat" type="button" data-cat="${c.id}" aria-pressed="${state.cat === c.id}" style="--c:var(${c.color})">
        <span class="count">${plural(counts[c.id] || 0, 'hilo', 'hilos')}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true">${c.icon}</svg>
        <b>${esc(c.name)}</b><small>${esc(c.desc)}</small></button>`).join('');
    $('#cats').classList.toggle('filtering', !!state.cat);
    $('#clearCat').hidden = !state.cat;
    $('#catChips').innerHTML = `<button class="chip" type="button" data-cat-clear aria-pressed="${!state.cat}">Todas</button>`
      + CATEGORIES.map((c) => `<button class="chip" type="button" data-cat="${c.id}" aria-pressed="${state.cat === c.id}" style="--c:var(${c.color})">${esc(c.name)}</button>`).join('');
  }

  function renderStats() {
    const s = state.stats;
    const show = !!s && s.members >= STATS_MIN_MEMBERS;
    $('#heroStats').hidden = !show;
    if (show) {
      $('#statMembers').textContent = fmt(s.members);
      $('#statThreads').textContent = fmt(s.threads);
      $('#statReplies').textContent = fmt(s.replies);
    }
  }

  function renderPoll() {
    const p = state.poll;
    $('#pollPanel').hidden = !p;
    if (!p) return;
    $('#poll-title').textContent = p.question;
    const voted = p.my_vote !== null;
    const total = voted ? p.options.reduce((s, o) => s + o.votes, 0) : 0;
    $('#poll').innerHTML = p.options.map((o) => {
      const pct = voted && total ? Math.round((o.votes / total) * 100) : 0;
      return `<button class="poll-opt" type="button" data-poll="${esc(o.id)}" aria-pressed="${p.my_vote === o.id}">
        <span class="bar" style="--w:${pct}%"></span><span>${esc(o.label)}</span>${voted ? `<span>${pct}%</span>` : ''}</button>`;
    }).join('') + `<p class="poll-total">${voted ? plural(total, 'voto', 'votos') : 'Vota para ver cómo va la guerra'}</p>`;
  }

  function renderLeaders(list) {
    $('#leaders').innerHTML = list.length
      ? list.map((l, i) => `<li><span class="rank">${i + 1}</span>${avatar(l.username, l.avatar_path)}<div>${userLink(l.username, l.display_name)}</div><span class="karma">${fmt(l.points)}</span></li>`).join('')
      : '<li class="no-replies">El puesto número uno sigue libre.</li>';
  }

  function renderTicker(threads) {
    const box = $('#tickerBox');
    box.hidden = threads.length < 3;
    if (box.hidden) return;
    const items = threads.map((t) => `<a class="ticker-item" href="?hilo=${esc(t.id)}">${esc(titleOf(t))}</a>`).join('');
    const group = (hidden) => `<div class="ticker-group"${hidden ? ' aria-hidden="true"' : ''}>${hidden ? items.replaceAll('<a ', '<a tabindex="-1" ') : items}${items.replaceAll('<a ', '<a tabindex="-1" ').repeat(2)}</div>`;
    $('#ticker').innerHTML = group(false) + group(true);
  }

  function renderUser() {
    const signed = !!state.me;
    $('#loginBtn').hidden = signed;
    $('#accountBtn').hidden = !signed;
    if (signed) {
      const myName = state.me.display_name || state.me.username;
      $('#accountBtn').innerHTML = `${avatar(state.me.username, state.me.avatar_path)}<span class="hide-sm">${esc(myName)}</span>`;
      $('#accountName').textContent = `${myName} (@${state.me.username})`;
      $('#profileLink').href = `perfil.html?u=${encodeURIComponent(state.me.username)}`;
      $('#reportsBtn').hidden = !isStaff();
      $('#adminLink').hidden = !isStaffRole();
      renderSecurity();
    }
    const banned = signed && state.me.is_banned;
    $('#banBar').hidden = !banned;
    if (banned) $('#banBar').innerHTML = banHTML(state.me);
    $('#heroSignup').hidden = signed;
    document.body.classList.toggle('signed-in', signed);
    if (signed) {
      $('#quickAvatar').innerHTML = avatar(state.me.username, state.me.avatar_path);
      $('#quickBody').placeholder = `¿Qué se cuece, ${state.me.display_name || state.me.username}?`;
    }
  }

  function renderFollow(list) {
    $('#followPanel').hidden = !list.length;
    $('#follow').innerHTML = list.map((u) => `<li>${avatar(u.username, u.avatar_path)}<div>${userLink(u.username, u.display_name)}${u.bio ? `<small>${esc(u.bio)}</small>` : ''}</div>
      <button class="btn btn-ghost btn-sm" type="button" data-follow="${esc(u.username)}" aria-pressed="false">Seguir</button></li>`).join('');
  }

  const setSavedBtn = (b, on) => {
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', on ? 'Quitar de guardados' : 'Guardar');
  };

  /* ---------- Datos ---------- */
  async function loadThreads({ append = false } = {}) {
    if (!API.configured) { state.loading = false; renderFeed(); return; }
    const req = ++state.requestId;
    if (state.feed !== 'all' && !state.me && !state.single) {
      state.loading = false; state.threads = []; state.hasMore = false; renderFeed();
      return;
    }
    state.loading = true;
    state.error = false;
    if (!append) { state.threads = []; state.hasMore = false; renderFeed(); }
    try {
      const offset = append ? state.threads.length : 0;
      const rows = state.feed !== 'all' && !state.single
        ? await API.feed(state.feed, PAGE + 1, offset)
        : await API.listThreads({
          sort: state.sort, category: state.cat, q: state.q.trim(), thread: state.single,
          limit: PAGE + 1, offset,
        });
      if (req !== state.requestId) return;
      state.hasMore = !state.single && rows.length > PAGE;
      const page = rows.slice(0, PAGE);
      // Un hilo nuevo desplaza la paginación y podría repetir el último de la página anterior.
      const seen = new Set(state.threads.map((t) => t.id));
      state.threads = append ? [...state.threads, ...page.filter((t) => !seen.has(t.id))] : page;
      state.loading = false;
      if (state.single) {
        if (!rows.length) {
          toast('Ese hilo no existe o se ha retirado.');
          leaveSingle();
          return;
        }
        state.open.add(state.single);
        document.title = `${titleOf(rows[0])} · Foropayos`;
        loadReplies(state.single);
      }
      renderFeed();
      loadPolls(page.map((t) => t.id));
    } catch (e) {
      if (req !== state.requestId) return;
      state.loading = false;
      state.error = true;
      renderFeed();
      if (append) toast(errorText(e));
    }
  }

  async function loadReplies(id) {
    delete state.replies[id];
    const [replies, extras] = await Promise.allSettled([API.listReplies(id), API.extras(id)]);
    state.replies[id] = replies.status === 'fulfilled' ? replies.value : null;
    if (extras.status === 'fulfilled') {
      state.extras[id] = extras.value;
      if (extras.value?.poll) state.polls[id] = extras.value.poll;
    }
    const seenThread = findThread(id);
    if (seenThread && replies.status === 'fulfilled') markSeen(seenThread);
    rerenderCard(id);
    if (state.flash && !state.flashed) {
      const el = document.getElementById(`r-${state.flash}`);
      if (el) { state.flashed = true; el.scrollIntoView({ block: 'center' }); }
    }
  }

  // Encuestas de todos los hilos de la página en una sola consulta, para verlas sin abrir el hilo.
  async function loadPolls(ids) {
    const want = ids.filter((id) => !(id in state.polls));
    if (!want.length) return;
    try {
      const rows = await API.threadPolls(want);
      want.forEach((id) => { if (!(id in state.polls)) state.polls[id] = null; });
      rows.forEach((r) => { state.polls[r.thread_id] = r.poll; rerenderCard(r.thread_id); });
    } catch (e) { /* sin la función de la base de datos, la encuesta sale al abrir el hilo */ }
  }

  function markSeen(t) {
    delete state.seen[t.id]; // Reinsertar deja los más antiguos primero.
    state.seen[t.id] = t.reply_count;
    const keys = Object.keys(state.seen);
    if (keys.length > 300) delete state.seen[keys[0]];
    storeSet('seen', state.seen);
  }

  function refreshStats() {
    return API.stats().then((s) => { state.stats = s; renderCats(); renderStats(); }).catch(() => {});
  }

  function refreshSide() {
    API.poll().then((p) => { state.poll = p; renderPoll(); }).catch(() => {});
    API.leaders().then(renderLeaders).catch(() => renderLeaders([]));
    API.listThreads({ sort: 'hot', limit: 8, offset: 0 }).then(renderTicker).catch(() => {});
    if (state.me) API.whoToFollow().then(renderFollow).catch(() => renderFollow([]));
    else renderFollow([]);
  }

  async function refreshBlocks() {
    if (!state.me) { state.blocks = new Map(); state.blockList = []; state.threadFollows = new Set(); return; }
    const [blocks, follows] = await Promise.all([API.myBlocks().catch(() => []), API.myThreadFollows().catch(() => [])]);
    state.blockList = blocks;
    state.blocks = new Map(blocks.map((b) => [b.username, b.kind]));
    state.threadFollows = new Set(follows);
  }

  function renderBlocks() {
    $('#blockList').innerHTML = state.blockList.length ? state.blockList.map((b) => `<li>
        ${avatar(b.username, b.avatar_path)}
        <span class="block-who"><b>${esc(b.display_name || b.username)}</b> <span class="handle">@${esc(b.username)}</span>
          <span class="tag" style="--c:var(${b.kind === 'block' ? '--tomato' : '--sky'})">${b.kind === 'block' ? 'Bloqueada' : 'Silenciada'}</span></span>
        <button class="btn btn-ghost btn-sm" type="button" data-unblock="${esc(b.username)}">Quitar</button>
      </li>`).join('') : '<li class="no-replies">No has silenciado ni bloqueado a nadie.</li>';
  }
  $('#blockList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-unblock]');
    if (!b) return;
    busy(b, async () => {
      try {
        await API.setBlock(b.dataset.unblock, 'none');
        await refreshBlocks();
        renderBlocks();
        renderFeed();
        toast(`Vuelves a ver a @${b.dataset.unblock}.`);
      } catch (err) { toast(errorText(err)); }
    });
  });

  async function refreshSaved() {
    try { state.saved = new Set(state.me ? await API.myBookmarks() : []); } catch (e) { state.saved = new Set(); }
    $$('.thread').forEach((card) => {
      const b = $('[data-bookmark]', card);
      if (b) setSavedBtn(b, state.saved.has(card.dataset.id));
    });
  }

  function dropSingle() {
    if (!state.single) return;
    state.single = null;
    document.title = 'Foropayos · Pasa, siéntate y opina';
    history.replaceState(null, '', location.pathname);
  }

  function leaveSingle() {
    dropSingle();
    loadThreads();
  }

  function setCat(id, scroll) {
    state.cat = state.cat === id ? null : id;
    dropSingle();
    leaveFeedView();
    renderCats();
    loadThreads();
    if (scroll && state.cat) $('#hilos').scrollIntoView();
  }

  async function refreshMe() {
    try { state.me = await API.me(); } catch (e) { state.me = null; }
    // Con la verificación en dos pasos a medias, la sesión no cuenta hasta escribir el código.
    state.mfaPending = !!(state.me && state.me.has_mfa && state.me.aal !== 'aal2');
    if (state.mfaPending) {
      state.me = null;
      if (!(authDlg.open && authDlg.dataset.mode === 'mfa')) openAuth('mfa');
    }
    renderUser();
    renderFeed();
  }

  /* ---------- Cuenta ---------- */
  const authDlg = $('#authDialog');
  function setAuthMode(mode) {
    authDlg.dataset.mode = mode;
    $('#authTitle').textContent = { login: 'Entra en la mesa', signup: 'Crea tu cuenta', reset: 'Recupera tu contraseña', newpass: 'Elige una contraseña nueva', mfa: 'Verificación en dos pasos' }[mode];
    $('#authSubmit').textContent = { login: 'Entrar', signup: 'Crear cuenta', reset: 'Enviar enlace', newpass: 'Guardar contraseña', mfa: 'Verificar' }[mode];
    $$('[data-for]', authDlg).forEach((el) => {
      const on = el.dataset.for.split(' ').includes(mode);
      el.hidden = !on;
      $$('input', el).forEach((i) => { i.disabled = !on; });
    });
    $('#authError').textContent = '';
    $('#authPassword').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  }
  function openAuth(mode) {
    if (!API.configured) { toast('El foro todavía no está conectado.'); return; }
    setAuthMode(mode);
    if (!authDlg.open) authDlg.showModal();
    setupCaptcha();
    focusAuth();
  }
  function focusAuth() {
    $$('.field input', authDlg).find((i) => !i.disabled)?.focus();
  }

  const SITE_KEY = window.FOROPAYOS_CONFIG?.turnstileSiteKey;
  let captchaToken, captchaWidget = null;
  function setupCaptcha() {
    if (!SITE_KEY || captchaWidget !== null || !$('#captcha')) return;
    captchaWidget = -1;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => {
      captchaWidget = window.turnstile.render('#captcha', { sitekey: SITE_KEY, callback: (t) => { captchaToken = t; } });
    };
    document.head.append(script);
  }
  function resetCaptcha() {
    captchaToken = undefined;
    if (SITE_KEY && window.turnstile && captchaWidget !== -1) window.turnstile.reset(captchaWidget);
  }

  $('#authForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const mode = authDlg.dataset.mode;
    const fail = (msg) => { $('#authError').textContent = msg; };
    const email = f.email.value.trim();
    const password = f.password.value;
    const username = f.username.value.trim();
    const displayName = f.display_name.value.trim();

    if (mode === 'mfa') {
      const code = f.code.value.replace(/\s/g, '');
      if (!/^\d{6}$/.test(code)) return fail('Escribe los 6 números que te da la app.');
      return busy($('#authSubmit'), async () => {
        try {
          const factor = (await API.mfaFactors())[0];
          if (!factor) throw new Error('MFA_REQUIRED');
          await API.mfaVerify(factor.id, code);
          e.target.reset();
          authDlg.close();
          toast('¡Hola de nuevo!');
          await reloadUser();
        } catch (err) { fail(errorText(err)); }
      });
    }

    if (mode !== 'newpass' && !/^\S+@\S+\.\S+$/.test(email)) return fail('Escribe un correo válido.');
    if (mode !== 'reset' && password.length < (mode === 'login' ? 1 : MIN_PASSWORD)) return fail(PASSWORD_HINT);
    if (mode === 'login') {
      const wait = loginWait();
      if (wait) return fail(`Demasiados intentos fallidos. Espera ${wait} o recupera tu contraseña.`);
    }
    if (mode === 'signup') {
      if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return fail(ERRORS.INVALID_USERNAME);
      if (!f.terms.checked) return fail('Necesitas aceptar las condiciones y confirmar tu edad.');
    }

    if (SITE_KEY && mode !== 'newpass' && mode !== 'mfa' && !captchaToken) return fail('Completa la verificación.');

    busy($('#authSubmit'), async () => {
      try {
        if (mode === 'login') {
          try {
            await API.signIn(email, password, captchaToken);
          } catch (err) {
            if (err.message === 'Invalid login credentials') loginFailed();
            throw err;
          }
          FP.storeSet('loginFails', null);
          const level = await API.mfaLevel().catch(() => null);
          if (level && level.nextLevel === 'aal2' && level.currentLevel !== 'aal2') {
            e.target.reset();
            resetCaptcha();
            setAuthMode('mfa');
            focusAuth();
            return undefined;
          }
          authDlg.close();
          toast('¡Hola de nuevo!');
        } else if (mode === 'signup') {
          if (!(await API.usernameAvailable(username))) return fail(ERRORS.USERNAME_TAKEN);
          const data = await API.signUp(email, password, username, captchaToken, displayName);
          authDlg.close();
          toast(data.session ? '¡Bienvenido a la mesa!' : 'Revisa tu correo para confirmar la cuenta.');
        } else if (mode === 'reset') {
          await API.resetPassword(email, captchaToken);
          authDlg.close();
          toast('Si el correo está registrado, recibirás un enlace.');
        } else {
          await API.updatePassword(password);
          authDlg.close();
          toast('Contraseña actualizada.');
        }
        e.target.reset();
        resetCaptcha();
      } catch (err) {
        fail(errorText(err));
        resetCaptcha();
      }
      return undefined;
    });
  });

  $('#mfaOtherAccount').addEventListener('click', async () => {
    try { await API.signOut(); } catch (e) { /* la sesión local se borra igualmente */ }
    setAuthMode('login');
    focusAuth();
  });

  // Recarga todo lo que depende de quién eres (votos, guardados, herramientas de moderación).
  async function reloadUser() {
    await refreshMe();
    await refreshBlocks();
    state.replies = {}; state.extras = {}; state.polls = {}; state.open.clear();
    loadThreads();
    refreshSide();
    refreshSaved();
  }

  const accountDlg = $('#accountDialog');

  const longDate = (iso) => new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function banHTML(me) {
    return `<b>Tu cuenta está suspendida${me.banned_until ? ` hasta el ${esc(longDate(me.banned_until))}` : ''}.</b>`
      + `${me.ban_reason ? ` Motivo: ${esc(me.ban_reason)}.` : ''} Puedes leer el foro, pero no publicar, responder ni votar.`;
  }

  /* ---------- Seguridad de la cuenta ---------- */
  let enrollingFactor = null;
  function renderSecurity() {
    const me = state.me;
    if (!me) return;
    $('#banNotice').hidden = !me.is_banned;
    if (me.is_banned) $('#banNotice').innerHTML = banHTML(me);
    $('#staffMfaNotice').hidden = !(isStaffRole() && me.aal !== 'aal2');
    $('#mfaState').textContent = me.has_mfa ? 'Activada' : 'Desactivada';
    $('#mfaState').classList.toggle('on', !!me.has_mfa);
    $('#mfaStart').hidden = !!me.has_mfa;
    $('#mfaOff').hidden = !me.has_mfa;
    $('#mfaEnroll').hidden = true;
    $('#mfaError').textContent = '';
    enrollingFactor = null;
  }
  function openAccount() {
    $('#deleteConfirm').value = '';
    $('#deleteAccount').disabled = true;
    $('#credError').textContent = '';
    renderSecurity();
    renderBlocks();
    if (isStaffRole() && !state.me.has_mfa) $('#mfaSection').open = true;
    accountDlg.showModal();
  }

  $('#mfaStart').addEventListener('click', (e) => busy(e.target, async () => {
    $('#mfaError').textContent = '';
    try {
      const data = await API.mfaEnroll();
      enrollingFactor = data.id;
      $('#mfaQr').src = data.totp.qr_code;
      $('#mfaSecret').textContent = data.totp.secret;
      $('#mfaCode').value = '';
      $('#mfaEnroll').hidden = false;
      $('#mfaStart').hidden = true;
      $('#mfaCode').focus();
    } catch (err) { $('#mfaError').textContent = errorText(err); }
  }));
  $('#mfaConfirm').addEventListener('click', (e) => busy(e.target, async () => {
    const code = $('#mfaCode').value.replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) { $('#mfaError').textContent = 'Escribe los 6 números que te da la app.'; return; }
    try {
      await API.mfaVerify(enrollingFactor, code);
      toast('Verificación en dos pasos activada. A partir de ahora te pediremos el código al entrar.');
      await reloadUser();
    } catch (err) { $('#mfaError').textContent = errorText(err); }
  }));
  $('#mfaCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#mfaConfirm').click(); } });
  $('#mfaOff').addEventListener('click', async (e) => {
    const sure = await askConfirm({
      title: '¿Quitamos la verificación en dos pasos?',
      text: isStaffRole()
        ? 'Tu cuenta quedará protegida solo con la contraseña y no podrás moderar hasta volver a activarla.'
        : 'Tu cuenta quedará protegida solo con la contraseña.',
      ok: 'Sí, quitarla',
      icon: 'lock',
    });
    if (!sure) return;
    busy(e.target, async () => {
      try {
        for (const f of await API.mfaFactors()) await API.mfaUnenroll(f.id);
        toast('Verificación en dos pasos desactivada.');
        await reloadUser();
      } catch (err) { $('#mfaError').textContent = errorText(err); }
    });
  });

  $('#emailForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = e.target.elements.email.value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { $('#credError').textContent = 'Escribe un correo válido.'; return; }
    busy($('button', e.target), async () => {
      try {
        await API.updateEmail(email);
        $('#credError').textContent = '';
        e.target.reset();
        toast(`Te hemos enviado un enlace a ${email}. El cambio se hace cuando lo pulses.`);
      } catch (err) { $('#credError').textContent = errorText(err); }
    });
  });
  $('#passForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const password = e.target.elements.password.value;
    if (password.length < MIN_PASSWORD) { $('#credError').textContent = PASSWORD_HINT; return; }
    busy($('button', e.target), async () => {
      try {
        await API.updatePassword(password);
        $('#credError').textContent = '';
        e.target.reset();
        toast('Contraseña cambiada.');
      } catch (err) { $('#credError').textContent = errorText(err); }
    });
  });
  $('#signOutAll').addEventListener('click', async (e) => {
    const sure = await askConfirm({
      title: '¿Cerramos todas tus sesiones?',
      text: 'Saldrás aquí y en cualquier otro móvil u ordenador donde hayas entrado. Para volver, tendrás que poner tu contraseña.',
      ok: 'Sí, cerrar todas',
      icon: 'door',
    });
    if (!sure) return;
    busy(e.target, async () => {
      try {
        await API.signOutAll();
        accountDlg.close();
        toast('Sesión cerrada en todos los dispositivos.');
      } catch (err) { toast(errorText(err)); }
    });
  });
  $('#exportData').addEventListener('click', (e) => busy(e.target, async () => {
    try {
      const data = await API.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `foropayos-${state.me.username}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast('Tus datos se están descargando.');
    } catch (err) { toast(errorText(err)); }
  }));
  $('#deleteConfirm').addEventListener('input', (e) => {
    $('#deleteAccount').disabled = e.target.value !== state.me?.username;
  });
  $('#signOut').addEventListener('click', async () => {
    try { await API.signOut(); accountDlg.close(); toast('Sesión cerrada.'); } catch (e) { toast(errorText(e)); }
  });
  $('#deleteAccount').addEventListener('click', (e) => busy(e.target, async () => {
    try {
      await API.deleteAccount();
      await API.signOut().catch(() => {});
      state.me = null;
      accountDlg.close();
      renderUser();
      loadThreads();
      refreshStats();
      toast('Tu cuenta se ha eliminado.');
    } catch (err) { toast(errorText(err)); }
  }));

  /* ---------- Denuncias ---------- */
  const reportDlg = $('#reportDialog');
  function openReport(kind, id) {
    state.reportTarget = { kind, id };
    $('#reportForm').reset();
    $('#reportError').textContent = '';
    reportDlg.showModal();
  }
  $('#reportForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (!f.reason.value) { $('#reportError').textContent = 'Elige un motivo.'; return; }
    busy($('button[type=submit]', e.target), async () => {
      try {
        await API.report(state.reportTarget.kind, state.reportTarget.id, f.reason.value, f.details.value.trim());
        reportDlg.close();
        toast('Denuncia enviada. Gracias por avisar.');
      } catch (err) { $('#reportError').textContent = errorText(err); }
    });
  });

  const queueDlg = $('#queueDialog');
  const REASONS = { spam: 'Spam', acoso: 'Acoso o insultos', ilegal: 'Contenido ilegal', otro: 'Otro' };
  async function renderQueue() {
    const box = $('#queue');
    box.innerHTML = '<p class="no-replies">Cargando…</p>';
    try {
      const rows = await API.listReports();
      box.innerHTML = rows.length ? rows.map((r) => `
        <div class="queue-item" data-report="${esc(r.id)}" data-kind="${esc(r.kind)}" data-content="${esc(r.content_id)}" data-author="${esc(r.author_id || '')}" data-hidden="${!!r.content_hidden}">
          <p class="thread-meta"><span class="tag" style="--c:var(--mustard)">${esc(REASONS[r.reason] || r.reason)}</span>${r.reports > 1 ? `<span class="tag" style="--c:var(--tomato)">${fmt(r.reports)} denuncias</span>` : ''}${r.content_hidden ? '<span class="tag" style="--c:var(--lilac)">Oculto</span>' : ''}<span>${esc(r.kind === 'thread' ? 'Hilo' : 'Respuesta')} de <b class="who">${esc(r.author)}</b> · denuncia de ${esc(r.reporter)} · ${ago(r.created_at)}</span></p>
          <p class="queue-text">${esc(r.excerpt)}</p>
          ${r.details ? `<p class="queue-note">${esc(r.details)}</p>` : ''}
          <div class="acts">
            <a class="act" href="?hilo=${esc(r.thread_id)}" target="_blank" rel="noopener">Ver hilo</a>
            ${r.content_hidden
              ? '<button type="button" class="act" data-queue="keep">Mantener oculto</button><button type="button" class="act" data-queue="restore">Volver a mostrar</button>'
              : '<button type="button" class="act" data-queue="hide">Ocultar</button><button type="button" class="act" data-queue="dismiss">Descartar</button>'}
            ${r.image_path ? '<button type="button" class="act" data-queue="image">Quitar foto</button>' : ''}
            ${r.author_id ? '<button type="button" class="act" data-queue="ban">Ocultar y suspender…</button>' : ''}
          </div>
        </div>`).join('') : '<p class="no-replies">No hay denuncias pendientes.</p>';
    } catch (e) {
      box.innerHTML = `<p class="no-replies">${esc(errorText(e))}</p>`;
    }
  }
  $('#queue').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-queue]');
    if (!b) return;
    const item = b.closest('.queue-item');
    const { report, kind, content, author } = item.dataset;
    const hidden = item.dataset.hidden === 'true';
    const action = b.dataset.queue;
    let ban = null;
    if (action === 'ban') {
      ban = await askBan(item.querySelector('.who')?.textContent || 'esta persona');
      if (!ban) return;
    }
    if (action === 'image') {
      const sure = await askConfirm({ title: '¿Retiramos la foto?', text: 'Se borra del servidor para siempre. El mensaje se queda, sin la imagen.', ok: 'Sí, quitarla' });
      if (!sure) return;
    }
    try {
      if (action === 'image') {
        toast(await API.modRemoveImage(kind, content) ? 'Foto retirada y borrada.' : 'Foto retirada, pero el archivo no se ha podido borrar.');
        renderQueue();
        return;
      }
      if ((action === 'hide' || action === 'ban') && !hidden) await API.moderate(kind, content, 'hide');
      if (action === 'restore') await API.moderate(kind, content, 'unhide');
      if (action === 'ban') await API.ban(author, true, ban.days, ban.reason);
      await API.resolveReport(report, action === 'dismiss' || action === 'restore' ? 'dismissed' : 'resolved');
      toast('Denuncia gestionada.');
      renderQueue();
      loadThreads();
    } catch (err) { toast(errorText(err)); }
  });

  /* ---------- Suspensión con duración y motivo ---------- */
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

  /* ---------- Confirmaciones con el estilo de la casa ---------- */
  const confirmDlg = $('#confirmDialog');
  const CONFIRM_ICONS = {
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/></svg>',
    door: '<svg viewBox="0 0 24 24"><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5M10 17l5-5-5-5M15 12H3"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  };
  // Solo el botón de aceptar confirma; «Mejor no», Esc o un clic fuera cancelan.
  // Hay una única confirmación pendiente a la vez: abrir otra cancela la anterior,
  // así una respuesta nunca se aplica a una acción distinta de la que se preguntó.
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
  confirmDlg.addEventListener('cancel', () => settleConfirm(false));
  confirmDlg.addEventListener('close', () => settleConfirm(false));

  function askConfirm({ title, text, ok, cancel = 'Mejor no', icon = 'trash' }) {
    settleConfirm(false);
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    $('#confirmOk').textContent = ok;
    $('#confirmCancel').textContent = cancel;
    $('#confirmIcon').innerHTML = CONFIRM_ICONS[icon];
    confirmDlg.showModal();
    $('#confirmCancel').focus();
    return new Promise((resolve) => { confirmResolve = resolve; });
  }

  /* ---------- Acciones en hilos ---------- */
  async function handleAct(action, card, btn) {
    const id = card.dataset.id;
    const t = findThread(id);
    const replyId = btn.closest('[data-reply-id]')?.dataset.replyId;

    if (action === 'login') return openAuth('login');
    if (action === 'retry-replies') return loadReplies(id);
    if (action === 'share') {
      const url = `${location.origin}${location.pathname}?hilo=${id}`;
      try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); } catch (e) { toast(url); }
      return undefined;
    }
    if (action === 'edit-thread') return openEdit('thread', t, t);
    if (action === 'edit-reply') return openEdit('reply', state.replies[id].find((r) => r.id === replyId), t);
    if (action === 'remove-image') {
      delete state.pendingImg[id];
      rerenderCard(id, 'textarea');
      return undefined;
    }
    if (action === 'quote-reply') {
      const rep = state.replies[id].find((r) => r.id === replyId);
      state.quoting[id] = { id: rep.id, author: rep.author_name || rep.author, body: rep.body };
      rerenderCard(id, 'textarea');
      return undefined;
    }
    if (action === 'cancel-quote') {
      delete state.quoting[id];
      rerenderCard(id, 'textarea');
      return undefined;
    }
    if (action === 'show-muted') {
      state.showMuted.add(replyId);
      rerenderCard(id);
      return undefined;
    }
    if (action === 'follow-thread') {
      try {
        const on = await API.toggleThreadFollow(id);
        if (on) state.threadFollows.add(id); else state.threadFollows.delete(id);
        toast(on ? 'Te avisaremos cuando alguien responda en este hilo.' : 'Ya no sigues este hilo.');
        rerenderCard(id);
      } catch (err) { toast(errorText(err)); }
      return undefined;
    }
    if (action === 'report-thread') return openReport('thread', id);
    if (action === 'report-reply') return openReport('reply', replyId);

    try {
      if (action === 'delete-thread') {
        const sure = await askConfirm({
          title: '¿Retiramos este hilo de la mesa?',
          text: 'Se irá con sus respuestas, sus votos y su encuesta. Esto no tiene vuelta atrás, ni pidiendo otra ronda.',
          ok: 'Sí, retirarlo',
        });
        if (!sure) return undefined;
        await API.deleteMine('thread', id);
        toast('Hilo eliminado.');
        if (state.single) return leaveSingle();
        loadThreads();
        refreshStats();
      } else if (action === 'delete-reply') {
        const sure = await askConfirm({
          title: '¿Te retractas?',
          text: 'Tu respuesta desaparecerá del hilo y no se puede recuperar. Lo dicho, dicho estaba.',
          ok: 'Sí, retirarla',
          cancel: 'Me lo quedo',
        });
        if (!sure) return undefined;
        await API.deleteMine('reply', replyId);
        t.reply_count = Math.max(0, t.reply_count - 1);
        toast('Respuesta eliminada.');
        loadReplies(id);
      } else if (action === 'mod-image' || action === 'mod-image-reply') {
        const sure = await askConfirm({ title: '¿Retiramos la foto?', text: 'Se borra del servidor para siempre. El mensaje se queda, sin la imagen.', ok: 'Sí, quitarla' });
        if (!sure) return undefined;
        const kind = action === 'mod-image' ? 'thread' : 'reply';
        const removed = await API.modRemoveImage(kind, kind === 'thread' ? id : replyId);
        toast(removed ? 'Foto retirada y borrada.' : 'Foto retirada, pero el archivo no se ha podido borrar.');
        if (kind === 'thread') { t.image_path = null; rerenderCard(id); } else loadReplies(id);
      } else if (action === 'hide-reply' || action === 'unhide-reply') {
        await API.moderate('reply', replyId, action === 'hide-reply' ? 'hide' : 'unhide');
        t.reply_count = Math.max(0, t.reply_count + (action === 'hide-reply' ? -1 : 1));
        loadReplies(id);
      } else {
        await API.moderate('thread', id, action);
        if (action === 'pin' || action === 'unpin') t.pinned = action === 'pin';
        if (action === 'lock' || action === 'unlock') t.locked = action === 'lock';
        if (action === 'hide' || action === 'unhide') t.hidden = action === 'hide';
        rerenderCard(id);
      }
    } catch (err) { toast(errorText(err)); }
    return undefined;
  }

  async function toggleSave(card, btn) {
    if (!requireAuth()) return;
    const id = card.dataset.id;
    const was = state.saved.has(id);
    if (was) state.saved.delete(id); else state.saved.add(id);
    setSavedBtn(btn, !was);
    try {
      await API.bookmark(id);
      toast(was ? 'Quitado de guardados.' : 'Guardado. Lo tienes en «Guardados».');
    } catch (e) {
      if (was) state.saved.add(id); else state.saved.delete(id);
      setSavedBtn(btn, was);
      toast(errorText(e));
    }
  }

  async function followFromList(btn) {
    if (!requireAuth()) return;
    const next = btn.getAttribute('aria-pressed') !== 'true';
    btn.disabled = true;
    try {
      await API.follow(btn.dataset.follow, next);
      btn.setAttribute('aria-pressed', next);
      btn.textContent = next ? 'Siguiendo' : 'Seguir';
      if (state.feed === 'following') loadThreads();
    } catch (e) { toast(errorText(e)); }
    btn.disabled = false;
  }

  function toggleThread(id, focusSel) {
    if (state.open.has(id)) {
      state.open.delete(id);
    } else {
      state.open.add(id);
      loadReplies(id);
    }
    rerenderCard(id, focusSel);
  }

  const voting = new Set();
  async function vote(card, dir) {
    if (!requireAuth()) return;
    const t = findThread(card.dataset.id);
    if (voting.has(t.id)) return; // Evita que dos clics rápidos lleguen desordenados.
    voting.add(t.id);
    const prev = { score: t.score, my_vote: t.my_vote };
    const next = t.my_vote === dir ? 0 : dir;
    t.score += next - t.my_vote;
    t.my_vote = next;
    $('.vote', card).innerHTML = voteHTML(t);
    const sel = dir === 1 ? '.up' : '.down';
    $(sel, card).focus();
    try {
      const res = await API.voteThread(t.id, next);
      t.score = res.score;
      t.my_vote = res.my_vote;
    } catch (e) {
      Object.assign(t, prev);
      toast(errorText(e));
    } finally {
      voting.delete(t.id);
    }
    if (document.contains(card)) $('.vote', card).innerHTML = voteHTML(t);
  }

  async function voteReply(card, btn) {
    if (!requireAuth()) return;
    const id = card.dataset.id;
    const replyId = btn.closest('[data-reply-id]').dataset.replyId;
    if (voting.has(replyId)) return;
    const rep = state.replies[id].find((r) => r.id === replyId);
    const dir = Number(btn.dataset.rvote);
    const prev = { score: rep.score, my_vote: rep.my_vote };
    const next = rep.my_vote === dir ? 0 : dir;
    voting.add(replyId);
    rep.score += next - rep.my_vote;
    rep.my_vote = next;
    rerenderCard(id);
    try {
      Object.assign(rep, await API.voteReply(replyId, next));
    } catch (e) {
      Object.assign(rep, prev);
      toast(errorText(e));
    } finally {
      voting.delete(replyId);
    }
    rerenderCard(id);
  }

  async function react(card, btn) {
    if (!requireAuth()) return;
    const id = card.dataset.id;
    try {
      await API.react(id, btn.dataset.target, btn.dataset.react);
      state.extras[id] = await API.extras(id);
      rerenderCard(id);
    } catch (e) { toast(errorText(e)); }
  }

  /* ---------- Edición ---------- */
  const editDlg = $('#editDialog');
  function openEdit(kind, item, thread) {
    state.editing = { kind, item, thread };
    const f = $('#editForm').elements;
    $('#editTitleWrap').hidden = kind !== 'thread';
    f.title.value = kind === 'thread' ? item.title : '';
    f.body.value = item.body;
    f.body.maxLength = kind === 'thread' ? 5000 : 2000;
    $('#editError').textContent = '';
    editDlg.showModal();
    (kind === 'thread' ? f.title : f.body).focus();
  }

  $('#editForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const { kind, item, thread } = state.editing;
    const title = f.title.value.trim();
    const body = f.body.value.trim();
    const err = $('#editError');
    if (kind === 'thread' && title && title.length < 5) { err.textContent = 'Si pones título, que tenga al menos 5 caracteres.'; return; }
    if (!body) { err.textContent = 'El mensaje no puede quedar vacío.'; return; }
    busy($('button[type=submit]', e.target), async () => {
      try {
        await API.editPost(kind, item.id, kind === 'thread' ? title : null, body);
        if (kind === 'thread') item.title = title;
        item.body = body;
        item.edited_at = new Date().toISOString();
        editDlg.close();
        rerenderCard(thread.id);
        toast('Cambios guardados.');
      } catch (x) { err.textContent = errorText(x); }
    });
  });

  /* ---------- Publicar ---------- */
  async function publish({ title, body, cat, file, options }) {
    const image = file ? await FP.upload(file) : null;
    await API.createThread(cat, title, body, image, options);
    state.cat = null; state.q = ''; state.sort = 'new'; state.feed = 'all';
    dropSingle();
    $('#search').value = '';
    updateTabs();
    renderCats();
    await loadThreads();
    refreshStats();
    toast('¡Publicado! A ver qué dicen.');
  }

  const quick = $('#quickForm');
  const QUICK_DRAFT = 'draft.quick';
  function updateCount() {
    $('#quickCount').textContent = `${fmt(quick.elements.body.value.length)}/5000`;
  }
  quick.addEventListener('input', (e) => {
    if (e.target.name !== 'body') return;
    storeSet(QUICK_DRAFT, e.target.value || null);
    updateCount();
  });
  quick.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = quick.elements;
    const body = f.body.value.trim();
    const err = $('#quickError');
    if (!requireAuth()) return;
    if (!body) { err.textContent = 'Escribe algo antes de publicar.'; f.body.focus(); return; }
    busy($('button[type=submit]', quick), async () => {
      try {
        await publish({ title: '', body, cat: f.cat.value, file: f.image.files[0], options: null });
        quick.reset();
        $('.file-name', quick).textContent = '';
        storeSet(QUICK_DRAFT, null);
        err.textContent = '';
        updateCount();
      } catch (x) { err.textContent = errorText(x); }
    });
  });

  /* ---------- Eventos ---------- */
  const composer = $('#composer');
  const DRAFT_KEY = 'draft.composer';
  function openComposer() {
    if (!requireAuth()) return;
    $('#composerError').textContent = '';
    const f = $('#composerForm').elements;
    const draft = storeGet(DRAFT_KEY, null);
    if (draft && !f.title.value && !f.body.value) {
      f.title.value = draft.title || '';
      f.body.value = draft.body || '';
      if (draft.cat) f.cat.value = draft.cat;
    }
    if (state.cat) $('#composerCat').value = state.cat;
    composer.showModal();
  }

  $('#composerForm').addEventListener('input', (e) => {
    const f = e.currentTarget.elements;
    if (e.target === f.title || e.target === f.body) {
      storeSet(DRAFT_KEY, f.title.value || f.body.value ? { title: f.title.value, body: f.body.value, cat: f.cat.value } : null);
    }
  });

  document.addEventListener('input', (e) => {
    const form = e.target.closest?.('[data-reply]');
    if (form && e.target.name === 'text') {
      storeSet(`draft.r.${form.closest('.thread').dataset.id}`, e.target.value || null);
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-reply-image]')) {
      const file = e.target.files[0];
      if (!file) return;
      const problem = imageError(file);
      if (problem) { toast(problem); e.target.value = ''; return; }
      const id = e.target.closest('.thread').dataset.id;
      state.pendingImg[id] = file;
      rerenderCard(id, 'textarea');
    } else if (e.target.matches('[data-composer-image]')) {
      const file = e.target.files[0];
      const problem = file && imageError(file);
      $('.form-error', e.target.form).textContent = problem || '';
      if (problem) e.target.value = '';
      const name = $('.file-name', e.target.form);
      if (name) name.textContent = problem || !file ? '' : file.name;
    }
  });

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-open-composer]')) return openComposer();
    if (t.closest('[data-act-global="reload"]')) return loadThreads();
    if (t.closest('[data-act-global="login"]')) return openAuth('login');
    if (t.closest('[data-cat-clear]')) { if (state.cat) setCat(state.cat, false); return undefined; }

    const followBtn = t.closest('[data-follow]');
    if (followBtn) return followFromList(followBtn);

    if (t.closest('[data-quick-more]')) {
      const f = $('#composerForm').elements;
      f.body.value = quick.elements.body.value;
      f.cat.value = quick.elements.cat.value;
      quick.reset();
      storeSet(QUICK_DRAFT, null);
      updateCount();
      return openComposer();
    }

    const cat = t.closest('[data-cat]');
    if (cat) return setCat(cat.dataset.cat, true);

    const filter = t.closest('[data-filter]');
    if (filter) {
      if (state.cat !== filter.dataset.filter) setCat(filter.dataset.filter, true);
      return undefined;
    }

    const sort = t.closest('[data-sort]');
    if (sort) {
      state.sort = sort.dataset.sort;
      state.feed = 'all';
      updateTabs();
      return loadThreads();
    }

    const feedBtn = t.closest('[data-feed]');
    if (feedBtn) {
      if (!requireAuth()) return undefined;
      state.feed = feedBtn.dataset.feed;
      dropSingle();
      updateTabs();
      return loadThreads();
    }

    const pollBtn = t.closest('[data-poll]');
    if (pollBtn) {
      if (!requireAuth()) return undefined;
      API.votePoll(Number(pollBtn.dataset.poll))
        .then((p) => { state.poll = p; renderPoll(); })
        .catch((err) => toast(errorText(err)));
      return undefined;
    }

    const card = t.closest('.thread');
    if (!card) return undefined;

    const v = t.closest('[data-vote]');
    if (v) return vote(card, Number(v.dataset.vote));

    const rv = t.closest('[data-rvote]');
    if (rv) return voteReply(card, rv);

    const reactBtn = t.closest('[data-react]');
    if (reactBtn) return react(card, reactBtn);

    const tpoll = t.closest('[data-tpoll]');
    if (tpoll) {
      if (!requireAuth()) return undefined;
      API.votePoll(Number(tpoll.dataset.tpoll))
        .then((p) => {
          state.polls[card.dataset.id] = p;
          if (state.extras[card.dataset.id]) state.extras[card.dataset.id].poll = p;
          rerenderCard(card.dataset.id);
        })
        .catch((err) => toast(errorText(err)));
      return undefined;
    }

    const rs = t.closest('[data-reply-sort]');
    if (rs) {
      state.replySort[card.dataset.id] = rs.dataset.replySort;
      rerenderCard(card.dataset.id);
      return undefined;
    }

    const bm = t.closest('[data-bookmark]');
    if (bm) return toggleSave(card, bm);

    const a = t.closest('[data-act]');
    if (a) return handleAct(a.dataset.act, card, a);

    // Abrir pulsando la tarjeta, salvo en controles, enlaces o al seleccionar texto.
    const toggler = t.closest('[data-toggle]');
    const bodyClick = !toggler && t.closest('.t-main, .t-side')
      && !t.closest('a, button, input, textarea, select, label, summary, .replies, .thread-poll, .reacts, .acts, .post-img, [data-spoiler]')
      && !String(window.getSelection()).trim();
    if (toggler || bodyClick) toggleThread(card.dataset.id, toggler ? '[data-toggle]' : null);
    return undefined;
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-reply]');
    if (!form) return;
    e.preventDefault();
    const body = form.elements.text.value.trim();
    if (!body) { form.elements.text.focus(); return; }
    const id = form.closest('.thread').dataset.id;
    busy($('button', form), async () => {
      try {
        const image = state.pendingImg[id] ? await FP.upload(state.pendingImg[id]) : null;
        await API.createReply(id, body, state.quoting[id]?.id, image);
        delete state.quoting[id];
        delete state.pendingImg[id];
        storeSet(`draft.r.${id}`, null);
        form.elements.text.value = '';
        findThread(id).reply_count += 1;
        await loadReplies(id);
        toast('Respuesta publicada.');
      } catch (err) { toast(errorText(err)); }
    });
  });

  $('#composerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const err = $('#composerError');
    const title = f.title.value.trim();
    const body = f.body.value.trim();
    if (title && title.length < 5) { err.textContent = 'Si pones título, que tenga al menos 5 caracteres.'; f.title.focus(); return; }
    if (!body) { err.textContent = 'Cuéntanos algo en el mensaje.'; f.body.focus(); return; }
    const filled = [...f.opt].map((o) => o.value.trim()).filter(Boolean);
    if (filled.length === 1) { err.textContent = 'La encuesta necesita al menos dos opciones.'; return; }
    busy($('button[type=submit]', e.target), async () => {
      try {
        await publish({ title, body, cat: f.cat.value, file: f.image.files[0], options: filled.length ? filled : null });
        e.target.reset();
        storeSet(DRAFT_KEY, null);
        composer.close();
        $('#hilos').scrollIntoView();
      } catch (x) { err.textContent = errorText(x); }
    });
  });

  // Cierre común de diálogos: botón [data-close] o clic real fuera de la caja.
  // Se mira también dónde empezó el clic para no cerrar al seleccionar texto y soltar fuera.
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

  $('#loginBtn').addEventListener('click', () => openAuth(state.mfaPending ? 'mfa' : 'login'));
  $('#heroSignup').addEventListener('click', () => openAuth('signup'));
  $$('[data-auth-mode]').forEach((b) => b.addEventListener('click', () => { setAuthMode(b.dataset.authMode); focusAuth(); }));
  $('#accountBtn').addEventListener('click', openAccount);
  $('#reportsBtn').addEventListener('click', () => { accountDlg.close(); queueDlg.showModal(); renderQueue(); });
  $('#more').addEventListener('click', (e) => busy(e.currentTarget, () => loadThreads({ append: true })));
  $('#clearCat').addEventListener('click', () => setCat(state.cat, false));
  $('#backToAll').addEventListener('click', leaveSingle);

  let dirRequest = 0;
  async function loadDirectory(q) {
    const box = $('#searchExtras');
    const s = q.trim();
    const req = ++dirRequest;
    if (s.length < 2 || !API.configured) { box.hidden = true; box.innerHTML = ''; return; }
    try {
      const d = await API.searchDirectory(s);
      if (req !== dirRequest) return;
      const users = d.users.filter((u) => !state.blocks.has(u.username));
      if (!users.length && !d.tags.length) { box.hidden = true; box.innerHTML = ''; return; }
      box.innerHTML = `${users.length ? `<div class="dir-group"><h3>Personas</h3><ul class="dir-people">${users.map((u) => `<li><a href="perfil.html?u=${encodeURIComponent(u.username)}">${avatar(u.username, u.avatar_path)}<span><b>${esc(u.display_name || u.username)}</b><span class="handle">@${esc(u.username)}</span></span></a></li>`).join('')}</ul></div>` : ''}`
        + `${d.tags.length ? `<div class="dir-group"><h3>Etiquetas</h3><div class="dir-tags">${d.tags.map((t) => `<a class="chip" href="tendencias.html?tag=${encodeURIComponent(t.tag)}">#${esc(t.tag)} <small>${plural(Number(t.threads), 'hilo', 'hilos')}</small></a>`).join('')}</div></div>` : ''}`;
      box.hidden = !!state.single || state.feed !== 'all';
    } catch (e) { box.hidden = true; }
  }

  let searchTimer;
  $('#search').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = e.target.value;
      loadDirectory(state.q);
      dropSingle();
      leaveFeedView();
      loadThreads();
    }, 300);
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing && !$('dialog[open]')) { e.preventDefault(); $('#search').focus(); }
  });

  $('#themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('foropayos.theme', next); } catch (e) { /* sin persistencia */ }
  });

  /* ---------- Inicio ---------- */
  $('#composerCat').innerHTML = CATEGORIES.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#quickCat').innerHTML = $('#composerCat').innerHTML;
  $('#quickCat').value = 'barra';
  quick.elements.body.value = storeGet(QUICK_DRAFT, '');
  updateCount();
  const param = new URLSearchParams(location.search).get('hilo');
  if (param && UUID.test(param)) state.single = param;

  const startUrl = new URL(location.href);
  const wantsLogin = startUrl.searchParams.has('entrar');
  const wantsCompose = startUrl.searchParams.has('publicar');
  const wantsAccount = startUrl.searchParams.has('cuenta');
  if (startUrl.searchParams.get('vista') === 'guardados') state.feed = 'saved';
  if (wantsLogin || wantsCompose || wantsAccount) {
    startUrl.searchParams.delete('entrar');
    startUrl.searchParams.delete('publicar');
    startUrl.searchParams.delete('cuenta');
    history.replaceState(null, '', startUrl);
  }

  // Supabase devuelve aquí los enlaces de correo caducados o ya usados.
  const hashParams = new URLSearchParams(location.hash.slice(1));
  if (hashParams.has('error_code') || hashParams.has('error')) {
    toast(hashParams.get('error_code') === 'otp_expired'
      ? 'Ese enlace ha caducado o ya se usó. Pide uno nuevo.'
      : 'No se ha podido validar el enlace.');
    history.replaceState(null, '', location.pathname + location.search);
  }

  renderCats();
  renderUser();
  renderFeed();
  renderLeaders([]);

  if (API.configured) {
    let lastUser;
    API.onAuth((event, session) => {
      if (event === 'PASSWORD_RECOVERY') openAuth('newpass');
      const uid = session?.user?.id || null;
      if (uid === lastUser) return;
      const first = lastUser === undefined;
      lastUser = uid;
      if (first && !uid && (wantsLogin || wantsCompose || wantsAccount)) openAuth('login');
      if (!uid) {
        state.me = null;
        state.mfaPending = false;
        state.saved = new Set();
        state.blocks = new Map(); state.blockList = []; state.threadFollows = new Set();
        renderUser();
        renderFeed();
        if (!first) { state.replies = {}; state.extras = {}; state.polls = {}; state.open.clear(); loadThreads(); refreshSide(); }
        return;
      }
      // Recarga lo que depende del usuario: sus votos y acciones disponibles.
      refreshMe().then(refreshBlocks).then(() => {
        if (!first) { state.replies = {}; state.extras = {}; state.polls = {}; state.open.clear(); }
        loadThreads();
        refreshSide();
        refreshSaved();
        if (first && wantsCompose && state.me) openComposer();
        if (first && wantsAccount && state.me) openAccount();
      });
    });
    loadThreads();
    refreshStats();
    refreshSide();
  }
})();
