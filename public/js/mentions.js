// Autocompletado de @usuario en cualquier área de texto.
(() => {
  'use strict';
  if (!API.configured) return;
  const { esc, avatar } = FP;
  let box = null, area = null, items = [], active = 0, timer = null, token = 0;

  function close() {
    clearTimeout(timer);
    token++;
    box?.remove();
    box = null;
    area = null;
    items = [];
  }

  function queryAt(el) {
    const before = el.value.slice(0, el.selectionStart);
    return before.match(/(?:^|[\s(])@([A-Za-z0-9_]{1,20})$/)?.[1] || null;
  }

  function highlight() {
    [...box.children].forEach((c, i) => c.setAttribute('aria-selected', i === active));
  }

  function pick(i) {
    const el = area;
    const name = items[i].username;
    const pos = el.selectionStart;
    const before = el.value.slice(0, pos).replace(/@([A-Za-z0-9_]{1,20})$/, `@${name} `);
    el.value = before + el.value.slice(pos);
    el.setSelectionRange(before.length, before.length);
    close();
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.focus();
  }

  function show(el, rows) {
    if (!box) {
      box = document.createElement('div');
      box.className = 'mention-box';
      box.setAttribute('role', 'listbox');
      el.parentElement.append(box);
      box.addEventListener('mousedown', (e) => {
        const opt = e.target.closest('[data-i]');
        if (opt) { e.preventDefault(); pick(Number(opt.dataset.i)); }
      });
    }
    area = el;
    items = rows;
    active = 0;
    box.innerHTML = rows.map((r, i) => `<div role="option" data-i="${i}">${avatar(r.username, r.avatar_path)}<span class="who-name">${esc(r.display_name || r.username)}</span><span class="handle">@${esc(r.username)}</span></div>`).join('');
    highlight();
  }

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.tagName !== 'TEXTAREA') return;
    const q = queryAt(el);
    clearTimeout(timer);
    if (!q) { close(); return; }
    const req = ++token;
    timer = setTimeout(async () => {
      let rows = [];
      try { rows = await API.searchUsers(q); } catch (x) { /* sin sugerencias */ }
      if (req !== token || document.activeElement !== el) return;
      if (rows.length) show(el, rows); else close();
    }, 150);
  });

  // En captura para adelantarse a Enter y a Escape del diálogo.
  document.addEventListener('keydown', (e) => {
    if (!box || e.target !== area) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
      highlight();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  }, true);

  document.addEventListener('focusout', (e) => { if (e.target === area) setTimeout(close, 0); });
})();
