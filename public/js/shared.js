// Utilidades comunes a todas las páginas.
window.FP = (() => {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => new Intl.NumberFormat('es-ES', { minimumGroupingDigits: 1 }).format(n);
  const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

  function ago(iso) {
    const d = Date.now() - new Date(iso).getTime();
    const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
    if (d < MIN) return 'ahora mismo';
    if (d < HOUR) return `hace ${Math.floor(d / MIN)} min`;
    if (d < DAY) return `hace ${Math.floor(d / HOUR)} h`;
    if (d < 30 * DAY) return `hace ${plural(Math.floor(d / DAY), 'día', 'días')}`;
    return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  const COLORS = ['--sky', '--lilac', '--orange', '--lime', '--pink', '--mustard', '--teal', '--tomato'];
  function avatar(name, path) {
    if (path) return `<img class="avatar" src="${esc(API.mediaUrl(path))}" alt="" loading="lazy">`;
    const hash = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    return `<span class="avatar" style="--c:var(${COLORS[hash % COLORS.length]})" aria-hidden="true">${esc(name.slice(0, 2).toUpperCase())}</span>`;
  }

  // «Usuario eliminado» no cumple el patrón y por eso no enlaza a ningún perfil.
  const userLink = (name) => (/^[A-Za-z0-9_]{3,20}$/.test(name)
    ? `<a class="who" href="perfil.html?u=${encodeURIComponent(name)}">${esc(name)}</a>`
    : `<span class="who">${esc(name)}</span>`);

  // Se aplica sobre texto ya escapado: convierte #etiquetas y @usuarios en enlaces.
  const linkText = (safe) => safe
    .replace(/(^|[\s(])#([\p{L}\p{N}_]{2,30})/gu,
      (m, pre, tag) => `${pre}<a class="hashtag" href="tendencias.html?tag=${encodeURIComponent(tag)}">#${tag}</a>`)
    .replace(/(^|[\s(])@([A-Za-z0-9_]{3,20})/g,
      (m, pre, name) => `${pre}<a class="hashtag" href="perfil.html?u=${name}">@${name}</a>`)
    .replace(/\|\|(.+?)\|\|/gs, '<span class="spoiler" role="button" tabindex="0" data-spoiler aria-label="Mostrar spoiler">$1</span>');

  // Para textos sin enlaces (avisos, citas): el spoiler no debe verse.
  const plain = (s) => String(s).replace(/\|\|.+?\|\|/gs, '[spoiler]');

  const imageHTML = (path) => `<a class="post-img" href="${esc(API.mediaUrl(path))}" target="_blank" rel="noopener"><img src="${esc(API.mediaUrl(path))}" alt="Imagen adjunta" loading="lazy"></a>`;

  const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  const imageError = (file) => {
    if (!IMAGE_TYPES.includes(file.type)) return 'Solo se admiten imágenes JPG, PNG, WebP o GIF.';
    if (file.size > 2097152) return 'La imagen no puede pasar de 2 MB.';
    return null;
  };

  const storeGet = (key, fallback) => {
    try {
      const raw = localStorage.getItem(`foropayos.${key}`);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) { return fallback; }
  };
  const storeSet = (key, value) => {
    try {
      if (value === null) localStorage.removeItem(`foropayos.${key}`);
      else localStorage.setItem(`foropayos.${key}`, JSON.stringify(value));
    } catch (e) { /* sin persistencia */ }
  };

  function toggleSpoiler(e) {
    const s = e.target.closest?.('[data-spoiler]');
    if (!s || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    e.stopPropagation();
    s.classList.toggle('shown');
  }
  document.addEventListener('click', toggleSpoiler, true);
  document.addEventListener('keydown', toggleSpoiler, true);

  return { esc, fmt, plural, ago, avatar, userLink, linkText, plain, imageHTML, imageError, storeGet, storeSet };
})();
