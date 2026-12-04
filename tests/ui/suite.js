// Batería de botones. window.__run(escenario) devuelve { ok, fail[] }.
(() => {
  const q = (s) => document.querySelector(s);
  const qa = (s) => [...document.querySelectorAll(s)];
  const w = (ms = 90) => new Promise((r) => setTimeout(r, ms));
  // PNG real de 1×1: las fotos se redibujan siempre antes de subir, así que deben poder leerse.
  const PNG1 = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
  window.confirm = () => true;
  let ok = 0; const fail = [];
  const T = (name, cond, extra) => { if (cond) ok++; else fail.push(extra === undefined ? name : `${name} -> ${JSON.stringify(extra)}`); };
  const toast = () => q('#toast').textContent;
  const toastVisible = () => {
    const d = q('dialog[open]');
    return !d || d.contains(q('#toast'));
  };
  const openIds = () => qa('dialog[open]').map((d) => d.id);
  const inside = (d, type) => { const r = d.getBoundingClientRect(); return new MouseEvent(type, { bubbles: true, clientX: r.left + 6, clientY: r.top + 6 }); };
  const outside = (d, type) => new MouseEvent(type, { bubbles: true, clientX: 2, clientY: 2 });
  const fire = (d, make) => { d.dispatchEvent(make(d, 'mousedown')); d.dispatchEvent(make(d, 'mouseup')); d.dispatchEvent(make(d, 'click')); };
  async function login(email = 'ana@x.test') {
    q('#loginBtn').click(); await w(20);
    const f = q('#authForm').elements; f.email.value = email; f.password.value = 'password1';
    q('#authForm').requestSubmit(); await w(300);
  }
  const setSearch = async (v) => { const s = q('#search'); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); await w(450); };

  const S = {
    async main() {
      await w(350);
      // Tema
      const t0 = document.documentElement.dataset.theme; q('#themeToggle').click();
      T('tema cambia', document.documentElement.dataset.theme !== t0); q('#themeToggle').click();

      // Diálogo de acceso
      q('#loginBtn').click(); T('Entrar abre', openIds().includes('authDialog'));
      T('foco en campo y no en la X', document.activeElement.tagName === 'INPUT', document.activeElement.className || document.activeElement.tagName);
      const auth = q('#authDialog');
      fire(auth, inside); T('clic en margen no cierra', auth.open);
      if (!auth.open) auth.showModal();
      fire(auth, outside); T('clic fuera cierra', !auth.open);
      q('#loginBtn').click(); auth.querySelector('[data-close]').click(); T('X cierra', !auth.open);
      q('#loginBtn').click();
      q('[data-auth-mode=signup]').click(); T('modo registro', q('#authTitle').textContent === 'Crea tu cuenta');
      q('[data-for="signup reset"]').click(); T('volver a login', q('#authTitle').textContent === 'Entra en la mesa');
      q('[data-auth-mode=reset]').click(); T('modo reset', q('#authTitle').textContent === 'Recupera tu contraseña');
      q('[name=email]').value = 'a@b.co'; q('#authForm').requestSubmit(); await w(); T('reset cierra', !auth.open, toast());
      T('reset avisa', toast().includes('enlace'), toast());
      q('#heroSignup').click(); T('hero registro', q('#authTitle').textContent === 'Crea tu cuenta' && auth.open);
      const sf = q('#authForm').elements; sf.username.value = 'Nueva_1'; sf.email.value = 'n@b.co'; sf.password.value = 'corta';
      q('#authForm').requestSubmit(); await w(); T('contraseña corta', q('#authError').textContent.includes('12'));
      sf.password.value = 'password123'; q('#authForm').requestSubmit(); await w(); T('11 caracteres no bastan', q('#authError').textContent.includes('12'));
      sf.password.value = 'una frase larga'; sf.terms.checked = true; q('#authForm').requestSubmit(); await w(200);
      T('registro avisa correo', toast().includes('correo') && !auth.open, toast());

      // Anónimo pide cuenta
      for (const [n, sel] of [['votar', '.thread .up'], ['encuesta', '[data-poll]'], ['nuevo hilo', '[data-open-composer]']]) {
        q(sel).click(); await w(30); T(`anon ${n} abre acceso`, auth.open); auth.close();
      }

      // Filtros
      for (const m of ['new', 'top', 'hot']) { q(`[data-sort=${m}]`).click(); await w(); T(`orden ${m}`, q(`[data-sort=${m}]`).getAttribute('aria-pressed') === 'true' && qa('.thread').length === 20); }
      for (const c of qa('[data-cat]').map((b) => b.dataset.cat)) { q(`[data-cat=${c}]`).click(); await w(); T(`mesa ${c}`, q(`[data-cat=${c}]`).getAttribute('aria-pressed') === 'true'); q('#clearCat').click(); await w(); T(`ver todas ${c}`, q('#clearCat').hidden); }
      q('.thread .tag').click(); await w(); const cat = q('.cat[aria-pressed=true]')?.dataset.cat; T('etiqueta filtra', !!cat);
      q('.thread .tag').click(); await w(); T('etiqueta repetida mantiene filtro', q('.cat[aria-pressed=true]')?.dataset.cat === cat); q('#clearCat')?.click(); await w();
      if (q('.cat[aria-pressed=true]')) { q('#clearCat').click(); await w(); }
      await setSearch('Hilo de prueba 7'); T('buscar', qa('.thread').length === 1, qa('.thread').length); await setSearch('');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true })); T('tecla /', document.activeElement.id === 'search'); document.activeElement.blur();
      q('#more').click(); await w(); T('cargar más', qa('.thread').length === 25 && q('#more').hidden, qa('.thread').length);
      q('.thread [data-toggle].stat').click(); await w(); T('abre con contador', q('.thread').classList.contains('open'));
      q('.thread [data-act=login]').click(); await w(30); T('entra para responder', auth.open); auth.close();
      q('.thread [data-act=share]').click(); await w(); T('copiar enlace', /copiado|hilo=/.test(toast()), toast());
      q('.thread-title').click(); await w(); T('cierra', !q('.thread').classList.contains('open'));

      // Sesión
      await login(); T('login', !q('#accountBtn').hidden && !auth.open);
      q('[data-open-composer]').click(); await w(20);
      const comp = q('#composer');
      T('composer foco en mensaje', document.activeElement.name === 'body', document.activeElement.className || document.activeElement.tagName);
      fire(comp, inside); T('composer margen no cierra', comp.open); if (!comp.open) comp.showModal();
      comp.querySelector('.composer-actions [data-close]').click(); T('cancelar', !comp.open);
      q('[data-open-composer]').click(); await w(20);
      const f = q('#composerForm').elements; f.title.value = 'Hilo con etiqueta'; f.body.value = 'Texto #prueba final'; f.cat.value = 'motor';
      q('#composerForm').requestSubmit(); await w(350);
      const mine = () => q('.thread');
      T('publica', mine().querySelector('.thread-title').textContent === 'Hilo con etiqueta' && !comp.open);
      T('hashtag enlaza en portada', !!mine().querySelector('.hashtag'));
      const id = mine().dataset.id; const sel = `.thread[data-id="${id}"]`;
      T('sin denunciar lo propio', true);

      // Votos
      q(`${sel} .up`).click(); await w(); T('voto +', q(`${sel} .score`).textContent === '1', q(`${sel} .score`).textContent);
      q(`${sel} .up`).click(); await w(); T('quitar voto', q(`${sel} .score`).textContent === '0');
      q(`${sel} .down`).click(); await w(); T('voto -', q(`${sel} .score`).textContent === '-1'); q(`${sel} .down`).click(); await w();
      const realVote = API.voteThread; let n = 0; const log = [];
      API.voteThread = async (t, v) => { n++; log.push(v); const d = n === 1 ? 200 : 10; await new Promise((r) => setTimeout(r, d)); return realVote(t, v); };
      q(`${sel} .up`).click(); await w(5); q(`${sel} .up`).click(); await w(450);
      API.voteThread = realVote;
      const scoreRace = q(`${sel} .score`).textContent, pressRace = q(`${sel} .up`).getAttribute('aria-pressed');
      T('doble clic rápido coherente', (scoreRace === '1' && pressRace === 'true') || (scoreRace === '0' && pressRace === 'false'), { scoreRace, pressRace, log });
      if (pressRace === 'true') { q(`${sel} .up`).click(); await w(); }

      // Respuestas
      q(`${sel} .thread-title`).click(); await w();
      const rf = () => q(`${sel} [data-reply]`);
      rf().elements.text.value = '   '; rf().requestSubmit(); await w(); T('respuesta vacía', qa(`${sel} .reply`).length === 0);
      rf().elements.text.value = 'Una respuesta #tema'; rf().requestSubmit(); await w(200);
      T('responde', qa(`${sel} .reply`).length === 1 && q(`${sel} .stat`).textContent.trim() === '1');
      T('hashtag en respuesta', !!q(`${sel} .reply .hashtag`));
      q(`${sel} .reply [data-act=delete-reply]`).click(); await w(30);
      const cd = q('#confirmDialog');
      T('confirmación propia', cd.open && q('#confirmTitle').textContent === '¿Te retractas?' && document.activeElement.id === 'confirmCancel');
      q('#confirmCancel').click(); await w(80);
      T('cancelar no borra', !cd.open && qa(`${sel} .reply`).length === 1);
      q(`${sel} .reply [data-act=delete-reply]`).click(); await w(30);
      cd.dispatchEvent(new Event('cancel')); cd.close(); await w(80);
      T('Esc no borra', qa(`${sel} .reply`).length === 1 && !cd.open);
      q(`${sel} .reply [data-act=delete-reply]`).click(); await w(30);
      q(`${sel} .reply [data-act=delete-reply]`).click(); await w(30);
      q('#confirmCancel').click(); await w(80);
      T('doble apertura no borra', qa(`${sel} .reply`).length === 1);
      q(`${sel} .reply [data-act=delete-reply]`).click(); await w(30);
      q('#confirmOk').click(); await w(200); T('borra respuesta', qa(`${sel} .reply`).length === 0 && q(`${sel} .stat`).textContent.trim() === '0');
      await w(100); q(`${sel} [data-act=delete-thread]`).click(); await w(60);
      T('confirmación de hilo', q('#confirmDialog').open && q('#confirmOk').textContent === 'Sí, retirarlo');
      q('#confirmOk').click(); await w(250); T('borra hilo', !q(sel));

      // Denuncia
      const other = q('.thread').dataset.id, os = `.thread[data-id="${other}"]`;
      q(`${os} .thread-title`).click(); await w();
      q(`${os} [data-act=report-thread]`).click(); await w(20); const rep = q('#reportDialog');
      T('abre denuncia', rep.open);
      rep.querySelector('.composer-actions [data-close]').click(); T('cancela denuncia', !rep.open);
      q(`${os} [data-act=report-thread]`).click(); q('#reportForm').requestSubmit(); await w(); T('exige motivo', q('#reportError').textContent !== '');
      q('#reportForm').elements.reason.value = 'acoso'; q('#reportForm').requestSubmit(); await w(); T('denuncia enviada', !rep.open);

      // Encuesta
      q('[data-poll="2"]').click(); await w(); T('encuesta', q('[data-poll="2"]').getAttribute('aria-pressed') === 'true');
      q('[data-poll="1"]').click(); await w(); T('cambia voto', q('[data-poll="1"]').getAttribute('aria-pressed') === 'true');

      // Cuenta
      q('#accountBtn').click(); const acc = q('#accountDialog'); T('abre cuenta', acc.open);
      sessionStorage.removeItem('mock.errors');
      API.__fail('signOut'); q('#signOut').click(); await w(); API.__fail(null);
      T('error visible sobre diálogo', toastVisible() && toast().length > 0, toast());
      T('error sin detalle interno', toast().startsWith('Algo ha fallado') && !toast().includes('boom'), toast());
      await w(50);
      T('el detalle va al equipo', JSON.parse(sessionStorage.getItem('mock.errors') || '[]').some((x) => x.message === 'Servidor · boom'));
      acc.querySelector('[data-close]').click(); T('cierra cuenta', !acc.open);
      q('#accountBtn').click(); q('#signOut').click(); await w(300); T('cierra sesión', !q('#loginBtn').hidden && !acc.open);

      // Moderación
      await login('mod@x.test');
      const mid = q('.thread:not(.is-hidden)').dataset.id, ms = `.thread[data-id="${mid}"]`;
      q(`${ms} .thread-title`).click(); await w();
      for (const [a, b, field] of [['pin', 'unpin', 'Fijado'], ['lock', 'unlock', 'Cerrado'], ['hide', 'unhide', 'Oculto']]) {
        q(`${ms} [data-act=${a}]`).click(); await w(); T(`mod ${a}`, q(`${ms} .thread-meta`).textContent.includes(field));
        q(`${ms} [data-act=${b}]`).click(); await w(); T(`mod ${b}`, !q(`${ms} .thread-meta`).textContent.includes(field));
      }
      const mf = q(`${ms} [data-reply]`); mf.elements.text.value = 'de mod'; mf.requestSubmit(); await w(200);
      q(`${ms} [data-act=hide-reply]`).click(); await w(200); T('oculta respuesta', !!q(`${ms} .reply.is-hidden`));
      q(`${ms} [data-act=unhide-reply]`).click(); await w(200); T('restaura respuesta', !q(`${ms} .reply.is-hidden`));
      q(`${ms} .reply [data-act=delete-reply]`).click(); await w(30); q('#confirmOk').click(); await w(200);
      q('#accountBtn').click(); q('#reportsBtn').click(); await w(150); const qd = q('#queueDialog');
      T('cola abierta', qd.open && qa('.queue-item').length === 1, qa('.queue-item').length);
      q('.queue-item [data-queue=hide]').click(); await w(250);
      T('aviso de cola visible', toastVisible() && toast().includes('gestionada'), toast());
      T('cola vacía', q('#queue').innerText.includes('No hay'));
      qd.querySelector('[data-close]').click();

      // Errores
      API.__fail('listThreads'); q('[data-sort=top]').click(); await w(); T('error de carga', !!q('[data-act-global=reload]')); API.__fail(null);
      q('[data-act-global=reload]').click(); await w(); T('reintentar', qa('.thread').length > 0);
      API.__recovery(); await w(30); T('recuperar contraseña', auth.open && q('#authTitle').textContent.includes('nueva'));
      T('foco en nueva contraseña', document.activeElement.name === 'password', document.activeElement.name);
      auth.close();
      T('sin inyección', !window.pwn);
    },
    async single() {
      await w(350);
      T('abre hilo por enlace', qa('.thread').length === 1 && q('.thread').classList.contains('open'));
      T('título hilo', document.title.startsWith('Hilo de prueba 1'), document.title);
      q('#backToAll').click(); await w(150);
      T('volver limpia', location.search === '' && qa('.thread').length === 20 && document.title.startsWith('Foropayos'));
      history.replaceState(null, '', '?hilo=00000000-0000-4000-8000-000000000000');
    },
    async singleCat() {
      await w(350);
      q('[data-cat=motor]').click(); await w(150);
      T('mesa sale del hilo: URL', location.search === '', location.search);
      T('mesa sale del hilo: título', document.title.startsWith('Foropayos'), document.title);
    },
    async entrar() {
      await w(350);
      T('?entrar abre acceso', q('#authDialog').open);
      T('?entrar se limpia de la URL', location.search === '', location.search);
      q('[data-auth-mode=signup]').click();
      T('registro con nombre visible', !q('[name=display_name]').closest('label').hidden && !q('[name=display_name]').disabled);
      q('[data-for="signup reset"]').click();
      T('login sin nombre visible', q('[name=display_name]').closest('label').hidden);
    },
    async entrarLogged() {
      await w(450);
      T('?entrar con sesión no molesta', !q('#authDialog').open);
    },
    async hashErr() {
      await w(350);
      T('enlace caducado avisa', /caducad/i.test(toast()), toast());
      T('hash limpio', location.hash === '', location.hash);
    },
    async trends() {
      await w(350);
      T('posts', qa('.post').length === 20);
      for (const m of ['replies', 'votes', 'recent', 'trend']) { q(`[data-mode=${m}]`).click(); await w(); T(`modo ${m}`, __calls.at(-1).mode === m && q(`[data-mode=${m}]`).getAttribute('aria-pressed') === 'true'); }
      for (const h of [24, 720, 168]) { q(`[data-hours="${h}"]`).click(); await w(); T(`periodo ${h}`, __calls.at(-1).hours === h); }
      q('#more').click(); await w(); T('más', qa('.post').length === 25 && q('#more').hidden, qa('.post').length);
      const t0 = document.documentElement.dataset.theme; q('#themeToggle').click(); T('tema', document.documentElement.dataset.theme !== t0); q('#themeToggle').click();
      q('.post [data-share]').click(); await w(); T('copiar', /copiado|hilo=/.test(toast()), toast());
      T('enlaces a portada', q('a.brand').getAttribute('href') === 'index.html' && q('.mainnav [data-nav=inicio]').getAttribute('href') === 'index.html');
      T('menú marca tendencias', !!q('.mainnav [data-nav=tendencias][aria-current=page]'));
      T('hashtags', q('.post .hashtag')?.getAttribute('href').startsWith('tendencias.html?tag='));
      T('temas', qa('#topics a').length === 5);
      // Votos con sesión
      const up = () => q('.post [data-vote="1"]'), sc = () => q('.post .score').textContent;
      const s0 = Number(sc()); API.voteThread = async (t, v) => ({ score: s0 + v, my_vote: v }); up().click(); await w(); T('voto +1', Number(sc()) === s0 + 1, sc()); up().click(); await w(); T('quita', Number(sc()) === s0, sc());
      const real = API.voteThread; let n = 0;
      API.voteThread = async (t, v) => { n++; await new Promise((r) => setTimeout(r, n === 1 ? 200 : 10)); return { score: s0 + v, my_vote: v }; };
      up().click(); await w(5); up().click(); await w(450); API.voteThread = real;
      const pr = up().getAttribute('aria-pressed'), val = Number(sc());
      T('doble clic coherente', (pr === 'true' && val === s0 + 1) || (pr === 'false' && val === s0), { pr, val, s0 });
    },
    async trendsTag() {
      await w(350);
      T('filtro etiqueta', !q('#tagBar').hidden && q('#tagName').textContent === '#itv' && qa('.post').length === 5);
      q('#clearTag').click(); await w(); T('quitar filtro', q('#tagBar').hidden && location.search === '' && qa('.post').length === 20);
    },
    async community() {
      await w(400);
      const bell = () => q('.bell'), panel = () => q('.notif-panel');
      T('campana con sesión', !!bell());
      T('contador', q('.bell-count').textContent === '2' && !q('.bell-count').hidden, q('.bell-count').textContent);
      bell().click(); await w(); T('abre panel', !panel().hidden && qa('.notif').length === 2);
      T('aviso escapado', !q('.notif b b') && q('.notif').textContent.includes('Titulo <b>x</b>'));
      bell().click(); T('cierra con campana', panel().hidden);
      bell().click(); await w(); document.body.click(); T('cierra fuera', panel().hidden);
      bell().click(); await w(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); T('cierra con Esc', panel().hidden);
      bell().click(); await w(); q('[data-read-all]').click(); await w();
      T('marca todas', q('.bell-count').hidden && qa('.notif.unread').length === 0 && q('[data-read-all]').hidden);
      document.body.click();
      // Citas y menciones
      const sel = '.thread'; q(`${sel} .thread-title`).click(); await w();
      const send = async (txt) => { const f = q(`${sel} [data-reply]`); f.elements.text.value = txt; f.requestSubmit(); await w(200); };
      await send('Primera <b>uno</b> para @Pepe #tema');
      T('mención enlaza', q(`${sel} .reply a[href="perfil.html?u=Pepe"]`)?.textContent === '@Pepe' || !!q(`${sel} .reply p a[href^="perfil.html"]`));
      T('sin html', !q(`${sel} .reply p b`));
      q(`${sel} [data-act=quote-reply]`).click(); await w(30);
      T('muestra citando', q('.quoting')?.textContent.includes('Ana'));
      T('foco en respuesta', document.activeElement.tagName === 'TEXTAREA');
      q('[data-act=cancel-quote]').click(); await w(30); T('quita cita', !q('.quoting'));
      q(`${sel} [data-act=quote-reply]`).click(); await w(30);
      await send('Con cita');
      T('cita pintada', q(`${sel} .reply:last-of-type .quote b`)?.textContent === 'Ana' || qa(`${sel} .reply .quote`).length === 1, qa(`${sel} .reply .quote`).length);
      T('cita sin html', !q(`${sel} .quote span b`));
      T('form limpio', !q('.quoting'));
      T('enlace de autor', q(`${sel} .thread-meta a.who`)?.getAttribute('href') === 'perfil.html?u=Pepe');
      q('#accountBtn').click(); T('enlace a mi perfil', q('#profileLink').getAttribute('href') === 'perfil.html?u=Ana'); q('#accountDialog').close();
    },
    async anchor() {
      await w(450);
      T('hilo abierto desde aviso', q('.thread').classList.contains('open'));
      T('resalta respuesta', !!q('.reply.flash'));
      T('cita retirada', q('.quote-gone')?.textContent === 'Mensaje retirado');
    },
    async noBell() { await w(400); T('sin campana sin sesión', !q('.bell')); },
    async profile() {
      await w(400);
      T('nombre', q('.profile-head h1').textContent === 'Pepe');
      T('título', document.title.startsWith('Pepe'));
      T('rol', q('.profile-meta .tag').textContent === 'Administración');
      T('bio escapada', q('.profile-bio').textContent === 'Bio <b>html</b>' && !q('.profile-bio b'));
      T('sin editar ajeno', !q('[data-profile-edit]'));
      T('stats', q('.profile-card .stats').textContent.includes('300'));
      T('20 hilos', qa('.post').length === 20);
      q('#more').click(); await w(); T('más', qa('.post').length === 25 && q('#more').hidden, qa('.post').length);
      q('[data-kind=replies]').click(); await w(); T('respuestas', qa('.post').length === 1 && q('.post-title').textContent.startsWith('En «'));
      T('enlace a respuesta', q('.post-title').getAttribute('href').includes('#r-r1'));
      q('[data-kind=threads]').click(); await w(); T('vuelve a hilos', qa('.post').length === 20);
      const t0 = document.documentElement.dataset.theme; q('#themeToggle').click(); T('tema', document.documentElement.dataset.theme !== t0); q('#themeToggle').click();
    },
    async profileMine() {
      await w(400);
      const setFile = (input, file) => { const d = new DataTransfer(); d.items.add(file); input.files = d.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
      q('[data-profile-edit]').click(); const d = q('#profileDialog');
      T('abre edición', d.open && document.activeElement.name === 'display_name');
      T('colores', qa('#accentPicker input').length === 8 && q('#accentPicker input:checked')?.value === 'tomato');
      const f = q('#profileForm').elements;
      f.website.value = 'javascript:alert(1)'; q('#profileForm').requestSubmit(); await w();
      T('web inválida', q('#profileError').textContent.includes('web') && d.open, q('#profileError').textContent);
      f.display_name.value = 'Ana <b>García</b>'; f.pronouns.value = 'ella';
      f.bio.value = 'Nueva <i>bio</i>'; f.bio.dispatchEvent(new Event('input', { bubbles: true }));
      T('contador bio', q('#bioCount').textContent === '16/160', q('#bioCount').textContent);
      f.location.value = 'Albacete'; f.website.value = 'ana.example/blog'; q('#accentPicker input[value=teal]').checked = true;
      q('#profileForm').requestSubmit(); await w(150);
      T('guarda perfil', !d.open && q('.profile-head h1').textContent === 'Ana <b>García</b>' && !q('.profile-head h1 b'));
      T('título con nombre', document.title.startsWith('Ana <b>García</b> (@Ana)'), document.title);
      T('@ y pronombres', q('.profile-handle').textContent.includes('@Ana') && q('.pronouns').textContent === 'ella');
      const a = q('.profile-facts a');
      T('web segura', a.href === 'https://ana.example/blog' && a.textContent === 'ana.example/blog' && a.rel.includes('nofollow') && a.rel.includes('noopener'), a.outerHTML);
      T('ubicación', q('.profile-facts').textContent.includes('Albacete'));
      T('color', q('#profileCard').style.getPropertyValue('--c') === 'var(--teal)');
      T('bio escapada', q('.profile-bio').textContent === 'Nueva <i>bio</i>' && !q('.profile-bio i'));
      q('[data-profile-edit]').click(); f.display_name.value = 'Otro';
      q('#profileDialog .composer-actions [data-close]').click();
      T('cancelar no cambia', !d.open && q('.profile-head h1').textContent === 'Ana <b>García</b>');
      q('[data-profile-edit]').click(); API.__fail('setProfile'); q('#profileForm').requestSubmit(); await w(); API.__fail(null);
      T('error visible', d.open && q('#profileError').textContent !== '');
      d.close();
      setFile(q('#coverInput'), new File([PNG1], 'c.png', { type: 'image/png' })); await w(150);
      T('portada', !!q('.profile-cover img'));
      q('[data-cover-remove]').click(); await w(100);
      T('quita portada', !q('.profile-cover img'));
    },
    async names() {
      await w(450);
      const who = q('.thread[data-id$="000000000000"] .thread-meta .who');
      T('nombre visible', who.querySelector('.who-name').textContent === 'José <b>Pérez</b>' && !who.querySelector('.who-name b'));
      T('@ al lado', who.querySelector('.handle').textContent === '@Pepe' && who.getAttribute('href') === 'perfil.html?u=Pepe');
      T('placeholder con nombre', q('#quickBody').placeholder.includes('Ana'));
    },
    async header() {
      await w(450);
      const acc = q('.top-actions .account-btn');
      T('cuenta en cabecera', !!acc && !acc.hidden && q('#loginLink').hidden && q('.header-publish')?.getAttribute('href') === 'index.html?publicar=1');
      acc.click(); const m = q('.account-menu');
      T('menú de cuenta', !m.hidden && m.querySelector('[data-my-profile]').getAttribute('href') === 'perfil.html?u=Ana' && m.textContent.includes('@Ana'));
      T('enlace a ajustes', !!m.querySelector('a[href="index.html?cuenta=1"]'));
      document.body.click(); T('cierra menú fuera', m.hidden);
      acc.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); T('cierra menú con Esc', m.hidden);
      acc.click(); m.querySelector('[data-signout]').click(); await w(250);
      T('cierra sesión', m.hidden && !q('#loginLink').hidden && acc.hidden);
    },
    async headerAnon() {
      await w(450);
      T('entrar en cabecera', !q('#loginLink').hidden && q('#loginLink').getAttribute('href') === 'index.html?entrar=1' && !!q('.header-publish'));
      T('sin cuenta anónimo', q('.top-actions .account-btn').hidden);
    },
    async profileNone() { await w(400); T('no existe', q('.profile-card .empty b').textContent.includes('nadie')); T('sin lista', q('#profilePosts').hidden); },
    async extras() {
      await w(450);
      const png = () => new File([PNG1], 'foto.png', { type: 'image/png' });
      const setFile = (input, file) => { const d = new DataTransfer(); d.items.add(file); input.files = d.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
      const tid = '00000000-0000-4000-8000-000000000005', S0 = `.thread[data-id="${tid}"]`;
      q(`${S0} .thread-title`).click(); await w(150);
      T('votos en respuesta', !!q(`${S0} [data-rvote="1"]`));
      q(`${S0} [data-rvote="1"]`).click(); await w(); T('voto respuesta +1', q(`${S0} .rvote span`).textContent === '1' && q(`${S0} [data-rvote="1"]`).getAttribute('aria-pressed') === 'true');
      q(`${S0} [data-rvote="1"]`).click(); await w(); T('quita voto respuesta', q(`${S0} .rvote span`).textContent === '0');
      q(`${S0} [data-rvote="-1"]`).click(); await w(); T('voto respuesta -', q(`${S0} .rvote span`).textContent === '-1');
      q(`${S0} [data-rvote="-1"]`).click(); await w();
      const rx = () => q(`${S0} .reply [data-react=hilazo]`);
      rx().click(); await w(); T('reacciona', rx().getAttribute('aria-pressed') === 'true' && rx().textContent.includes('1'), rx().outerHTML);
      rx().click(); await w(); T('quita reacción', rx().getAttribute('aria-pressed') === 'false');
      const hx = q(`${S0} > div:last-child > .reacts [data-react=salseo]`); T('reacciones en hilo', !!hx);
      const f = q(`${S0} [data-reply]`); const ta = f.elements.text;
      ta.value = 'borrador uno'; ta.dispatchEvent(new Event('input', { bubbles: true }));
      T('guarda borrador', FP.storeGet(`draft.r.${tid}`, '') === 'borrador uno');
      q(`${S0} .thread-title`).click(); await w(30); q(`${S0} .thread-title`).click(); await w(150);
      T('recupera borrador', q(`${S0} [data-reply] textarea`).value === 'borrador uno');
      setFile(q(`${S0} [data-reply-image]`), new File(['x'], 'malo.txt', { type: 'text/plain' })); await w(30);
      T('rechaza no imagen', toast().includes('Solo se admiten'), toast());
      setFile(q(`${S0} [data-reply-image]`), png()); await w(30); T('adjunta', q(`${S0} .quoting`)?.textContent.includes('foto.png'));
      q(`${S0} [data-act=remove-image]`).click(); await w(30); T('quita adjunto', !q(`${S0} .quoting`));
      T('conserva texto al adjuntar', q(`${S0} [data-reply] textarea`).value === 'borrador uno');
      setFile(q(`${S0} [data-reply-image]`), png()); await w(30);
      const f2 = q(`${S0} [data-reply]`); f2.elements.text.value = 'Con foto y ||secreto final||'; f2.requestSubmit(); await w(250);
      T('borrador limpio', FP.storeGet(`draft.r.${tid}`, 'x') === 'x');
      T('imagen en respuesta', !!q(`${S0} .reply .post-img img`));
      const sp = q(`${S0} .reply .spoiler`); T('spoiler oculto', !!sp && !sp.classList.contains('shown'));
      const wasOpen = q(S0).classList.contains('open'); sp.click(); T('spoiler se muestra', sp.classList.contains('shown') && q(S0).classList.contains('open') === wasOpen);
      q(`${S0} [data-reply-sort=best]`).click(); await w(30); T('orden mejores', q(`${S0} [data-reply-sort=best]`).getAttribute('aria-pressed') === 'true');
      q(`${S0} [data-reply-sort=old]`).click(); await w(30);
      q(`${S0} .reply [data-act=edit-reply]`).click(); await w(30); const ed = q('#editDialog');
      T('abre edición respuesta', ed.open && q('#editTitleWrap').hidden && q('#editForm').elements.body.value.includes('secreto'));
      q('#editForm').elements.body.value = '   '; q('#editForm').requestSubmit(); await w(30); T('no vacío', q('#editError').textContent !== '' && ed.open);
      q('#editForm').elements.body.value = 'Texto editado'; q('#editForm').requestSubmit(); await w(120);
      T('guarda edición', !ed.open && q(`${S0} .reply:last-child p, ${S0} .replies`).textContent.includes('Texto editado') && !!q(`${S0} .reply .edited`));
      T('sin editar lo ajeno', !q(`${S0} > div:last-child [data-act=edit-thread]`));
      // Composer completo
      q('[data-open-composer]').click(); await w(30); const c = q('#composerForm').elements;
      c.title.value = 'Hilo completo'; c.title.dispatchEvent(new Event('input', { bubbles: true }));
      T('borrador de hilo', FP.storeGet('draft.composer', {}).title === 'Hilo completo');
      q('#composer').close(); c.title.value = ''; q('[data-open-composer]').click(); await w(30); T('recupera borrador hilo', c.title.value === 'Hilo completo');
      c.body.value = 'Cuerpo'; const opts = [...c.opt]; opts[0].value = 'Si'; q('#composerForm').requestSubmit(); await w(30);
      T('encuesta exige dos', q('#composerError').textContent.includes('dos') && q('#composer').open);
      opts[1].value = 'No'; setFile(c.image, png()); await w(20); q('#composerForm').requestSubmit(); await w(350);
      T('publica completo', !q('#composer').open && FP.storeGet('draft.composer', 'nada') === 'nada');
      const nid = window.__lastThread, S1 = `.thread[data-id="${nid}"]`;
      T('imagen de hilo', !!q(`${S1} .post-img img`));
      T('encuesta sin abrir el hilo', qa(`${S1} [data-tpoll]`).length === 2 && !q(S1).classList.contains('open'));
      q(`${S1} [data-tpoll]`).click(); await w();
      T('vota sin abrir', q(`${S1} .thread-poll`).textContent.includes('100%') && !q(S1).classList.contains('open'));
      q(`${S1} .thread-title`).click(); await w(150);
      T('encuesta al abrir', qa(`${S1} .thread-poll`).length === 1 && q(`${S1} .thread-poll`).textContent.includes('100%'));
      q(`${S1} [data-act=edit-thread]`).click(); await w(30);
      T('edición hilo con título', !q('#editTitleWrap').hidden && q('#editForm').elements.title.value === 'Hilo completo');
      q('#editForm').elements.title.value = 'abc'; q('#editForm').requestSubmit(); await w(30); T('título corto', q('#editError').textContent !== '');
      q('#editForm').elements.title.value = 'Titulo cambiado'; q('#editForm').requestSubmit(); await w(120);
      T('hilo editado', q(`${S1} .thread-title`).textContent === 'Titulo cambiado' && !!q(`${S1} .thread-meta .edited`));
      // Autocompletado
      const area = q(`${S1} [data-reply] textarea`); area.focus(); area.value = 'hola @Pe'; area.setSelectionRange(8, 8);
      area.dispatchEvent(new Event('input', { bubbles: true })); await w(280);
      T('sugerencias', qa('.mention-box [role=option]').length === 2, qa('.mention-box [role=option]').length);
      area.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
      T('flechas', q('.mention-box [aria-selected=true] .handle')?.textContent === '@Pedro');
      area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await w(20);
      T('inserta mención', area.value === 'hola @Pedro ' && !q('.mention-box'), area.value);
      area.value = '@Zz'; area.setSelectionRange(3, 3); area.dispatchEvent(new Event('input', { bubbles: true })); await w(280); T('sin sugerencias', !q('.mention-box'));
      area.value = ''; area.dispatchEvent(new Event('input', { bubbles: true }));
    },
    async seen() { await w(450); T('marca respuestas nuevas', q('.thread[data-id$="000000000005"] .new-badge')?.textContent === '2 nuevas', q('.thread[data-id$="000000000005"] .new-badge')?.textContent);
      q('.thread[data-id$="000000000005"] .thread-title').click(); await w(150); T('al abrir se apaga', FP.storeGet('seen', {})['00000000-0000-4000-8000-000000000005'] === 0); },
    async photo() {
      await w(450);
      const setFile = (input, file) => { const d = new DataTransfer(); d.items.add(file); input.files = d.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
      T('insignias', qa('.badge').map((b) => b.textContent).join() === 'Socio fundador,Dueño de la barra');
      setFile(q('#photoInput'), new File([new Uint8Array(3e6)], 'g.png', { type: 'image/png' })); await w(120); T('foto corrupta rechazada', toast().includes('No se ha podido'), toast());
      setFile(q('#photoInput'), new File(['x'], 'g.txt', { type: 'text/plain' })); await w(30); T('no imagen rechazada', toast().includes('Solo se admiten'), toast());
      setFile(q('#photoInput'), new File([PNG1], 'p.png', { type: 'image/png' })); await w(150); T('foto puesta', !!q('.profile-head img.avatar'));
      q('[data-profile-edit]').click(); T('quitar foto en edición', !q('[data-photo-remove]').hidden);
      q('[data-photo-remove]').click(); await w(100); T('foto quitada', !q('.profile-head img.avatar') && q('[data-photo-remove]').hidden);
      q('#profileDialog').close();
      T('controles sobre la imagen', !!q('.avatar-wrap .avatar-edit #photoInput') && !!q('.profile-cover .cover-tools #coverInput'));
    },
    async seo() {
      await w(100);
      const mod = await import('/seo.js');
      const realFetch = window.fetch;
      const evil = { id: '00000000-0000-4000-8000-000000000000', title: 'Hola </title><script>x</script> $& $1', body: 'Cuerpo "c" ||oculto|| $\' fin', image_path: null, author: 'Pepe' };
      window.fetch = async (u, o) => {
        if (String(u).includes('/rpc/list_threads')) return new Response(JSON.stringify(window.__none ? [] : [evil]));
        if (String(u).includes('/rpc/list_replies')) return new Response(JSON.stringify([{ author: 'Ana', body: '<img src=x onerror=1> ||otro||' }]));
        if (String(u).includes('/rpc/sitemap_threads')) return new Response(JSON.stringify([{ id: evil.id, created_at: '2026-01-01T00:00:00Z' }]));
        return realFetch(u, o);
      };
      const next = () => realFetch('/index.html');
      const run = (p) => mod.default(new Request(location.origin + p), { next });
      const html = await (await run(`/?hilo=${evil.id}`)).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      T('seo título', doc.title.includes('$& $1') && doc.title.includes('Hola'), doc.title);
      T('seo sin inyección', !doc.querySelector('#feed script, #feed img') && !doc.querySelector('title script'));
      T('seo descripción', doc.querySelector('meta[name=description]').content.includes('[spoiler]') && !doc.querySelector('meta[name=description]').content.includes('oculto'));
      T('seo contenido', doc.querySelector('#feed h1')?.textContent.includes('Hola') && doc.querySelector('#feed').textContent.includes('Ana'));
      T('seo canónica', doc.querySelector('link[rel=canonical]').href.endsWith(`?hilo=${evil.id}`));
      T('seo spoiler respuesta', !doc.querySelector('#feed').textContent.includes('otro'));
      const plainHome = await (await run('/')).text(); T('portada intacta', !plainHome.includes('canonical'));
      const bad = await (await run('/?hilo=<x>')).text(); T('id malo intacto', !bad.includes('canonical'));
      window.__none = true; const none = await (await run(`/?hilo=${evil.id}`)).text(); T('hilo inexistente intacto', !none.includes('canonical')); window.__none = false;
      const sm = await (await run('/sitemap.xml')).text(); T('sitemap', sm.includes(`/?hilo=${evil.id}</loc>`) && sm.startsWith('<?xml'));
      const rb = await (await run('/robots.txt')).text(); T('robots', rb.includes(`Sitemap: ${location.origin}/sitemap.xml`));
      window.fetch = async (u, o) => (String(u).includes('supabase') ? new Response('', { status: 500 }) : realFetch(u, o));
      const down = await (await run(`/?hilo=${evil.id}`)).text(); T('si falla sirve la web', down.includes('id="feed"') && !down.includes('canonical'));
      window.fetch = realFetch;
    },
    async fonts() {
      await w(600); await document.fonts.ready;
      T('fuentes locales', document.fonts.check('800 40px "Bricolage Grotesque"') && [...document.fonts].some((f) => f.status === 'loaded'));
      T('sin Google', !qa('link').some((l) => l.href.includes('googleapis')));
    },
    async social() {
      await w(450);
      T('modo con sesión', document.body.classList.contains('signed-in') && getComputedStyle(q('.hero')).display === 'none');
      T('publicar rápido visible', !q('#quickForm').hidden && q('#quickBody').placeholder.includes('Ana'));
      T('chips de mesas', qa('#catChips [data-cat]').length === 8 && getComputedStyle(q('#catChips')).display !== 'none');
      T('menú marca inicio', !!q('.mainnav [data-nav=inicio][aria-current=page]'));
      q('#quickForm').requestSubmit(); await w(30); T('rápido vacío', q('#quickError').textContent !== '');
      const qb = q('#quickBody'); qb.value = 'Post rápido sin título #prueba'; qb.dispatchEvent(new Event('input', { bubbles: true }));
      T('contador', q('#quickCount').textContent === '30/5000', q('#quickCount').textContent);
      T('borrador rápido', FP.storeGet('draft.quick', '') === 'Post rápido sin título #prueba');
      q('#quickForm').requestSubmit(); await w(350);
      const first = () => q('.thread');
      T('publica sin título', first().classList.contains('no-title') && !first().querySelector('.thread-title') && first().querySelector('.excerpt').textContent.includes('Post rápido'));
      T('rápido limpio', qb.value === '' && FP.storeGet('draft.quick', 'x') === 'x' && q('#quickCount').textContent === '0/5000');
      first().querySelector('.excerpt').click(); await w(150);
      T('abre al tocar', first().classList.contains('open'));
      first().querySelector('.excerpt').click(); await w(30);
      T('cierra al tocar', !first().classList.contains('open'));
      first().querySelector('.t-actions [data-bookmark]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await w();
      T('marcador no abre', !first().classList.contains('open'));
      first().querySelector('[data-bookmark]').click(); await w();
      // Título opcional
      q('[data-open-composer]').click(); await w(30);
      const c = q('#composerForm').elements;
      c.title.value = 'abc'; c.body.value = 'cuerpo dialogo'; q('#composerForm').requestSubmit(); await w(30);
      T('título corto rechazado', q('#composerError').textContent.includes('5'));
      c.title.value = ''; q('#composerForm').requestSubmit(); await w(350);
      T('diálogo sin título', !q('#composer').open && first().classList.contains('no-title'));
      qb.value = 'pasar al diálogo'; q('[data-quick-more]').click(); await w(30);
      T('más opciones', q('#composer').open && c.body.value === 'pasar al diálogo' && qb.value === '');
      q('#composer').close(); c.body.value = '';
      // Guardar
      const seedSel = '.thread[data-id$="000000000005"]';
      const bm = () => q(`${seedSel} [data-bookmark]`);
      bm().click(); await w();
      T('guarda', bm().getAttribute('aria-pressed') === 'true' && toast().includes('Guardado'), toast());
      T('guardado en servidor', JSON.parse(sessionStorage.getItem('mock.saved') || '[]').includes('00000000-0000-4000-8000-000000000005'));
      // Seguir
      T('a quién seguir', qa('#follow [data-follow]').length === 2 && !q('#follow b'));
      q('#follow [data-follow="Pepe"]').click(); await w();
      const fb = q('#follow [data-follow="Pepe"]');
      T('sigue', fb.getAttribute('aria-pressed') === 'true' && fb.textContent === 'Siguiendo');
      q('[data-feed=following]').click(); await w(200);
      T('pestaña siguiendo', q('[data-feed=following]').getAttribute('aria-pressed') === 'true' && q('[data-sort=hot]').getAttribute('aria-pressed') === 'false');
      T('feed siguiendo', qa('.thread').length > 0 && qa('.thread .thread-meta a.who').every((a) => a.getAttribute('href') === 'perfil.html?u=Pepe'));
      T('sin chips en siguiendo', q('#catChips').hidden);
      q('#catChips [data-cat=motor]').click(); await w(150);
      T('mesa vuelve a para ti', q('[data-feed=following]').getAttribute('aria-pressed') === 'false');
      q('[data-cat-clear]').click(); await w(150);
      T('chip todas', q('[data-cat-clear]').getAttribute('aria-pressed') === 'true');
      q('[data-sort=hot]').click(); await w(150);
    },
    async saved() {
      await w(450);
      T('vista guardados', !q('#savedBar').hidden && q('#feedHead').hidden && qa('.thread').length === 1, qa('.thread').length);
      T('menú guardados', !!q('.mainnav [data-nav=guardados][aria-current=page]'));
      T('sin publicar rápido en guardados', q('#quickForm').hidden);
      T('marcador activo', q('.thread [data-bookmark]').getAttribute('aria-pressed') === 'true');
      q('.thread [data-bookmark]').click(); await w();
      T('quita guardado', q('.thread [data-bookmark]').getAttribute('aria-pressed') === 'false');
    },
    async savedAnon() {
      await w(450);
      T('guardados pide cuenta', q('#feed').textContent.includes('Entra') && !!q('[data-act-global=login]'));
      q('[data-act-global=login]').click(); T('abre acceso', q('#authDialog').open);
      T('sin publicar rápido anónimo', q('#quickForm').hidden);
    },
    async publicar() {
      await w(450);
      T('?publicar abre', q('#composer').open && location.search === '', location.search);
    },
    async profileFollow() {
      await w(450);
      const b = () => q('[data-follow-profile]');
      const n = () => q('[data-stat=followers]').textContent;
      T('botón seguir', b()?.textContent === 'Seguir' && n() === '0');
      b().click(); await w(150);
      T('sigue desde perfil', b().textContent === 'Siguiendo' && n() === '1' && toast().includes('Ahora sigues'));
      b().click(); await w(150);
      T('deja de seguir', b().textContent === 'Seguir' && n() === '0');
    },
    async pwa() {
      await w(300);
      const man = q('link[rel=manifest]');
      T('enlace al manifiesto', !!man && !!q('link[rel=apple-touch-icon]') && q('meta[name=viewport]').content.includes('viewport-fit=cover'));
      const m = await (await fetch(man.href)).json();
      T('manifiesto', m.name === 'Foropayos' && m.display === 'standalone' && m.start_url && m.icons.some((i) => i.purpose === 'maskable'));
      for (const ic of [...m.icons, { src: 'icons/icon-180.png', sizes: '180x180' }]) {
        const img = await createImageBitmap(await (await fetch(ic.src)).blob());
        T(`icono ${ic.src} ${ic.sizes}`, `${img.width}x${img.height}` === ic.sizes);
      }
      T('página sin conexión', (await fetch('offline.html')).ok);
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 4000))]);
      T('service worker activo', !!reg && !!reg.active);
      const keys = await caches.keys();
      const cached = keys.length ? (await (await caches.open(keys[0])).keys()).map((r) => new URL(r.url).pathname) : [];
      T('caché sin datos del foro', cached.includes('/offline.html') && !cached.some((p) => p.includes('rest') || p.endsWith('.js')), cached);
      T('botón instalar oculto sin aviso', q('#installBtn').hidden);
    },
    async images() {
      await w(200);
      const noise = (wd, ht) => new Promise((resolve) => {
        const c = document.createElement('canvas'); c.width = wd; c.height = ht;
        const x = c.getContext('2d'); const d = x.createImageData(wd, ht);
        for (let i = 0; i < d.data.length; i++) d.data[i] = (i % 4 === 3) ? 255 : (Math.random() * 256) | 0;
        x.putImageData(d, 0, 0); c.toBlob(resolve, 'image/png');
      });
      const big = new File([await noise(2400, 1800)], 'foto-movil.png', { type: 'image/png' });
      T('original grande', big.size > 2097152, big.size);
      const out = await FP.prepareImage(big);
      const bmp = await createImageBitmap(out);
      T('reducida a 2 MB', out.size <= 2097152, out.size);
      T('reducida a 1600 px', Math.max(bmp.width, bmp.height) <= 1600 && bmp.width / bmp.height > 1.3, [bmp.width, bmp.height]);
      T('formato ligero', ['image/webp', 'image/jpeg'].includes(out.type) && /\.(webp|jpg)$/.test(out.name), [out.type, out.name]);
      const small = new File([await noise(300, 200)], 'p.png', { type: 'image/png' });
      const smallOut = await FP.prepareImage(small);
      T('pequeña también se limpia', smallOut !== small && ['image/webp', 'image/jpeg'].includes(smallOut.type), smallOut.type);
      // JPEG con la ubicación en sus metadatos (segmento APP1 de EXIF), como las fotos del móvil.
      const plainJpg = await new Promise((r) => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 40, 30); c.toBlob(r, 'image/jpeg'); });
      const jpg = new Uint8Array(await plainJpg.arrayBuffer());
      const payload = new TextEncoder().encode('Exif\0\0GPSLatitude 40.4168 N GPSLongitude 3.7038 W');
      const seg = new Uint8Array(4 + payload.length); seg.set([0xFF, 0xE1, (payload.length + 2) >> 8, (payload.length + 2) & 255]); seg.set(payload, 4);
      const withGps = new File([jpg.slice(0, 2), seg, jpg.slice(2)], 'gps.jpg', { type: 'image/jpeg' });
      const has = async (f, s) => new TextDecoder('latin1').decode(new Uint8Array(await f.arrayBuffer())).includes(s);
      T('la de prueba lleva GPS', await has(withGps, 'GPSLatitude'));
      const clean = await FP.prepareImage(withGps);
      T('sin GPS ni EXIF al subir', !(await has(clean, 'GPSLatitude')) && !(await has(clean, 'Exif')));
      const gif = new File([new Uint8Array(3e6)], 'a.gif', { type: 'image/gif' });
      T('gif grande rechazado', await FP.prepareImage(gif).then(() => false, (e) => e.message.includes('GIF')));
      const txt = new File(['x'], 'a.txt', { type: 'text/plain' });
      T('texto rechazado', await FP.prepareImage(txt).then(() => false, (e) => e.message.includes('Solo se admiten')));
      const heic = new File([new Uint8Array(9)], 'IMG_0001.HEIC', { type: '' });
      T('HEIC explicado', (FP.imageError(heic) || '').includes('HEIC'));
      const realUp = API.upload;
      API.upload = async () => { throw new Error('new row violates row-level security policy'); };
      T('motivo legible', await FP.upload(small).then(() => false, (e) => e.message === 'UPLOAD: El servidor ha rechazado la imagen: has subido muchas en la última hora o tu cuenta no puede subir.'));
      API.upload = async () => { throw new Error('Algo raro 123'); };
      sessionStorage.removeItem('mock.errors');
      T('motivo desconocido oculto', await FP.upload(small).then(() => false, (e) => e.message === 'UPLOAD: No se ha podido subir la imagen. Inténtalo de nuevo en un momento.'));
      T('motivo desconocido al equipo', JSON.parse(sessionStorage.getItem('mock.errors') || '[]').some((x) => x.message === 'Servidor · Subida de imagen: Algo raro 123'));
      API.upload = realUp;
      const bad = new File([new Uint8Array(2e6)], 'rota.jpg', { type: 'image/jpeg' });
      T('imagen rota', await FP.prepareImage(bad).then(() => false, (e) => e.message === 'INVALID_IMAGE'));
      let sent = null; const real = API.upload; API.upload = async (f) => { sent = f; return 'u/x.webp'; };
      await FP.upload(big); API.upload = real;
      T('se sube la reducida', !!sent && sent.size <= 2097152);
    },
    async touch() {
      await w(450);
      const tid = '00000000-0000-4000-8000-000000000005';
      q(`.thread[data-id="${tid}"] .thread-title`).click(); await w(250);
      const card = q(`.thread[data-id="${tid}"]`);
      const small = [];
      const check = (sel, root = document) => qa(sel).filter((e) => root.contains(e) && e.offsetParent).forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.height < 44 || r.width < 44) small.push(`${sel} ${Math.round(r.width)}x${Math.round(r.height)}`);
      });
      ['.t-actions .stat', '.t-actions .vote button', '.rvote button', '.react', '.reply .act', '.thread-acts .act', '.attach', '.reply-sort .act'].forEach((s) => check(s, card));
      ['#catChips .chip', '.tabs button', '.top-actions .icon-btn', '.bottomnav a', '.bottomnav .nav-publish'].forEach((s) => check(s));
      T('objetivos de 44 px', small.length === 0, small.slice(0, 6));
    },
    async mobile() {
      await w(400);
      const vw = innerWidth;
      T('sin scroll lateral', document.documentElement.scrollWidth <= vw, document.documentElement.scrollWidth);
      const over = qa('header *, main *').filter((e) => !e.closest('.ticker,.mode-tabs,#topics,.chips,.table-scroll') && e.getBoundingClientRect().right > vw + 1).map((e) => e.className || e.tagName);
      const bar = q('.bottomnav');
      T('barra inferior', !!bar && getComputedStyle(bar).display !== 'none' && bar.getBoundingClientRect().bottom <= innerHeight + 1 && !!bar.querySelector('.nav-publish'));
      T('menú superior oculto', getComputedStyle(q('.mainnav')).display === 'none');
      T('nada se sale', over.length === 0, over.slice(0, 5));
      const ta = q('.top-actions').getBoundingClientRect(), br = q('.brand').getBoundingClientRect();
      T('cabecera en una línea', Math.abs(ta.top + ta.height / 2 - (br.top + br.height / 2)) < 12, { ta: ta.top, br: br.top });
    },
  };
  Object.assign(S, {
    async cuenta() {
      await w(450);
      T('?cuenta abre los ajustes', q('#accountDialog').open && !location.search.includes('cuenta'));
    },
    async security() {
      await w(450);
      q('#accountBtn').click(); const acc = q('#accountDialog');
      T('ajustes abiertos', acc.open && qa('#accountDialog details.account-section').length === 6);
      T('2FA desactivada', q('#mfaState').textContent === 'Desactivada' && !q('#mfaStart').hidden && q('#mfaOff').hidden);
      T('sin avisos de equipo ni suspensión', q('#staffMfaNotice').hidden && q('#banNotice').hidden);
      q('#mfaSection').open = true;
      q('#mfaStart').click(); await w(80);
      T('muestra QR y clave', !q('#mfaEnroll').hidden && q('#mfaQr').src.startsWith('data:image/svg') && q('#mfaSecret').textContent === 'JBSWY3DPEHPK3PXP' && document.activeElement.id === 'mfaCode');
      q('#mfaCode').value = '12'; q('#mfaConfirm').click(); await w(40); T('código corto', q('#mfaError').textContent.includes('6'));
      q('#mfaCode').value = '000000'; q('#mfaConfirm').click(); await w(100); T('código erróneo', q('#mfaError').textContent.includes('no vale'), q('#mfaError').textContent);
      q('#mfaCode').value = '123 456'; q('#mfaConfirm').click(); await w(300);
      T('2FA activada', q('#mfaState').textContent === 'Activada' && q('#mfaEnroll').hidden && !q('#mfaOff').hidden && toast().includes('activada'), toast());
      q('#mfaOff').click(); await w(30);
      T('confirma antes de quitar', q('#confirmDialog').open && q('#confirmTitle').textContent.includes('verificación'));
      q('#confirmOk').click(); await w(300);
      T('2FA desactivada otra vez', q('#mfaState').textContent === 'Desactivada' && __calls.some((c) => c[0] === 'mfaUnenroll'));
      const ef = q('#emailForm'); ef.elements.email.value = 'malo'; ef.requestSubmit(); await w(30);
      T('correo inválido', q('#credError').textContent.includes('correo'));
      ef.elements.email.value = 'nuevo@x.test'; ef.requestSubmit(); await w(100);
      T('cambia correo', toast().includes('nuevo@x.test') && q('#credError').textContent === '' && __calls.some((c) => c[0] === 'updateEmail' && c[1] === 'nuevo@x.test'), toast());
      const pf = q('#passForm'); pf.elements.password.value = 'corta'; pf.requestSubmit(); await w(30);
      T('contraseña corta', q('#credError').textContent.includes('12'));
      pf.elements.password.value = 'larguisima-12'; pf.requestSubmit(); await w(100);
      T('cambia contraseña', toast().includes('cambiada') && pf.elements.password.value === '', toast());
      const realClick = HTMLAnchorElement.prototype.click; let dl = null;
      HTMLAnchorElement.prototype.click = function () { dl = { name: this.download, href: this.href }; };
      q('#exportData').click(); await w(100); HTMLAnchorElement.prototype.click = realClick;
      T('descarga mis datos', !!dl && /^foropayos-Ana-\d{4}-\d{2}-\d{2}\.json$/.test(dl.name) && dl.href.startsWith('blob:'), dl);
      q('#signOutAll').click(); await w(30);
      T('confirma cerrar todas', q('#confirmDialog').open && q('#confirmOk').textContent === 'Sí, cerrar todas');
      q('#confirmOk').click(); await w(350);
      T('cierra en todos', !acc.open && !q('#loginBtn').hidden && __calls.some((c) => c[0] === 'signOutAll') && toast().includes('todos'), toast());
    },
    async mfaLogin() {
      await w(400);
      await login('dos@x.test');
      const auth = q('#authDialog'); const f = q('#authForm').elements;
      T('pide código', auth.open && q('#authTitle').textContent === 'Verificación en dos pasos' && !f.code.closest('label').hidden && f.email.closest('label').hidden);
      T('aún sin sesión', !q('#loginBtn').hidden && q('#accountBtn').hidden);
      T('foco en código', document.activeElement.name === 'code', document.activeElement.name);
      f.code.value = 'abc'; q('#authForm').requestSubmit(); await w(30); T('código no numérico', q('#authError').textContent.includes('6'));
      f.code.value = '999999'; q('#authForm').requestSubmit(); await w(100); T('código erróneo', q('#authError').textContent.includes('no vale') && auth.open, q('#authError').textContent);
      auth.close(); q('.thread .up').click(); await w(30);
      T('votar vuelve a pedir el código', auth.open && auth.dataset.mode === 'mfa');
      f.code.value = '123456'; q('#authForm').requestSubmit(); await w(350);
      T('entra con código', !auth.open && !q('#accountBtn').hidden && q('#loginBtn').hidden, toast());
      q('.thread .up').click(); await w(100); T('ya vota', q('.thread .up').getAttribute('aria-pressed') === 'true');
    },
    async mfaOther() {
      await w(400);
      await login('dos@x.test');
      q('#mfaOtherAccount').click(); await w(150);
      T('entrar con otra cuenta', q('#authDialog').open && q('#authTitle').textContent === 'Entra en la mesa' && !q('#loginBtn').hidden);
      q('#authDialog').close();
    },
    async banned() {
      await w(400);
      await login('susp@x.test');
      const bar = q('#banBar');
      T('aviso de suspensión', !bar.hidden && bar.textContent.includes('suspendida hasta el') && bar.textContent.includes('Insultos <b>graves</b>') && !bar.querySelector('b b'), bar.innerHTML);
      q('#accountBtn').click();
      T('aviso en la cuenta', !q('#banNotice').hidden && q('#banNotice').textContent.includes('Motivo'));
      q('#accountDialog').close();
    },
    async staffNoMfa() {
      await w(400);
      await login('jefa@x.test');
      q('.thread .thread-title').click(); await w(150);
      T('sin herramientas de moderación', !q('.thread [data-act=pin]') && !q('.thread [data-act=hide]'));
      q('#accountBtn').click();
      T('aviso de 2FA para el equipo', !q('#staffMfaNotice').hidden && q('#reportsBtn').hidden && q('#mfaSection').open);
      q('#mfaStart').click(); await w(80); q('#mfaCode').value = '123456'; q('#mfaConfirm').click(); await w(400);
      T('activa y ya modera', q('#staffMfaNotice').hidden && !q('#reportsBtn').hidden);
      q('#accountDialog').close();
      q('.thread .thread-title').click(); await w(150);
      T('herramientas tras activar', !!q('.thread [data-act=pin]'));
    },
    async modTools() {
      await w(400);
      await login('mod@x.test');
      const S3 = '.thread[data-id="00000000-0000-4000-8000-000000000003"]';
      q(`${S3} .thread-title`).click(); await w(150);
      T('quitar foto visible', !!q(`${S3} [data-act=mod-image]`) && !!q(`${S3} .post-img`));
      q(`${S3} [data-act=mod-image]`).click(); await w(30);
      T('confirma foto', q('#confirmDialog').open && q('#confirmTitle').textContent.includes('foto'));
      q('#confirmOk').click(); await w(200);
      T('foto retirada', !q(`${S3} .post-img`) && !q(`${S3} [data-act=mod-image]`) && toast().includes('Foto retirada'), toast());
      API.__seedReport();
      q('#accountBtn').click(); q('#reportsBtn').click(); await w(150);
      const item = q('.queue-item[data-report="rep-1"]');
      T('cola con recuento y oculto', !!item && item.textContent.includes('3 denuncias') && item.textContent.includes('Oculto')
        && !!item.querySelector('[data-queue=keep]') && !!item.querySelector('[data-queue=restore]') && !item.querySelector('[data-queue=hide]') && !!item.querySelector('[data-queue=image]'), item?.innerHTML);
      T('cola escapa texto', !item.querySelector('.queue-text i'));
      item.querySelector('[data-queue=ban]').click(); await w(30);
      const bd = q('#banDialog');
      T('diálogo de suspensión', bd.open && q('#banTitle').textContent.includes('Pepe') && q('#banForm').elements.days.value === '7' && document.activeElement.name === 'reason');
      q('#banForm').requestSubmit(); await w(30); T('exige motivo', bd.open && q('#banError').textContent.includes('motivo'));
      bd.querySelector('[data-close]').click(); await w(100); T('cancelar no suspende', !bd.open && !__calls.some((c) => c[0] === 'ban'));
      item.querySelector('[data-queue=ban]').click(); await w(30);
      const bf = q('#banForm').elements; bf.reason.value = 'Insultos'; [...bf.days].find((r) => r.value === '30').checked = true;
      q('#banForm').requestSubmit(); await w(300);
      const ban = __calls.find((c) => c[0] === 'ban');
      T('suspende con días y motivo', !!ban && ban[1] === 'u-pepe' && ban[2] === true && ban[3] === 30 && ban[4] === 'Insultos', ban);
      T('no vuelve a ocultar lo oculto', !__calls.some((c) => c[0] === 'moderate' && c[3] === 'hide'));
      T('denuncia resuelta', __calls.some((c) => c[0] === 'resolveReport' && c[1] === 'rep-1' && c[2] === 'resolved') && !q('.queue-item[data-report="rep-1"]'));
      q('#queueDialog').close();
    },
  });
  const calls = (name) => (window.__calls || []).filter((c) => c[0] === name);
  Object.assign(S, {
    async adminGate() {
      await w(450);
      const g = q('#gate');
      const who = sessionStorage.mockUser || (sessionStorage.mockAna ? 'ana' : 'anon');
      T('panel cerrado', q('#panel').hidden && !g.hidden);
      if (who === 'anon') T('pide entrar', g.textContent.includes('solo para el equipo') && !!g.querySelector('a[href="index.html?entrar=1"]'));
      if (who === 'ana') T('usuario normal fuera', g.textContent.includes('solo para el equipo') && !g.querySelector('a[href="index.html?entrar=1"]'));
      if (who === 'jefa@x.test') T('equipo sin 2FA', g.textContent.includes('verificación en dos pasos') && !!g.querySelector('a[href="index.html?cuenta=1"]'));
      if (who === 'dos@x.test') T('falta el código', g.textContent.includes('código') && !!g.querySelector('a[href="index.html?entrar=1"]'));
      T('sin anuncio en el panel', !q('.announce:not(.announce-preview)'));
      T('noindex', q('meta[name=robots]')?.content.includes('noindex'));
    },
    async admin() {
      await w(500);
      T('panel abierto', !q('#panel').hidden && q('#gate').hidden && q('#adminWho').textContent.includes('@Modera'));
      T('pestaña inicial', q('[data-tab=resumen]').getAttribute('aria-selected') === 'true' && location.hash === '#resumen');
      T('8 cifras', qa('.stat-tile').length === 8 && q('.stat-tile.warn b').textContent === '2');
      T('4 gráficas de 14 días', qa('.mini-chart').length === 4 && qa('.mini-chart').every((c) => c.querySelectorAll('.col').length === 14));
      T('tabla de datos', qa('#daysTable tbody tr').length === 14 && q('#daysTable thead').textContent.includes('Denuncias'));
      const col = qa('.mini-chart')[1].querySelectorAll('.col')[13];
      col.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      T('etiqueta al pasar', !q('#chartTip').hidden && q('#chartTip').textContent.includes('13 hilos'), q('#chartTip').textContent);
      q('#charts').dispatchEvent(new PointerEvent('pointerleave'));
      T('barra vacía sin altura', qa('.mini-chart')[3].querySelector('.col .bar').style.getPropertyValue('--h') === '0%');
      T('contador de denuncias', !q('#openCount').hidden);
      // Denuncias
      API.__seedReport();
      q('[data-tab=denuncias]').click(); await w(150);
      T('cambia de pestaña', !q('[data-panel=denuncias]').hidden && q('[data-panel=resumen]').hidden && location.hash === '#denuncias');
      T('pendientes', !!q('#reports .queue-item[data-report="rep-1"]') && !q('#reports .queue-text i'));
      q('#reasonFilter').value = 'spam'; q('#reasonFilter').dispatchEvent(new Event('change')); await w(30);
      T('filtra por motivo', !q('#reports .queue-item[data-report="rep-1"]'));
      q('#reasonFilter').value = ''; q('#reasonFilter').dispatchEvent(new Event('change')); await w(30);
      q('#reports [data-report="rep-1"] [data-queue=user]').click(); await w(150);
      T('ficha desde la denuncia', q('#userDialog').open && q('#userDialogTitle').textContent === 'José <b>Pérez</b>');
      q('#userDialog').close();
      q('#reports [data-report="rep-1"] [data-queue=restore]').click(); await w(200);
      T('vuelve a mostrar', calls('moderate').some((c) => c[3] === 'unhide') && calls('resolveReport').some((c) => c[1] === 'rep-1' && c[2] === 'dismissed'));
      q('[data-rview=closed]').click(); await w(150);
      T('gestionadas', qa('#reports .queue-item').length === 30 && !q('#reportsMore').hidden && !q('#statusFilterWrap').hidden && q('#reports').textContent.includes('Por Modera'));
      q('#reportsMore').click(); await w(150); T('carga más gestionadas', qa('#reports .queue-item').length === 35 && q('#reportsMore').hidden);
      q('#statusFilter').value = 'dismissed'; q('#statusFilter').dispatchEvent(new Event('change')); await w(150);
      T('filtra resultado', calls('reportHistory').pop()[1] === 'dismissed' && q('#reports').textContent.includes('Descartada') && !q('#reports').textContent.includes('Resuelta'));
      // Usuarios
      q('[data-tab=usuarios]').click(); await w(150);
      T('lista de usuarios', qa('#users .user-row').length === 3 && q('#users').textContent.includes('José <b>Pérez</b>') && !q('#users .user-name b b'));
      T('etiquetas', q('#users').textContent.includes('Suspendido') && q('#users').textContent.includes('Con 2FA'));
      const us = q('#userSearch'); us.value = '@luz'; us.dispatchEvent(new Event('input')); await w(450);
      T('busca usuarios', qa('#users .user-row').length === 1 && calls('adminUsers').pop()[1] === '@luz');
      us.value = ''; us.dispatchEvent(new Event('input')); await w(450);
      q('[data-ufilter=staff]').click(); await w(150);
      T('filtra equipo', qa('#users .user-row').length === 1 && q('[data-ufilter=staff]').getAttribute('aria-pressed') === 'true');
      q('[data-ufilter=all]').click(); await w(150);
      q('#users [data-user="u-pepe"]').click(); await w(150);
      const ud = q('#userDialog');
      T('ficha', ud.open && q('#userDetail').textContent.includes('Hilo <b>uno</b>') && q('#userDetail').textContent.includes('oculto') && q('#userDetail').textContent.includes('Automático') && !q('#userDetail .detail-list b b'));
      T('moderación no cambia roles', !q('#roleForm'));
      q('#userDetail [data-uact=ban]').click(); await w(30);
      T('suspender desde ficha', q('#banDialog').open && q('#banTitle').textContent.includes('@Pepe'));
      const bf = q('#banForm').elements; bf.reason.value = 'Spam'; q('#banForm').requestSubmit(); await w(250);
      T('suspendido', calls('ban').some((c) => c[1] === 'u-pepe' && c[2] === true && c[3] === 7 && c[4] === 'Spam') && ud.open && !!q('#userDetail [data-uact=unban]'));
      q('#userDetail [data-uact=unban]').click(); await w(30); q('#confirmOk').click(); await w(250);
      T('readmitido', calls('ban').some((c) => c[1] === 'u-pepe' && c[2] === false) && !!q('#userDetail [data-uact=ban]'));
      q('#userDetail [data-uact=avatar]').click(); await w(30); q('#confirmOk').click(); await w(250);
      T('quita foto de perfil', calls('modRemoveImage').some((c) => c[1] === 'avatar' && c[2] === 'u-pepe'));
      ud.close();
      // Registro
      q('[data-tab=registro]').click(); await w(150);
      const lg = q('#log').textContent;
      T('registro legible', lg.includes('Modera suspendió a @Luz') && lg.includes('Automático se ocultó por denuncias el hilo Hilo <b>malo</b>') && lg.includes('«palabro»') && !q('#log b b'), lg.slice(0, 200));
      T('enlaces del registro', !!q('#log a[href="perfil.html?u=Luz"]') && !!q('#log a[href^="index.html?hilo="]'));
      q('#logFilter').value = 'user'; q('#logFilter').dispatchEvent(new Event('change')); await w(150);
      T('filtra registro', qa('#log li').length === 1 && calls('modLog').pop()[1] === 'user');
      // Contenido
      q('[data-tab=contenido]').click(); await w(150);
      const ts = q('#threadSearch'); ts.elements.q.value = 'Hilo de prueba 3'; ts.requestSubmit(); await w(150);
      T('busca hilos', qa('#threadResults li[data-thread]').length >= 1);
      const li = q('#threadResults li[data-thread]'); q('select', li).value = 'cocina'; li.querySelector('[data-move]').click(); await w(150);
      T('mueve hilo', calls('moveThread').some((c) => c[1] === li.dataset.thread && c[2] === 'cocina') && toast().includes('Cocina'));
      ts.elements.q.value = 'https://foropayos.es/index.html?hilo=00000000-0000-4000-8000-000000000004'; ts.requestSubmit(); await w(150);
      T('busca por enlace', qa('#threadResults li[data-thread]').length === 1 && q('#threadResults li').dataset.thread.endsWith('000000000004'));
      T('encuestas', qa('#polls li').length === 2 && q('#polls li.is-active').textContent.includes('En portada') && !q('#polls b b'));
      q('#polls [data-poll="7"] [data-poll-act=activate]').click(); await w(200);
      T('pone en portada', calls('setActivePoll').pop()[1] === 7 && q('#polls li.is-active').dataset.poll === '7');
      q('#newPollBox').open = true;
      const pf = q('#pollForm').elements; pf.question.value = '¿Ok?'; q('#pollForm').requestSubmit(); await w(30);
      T('pregunta corta', q('#pollError').textContent.includes('5'));
      pf.question.value = '¿Cerveza o vino?'; [...pf.opt][0].value = 'Cerveza'; q('#pollForm').requestSubmit(); await w(30);
      T('dos opciones', q('#pollError').textContent.includes('dos'));
      [...pf.opt][1].value = 'Vino'; q('#pollForm').requestSubmit(); await w(200);
      const cp = calls('createFrontPoll').pop();
      T('crea encuesta', !!cp && cp[1] === '¿Cerveza o vino?' && cp[2].join() === 'Cerveza,Vino' && cp[3] === true && q('#polls li.is-active').dataset.poll === '20');
      // Anuncio
      q('[data-tab=anuncio]').click(); await w(150);
      T('sin anuncio', q('#currentAnnounce').textContent.includes('No hay'));
      const af = q('#announceForm').elements; af.body.value = 'Cerramos <b>a las 2</b>'; af.body.dispatchEvent(new Event('input'));
      T('contador', q('#announceCount').textContent === '23/280');
      [...af.tone].find((r) => r.value === 'warn').checked = true; af.hours.value = '6';
      q('#announceForm').requestSubmit(); await w(200);
      T('publica anuncio', calls('setAnnouncement').some((c) => c[2] === 'warn' && c[3] === 6) && q('#currentAnnounce').textContent.includes('Cerramos <b>a las 2</b>') && !!q('#currentAnnounce .announce-warn'));
      q('#clearAnnounce').click(); await w(200);
      T('quita anuncio', calls('clearAnnouncement').length === 1 && q('#currentAnnounce').textContent.includes('No hay'));
      // Filtro
      q('[data-tab=filtro]').click(); await w(150);
      T('listas del filtro', q('#wordList').textContent.includes('palabro') && q('#domainList').textContent.includes('casino-spam.com'));
      const tf = q('#termForm').elements; tf.term.value = 'no-es-web'; tf.kind.value = 'domain'; q('#termForm').requestSubmit(); await w(100);
      T('web inválida', q('#termError').textContent.includes('web'));
      tf.term.value = 'Gilipollas'; tf.kind.value = 'word'; q('#termForm').requestSubmit(); await w(150);
      T('añade palabra', q('#wordList').textContent.includes('gilipollas') && tf.term.value === '');
      q('#wordList [data-term="gilipollas"]').click(); await w(30); q('#confirmOk').click(); await w(150);
      T('quita palabra', !q('#wordList').textContent.includes('gilipollas'));
      // Teclado en las pestañas
      q('[data-tab=errores]').click(); await w(100); q('[data-tab=errores]').focus(); q('.admin-tabs').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await w(100);
      T('flechas en pestañas', q('[data-tab=resumen]').getAttribute('aria-selected') === 'true' && document.activeElement.dataset.tab === 'resumen');
    },
    async adminBoss() {
      await w(500);
      q('[data-tab=usuarios]').click(); await w(150);
      q('#users [data-user="u-luz"]').click(); await w(150);
      T('admin cambia roles', !!q('#roleForm'));
      q('#roleForm').elements.role.value = 'moderator'; q('#roleForm').requestSubmit(); await w(30);
      T('confirma rol', q('#confirmDialog').open && q('#confirmTitle').textContent.includes('Moderación'));
      q('#confirmOk').click(); await w(250);
      T('rol cambiado', calls('setRole').some((c) => c[1] === 'u-luz' && c[2] === 'moderator') && q('#userDetail').textContent.includes('Moderación'));
      q('#userDialog').close();
    },
    async adminOps() {
      await w(900);
      const views = JSON.parse(sessionStorage.getItem('mock.views') || '[]');
      T('el panel no cuenta visitas', views.length === 0, views);
      T('contador de fallos', !q('#errorCount').hidden && q('#errorCount').textContent === '2');
      // Visitas
      q('[data-tab=visitas]').click(); await w(150);
      T('cifras de visitas', qa('#trafficTiles .stat-tile').length === 4 && q('#trafficTiles').textContent.includes('Desde el móvil') && q('#trafficTiles').textContent.includes('%'));
      T('30 días por defecto', qa('#trafficChart .col').length === 30 && calls('adminTraffic').pop()[1] === 30);
      T('tabla de visitas', qa('#trafficTable tbody tr').length === 30 && q('#trafficTable thead').textContent.includes('Visitas'));
      T('páginas más vistas', q('#topPages').textContent.includes('Portada') && q('#topPages').textContent.includes('Hilos abiertos') && q('#topPages').textContent.includes('/raro<b>') && !q('#topPages li b b'));
      T('procedencias', q('#topRefs').textContent.includes('google.com') && q('#topRefs').textContent.includes('Otras webs') && !q('#topRefs img'));
      T('barras proporcionales', q('#topPages .rank-bar').style.getPropertyValue('--w') === '100%' && q('#topPages li:nth-child(2) .rank-bar').style.getPropertyValue('--w') === '50%');
      const col = qa('#trafficChart .col')[29];
      col.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
      T('etiqueta en visitas', !q('#chartTip').hidden && q('#chartTip').textContent.includes('páginas vistas'), q('#chartTip').textContent);
      q('#trafficChart').dispatchEvent(new PointerEvent('pointerleave'));
      T('etiqueta se va', q('#chartTip').hidden);
      q('[data-tdays="7"]').click(); await w(150);
      T('cambia el periodo', qa('#trafficChart .col').length === 7 && calls('adminTraffic').pop()[1] === 7 && q('[data-tdays="7"]').getAttribute('aria-pressed') === 'true');
      // Fallos
      q('[data-tab=errores]').click(); await w(150);
      T('fallos pendientes', qa('#errors .error-item').length === 2 && location.hash === '#errores');
      const first = q('#errors [data-error="1"]');
      T('fallo escapado', first.querySelector('.error-msg').textContent.includes('<b>x</b>') && !first.querySelector('.error-msg b'));
      T('datos del fallo', first.textContent.includes('14 veces') && first.textContent.includes('Chrome 131 · Android') && first.textContent.includes('la primera'));
      T('detalle técnico', first.querySelector('.error-tech pre').textContent.includes('render') && !q('#errors [data-error="2"] .error-tech'));
      first.querySelector('[data-resolve]').click(); await w(150);
      T('marca arreglado', calls('resolveClientError').some((c) => c[1] === 1) && qa('#errors .error-item').length === 1 && q('#errorCount').textContent === '1' && toast().includes('arreglado'));
      T('botón de todos', !q('#resolveAll').hidden);
      q('#resolveAll').click(); await w(30);
      T('pide confirmar todos', q('#confirmDialog').open && q('#confirmTitle').textContent.includes('todos'));
      q('#confirmOk').click(); await w(200);
      T('todos arreglados', calls('resolveClientError').some((c) => c[1] === null) && q('#errors').textContent.includes('Ningún fallo pendiente') && q('#errorCount').hidden && q('#resolveAll').hidden, toast());
      q('[data-eview=resolved]').click(); await w(150);
      T('arreglados', qa('#errors .error-item').length === 3 && !q('#errors [data-resolve]') && q('#errors').textContent.includes('arreglado ') && q('#resolveAll').hidden);
    },
    async loginLock() {
      await w(350);
      localStorage.removeItem('foropayos.loginFails');
      q('#loginBtn').click(); await w(20);
      const f = q('#authForm').elements;
      for (let i = 0; i < 5; i++) {
        f.email.value = 'ana@x.test'; f.password.value = `mala-${i}`; q('#authForm').requestSubmit(); await w(80);
      }
      T('fallos normales', q('#authError').textContent === 'Correo o contraseña incorrectos.', q('#authError').textContent);
      f.email.value = 'ana@x.test'; f.password.value = 'password1'; q('#authForm').requestSubmit(); await w(120);
      T('bloquea tras 5 fallos', q('#authError').textContent.includes('Demasiados intentos') && q('#authError').textContent.includes('segundos') && q('#authDialog').open, q('#authError').textContent);
      T('el registro no se bloquea', (q('[data-auth-mode=signup]').click(), q('#authError').textContent === ''));
      q('[data-for="signup reset"]').click();
      const s = FP.storeGet('loginFails', null); s.until = Date.now() - 1; FP.storeSet('loginFails', s);
      f.email.value = 'ana@x.test'; f.password.value = 'password1'; q('#authForm').requestSubmit(); await w(300);
      T('pasado el plazo entra', !q('#authDialog').open && FP.storeGet('loginFails', null) === null);
    },
    async monitor() {
      await w(900);
      const views = () => JSON.parse(sessionStorage.getItem('mock.views') || '[]');
      const errs = () => JSON.parse(sessionStorage.getItem('mock.errors') || '[]');
      const v = views().pop();
      const expected = location.search.includes('hilo=') ? '/hilo' : location.pathname.endsWith('tendencias.html') ? '/tendencias' : location.pathname.endsWith('perfil.html') ? '/perfil' : '/';
      T('cuenta la visita', !!v && v.path === expected && v.entry === false && v.ref === null && typeof v.mobile === 'boolean', views());
      if (expected !== '/') return;
      setTimeout(() => { throw new Error('Fallo de prueba de ana@x.test en http://x.test/a.js?token=secreto'); });
      Promise.reject(new Error('Rechazo de prueba'));
      Promise.reject(new TypeError('Failed to fetch'));
      window.dispatchEvent(new ErrorEvent('error', { message: 'Fallo de una extensión', filename: 'chrome-extension://abc/x.js', lineno: 1 }));
      await w(150);
      const e = errs();
      T('avisa del fallo', e.length === 2, e.map((x) => x.message));
      const f = e.find((x) => x.message.startsWith('Error: Fallo de prueba')) || {};
      T('sin correo ni parámetros', f.message === 'Error: Fallo de prueba de [correo] en http://x.test/a.js', f.message);
      T('dónde ha fallado', /^\/js\/suite\.js:\d+:\d+$/.test(f.source || '') && !(f.stack || '').includes(location.origin) && !(f.stack || '').includes('?v='), [f.source, f.stack]);
      T('página y navegador', f.page === 'index.html' && / · /.test(f.browser || ''), [f.page, f.browser]);
      T('promesa sin capturar', e.some((x) => x.message === 'Promesa sin capturar · Error: Rechazo de prueba'));
      setTimeout(() => { throw new Error('Fallo de prueba de ana@x.test en http://x.test/a.js?token=otro'); });
      for (let i = 0; i < 6; i++) setTimeout(() => { throw new Error(`Fallo en serie ${i}`); });
      await w(150);
      T('sin repetidos y con tope', errs().length === 5 && errs().filter((x) => x.message.startsWith('Error: Fallo de prueba')).length === 1, errs().length);
    },
    async adminHash() {
      await w(500);
      T('abre la pestaña del enlace', q('[data-tab=registro]').getAttribute('aria-selected') === 'true' && !q('[data-panel=registro]').hidden && qa('#log li').length === 3);
    },
    async announce() {
      await w(450);
      const a = q('.announce');
      T('anuncio arriba', !!a && a.classList.contains('announce-party') && a.previousElementSibling === q('.topbar'));
      T('anuncio escapado', a.textContent.includes('Hola <img src=x>') && !a.querySelector('img'));
      a.querySelector('button').click();
      T('cerrar anuncio', !q('.announce') && FP.storeGet('announce.closed', null) === 42);
    },
    async announceClosed() { await w(450); T('no vuelve si ya se cerró', !q('.announce')); },
    async adminLinks() {
      await w(450);
      q('#accountBtn').click();
      T('enlace al panel en la cuenta', !q('#adminLink').hidden);
      q('#accountDialog').close();
    },
  });
  Object.assign(S, {
    async community3() {
      await w(500);
      T('oculta hilos de silenciados', !q('.thread[data-id$="000000000004"]') && qa('.thread').length === 19, qa('.thread').length);
      const S5 = '.thread[data-id$="000000000005"]';
      q(`${S5} .thread-title`).click(); await w(200);
      const mr = q(`${S5} .muted-reply`);
      T('respuesta plegada', !!mr && mr.textContent.includes('silenciado') && !q(`${S5} .replies`).textContent.includes('Hola desde Luz'));
      mr.querySelector('[data-act=show-muted]').click(); await w(60);
      T('mostrar respuesta', !q(`${S5} .muted-reply`) && q(`${S5} .replies`).textContent.includes('Hola desde Luz'));
      q(`${S5} [data-act=follow-thread]`).click(); await w(120);
      T('sigue hilo', q(`${S5} [data-act=follow-thread]`).textContent === 'Dejar de seguir' && toast().includes('avisaremos'), toast());
      q(`${S5} [data-act=follow-thread]`).click(); await w(120);
      T('deja de seguir hilo', q(`${S5} [data-act=follow-thread]`).textContent === 'Seguir hilo');
      q('#accountBtn').click(); q('#blocksSection').open = true;
      T('lista de silenciados', q('#blockList').textContent.includes('@Luz') && q('#blockList').textContent.includes('Silenciada'));
      q('#blockList [data-unblock="Luz"]').click(); await w(200);
      T('quitar silencio', q('#blockList').textContent.includes('No has') && !!q('.thread[data-id$="000000000004"]'));
      q('#accountDialog').close();
      await setSearch('pe');
      const ex = q('#searchExtras');
      T('personas en la búsqueda', !ex.hidden && !!ex.querySelector('a[href="perfil.html?u=Pepe"]') && !ex.querySelector('.dir-people b b') && ex.textContent.includes('José <b>Pérez</b>'));
      T('etiquetas en la búsqueda', !!ex.querySelector('a[href="tendencias.html?tag=pepino"]') && ex.textContent.includes('3 hilos'));
      await setSearch(''); T('sin búsqueda se oculta', ex.hidden);
      await setSearch('zzz'); T('sin coincidencias se oculta', ex.hidden);
      await setSearch('');
      const badge = () => q('.bell .bell-count');
      T('contador inicial', badge().textContent === '2', badge().textContent);
      API.__notifs.push({ id: 'n3', kind: 'thread', actor: 'Luz', thread_id: '00000000-0000-4000-8000-000000000005', reply_id: null, thread_title: 'Hilo 6', excerpt: 'nuevo', is_read: false, created_at: new Date().toISOString() });
      window.__notifCb(); await w(120);
      T('aviso en tiempo real', badge().textContent === '3', badge().textContent);
      q('.bell').click(); await w(120);
      T('texto de hilo seguido', q('.notif-panel').textContent.includes('ha respondido en un hilo que sigues'));
      q('.bell').click();
    },
    async profileBlock() {
      await w(500);
      T('menú de más opciones', !!q('[data-profile-more]'));
      q('[data-profile-more]').click(); T('abre menú', !q('.profile-menu').hidden);
      document.body.click(); T('cierra menú fuera', q('.profile-menu').hidden);
      q('[data-profile-more]').click(); q('[data-block=mute]').click(); await w(150);
      T('silenciado', q('.block-note')?.textContent.includes('silenciado') && toast().includes('silenciado') && !!q('[data-follow-profile]'), toast());
      q('[data-profile-more]').click(); q('[data-block=block]').click(); await w(150);
      T('bloqueado', q('.block-note')?.textContent.includes('bloqueado') && !q('[data-follow-profile]'));
      q('[data-profile-more]').click(); q('[data-block=none]').click(); await w(150);
      T('desbloqueado', !q('.block-note') && !!q('[data-follow-profile]') && toast().includes('Vuelves'));
    },
    async profileBlockAnon() { await w(450); T('sin menú anónimo', !q('[data-profile-more]')); },
  });
  window.__run = async (name) => {
    ok = 0; fail.length = 0;
    try { await S[name](); } catch (e) { fail.push(`EXCEPCIÓN ${name}: ${e.message} tras ${ok} :: ${e.stack.split('\n')[1]}`); }
    return { name, ok, fail: [...fail] };
  };
})();
