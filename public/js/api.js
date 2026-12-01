// Única capa que habla con Supabase.
window.API = (() => {
  'use strict';
  const cfg = window.FOROPAYOS_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const client = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;

  async function rpc(name, args) {
    const { data, error } = await client.rpc(name, args || {});
    if (error) throw new Error(error.message);
    return data;
  }

  async function auth(promise) {
    const { data, error } = await promise;
    if (error) throw new Error(error.message);
    return data;
  }

  async function currentUserId() {
    const { data } = await client.auth.getSession();
    if (!data.session) throw new Error('AUTH_REQUIRED');
    return data.session.user.id;
  }

  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

  // crypto.randomUUID solo existe en HTTPS o localhost; en una IP local por http no está.
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  async function purgeMyMedia() {
    const uid = await currentUserId();
    const { data } = await client.storage.from('media').list(uid, { limit: 1000 });
    if (data?.length) await client.storage.from('media').remove(data.map((f) => `${uid}/${f.name}`));
  }

  const home = () => new URL('./', location.href).href;

  async function removeMedia(path) {
    const { error } = await client.storage.from('media').remove([path]);
    if (error) throw new Error(error.message);
  }

  return {
    configured,

    onAuth(cb) {
      // Supabase no permite más llamadas dentro de este callback, de ahí el setTimeout.
      client.auth.onAuthStateChange((event, session) => setTimeout(() => cb(event, session), 0));
    },
    signIn: (email, password, captchaToken) => auth(client.auth.signInWithPassword({ email, password, options: { captchaToken } })),
    signUp: (email, password, username, captchaToken, displayName) => auth(client.auth.signUp({
      email, password, options: { data: { username, display_name: displayName || undefined }, emailRedirectTo: home(), captchaToken },
    })),
    signOut: () => auth(client.auth.signOut()),
    resetPassword: (email, captchaToken) => auth(client.auth.resetPasswordForEmail(email, { redirectTo: home(), captchaToken })),
    updatePassword: (password) => auth(client.auth.updateUser({ password })),
    updateEmail: (email) => auth(client.auth.updateUser({ email }, { emailRedirectTo: home() })),
    signOutAll: () => auth(client.auth.signOut({ scope: 'global' })),

    // Verificación en dos pasos (TOTP) de Supabase Auth.
    mfaLevel: () => auth(client.auth.mfa.getAuthenticatorAssuranceLevel()),
    async mfaFactors() { return (await auth(client.auth.mfa.listFactors())).totp || []; },
    async mfaEnroll() {
      // Un alta a medias deja un factor sin verificar que impediría empezar otra.
      const all = (await auth(client.auth.mfa.listFactors())).all || [];
      for (const f of all.filter((x) => x.status !== 'verified')) await auth(client.auth.mfa.unenroll({ factorId: f.id }));
      return auth(client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Foropayos ${new Date().toISOString().slice(0, 16)}` }));
    },
    mfaVerify: (factorId, code) => auth(client.auth.mfa.challengeAndVerify({ factorId, code })),
    mfaUnenroll: (factorId) => auth(client.auth.mfa.unenroll({ factorId })),
    exportData: () => rpc('export_my_data'),

    me: () => rpc('me'),
    usernameAvailable: (name) => rpc('username_available', { p_name: name }),
    listThreads: ({ sort, category, q, limit, offset, thread }) => rpc('list_threads', {
      p_sort: sort, p_category: category || null, p_q: q || null,
      p_limit: limit, p_offset: offset, p_thread: thread || null,
    }),
    trending: ({ mode, hours, tag, limit, offset }) => rpc('trending_threads', {
      p_mode: mode, p_hours: hours, p_tag: tag || null, p_limit: limit, p_offset: offset,
    }),
    topics: (hours) => rpc('trending_topics', { p_hours: hours }),
    listReplies: (thread) => rpc('list_replies', { p_thread: thread }),
    stats: () => rpc('forum_stats'),
    leaders: () => rpc('weekly_leaders'),
    poll: () => rpc('get_active_poll'),
    createThread: (category, title, body, image, options) => rpc('create_thread', {
      p_category: category, p_title: title, p_body: body, p_image: image || null, p_options: options || null,
    }),
    mediaUrl: (path) => `${cfg.supabaseUrl}/storage/v1/object/public/media/${path.split('/').map(encodeURIComponent).join('/')}`,
    async upload(file) {
      const path = `${await currentUserId()}/${uuid()}.${EXT[file.type]}`;
      const { error } = await client.storage.from('media').upload(path, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      return path;
    },
    editPost: (kind, id, title, body) => rpc('edit_post', { p_kind: kind, p_id: id, p_title: title, p_body: body }),
    voteReply: (reply, value) => rpc('vote_reply', { p_reply: reply, p_value: value }),
    react: (thread, target, reaction) => rpc('toggle_reaction', { p_thread: thread, p_target: target, p_reaction: reaction }),
    extras: (thread) => rpc('get_thread_extras', { p_thread: thread }),
    threadPolls: (ids) => rpc('thread_polls', { p_threads: ids }),
    searchUsers: (prefix) => rpc('search_users', { p_prefix: prefix }),
    setAvatar: (path) => rpc('set_my_avatar', { p_path: path }),
    feed: (feed, limit, offset) => rpc('feed_threads', { p_feed: feed, p_limit: limit, p_offset: offset }),
    follow: (username, follow) => rpc('follow_user', { p_username: username, p_follow: follow }),
    bookmark: (thread) => rpc('toggle_bookmark', { p_thread: thread }),
    myBookmarks: () => rpc('my_bookmarks'),
    whoToFollow: () => rpc('who_to_follow'),
    createReply: (thread, body, quote, image) => rpc('create_reply', { p_thread: thread, p_body: body, p_quote: quote || null, p_image: image || null }),
    listNotifications: () => rpc('list_notifications'),
    unreadNotifications: () => rpc('unread_notifications'),
    markNotificationsRead: (id) => rpc('mark_notifications_read', { p_id: id || null }),
    profile: (username) => rpc('get_profile', { p_username: username }),
    userPosts: (username, kind, limit, offset) => rpc('list_user_posts', { p_username: username, p_kind: kind, p_limit: limit, p_offset: offset }),
    setBio: (bio) => rpc('set_my_bio', { p_bio: bio }),
    setProfile: (p) => rpc('set_my_profile', {
      p_display_name: p.display_name, p_bio: p.bio, p_pronouns: p.pronouns,
      p_location: p.location, p_website: p.website, p_accent: p.accent,
    }),
    setCover: (path) => rpc('set_my_cover', { p_path: path }),
    voteThread: (thread, value) => rpc('vote_thread', { p_thread: thread, p_value: value }),
    votePoll: (option) => rpc('vote_poll', { p_option: option }),
    report: (kind, id, reason, details) => rpc('report_content', { p_kind: kind, p_id: id, p_reason: reason, p_details: details }),
    // Al borrar algo propio, su foto se borra también del almacenamiento.
    async deleteMine(kind, id) {
      const path = await rpc('delete_my_post', { p_kind: kind, p_id: id });
      if (path) await removeMedia(path).catch((e) => console.warn('[Foropayos] No se pudo borrar la foto:', e));
    },
    async deleteAccount() {
      await purgeMyMedia().catch(() => {});
      return rpc('delete_my_account');
    },
    moderate: (kind, id, action) => rpc('moderate', { p_kind: kind, p_id: id, p_action: action }),
    ban: (user, banned, days, reason) => rpc('ban_user', { p_user: user, p_banned: banned, p_days: days ?? null, p_reason: reason || null }),
    // Devuelve false si la foto se ha quitado del mensaje pero el archivo no se ha podido borrar.
    async modRemoveImage(kind, id) {
      const path = await rpc('mod_remove_image', { p_kind: kind, p_id: id });
      try { await removeMedia(path); return true; } catch (e) { console.warn('[Foropayos] No se pudo borrar la foto:', e); return false; }
    },
    blockedTerms: () => rpc('list_blocked_terms'),
    setBlock: (username, kind) => rpc('set_user_block', { p_username: username, p_kind: kind }),
    myBlocks: () => rpc('my_blocks'),
    toggleThreadFollow: (id) => rpc('toggle_thread_follow', { p_thread: id }),
    myThreadFollows: () => rpc('my_thread_follows'),
    searchDirectory: (q) => rpc('search_directory', { p_q: q }),
    // Avisa al instante cuando llega una notificación propia. Devuelve la función para dejar de escuchar.
    subscribeNotifications(cb) {
      let channel = null, stopped = false;
      currentUserId().then((uid) => {
        if (stopped) return;
        channel = client.channel(`avisos-${uid}`)
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${uid}` }, () => cb())
          .subscribe();
      }).catch(() => { /* sin tiempo real: queda la consulta periódica */ });
      return () => { stopped = true; if (channel) client.removeChannel(channel); };
    },
    // Panel del equipo.
    adminOverview: () => rpc('admin_overview'),
    adminUsers: (q, filter, limit, offset) => rpc('admin_users', { p_q: q || null, p_filter: filter, p_limit: limit, p_offset: offset }),
    adminUser: (id) => rpc('admin_user', { p_user: id }),
    setRole: (id, role) => rpc('set_user_role', { p_user: id, p_role: role }),
    reportHistory: (status, limit, offset) => rpc('report_history', { p_status: status || null, p_limit: limit, p_offset: offset }),
    modLog: (action, limit, offset) => rpc('mod_log_list', { p_action: action || null, p_limit: limit, p_offset: offset }),
    moveThread: (id, category) => rpc('move_thread', { p_thread: id, p_category: category }),
    adminPolls: () => rpc('admin_polls'),
    createFrontPoll: (question, options, activate) => rpc('create_front_poll', { p_question: question, p_options: options, p_activate: activate }),
    setActivePoll: (id) => rpc('set_active_poll', { p_id: id }),
    announcement: () => rpc('active_announcement'),
    setAnnouncement: (body, tone, hours) => rpc('set_announcement', { p_body: body, p_tone: tone, p_hours: hours ?? null }),
    clearAnnouncement: () => rpc('clear_announcement'),
    addBlockedTerm: (term, kind) => rpc('add_blocked_term', { p_term: term, p_kind: kind }),
    removeBlockedTerm: (term) => rpc('remove_blocked_term', { p_term: term }),
    listReports: () => rpc('list_reports'),
    resolveReport: (id, status) => rpc('resolve_report', { p_id: id, p_status: status }),
    // Operación: fallos del navegador y visitas, sin datos de quién era.
    logClientError: (e) => rpc('log_client_error', { p_message: e.message, p_source: e.source || null, p_stack: e.stack || null, p_page: e.page || null, p_browser: e.browser || null }),
    trackView: (path, ref, entry, mobile) => rpc('track_view', { p_path: path, p_ref: ref || null, p_entry: !!entry, p_mobile: !!mobile }),
    adminTraffic: (days) => rpc('admin_traffic', { p_days: days }),
    clientErrors: (status, limit, offset) => rpc('list_client_errors', { p_status: status, p_limit: limit, p_offset: offset }),
    resolveClientError: (id) => rpc('resolve_client_error', { p_id: id ?? null }),
  };
})();
