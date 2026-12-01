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
  // Muestra el nombre visible y, al lado, el @usuario (que es lo que identifica a cada cuenta).
  const userLink = (name, display) => (/^[A-Za-z0-9_]{3,20}$/.test(name)
    ? `<a class="who" href="perfil.html?u=${encodeURIComponent(name)}"><span class="who-name">${esc(display || name)}</span><span class="handle">@${esc(name)}</span></a>`
    : `<span class="who"><span class="who-name">${esc(name)}</span></span>`);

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
  const MAX_BYTES = 2097152;
  const MAX_SIDE = 1600;
  // Las fotos se reducen antes de subir, así que se aceptan originales grandes del móvil.
  // Los GIF no se tocan para no perder la animación (no llevan ubicación GPS).
  const imageError = (file) => {
    if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
      return 'Las fotos HEIC del iPhone no se pueden subir. Ponla en JPG (Ajustes > Cámara > Formatos > «Más compatible») o súbela como captura.';
    }
    if (!IMAGE_TYPES.includes(file.type)) return 'Solo se admiten imágenes JPG, PNG, WebP o GIF.';
    if (file.type === 'image/gif' && file.size > MAX_BYTES) return 'Los GIF no pueden pasar de 2 MB.';
    if (file.size > 25 * 1048576) return 'Esa imagen es demasiado grande.';
    return null;
  };

  async function decode(file) {
    if (window.createImageBitmap) return createImageBitmap(file);
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

  // Vuelve a dibujar siempre la foto: así se pierden la ubicación GPS, el modelo del móvil y
  // demás metadatos (EXIF). De paso la reduce a 1600 px como máximo y por debajo de 2 MB.
  async function prepareImage(file) {
    const problem = imageError(file);
    if (problem) throw new Error(problem);
    if (file.type === 'image/gif') return file;
    let bitmap;
    try { bitmap = await decode(file); } catch (e) { throw new Error('INVALID_IMAGE'); }
    const w0 = bitmap.width, h0 = bitmap.height;
    let side = MAX_SIDE;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, side / Math.max(w0, h0));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w0 * scale));
      canvas.height = Math.max(1, Math.round(h0 * scale));
      const ctx = canvas.getContext('2d');
      const quality = attempt < 3 ? 0.82 - attempt * 0.12 : 0.6;
      let blob = await toBlob((ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height), canvas), 'image/webp', quality);
      // Si el navegador no sabe crear WebP, JPEG sobre fondo blanco (JPEG no tiene transparencia).
      if (!blob || blob.type !== 'image/webp') {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        blob = await toBlob(canvas, 'image/jpeg', quality);
      }
      if (blob && blob.size <= MAX_BYTES) {
        const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.' + ext, { type: blob.type });
      }
      if (attempt >= 2) side = Math.round(side * 0.75);
    }
    throw new Error('exceeded');
  }

  // Traduce el motivo real del fallo; si es desconocido, lo enseña tal cual para poder diagnosticarlo.
  function uploadErrorText(e) {
    const m = (e && e.message) || String(e);
    if (/^(Solo se admiten|Los GIF|Esa imagen|Las fotos HEIC)/.test(m)) return m;
    if (m === 'INVALID_IMAGE') return 'No se ha podido leer esa imagen. Prueba con otra en JPG o PNG.';
    if (m === 'AUTH_REQUIRED' || /jwt|token|not authenticated/i.test(m)) return 'Tu sesión ha caducado. Sal y vuelve a entrar.';
    if (/bucket/i.test(m)) return 'Falta el almacenamiento de imágenes en Supabase: revisa que 004_mejoras.sql se ejecutó entero.';
    if (/row-level security|violates|unauthorized/i.test(m)) return 'El servidor ha rechazado la imagen: has subido muchas en la última hora o tu cuenta no puede subir.';
    if (/exceeded|too large|payload|size/i.test(m)) return 'La imagen sigue pesando demasiado incluso reducida.';
    if (/mime|content.type/i.test(m)) return 'Ese formato de imagen no está permitido.';
    if (/failed to fetch|network|load failed/i.test(m)) return 'No hay conexión con el servidor de imágenes.';
    return `No se ha podido subir la imagen (${m.slice(0, 120)}).`;
  }

  async function upload(file) {
    try {
      return await API.upload(await prepareImage(file));
    } catch (e) {
      console.error('[Foropayos] Error al subir imagen:', e);
      throw new Error(`UPLOAD: ${uploadErrorText(e)}`);
    }
  }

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

  return { esc, fmt, plural, ago, avatar, userLink, linkText, plain, imageHTML, imageError, prepareImage, upload, storeGet, storeSet };
})();
