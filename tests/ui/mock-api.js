// Backend falso solo para probar la interfaz.
window.API = (() => {
  const uid = () => crypto.randomUUID();
  // [usuario, rol, verificación en dos pasos activada, suspensión]
  const roles = {
    'mod@x.test': ['Modera', 'moderator', true], 'ana@x.test': ['Ana', 'user', false],
    'dos@x.test': ['Dos', 'user', true], 'jefa@x.test': ['Jefa', 'admin', false], 'boss@x.test': ['Boss', 'admin', true],
    'susp@x.test': ['Susp', 'user', false, { banned_until: '2099-12-08T20:30:00Z', ban_reason: 'Insultos <b>graves</b>' }],
  };
  const account = (username, role, mfa, ban) => ({ username, role, is_banned: !!ban, banned_until: null, ban_reason: null, ...(ban || {}), has_mfa: mfa, aal: mfa && username !== 'Dos' ? 'aal2' : 'aal1' });
  let me = sessionStorage.mockUser ? account(...roles[sessionStorage.mockUser]) : sessionStorage.mockAna ? account('Ana', 'user', false) : null, cb = null, fail = null;
  const threads = [], replies = {};
  for (let i = 0; i < 25; i++) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    threads.push({ id, category_id: ['barra', 'motor', 'cocina'][i % 3], title: `Hilo de prueba ${i + 1}`, body: 'Cuerpo con <b>html</b> y <script>window.pwn=1<\/script>', created_at: new Date(Date.now() - i * 3.6e6).toISOString(), pinned: false, locked: false, hidden: false, score: 30 - i, reply_count: 0, author: 'Pepe', my_vote: 0 });
    replies[id] = [];
  }
  const poll = { id: 1, question: '¿La tortilla de patatas…?', my_vote: null, options: [{ id: 1, label: 'Con cebolla', votes: null }, { id: 2, label: 'Sin cebolla', votes: null }] };
  replies[threads[5].id].push({ id: 'seed-reply', body: 'Semilla', created_at: new Date().toISOString(), hidden: false, author: 'Pepe', quote_id: 'borrada', quote_author: null, quote_excerpt: null });
  const reports = [];
  var notifs = [{ id: 'n1', kind: 'reply', actor: 'Pepe', thread_id: threads[0].id, reply_id: null, thread_title: 'Titulo <b>x</b>', excerpt: 'Texto <i>y</i>', is_read: false, created_at: new Date().toISOString() }, { id: 'n2', kind: 'vote', actor: 'Luz', thread_id: threads[1].id, reply_id: null, thread_title: 'Otro', excerpt: '', is_read: false, created_at: new Date().toISOString() }];
  const profiles = { pepe: { username: 'Pepe', role: 'admin', bio: 'Bio <b>html</b>', created_at: '2026-01-15T10:00:00Z', is_me: false, threads: 25, replies: 2, points: 300 }, ana: { username: 'Ana', role: 'user', bio: null, created_at: '2026-03-01T10:00:00Z', is_me: true, threads: 0, replies: 0, points: 0 } };
  const need = () => { if (!me) throw new Error('AUTH_REQUIRED'); };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const view = (t) => ({ ...copy(t), is_mine: !!me && t.author === me.username });
  const wrap = (o) => Object.fromEntries(Object.entries(o).map(([k, f]) => [k, async (...a) => {
    await new Promise((r) => setTimeout(r, 10));
    if (fail === k) throw new Error('boom');
    return f(...a);
  }]));
  return { configured: true, __fail: (k) => { fail = k; },
    onAuth(f) { const prev = cb; cb = (e, s) => { if (prev) prev(e, s); f(e, s); }; setTimeout(() => f('INITIAL_SESSION', me ? { user: { id: 'ana@x.test' } } : null)); },
    __notifs: notifs,
    __recovery() { cb('PASSWORD_RECOVERY', { user: { id: 'x' } }); },
    ...wrap({
      signIn(email, pw) { if (pw !== 'password1') throw new Error('Invalid login credentials'); me = account(...roles[email]); const session = { user: { id: email } }; setTimeout(() => cb('SIGNED_IN', session)); return { session }; },
      signUp() { return { session: null }; },
      signOut() { me = null; setTimeout(() => cb('SIGNED_OUT', null)); return {}; },
      resetPassword() { return {}; }, updatePassword() { return {}; },
      me() { return me; },
      usernameAvailable(n) { return n.toLowerCase() !== 'ana'; },
      listThreads({ sort, category, q, limit, offset, thread }) {
        let l = threads.filter((t) => (!t.hidden || me?.role === 'moderator') && (!category || t.category_id === category) && (!thread || t.id === thread) && (!q || t.title.toLowerCase().includes(q.toLowerCase())));
        return l.slice(offset, offset + limit).map(view);
      },
      listReplies(id) { return copy(replies[id] || []).filter((r) => !r.hidden || me?.role === 'moderator').map((r) => ({ ...r, is_mine: !!me && r.author === me.username })); },
      stats() { return { members: 120, threads: 25, replies: 3, categories: { barra: 9, motor: 8, cocina: 8 } }; },
      leaders() { return [{ username: 'Pepe', points: 12 }]; },
      poll() { return copy(poll); },
      createThread(c, title, body) { need(); const id = uid(); threads.unshift({ id, category_id: c, title, body, created_at: new Date().toISOString(), pinned: false, locked: false, hidden: false, score: 0, reply_count: 0, author: me.username, my_vote: 0 }); replies[id] = []; return id; },
      createReply(t, body, quote) { need(); const id = uid(); const q = quote && replies[t].find((r) => r.id === quote); replies[t].push({ id, body, created_at: new Date().toISOString(), hidden: false, author: me.username, quote_id: quote || null, quote_author: q ? q.author : null, quote_excerpt: q ? q.body : null }); threads.find((x) => x.id === t).reply_count++; return id; },
      listNotifications() { need(); return copy(notifs); },
      unreadNotifications() { need(); return notifs.filter((n) => !n.is_read).length; },
      markNotificationsRead(id) { need(); notifs.forEach((n) => { if (!id || n.id === id) n.is_read = true; }); },
      profile(u) { return copy(profiles[u.toLowerCase()] || null); },
      userPosts(u, kind, limit, offset) { if (u.toLowerCase() !== 'pepe') return []; const all = kind === 'threads' ? threads.map((t) => ({ id: t.id, kind: 'thread', thread_id: t.id, title: t.title, body: t.body, created_at: t.created_at, category_id: t.category_id, score: t.score, reply_count: 1 })) : [{ id: 'r1', kind: 'reply', thread_id: threads[0].id, title: 'Hilo x', body: 'Respuesta @Ana', created_at: new Date().toISOString(), category_id: 'motor', score: 0, reply_count: 0 }]; return all.slice(offset, offset + limit); },
      setBio(b) { need(); profiles.ana.bio = b || null; },
      setProfile(p) { need(); Object.assign(profiles.ana, p); },
      setCover(p) { need(); profiles.ana.cover_path = p; },
      voteThread(t, v) { need(); const x = threads.find((y) => y.id === t); x.score += v - x.my_vote; x.my_vote = v; return { score: x.score, my_vote: v }; },
      votePoll(o) { need(); poll.my_vote = o; poll.options.forEach((p) => { p.votes = p.id === o ? 1 : 0; }); return copy(poll); },
      report(kind, id, reason, details) { need(); reports.push({ id: uid(), kind, content_id: id, thread_id: threads[0].id, excerpt: 'Texto <i>denunciado</i>', reason, details, created_at: new Date().toISOString(), reporter: me.username, author: 'Pepe', author_id: uid() }); },
      deleteMine(kind, id) { need(); if (kind === 'thread') threads.find((t) => t.id === id).hidden = true; else Object.values(replies).flat().find((r) => r.id === id).hidden = true; },
      deleteAccount() { need(); return null; },
      moderate(kind, id, action) { need(); if (kind === 'thread') { const t = threads.find((x) => x.id === id); if (action === 'hide') t.hidden = true; if (action === 'unhide') t.hidden = false; if (action === 'pin') t.pinned = true; if (action === 'unpin') t.pinned = false; if (action === 'lock') t.locked = true; if (action === 'unlock') t.locked = false; } else { Object.values(replies).flat().find((r) => r.id === id).hidden = action === 'hide'; } },
      ban() {}, listReports() { return copy(reports); },
      resolveReport(id) { reports.splice(reports.findIndex((r) => r.id === id), 1); },
    }),
  };
})();
