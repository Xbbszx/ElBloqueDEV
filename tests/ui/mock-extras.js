// Amplía el backend falso con las mejoras.
(() => {
  const over = {}, polls = {}, reactions = {}; let optId = 100;
  const merge = (r) => ({ score: 0, my_vote: 0, edited_at: null, image_path: null, author_avatar: null, ...r, ...(over[r.id] || {}) });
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
  API.profile = async (u) => { const p = await orig.pr(u); if (p) { p.badges = ['fundador', 'dueno']; if (window.__avatar) p.avatar_path = window.__avatar; } return p; };
})();
