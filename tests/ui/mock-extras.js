// Amplía el backend falso con las mejoras.
(() => {
  const over = {}, polls = {}, reactions = {}; let optId = 100;
  const merge = (r) => ({ score: 0, my_vote: 0, edited_at: null, image_path: null, author_avatar: null, author_name: r.author === 'Pepe' ? 'José <b>Pérez</b>' : null, ...r, ...(over[r.id] || {}) });
  const orig = { lt: API.listThreads, lr: API.listReplies, ct: API.createThread, cr: API.createReply, vp: API.votePoll, pr: API.profile };
  API.listThreads = async (o) => (await orig.lt(o)).map(merge);
  API.listReplies = async (id) => (await orig.lr(id)).map(merge);
  API.createThread = async (c, t, b, image, options) => {
    const id = await orig.ct(c, t, b);
    over[id] = { image_path: image || null };
    if (options) polls[id] = { id: 9, question: t, my_vote: null, options: options.map((label) => ({ id: optId++, label, votes: null })) };
    window.__lastThread = id;
    return id;
  };
  API.createReply = async (t, b, q, image) => { const id = await orig.cr(t, b, q); over[id] = { image_path: image || null }; return id; };
  API.votePoll = async (o) => {
    if (o < 100) return orig.vp(o);
    const p = Object.values(polls).find((x) => x.options.some((y) => y.id === o));
    p.my_vote = o; p.options.forEach((x) => { x.votes = x.id === o ? 1 : 0; });
    return JSON.parse(JSON.stringify(p));
  };
  API.threadPolls = async (ids) => ids.filter((id) => polls[id]).map((id) => ({ thread_id: id, poll: JSON.parse(JSON.stringify(polls[id])) }));
  API.extras = async (id) => ({ poll: polls[id] ? JSON.parse(JSON.stringify(polls[id])) : null, reactions: JSON.parse(JSON.stringify(reactions[id] || [])) });
  API.react = async (th, target, reaction) => {
    const l = (reactions[th] ||= []); const i = l.findIndex((x) => x.target === target && x.reaction === reaction);
    if (i >= 0) l.splice(i, 1); else l.push({ target, reaction, n: 1, mine: true });
    return i < 0;
  };
  API.voteReply = async (id, v) => { const c = over[id] || (over[id] = {}); c.score = (c.score || 0) + v - (c.my_vote || 0); c.my_vote = v; return { score: c.score, my_vote: v }; };
  API.editPost = async (kind, id, title, body) => { over[id] = { ...(over[id] || {}), body, edited_at: new Date().toISOString(), ...(kind === 'thread' ? { title } : {}) }; };
  API.searchUsers = async (p) => [{ username: 'Pepe', avatar_path: null }, { username: 'Pedro', avatar_path: null }].filter((u) => u.username.toLowerCase().startsWith(p.toLowerCase()));
  API.upload = async () => 'u/foto.png';
  API.mediaUrl = () => 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  API.setAvatar = async (p) => { window.__avatar = p; };
  // Seguir y guardar persisten en sessionStorage para sobrevivir a recargas del ejecutor.
  const ss = (k, d) => JSON.parse(sessionStorage.getItem(`mock.${k}`) || JSON.stringify(d));
  const sset = (k, v) => sessionStorage.setItem(`mock.${k}`, JSON.stringify(v));
  API.profile = async (u) => {
    const p = await orig.pr(u);
    if (p) {
      p.badges = ['fundador', 'dueno'];
      if (window.__avatar) p.avatar_path = window.__avatar;
      const following = ss('follows', []).includes(p.username);
      p.followers = following ? 1 : 0; p.following = 0; p.is_following = following;
    }
    return p;
  };
  API.bookmark = async (id) => { const s = new Set(ss('saved', [])); const on = !s.has(id); if (on) s.add(id); else s.delete(id); sset('saved', [...s]); return on; };
  API.myBookmarks = async () => ss('saved', []);
  API.follow = async (u, on) => { const s = new Set(ss('follows', [])); if (on) s.add(u); else s.delete(u); sset('follows', [...s]); return on; };
  API.whoToFollow = async () => [{ username: 'Pepe', avatar_path: null, bio: 'Bio de <b>Pepe</b>' }, { username: 'Luz', avatar_path: null, bio: null }]
    .filter((u) => !ss('follows', []).includes(u.username));
  API.feed = async (feed, limit, offset) => {
    window.__feedCalls = (window.__feedCalls || 0) + 1;
    const all = await API.listThreads({ limit: 100, offset: 0 });
    const rows = feed === 'following' ? all.filter((t) => ss('follows', []).includes(t.author))
      : feed === 'saved' ? ss('saved', []).map((id) => all.find((t) => t.id === id)).filter(Boolean) : [];
    return rows.slice(offset, offset + limit);
  };
})();
