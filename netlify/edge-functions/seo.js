// Inserta el contenido real de cada hilo en el HTML para buscadores y vistas previas,
// y genera sitemap.xml y robots.txt. La web sigue funcionando igual si esto falla.
// La URL y la clave anon son públicas; deben coincidir con public/js/config.js.
const SUPABASE_URL = 'https://gufrqacywxnpkzueaxnq.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd1ZnJxYWN5d3hucGt6dWVheG5xIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQyNDkyMzgsImV4cCI6MjEwOTgyNTIzOH0.D69T5eRpU__Leb6ib2yK0Ek-JsRXpkHbNMlGKH7wfhw';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hideSpoilers = (s) => String(s).replace(/\|\|.+?\|\|/gs, '[spoiler]');
const oneLine = (s, n) => hideSpoilers(s).replace(/\s+/g, ' ').trim().slice(0, n);

async function rpc(name, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

async function sitemap(origin) {
  const rows = await rpc('sitemap_threads', {});
  const urls = rows.map((r) => `<url><loc>${origin}/?hilo=${esc(r.id)}</loc><lastmod>${esc(r.created_at)}</lastmod></url>`);
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url><url><loc>${origin}/tendencias.html</loc></url>${urls.join('')}</urlset>`;
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

function withThread(html, origin, t, replies) {
  const title = `${oneLine(t.title || t.body, 110)} · Foropayos`;
  const description = oneLine(t.body, 200);
  const url = `${origin}/?hilo=${t.id}`;
  const image = t.image_path ? `${SUPABASE_URL}/storage/v1/object/public/media/${t.image_path}` : null;
  const meta = `<link rel="canonical" href="${esc(url)}">
  <meta property="og:url" content="${esc(url)}">
  <meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">${image ? `\n  <meta property="og:image" content="${esc(image)}">` : ''}`;
  const article = `<article class="thread"><div></div><div><h1 class="thread-title">${esc(hideSpoilers(t.title || oneLine(t.body, 110)))}</h1><p class="excerpt">${esc(hideSpoilers(t.body))}</p>${
    replies.map((r) => `<p class="excerpt"><b>${esc(r.author)}:</b> ${esc(hideSpoilers(r.body))}</p>`).join('')}<p><small>${esc(t.author)}</small></p></div></article>`;
  // Reemplazos con función: el texto del usuario puede contener «$&» o «$1».
  const setAttr = (value) => (m, start) => `${start}${value}`;
  return html
    .replace(/<title>.*?<\/title>/s, () => `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, setAttr(esc(description)))
    .replace(/(<meta property="og:title" content=")[^"]*/, setAttr(esc(title)))
    .replace(/(<meta property="og:description" content=")[^"]*/, setAttr(esc(description)))
    .replace('</head>', () => `  ${meta}\n</head>`)
    .replace('<div id="feed" class="threads"></div>', () => `<div id="feed" class="threads">${article}</div>`);
}

export default async (request, context) => {
  const url = new URL(request.url);
  try {
    if (url.pathname === '/sitemap.xml') return await sitemap(url.origin);
    if (url.pathname === '/robots.txt') {
      return new Response(`User-agent: *\nAllow: /\nDisallow: /admin.html\nSitemap: ${url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const id = url.searchParams.get('hilo');
    if (!id || !UUID.test(id)) return context.next();
    const [threads, replies] = await Promise.all([
      rpc('list_threads', { p_thread: id, p_limit: 1 }),
      rpc('list_replies', { p_thread: id }),
    ]);
    const page = await context.next();
    if (!threads.length) return page;
    return new Response(withThread(await page.text(), url.origin, threads[0], replies.slice(0, 50)), page);
  } catch (e) {
    return context.next();
  }
};
