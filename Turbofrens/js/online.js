// Spieler und Online-Bestenliste über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  const PLAYER_KEY = 'turbo.player';
  // gleicher Spieler wie in den anderen Spielen (gleiche Adresse)
  const SHARED_PLAYER_KEYS = ['fren.player', 'ratne.player', 'snek.player', 'curve.player', 'space.player', 'tank.player',
    'jump.player', 'fren3d.player', 'bomb.player'];
  const PENDING_KEY = 'turbo.pending';
  const SENT_KEY = 'turbo.sent';           // schon gemeldete Bestzeiten: { 'track:mode': ms }
  const RETRY_DELAY = 1300;                // Server erlaubt eine Zeit je Sekunde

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

  // ---------- Spieler ----------
  function readPlayer(key) {
    try {
      const p = JSON.parse(localStorage.getItem(key));
      return p && p.id && p.name ? { id: p.id, name: p.name } : null;
    } catch (_) {
      return null;
    }
  }

  function getPlayer() {
    const own = readPlayer(PLAYER_KEY);
    if (own) return own;
    if (localStorage.getItem(PLAYER_KEY) === 'guest') return null;
    for (const key of SHARED_PLAYER_KEYS) {
      const shared = readPlayer(key);
      if (shared) { setPlayer(shared); return shared; }
    }
    return null;
  }
  const setPlayer = p => localStorage.setItem(PLAYER_KEY, JSON.stringify(p));
  /** Abmelden: bewusst als Gast (andere Spiele nicht wieder übernehmen). */
  function clearPlayer() {
    localStorage.setItem(PLAYER_KEY, 'guest');
    localStorage.removeItem(SENT_KEY);
  }

  async function register(name) {
    const id = await rpc('register_player', { p_name: name.trim() });
    const player = { id, name: name.trim() };
    setPlayer(player);
    localStorage.removeItem(SENT_KEY);
    return player;
  }

  async function login(code) {
    const id = code.trim().toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('unknown_code');
    const name = await rpc('turbo_player', { p_player: id });
    if (!name) throw new Error('unknown_code');
    const player = { id, name };
    setPlayer(player);
    localStorage.removeItem(SENT_KEY);
    return player;
  }

  // ---------- Bestenliste ----------
  const leaderboard = (track, mode, limit = 20) => rpc('turbo_leaderboard', { p_track: track, p_mode: mode, p_limit: limit });
  async function myRank(track, mode) {
    const p = getPlayer();
    if (!p) return null;
    const rows = await rpc('turbo_my_rank', { p_player: p.id, p_track: track, p_mode: mode });
    return rows && rows[0] ? rows[0] : null;
  }

  // ---------- Zeiten mit Warteschlange (falls offline oder zu schnell) ----------
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const readPending = () => readJSON(PENDING_KEY, []);
  const writePending = list => localStorage.setItem(PENDING_KEY, JSON.stringify(list));

  let flushing = null;
  /** Überträgt alle offenen Zeiten. true, wenn die Warteschlange danach leer ist. */
  function flush() {
    if (!flushing) flushing = sendQueue().finally(() => { flushing = null; });
    return flushing;
  }

  async function sendQueue() {
    let list = readPending();
    while (list.length) {
      const e = list[0];
      try {
        await rpc('turbo_submit', { p_player: e.player, p_track: e.track, p_mode: e.mode, p_time_ms: e.ms, p_craft: e.craft });
        const sent = readJSON(SENT_KEY, {}), k = e.track + ':' + e.mode;
        if (!sent[k] || e.ms < sent[k]) { sent[k] = e.ms; localStorage.setItem(SENT_KEY, JSON.stringify(sent)); }
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) {
          console.warn('Turbofrens: Zeit verworfen', err.message);
        } else {
          return false; // offline o. Ä.: später erneut
        }
      }
      list = readPending().slice(1);
      writePending(list);
    }
    return true;
  }

  /**
   * Zeit melden – nur wenn sie die bisher gemeldete Bestzeit dieses Spielers schlägt.
   * @returns {boolean} ob etwas in die Warteschlange kam
   */
  function submit(track, mode, seconds, craft) {
    const p = getPlayer();
    if (!p || !(seconds > 0)) return false;
    const ms = Math.round(seconds * 1000), k = track + ':' + mode;
    const sent = readJSON(SENT_KEY, {});
    if (sent[k] && sent[k] <= ms) return false;
    if (readPending().some(e => e.track === track && e.mode === mode && e.ms <= ms && e.player === p.id)) return false;
    writePending([...readPending(), { player: p.id, track, mode, ms, craft }]);
    return true;
  }

  return { getPlayer, clearPlayer, register, login, leaderboard, myRank, submit, flush };
})();
