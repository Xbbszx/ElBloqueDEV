// Amplía el backend falso con silenciar, bloquear, seguir hilos, buscador y avisos en tiempo real.
(() => {
  const ss = (k, d) => JSON.parse(sessionStorage.getItem(`mock.${k}`) || JSON.stringify(d));
  const sset = (k, v) => sessionStorage.setItem(`mock.${k}`, JSON.stringify(v));
  const LUZ_THREAD = '00000000-0000-4000-8000-000000000004';
  const origThreads = API.listThreads, origReplies = API.listReplies;
  // Un hilo y una respuesta de Luz para poder silenciarla.
  API.listThreads = async (o) => (await origThreads(o)).map((t) => (t.id === LUZ_THREAD ? { ...t, author: 'Luz', author_name: null } : t));
  API.listReplies = async (id) => {
    const rows = await origReplies(id);
    if (id.endsWith('000000000005')) rows.push({ id: 'luz-reply', body: 'Hola desde Luz', created_at: new Date().toISOString(), hidden: false, author: 'Luz', author_name: null, is_mine: false, score: 0, my_vote: 0, quote_id: null });
    return rows;
  };
  API.myBlocks = async () => Object.entries(ss('blocks', {})).map(([username, kind]) => ({ username, display_name: null, avatar_path: null, kind, created_at: new Date().toISOString() }));
  API.setBlock = async (username, kind) => {
    const b = ss('blocks', {});
    if (kind === 'none') delete b[username]; else b[username] = kind;
    sset('blocks', b);
    return kind === 'none' ? null : kind;
  };
  API.myThreadFollows = async () => ss('tfollows', []);
  API.toggleThreadFollow = async (id) => {
    const s = new Set(ss('tfollows', []));
    const on = !s.has(id);
    if (on) s.add(id); else s.delete(id);
    sset('tfollows', [...s]);
    return on;
  };
  API.searchDirectory = async (q) => {
    const s = q.toLowerCase().replace(/^[@#]/, '');
    const users = [{ username: 'Pepe', display_name: 'José <b>Pérez</b>', avatar_path: null, bio: null }, { username: 'Luz', display_name: null, avatar_path: null, bio: null }]
      .filter((u) => u.username.toLowerCase().includes(s));
    const tags = [{ tag: 'pepino', threads: 3 }, { tag: 'itv', threads: 1 }].filter((t) => t.tag.startsWith(s));
    return { users, tags };
  };
  API.subscribeNotifications = (cb) => { window.__notifCb = cb; return () => { window.__notifCb = null; }; };
})();
