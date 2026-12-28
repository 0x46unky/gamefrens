// Spieler und Bestenliste über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  // Ein Profil für ganz Gamefrens: { id, name } oder 'guest' (bewusst abgemeldet). Die alten Einträge je Spiel
  // dienen nur der einmaligen Übernahme.
  const FRENS_KEY = 'frens.player';
  const OLD_PLAYER_KEYS = ['ratne.player', 'fren.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'bomb.player', 'turbo.player', 'baller.player'];

  async function rpc(fn, body = {}) {
    const res = await fetch(API + fn, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = `http_${res.status}`;
      try { msg = JSON.parse(text).message || msg; } catch (_) { /* kein JSON */ }
      throw new Error(msg);
    }
    return text ? JSON.parse(text) : null;
  }

  function readPlayer(key) {
    try {
      const p = JSON.parse(localStorage.getItem(key));
      return p && p.id && p.name ? { id: p.id, name: p.name } : null;
    } catch (_) { return null; }
  }
  const setPlayer = p => localStorage.setItem(FRENS_KEY, JSON.stringify(p));
  function getPlayer() {
    let p = readPlayer(FRENS_KEY);
    if (!p && localStorage.getItem(FRENS_KEY) !== 'guest') {
      for (const key of OLD_PLAYER_KEYS) {
        p = readPlayer(key);
        if (p) { setPlayer(p); break; }
      }
    }
    return p;
  }
  const clearPlayer = () => localStorage.setItem(FRENS_KEY, 'guest');

  async function register(name) {
    const player = { id: await rpc('register_player', { p_name: name }), name };
    setPlayer(player);
    return player;
  }
  async function login(code) {
    const name = await rpc('bench_player', { p_player: code });
    if (!name) throw new Error('unknown_code');
    const player = { id: code, name };
    setPlayer(player);
    return player;
  }

  const leaderboard = (rev, device) => rpc('bench_leaderboard', { p_rev: rev, p_device: device, p_limit: 50 });
  const submit = (playerId, r) => rpc('bench_submit', {
    p_player: playerId, p_rev: r.rev, p_device: r.device, p_label: r.label, p_browser: r.browser,
    p_threads: r.threads, p_single: r.single, p_multi: r.multi,
  });

  return { FRENS_KEY, getPlayer, clearPlayer, register, login, leaderboard, submit };
})();
