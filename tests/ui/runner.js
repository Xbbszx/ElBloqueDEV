// Ejecuta cada escenario de suite.js en un iframe, recargando la página entre ellos.
const T1 = '00000000-0000-4000-8000-000000000000';
const T5 = '00000000-0000-4000-8000-000000000005';
const anon = () => { delete sessionStorage.mockAna; delete sessionStorage.mockUser; };
const ana = () => { sessionStorage.mockAna = '1'; delete sessionStorage.mockUser; };

const STEPS = [
  { name: 'main', url: 'index.html', setup: () => { sessionStorage.clear(); localStorage.clear(); } },
  { name: 'noBell', url: 'index.html' },
  { name: 'fonts', url: 'index.html' },
  { name: 'seo', url: 'index.html' },
  { name: 'single', url: `index.html?hilo=${T1}` },
  { name: 'singleCat', url: `index.html?hilo=${T1}` },
  { name: 'entrar', url: 'index.html?entrar=1' },
  { name: 'hashErr', url: 'index.html#error=access_denied&error_code=otp_expired' },
  { name: 'trendsTag', url: 'tendencias.html?tag=itv' },
  { name: 'profile', url: 'perfil.html?u=Pepe' },
  { name: 'profileNone', url: 'perfil.html?u=nadie' },
  { name: 'entrarLogged', url: 'index.html?entrar=1', setup: ana },
  { name: 'trends', url: 'tendencias.html' },
  { name: 'community', url: 'index.html' },
  { name: 'anchor', url: `index.html?hilo=${T5}#r-seed-reply` },
  { name: 'extras', url: 'index.html', setup: () => { localStorage.clear(); } },
  { name: 'seen', url: 'index.html', setup: () => localStorage.setItem('foropayos.seen', JSON.stringify({ [T5]: -2 })) },
  { name: 'photo', url: 'perfil.html?u=Ana' },
  { name: 'profileMine', url: 'perfil.html' },
  { name: 'social', url: 'index.html', setup: () => { ana(); localStorage.clear(); sessionStorage.removeItem('mock.follows'); sessionStorage.removeItem('mock.saved'); } },
  { name: 'saved', url: 'index.html?vista=guardados' },
  { name: 'publicar', url: 'index.html?publicar=1' },
  { name: 'profileFollow', url: 'perfil.html?u=Pepe', setup: () => sessionStorage.removeItem('mock.follows') },
  { name: 'mobile', url: 'index.html', width: 360 },
  { name: 'savedAnon', url: 'index.html?vista=guardados', setup: anon },
  { name: 'mobile', url: 'index.html', width: 360 },
  { name: 'mobile', url: 'tendencias.html', width: 360 },
  { name: 'mobile', url: `perfil.html?u=Pepe`, width: 360 },
  { name: 'mobile', url: `index.html?hilo=${T5}`, width: 360, setup: ana },
  { name: 'touch', url: 'index.html', width: 360 },
  { name: 'names', url: 'index.html' },
  { name: 'header', url: 'tendencias.html' },
  { name: 'header', url: 'perfil.html?u=Pepe', setup: ana },
  { name: 'mobile', url: 'perfil.html?u=Ana', width: 360, setup: ana },
  { name: 'headerAnon', url: 'perfil.html?u=Pepe', setup: anon },
  { name: 'mobile', url: 'tendencias.html', width: 360 },
  { name: 'pwa', url: 'index.html' },
  { name: 'images', url: 'index.html' },
  { name: 'cuenta', url: 'index.html?cuenta=1', setup: ana },
  { name: 'security', url: 'index.html', setup: ana },
  { name: 'mfaLogin', url: 'index.html', setup: anon },
  { name: 'mfaOther', url: 'index.html', setup: anon },
  { name: 'banned', url: 'index.html', setup: anon },
  { name: 'staffNoMfa', url: 'index.html', setup: anon },
  { name: 'modTools', url: 'index.html', setup: anon },
  { name: 'mobile', url: 'index.html', width: 360, setup: ana },
  { name: 'adminGate', url: 'admin.html', setup: anon },
  { name: 'adminGate', url: 'admin.html', setup: ana },
  { name: 'adminGate', url: 'admin.html', setup: () => { sessionStorage.mockUser = 'jefa@x.test'; } },
  { name: 'adminGate', url: 'admin.html', setup: () => { sessionStorage.mockUser = 'dos@x.test'; } },
  { name: 'admin', url: 'admin.html', setup: () => { sessionStorage.mockUser = 'mod@x.test'; window.__calls = []; } },
  { name: 'adminBoss', url: 'admin.html', setup: () => { sessionStorage.mockUser = 'boss@x.test'; } },
  { name: 'adminHash', url: 'admin.html#registro', setup: () => { sessionStorage.mockUser = 'mod@x.test'; } },
  { name: 'adminOps', url: 'admin.html', setup: () => { sessionStorage.mockUser = 'mod@x.test'; sessionStorage.removeItem('mock.views'); } },
  { name: 'mobile', url: 'admin.html#visitas', width: 360, setup: () => { sessionStorage.mockUser = 'mod@x.test'; } },
  { name: 'mobile', url: 'admin.html#errores', width: 360, setup: () => { sessionStorage.mockUser = 'mod@x.test'; } },
  { name: 'mobile', url: 'admin.html', width: 360, setup: () => { sessionStorage.mockUser = 'mod@x.test'; } },
  { name: 'adminLinks', url: 'index.html', setup: () => { sessionStorage.mockUser = 'jefa@x.test'; } },
  { name: 'announce', url: 'index.html', setup: () => { delete sessionStorage.mockUser; anon(); localStorage.clear(); sessionStorage.setItem('mock.announce', JSON.stringify({ id: 42, body: 'Hola <img src=x>', tone: 'party', ends_at: null })); } },
  { name: 'announceClosed', url: 'tendencias.html' },
  { name: 'community3', url: 'index.html', setup: () => { ana(); localStorage.clear(); sessionStorage.setItem('mock.blocks', JSON.stringify({ Luz: 'mute' })); sessionStorage.removeItem('mock.tfollows'); } },
  { name: 'profileBlock', url: 'perfil.html?u=Pepe', setup: () => { ana(); sessionStorage.removeItem('mock.blocks'); } },
  { name: 'profileBlockAnon', url: 'perfil.html?u=Pepe', setup: anon },
  { name: 'mobile', url: 'perfil.html?u=Pepe', width: 360, setup: ana },
  { name: 'loginLock', url: 'index.html', setup: anon },
  { name: 'monitor', url: 'index.html', setup: () => { anon(); sessionStorage.removeItem('mock.views'); sessionStorage.removeItem('mock.errors'); } },
  { name: 'monitor', url: `index.html?hilo=${T1}` },
  { name: 'monitor', url: 'tendencias.html' },
  { name: 'monitor', url: 'perfil.html?u=Pepe' },
];

