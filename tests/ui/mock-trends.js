// Datos falsos solo para revisar la interfaz de tendencias.
(() => {
  const titles = ['La carbonara con nata debería ser delito', 'He pasado la ITV a la primera y estoy en shock', 'Series que mejoran en la segunda temporada', 'Mi servidor casero ya ocupa el trastero', 'Pachanga de los jueves: nuevo reglamento'];
  const bodies = ['Fue el domingo. #Carbonara #CrimenCulinario y <script>window.pwn=1</script>', 'Coche de 2006 y 280.000 km. #ITV', 'Aguanta hasta el capítulo seis, te lo juro. #series', 'Empezó como copia de seguridad. #homelab', 'El que no pase el balón, de portero. #futbol'];
  const cats = ['cocina', 'motor', 'cine', 'tech', 'deporte'];
  const all = Array.from({ length: 25 }, (_, i) => ({ id: crypto.randomUUID(), category_id: cats[i % 5], title: titles[i % 5], body: bodies[i % 5], created_at: new Date(Date.now() - i * 5e6).toISOString(), pinned: false, locked: false, hidden: false, score: 240 - i * 9, reply_count: 40 - i, author: ['Sartenazo', 'Carmela_GT', 'LolaVinilo', 'Nacho404', 'PacoTurbo'][i % 5], is_mine: false, my_vote: 0 }));
  window.__calls = [];
  API.trending = async (o) => { window.__calls.push(o); if (o.tag) return all.filter((p) => p.body.toLowerCase().includes('#' + o.tag.toLowerCase())).slice(0, o.limit); return all.slice(o.offset, o.offset + o.limit).map((p) => ({ ...p })); };
  API.topics = async () => [['carbonara', 5, 900], ['itv', 5, 700], ['series', 5, 600], ['homelab', 5, 400], ['futbol', 5, 300]].map(([tag, threads, activity]) => ({ tag, threads, activity }));
  API.leaders = async () => [{ username: 'Sartenazo', points: 312 }, { username: 'Carmela_GT', points: 248 }, { username: 'LolaVinilo', points: 190 }];
})();
