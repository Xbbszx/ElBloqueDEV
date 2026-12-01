// Amplía el backend falso con la seguridad: verificación en dos pasos, ajustes, suspensiones y fotos.
(() => {
  const origMe = API.me, origList = API.listThreads, origDelete = API.deleteMine;
  const QR = 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>';
  const cur = async () => origMe();
  window.__calls = [];
  const log = (name, ...args) => { window.__calls.push([name, ...args]); };
  API.mfaLevel = async () => { const me = await cur(); return { currentLevel: me ? me.aal : null, nextLevel: me && me.has_mfa ? 'aal2' : (me ? me.aal : null) }; };
  API.mfaFactors = async () => { const me = await cur(); return me && me.has_mfa ? [{ id: 'f1', status: 'verified' }] : []; };
  API.mfaEnroll = async () => { log('mfaEnroll'); return { id: 'f-new', totp: { qr_code: QR, secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x' } }; };
  API.mfaVerify = async (factor, code) => {
    await new Promise((r) => setTimeout(r, 10));
    if (code !== '123456') throw new Error('Invalid TOTP code entered');
    const me = await cur(); me.has_mfa = true; me.aal = 'aal2'; log('mfaVerify', factor);
    return {};
  };
  API.mfaUnenroll = async (factor) => { const me = await cur(); me.has_mfa = false; log('mfaUnenroll', factor); };
  API.updateEmail = async (email) => { log('updateEmail', email); return {}; };
  API.updatePassword = async (pw) => { log('updatePassword', pw.length); return {}; };
  API.signOutAll = async () => { log('signOutAll'); return API.signOut(); };
  API.exportData = async () => { const me = await cur(); return { profile: { username: me.username }, threads: [] }; };
  // Con el código pendiente, el servidor no deja hacer nada.
  API.voteThread = ((orig) => async (...a) => { const me = await cur(); if (me && me.has_mfa && me.aal !== 'aal2') throw new Error('MFA_REQUIRED'); return orig(...a); })(API.voteThread);
  API.ban = async (...a) => { log('ban', ...a); };
  API.deleteMine = async (...a) => { log('deleteMine', ...a); return origDelete(...a); };
  // Fotos de prueba: la del hilo 3 y una respuesta con foto en el hilo 5.
  const photos = { '00000000-0000-4000-8000-000000000003': 'u/hilo.png' };
  API.listThreads = async (o) => (await origList(o)).map((t) => (t.id in photos ? { ...t, image_path: photos[t.id] } : t));
  API.modRemoveImage = async (kind, id) => { log('modRemoveImage', kind, id); delete photos[id]; return true; };
  // Una denuncia agrupada de un contenido ya oculto con foto, que se añade solo cuando la prueba la pide.
  const origReports = API.listReports, origResolve = API.resolveReport, extra = [];
  API.__seedReport = () => extra.push({
    id: 'rep-1', kind: 'thread', content_id: '00000000-0000-4000-8000-000000000003', thread_id: '00000000-0000-4000-8000-000000000003',
    excerpt: 'Hilo <i>denunciado</i>', reason: 'acoso', details: null, created_at: new Date().toISOString(),
    reporter: 'Luz', author: 'Pepe', author_id: 'u-pepe', reports: 3, content_hidden: true, image_path: 'u/hilo.png',
  });
  API.listReports = async () => [...(await origReports()).map((r) => ({ reports: 1, content_hidden: false, image_path: null, ...r })), ...JSON.parse(JSON.stringify(extra))];
  API.resolveReport = async (id, status) => {
    log('resolveReport', id, status);
    const i = extra.findIndex((r) => r.id === id);
    if (i >= 0) extra.splice(i, 1); else await origResolve(id, status);
  };
  API.moderate = ((orig) => async (...a) => { log('moderate', ...a); return orig(...a); })(API.moderate);
})();
