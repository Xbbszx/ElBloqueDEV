// Cuenta y «Publicar» en la cabecera de las páginas que no son la portada (que tiene los suyos).
(() => {
  'use strict';
  if (document.body.dataset.page === 'inicio' || !API.configured) return;
  const actions = document.querySelector('.top-actions');
  if (!actions) return;
  const { esc, avatar } = FP;

  const login = document.createElement('a');
  login.className = 'btn btn-ghost';
  login.id = 'loginLink';
  login.href = 'index.html?entrar=1';
  login.textContent = 'Entrar';

  const account = document.createElement('button');
  account.className = 'account-btn';
  account.type = 'button';
  account.hidden = true;
  account.setAttribute('aria-haspopup', 'true');
  account.setAttribute('aria-expanded', 'false');
  account.setAttribute('aria-label', 'Mi cuenta');

  const publish = document.createElement('a');
  publish.className = 'btn btn-primary header-publish';
  publish.href = 'index.html?publicar=1';
  publish.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>Publicar</span>';

  actions.append(login, account, publish);

  const menu = document.createElement('div');
  menu.className = 'account-menu';
  menu.hidden = true;
  menu.innerHTML = `<p class="account-menu-name"></p>
    <a href="perfil.html" data-my-profile>Ver mi perfil</a>
    <a href="index.html?vista=guardados">Guardados</a>
    <a href="index.html?cuenta=1">Ajustes y seguridad</a>
    <a href="admin.html" data-admin-link hidden>Panel del equipo</a>
    <button type="button" data-signout>Cerrar sesión</button>`;
  document.body.append(menu);

  const close = () => { menu.hidden = true; account.setAttribute('aria-expanded', 'false'); };
  account.addEventListener('click', () => {
    menu.hidden = !menu.hidden;
    account.setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !account.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { close(); account.focus(); } });

  menu.querySelector('[data-signout]').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await API.signOut(); } catch (x) { /* la sesión local se borra igualmente */ }
    e.target.disabled = false;
    close();
  });

  API.onAuth(async (event, session) => {
    if (!session?.user) {
      login.hidden = false;
      account.hidden = true;
      close();
      return;
    }
    let me = null;
    try { me = await API.me(); } catch (x) { /* se queda como «Entrar» */ }
    // Falta el código de la verificación en dos pasos: se pide en la portada al pulsar «Entrar».
    if (!me || (me.has_mfa && me.aal !== 'aal2')) {
      login.hidden = false;
      account.hidden = true;
      return;
    }
    const name = me.display_name || me.username;
    account.innerHTML = `${avatar(me.username, me.avatar_path)}<span class="hide-sm">${esc(name)}</span>`;
    menu.querySelector('.account-menu-name').innerHTML = `<b>${esc(name)}</b><span>@${esc(me.username)}</span>`;
    menu.querySelector('[data-my-profile]').href = `perfil.html?u=${encodeURIComponent(me.username)}`;
    menu.querySelector('[data-admin-link]').hidden = !['moderator', 'admin'].includes(me.role);
    login.hidden = true;
    account.hidden = false;
  });
})();
