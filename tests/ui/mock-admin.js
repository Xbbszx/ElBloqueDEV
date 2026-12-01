// Amplía el backend falso con el panel del equipo y el anuncio fijo.
(() => {
  const log = (name, ...args) => { (window.__calls ||= []).push([name, ...args]); };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
  API.adminOverview = async () => ({
    members: 120, new_7d: 9, active_7d: 31, threads: 25, replies: 3, open_reports: 2, banned: 1, auto_hidden_7d: 1,
    days: Array.from({ length: 14 }, (_, i) => ({ day: day(13 - i), signups: i % 3, threads: i, replies: 2 * i, reports: i === 13 ? 2 : 0 })),
  });
  const users = [
    { id: 'u-pepe', username: 'Pepe', display_name: 'José <b>Pérez</b>', avatar_path: 'u/a.png', role: 'user', is_banned: false, banned_until: null, ban_reason: null, created_at: '2026-01-15T10:00:00Z', threads: 25, replies: 2, reports_against: 3, has_mfa: false },
    { id: 'u-luz', username: 'Luz', display_name: null, avatar_path: null, role: 'user', is_banned: true, banned_until: '2099-01-01T00:00:00Z', ban_reason: 'Spam', created_at: '2026-11-28T10:00:00Z', threads: 1, replies: 0, reports_against: 5, has_mfa: false },
    { id: 'u-mod', username: 'Modera', display_name: null, avatar_path: null, role: 'moderator', is_banned: false, banned_until: null, ban_reason: null, created_at: '2026-02-01T10:00:00Z', threads: 3, replies: 9, reports_against: 0, has_mfa: true },
  ];
  API.adminUsers = async (q, filter, limit, offset) => {
    log('adminUsers', q, filter);
    const s = (q || '').toLowerCase().replace(/^@/, '');
    return copy(users.filter((u) => (!s || u.username.toLowerCase().includes(s))
      && (filter === 'banned' ? u.is_banned : filter === 'staff' ? u.role !== 'user' : filter === 'reported' ? u.reports_against > 0 : true))).slice(offset, offset + limit);
  };
  API.adminUser = async (id) => {
    const u = users.find((x) => x.id === id);
    if (!u) throw new Error('NOT_FOUND');
    return { ...copy(u), cover_path: null, bio: 'Bio <i>x</i>',
      posts: [{ kind: 'thread', id: '00000000-0000-4000-8000-000000000001', thread_id: '00000000-0000-4000-8000-000000000001', text: 'Hilo <b>uno</b>', hidden: true, created_at: new Date().toISOString(), score: 2 }],
      reports: [{ reason: 'acoso', details: null, status: 'open', created_at: new Date().toISOString(), reporter: 'Ana', excerpt: 'Texto feo' }],
      log: [{ action: 'thread:auto_hide', details: 'Ocultado por denuncias', created_at: new Date().toISOString(), actor: 'Automático' }] };
  };
  API.ban = ((orig) => async (id, banned, days, reason) => {
    await orig(id, banned, days, reason);
    const u = users.find((x) => x.id === id);
    if (u) Object.assign(u, { is_banned: banned, ban_reason: banned ? reason : null, banned_until: banned && days ? '2099-01-01T00:00:00Z' : null });
  })(API.ban);
  API.setRole = async (id, role) => { log('setRole', id, role); users.find((x) => x.id === id).role = role; };
  API.reportHistory = async (status, limit, offset) => {
    log('reportHistory', status);
    const rows = Array.from({ length: 35 }, (_, i) => ({
      id: `h${i}`, kind: 'reply', content_id: `c${i}`, thread_id: '00000000-0000-4000-8000-000000000002', excerpt: `Respuesta <i>${i}</i>`,
      reason: i % 2 ? 'spam' : 'acoso', details: null, status: i % 3 ? 'resolved' : 'dismissed', created_at: new Date().toISOString(),
      resolved_at: new Date().toISOString(), reporter: 'Ana', author: 'Pepe', resolver: 'Modera' }));
    return rows.filter((r) => !status || r.status === status).slice(offset, offset + limit);
  };
  API.modLog = async (action, limit, offset) => {
    log('modLog', action);
    const rows = [
      { id: 3, created_at: new Date().toISOString(), actor: 'Modera', action: 'user:ban', target: 'u-luz', target_label: '@Luz', details: '7 días · Spam' },
      { id: 2, created_at: new Date().toISOString(), actor: null, action: 'thread:auto_hide', target: '00000000-0000-4000-8000-000000000002', target_label: 'Hilo <b>malo</b>', details: 'Ocultado por denuncias' },
      { id: 1, created_at: new Date().toISOString(), actor: 'Modera', action: 'term:add', target: null, target_label: null, details: 'palabro' },
    ];
    return rows.filter((r) => !action || r.action.startsWith(`${action}:`)).slice(offset, offset + limit);
  };
  API.moveThread = async (id, cat) => { log('moveThread', id, cat); };
  const polls = [
    { id: 1, question: '¿La tortilla de patatas…?', active: true, options: [{ id: 1, label: 'Con cebolla', votes: 4 }, { id: 2, label: 'Sin cebolla', votes: 3 }] },
    { id: 7, question: '¿Mejor <b>bocadillo</b>?', active: false, options: [{ id: 8, label: 'Calamares', votes: 0 }, { id: 9, label: 'Lomo', votes: 1 }] },
  ];
  API.adminPolls = async () => copy(polls);
  API.setActivePoll = async (id) => { log('setActivePoll', id); polls.forEach((p) => { p.active = p.id === id; }); };
  API.createFrontPoll = async (q, options, activate) => {
    log('createFrontPoll', q, options, activate);
    if (activate) polls.forEach((p) => { p.active = false; });
    polls.unshift({ id: 20, question: q, active: activate, options: options.map((label, i) => ({ id: 30 + i, label, votes: 0 })) });
    return 20;
  };
  const getAnn = () => JSON.parse(sessionStorage.getItem('mock.announce') || 'null');
  API.announcement = async () => getAnn();
  API.setAnnouncement = async (body, tone, hours) => {
    log('setAnnouncement', body, tone, hours);
    sessionStorage.setItem('mock.announce', JSON.stringify({ id: Date.now(), body, tone, ends_at: hours ? new Date(Date.now() + hours * 3.6e6).toISOString() : null }));
  };
  API.clearAnnouncement = async () => { log('clearAnnouncement'); sessionStorage.removeItem('mock.announce'); };
  const terms = [{ term: 'palabro', kind: 'word', created_at: new Date().toISOString() }, { term: 'casino-spam.com', kind: 'domain', created_at: new Date().toISOString() }];
  API.blockedTerms = async () => copy(terms);
  API.addBlockedTerm = async (term, kind) => {
    log('addBlockedTerm', term, kind);
    if (kind === 'domain' && !/\.[a-z]{2,}$/i.test(term)) throw new Error('INVALID');
    const t = term.toLowerCase();
    terms.push({ term: t, kind, created_at: new Date().toISOString() });
    return t;
  };
  API.removeBlockedTerm = async (term) => { log('removeBlockedTerm', term); terms.splice(terms.findIndex((t) => t.term === term), 1); };
})();