const frame = document.getElementById('frame');

function load(url, width) {
  frame.width = width || 1280;
  return new Promise((resolve) => {
    frame.onload = () => {
      if (frame.contentWindow.location.href === 'about:blank') return;
      const wait = () => (frame.contentWindow.__run ? resolve() : setTimeout(wait, 50));
      wait();
    };
    frame.src = 'about:blank';
    setTimeout(() => { frame.src = url; }, 30);
  });
}

document.getElementById('run').addEventListener('click', async (e) => {
  e.target.disabled = true;
  const list = document.getElementById('results');
  list.innerHTML = '';
  let ok = 0, ko = 0;
  for (const step of STEPS) {
    step.setup?.();
    await load(step.url, step.width);
    const r = await frame.contentWindow.__run(step.name);
    ok += r.ok;
    ko += r.fail.length;
    const li = document.createElement('li');
    li.className = r.fail.length ? 'ko' : 'ok';
    li.textContent = `${step.name} (${step.url}${step.width ? `, ${step.width}px` : ''}): ${r.ok} bien${r.fail.length ? ` — FALLOS: ${r.fail.join(' | ')}` : ''}`;
    list.append(li);
  }
  sessionStorage.clear();
  localStorage.clear();
  document.getElementById('summary').textContent = `${ok} comprobaciones correctas, ${ko} fallos`;
  document.title = ko ? `✗ ${ko} fallos` : `✓ ${ok} correctas`;
  window.__done = { ok, ko };
  e.target.disabled = false;
});
