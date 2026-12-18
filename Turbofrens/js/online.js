// Spieler und Online-Bestenliste über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  // Ein Profil für ganz Gamefrens (gleiche Adresse = gleicher Speicher): alle Spiele lesen und schreiben FRENS_KEY,
  // { id, name } oder 'guest' (bewusst abgemeldet). Die alten Einträge je Spiel dienen nur der einmaligen Übernahme.
  const FRENS_KEY = 'frens.player';
  const OLD_PLAYER_KEYS = ['turbo.player', 'fren.player', 'ratne.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'bomb.player', 'baller.player'];
  const PENDING_KEY = 'turbo.pending';
  const SENT_KEY = 'turbo.sent';           // schon gemeldete Bestzeiten: { 'track:mode': ms }
  const GHOST_PENDING_KEY = 'turbo.ghostPending';  // offene Geister: { track: { player, data } }
  const GHOST_SENT_KEY = 'turbo.ghostSent';        // schon hochgeladene Geister: { track: Zeit in s }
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
    let p = readPlayer(FRENS_KEY);
    if (!p && localStorage.getItem(FRENS_KEY) !== 'guest') {
      for (const key of OLD_PLAYER_KEYS) {
        p = readPlayer(key);
        if (p) { setPlayer(p); break; }
      }
    }
    // anderer Spieler als beim letzten Mal (in einem anderen Spiel gewechselt): gemerkte „schon gesendet“-Listen gelten nicht mehr
    const id = p ? p.id : '', last = localStorage.getItem('turbo.playerSeen');
    if (last === null) localStorage.setItem('turbo.playerSeen', id);
    else if (last !== id) { localStorage.setItem('turbo.playerSeen', id); localStorage.removeItem(SENT_KEY); localStorage.removeItem(GHOST_SENT_KEY); }
    return p;
  }
  const setPlayer = p => localStorage.setItem(FRENS_KEY, JSON.stringify(p));
  /** Abmelden: bewusst als Gast – gilt für alle Spiele. */
  function clearPlayer() {
    localStorage.setItem(FRENS_KEY, 'guest');
    localStorage.removeItem(SENT_KEY);
    localStorage.removeItem(GHOST_SENT_KEY);
  }

  async function register(name) {
    const id = await rpc('register_player', { p_name: name.trim() });
    const player = { id, name: name.trim() };
    setPlayer(player);
    localStorage.removeItem(SENT_KEY);
    localStorage.removeItem(GHOST_SENT_KEY);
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
    localStorage.removeItem(GHOST_SENT_KEY);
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

  // ---------- Eigene Bestzeiten vom Server (Abgleich zwischen Geräten wie myBest bei den anderen Spielen) ----------
  // Getrennt von den Bestwerten im Browser gemerkt: { player, best: { strecke: { tt: { s, craft, at }, lap: { s, craft, at } } } }
  const BEST_ALL_KEY = 'turbo.bestAll';
  const bestAll = () => { const b = readJSON(BEST_ALL_KEY, {}); return b.player === (getPlayer() || {}).id ? b.best || {} : {}; };
  /**
   * Bestzeiten des Spielers vom Server holen und merken. „Schon gemeldet“ wird auf den Stand des Servers gesetzt –
   * so meldet submit() danach genau die Bestzeiten aus dem Browser nach, die dem Server fehlen. true bei Änderung.
   */
  async function syncBest() {
    const p = getPlayer();
    if (!p) return false;
    const rows = (await rpc('turbo_my_best', { p_player: p.id })) || [];
    if ((getPlayer() || {}).id !== p.id) return false;
    const best = {}, sent = {};
    for (const r of rows) {
      (best[r.track] = best[r.track] || {})[r.mode] = { s: r.time_ms / 1000, craft: r.craft, at: Date.parse(r.at) || 0 };
      sent[r.track + ':' + r.mode] = r.time_ms;
    }
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
    const before = localStorage.getItem(BEST_ALL_KEY), now = JSON.stringify({ player: p.id, best });
    localStorage.setItem(BEST_ALL_KEY, now);
    return before !== now;
  }
  const readPending = () => readJSON(PENDING_KEY, []);
  const writePending = list => localStorage.setItem(PENDING_KEY, JSON.stringify(list));

  let flushing = null;
  /** Überträgt alle offenen Zeiten. true, wenn die Warteschlange danach leer ist. */
  function flush() {
    // läuft schon eine Übertragung, danach das inzwischen Hinzugekommene senden
    if (flushing) return flushing.then(ok => (ok && hasPending() ? flush() : ok));
    flushing = sendQueue().then(ok => ok && sendGhosts()).finally(() => { flushing = null; });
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

  // ---------- Geister (beste Zeitfahrt je Strecke) ----------
  const readGhostPending = () => readJSON(GHOST_PENDING_KEY, {});
  const hasPending = () => readPending().length > 0 || Object.keys(readGhostPending()).length > 0;

  /** Zeitfahrt zum Hochladen vormerken – nur wenn sie schneller ist als die schon hochgeladene bzw. vorgemerkte. */
  function submitGhost(track, data) {
    const p = getPlayer();
    if (!p || !data || !(data.t > 0)) return false;
    const sent = readJSON(GHOST_SENT_KEY, {});
    if (sent[track] != null && sent[track] <= data.t) return false;
    const pend = readGhostPending(), old = pend[track];
    if (old && old.player === p.id && old.data.t <= data.t) return false;
    pend[track] = { player: p.id, data };
    try { localStorage.setItem(GHOST_PENDING_KEY, JSON.stringify(pend)); } catch (_) { return false; }  // Speicher voll
    return true;
  }

  async function sendGhosts() {
    for (;;) {
      const pend = readGhostPending(), track = Object.keys(pend)[0];
      if (!track) return true;
      const e = pend[track];
      try {
        await rpc('turbo_ghost_submit', { p_player: e.player, p_track: track, p_data: e.data });
        const sent = readJSON(GHOST_SENT_KEY, {});
        if (sent[track] == null || e.data.t < sent[track]) { sent[track] = e.data.t; localStorage.setItem(GHOST_SENT_KEY, JSON.stringify(sent)); }
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) console.warn('Turbofrens: Geist verworfen', err.message);
        else return false; // offline o. Ä.: später erneut
      }
      const now = readGhostPending();
      if (now[track] && now[track].data.t >= e.data.t) delete now[track];   // nicht, wenn inzwischen eine schnellere vorgemerkt ist
      localStorage.setItem(GHOST_PENDING_KEY, JSON.stringify(now));
    }
  }

  const ghostCache = new Map();   // id -> Fahrt
  /** Fahrt eines Geists laden (ID aus der Bestenliste oder bestGhost/myGhost). */
  async function getGhost(id) {
    if (!ghostCache.has(id)) ghostCache.set(id, await rpc('turbo_ghost_get', { p_id: id }));
    return ghostCache.get(id);
  }
  /** Schnellster Geist einer Strecke: { id, name, time_ms, craft } oder null. */
  async function bestGhost(track) {
    const rows = await rpc('turbo_ghost_best', { p_track: track });
    return rows && rows[0] ? rows[0] : null;
  }
  /** Eigener Geist einer Strecke (von welchem Gerät auch immer): { id, time_ms, craft } oder null. */
  async function myGhost(track) {
    const p = getPlayer();
    if (!p) return null;
    const rows = await rpc('turbo_ghost_mine', { p_player: p.id, p_track: track });
    return rows && rows[0] ? rows[0] : null;
  }

  return { getPlayer, clearPlayer, register, login, leaderboard, myRank, submit, flush, bestAll, syncBest, submitGhost, getGhost, bestGhost, myGhost };
})();
