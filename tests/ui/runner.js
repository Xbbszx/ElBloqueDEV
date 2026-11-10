// Ejecuta cada escenario de suite.js en un iframe, recargando la página entre ellos.
const T1 = '00000000-0000-4000-8000-000000000000';
const T5 = '00000000-0000-4000-8000-000000000005';
const anon = () => { delete sessionStorage.mockAna; };
const ana = () => { sessionStorage.mockAna = '1'; };

const STEPS = [
  { name: 'main', url: 'index.html', setup: () => { anon(); localStorage.clear(); } },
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
  { name: 'mobile', url: 'index.html', width: 360, setup: anon },
  { name: 'mobile', url: 'tendencias.html', width: 360 },
  { name: 'mobile', url: `perfil.html?u=Pepe`, width: 360 },
  { name: 'mobile', url: `index.html?hilo=${T5}`, width: 360, setup: ana },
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
  anon();
  localStorage.clear();
  document.getElementById('summary').textContent = `${ok} comprobaciones correctas, ${ko} fallos`;
  document.title = ko ? `✗ ${ko} fallos` : `✓ ${ok} correctas`;
  window.__done = { ok, ko };
  e.target.disabled = false;
});
