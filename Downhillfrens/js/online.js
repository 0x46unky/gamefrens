// Spieler und Online-Bestenliste über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
// Bestzeit je Strecke und Fassung (rev); gemeldet wird nur, was die schon gemeldete Bestzeit schlägt.
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  // Ein Profil für ganz Gamefrens (gleiche Adresse = gleicher Speicher): { id, name } oder 'guest' (bewusst abgemeldet)
  const FRENS_KEY = 'frens.player';
  const OLD_PLAYER_KEYS = ['baller.player', 'fren.player', 'ratne.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'bomb.player', 'turbo.player'];
  const PENDING_KEY = 'downhill.pending';
  const SENT_KEY = 'downhill.sent';        // schon gemeldete Bestzeiten dieses Geräts: { 'strecke.rN': ms }
  const BEST_ALL_KEY = 'downhill.bestAll'; // eigene Bestzeiten aller Geräte vom Server: { player, best: { 'strecke.rN': { ms, d } } }
  const DEVICE = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0) ? 'mobile' : 'pc';
  const RETRY_DELAY = 2300;                // Server erlaubt ein Ergebnis je 2 Sekunden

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
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };

  // ---------- Spieler ----------
  function readPlayer(key) {
    try {
      const p = JSON.parse(localStorage.getItem(key));
      return p && p.id && p.name ? { id: p.id, name: p.name } : null;
    } catch (_) { return null; }
  }
  function getPlayer() {
    let p = readPlayer(FRENS_KEY);
    if (!p && localStorage.getItem(FRENS_KEY) !== 'guest') {
      for (const key of OLD_PLAYER_KEYS) { p = readPlayer(key); if (p) { setPlayer(p); break; } }
    }
    // anderer Spieler als beim letzten Mal (in einem anderen Spiel gewechselt): „schon gemeldet“ gilt nicht mehr
    const id = p ? p.id : '', last = localStorage.getItem('downhill.playerSeen');
    if (last !== id) { localStorage.setItem('downhill.playerSeen', id); localStorage.removeItem(SENT_KEY); }
    return p;
  }
  const setPlayer = p => localStorage.setItem(FRENS_KEY, JSON.stringify(p));
  function clearPlayer() { localStorage.setItem(FRENS_KEY, 'guest'); localStorage.removeItem(SENT_KEY); }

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
    const name = await rpc('downhill_player', { p_player: id });
    if (!name) throw new Error('unknown_code');
    const player = { id, name };
    setPlayer(player);
    localStorage.removeItem(SENT_KEY);
    return player;
  }

  // ---------- Bestenliste ----------
  const key = (track, rev) => `${track}.r${rev}`;
  const leaderboard = (track, rev, limit = 20) => rpc('downhill_leaderboard', { p_track: track, p_rev: rev, p_limit: limit });
  async function myRank(track, rev) {
    const p = getPlayer();
    if (!p) return null;
    const rows = await rpc('downhill_my_rank', { p_player: p.id, p_track: track, p_rev: rev });
    return rows && rows[0] ? rows[0] : null;
  }

  /** Eigene Bestzeiten aller Geräte holen; „schon gemeldet“ auf den Stand des Servers setzen. true = Anzeige geändert. */
  async function syncBest() {
    const p = getPlayer();
    if (!p) return false;
    const rows = (await rpc('downhill_my_best', { p_player: p.id })) || [];
    if ((getPlayer() || {}).id !== p.id) return false;
    const best = {}, sent = readJSON(SENT_KEY, {});
    for (const r of rows) {
      best[key(r.track, r.rev)] = { ms: r.time_ms, d: r.device };
      // Server kennt nur die beste Zeit über alle Geräte – liegt sie von diesem Gerät vor, gilt sie als gemeldet
      if (r.device === DEVICE && (sent[key(r.track, r.rev)] == null || r.time_ms < sent[key(r.track, r.rev)])) sent[key(r.track, r.rev)] = r.time_ms;
    }
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
    const before = localStorage.getItem(BEST_ALL_KEY), now = JSON.stringify({ player: p.id, best });
    localStorage.setItem(BEST_ALL_KEY, now);
    return before !== now;
  }
  /** Beste Zeit des Spielers über alle Geräte (vom Server): { ms, d } oder null. */
  function bestAll(track, rev) {
    const b = readJSON(BEST_ALL_KEY, {});
    return b.player === (getPlayer() || {}).id && b.best ? b.best[key(track, rev)] || null : null;
  }

  // ---------- Ergebnisse mit Warteschlange (falls offline oder zu schnell) ----------
  const readPending = () => readJSON(PENDING_KEY, []);
  const writePending = list => localStorage.setItem(PENDING_KEY, JSON.stringify(list));
  let flushing = null;
  /** Überträgt alle offenen Ergebnisse. true, wenn die Warteschlange danach leer ist. */
  function flush() {
    if (flushing) return flushing.then(ok => (ok && readPending().length ? flush() : ok));
    flushing = sendQueue().finally(() => { flushing = null; });
    return flushing;
  }
  async function sendQueue() {
    let list = readPending();
    while (list.length) {
      const e = list[0];
      try {
        await rpc('downhill_submit', { p_player: e.player, p_track: e.track, p_rev: e.rev, p_time_ms: e.ms, p_crashes: e.crashes, p_device: e.device });
        const sent = readJSON(SENT_KEY, {}), k = key(e.track, e.rev);
        if (sent[k] == null || e.ms < sent[k]) { sent[k] = e.ms; localStorage.setItem(SENT_KEY, JSON.stringify(sent)); }
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) console.warn('Downhillfrens: Ergebnis verworfen', err.message);
        else return false;   // offline o. Ä.: später erneut
      }
      list = readPending().slice(1);
      writePending(list);
    }
    return true;
  }
  /** Zielzeit melden, wenn sie die schon gemeldete schlägt. true = vorgemerkt. */
  function submit(track, rev, sec, crashes) {
    const p = getPlayer();
    if (!p || !(sec > 0)) return false;
    const ms = Math.round(sec * 1000), k = key(track, rev), sent = readJSON(SENT_KEY, {});
    if (sent[k] != null && sent[k] <= ms) return false;
    if (readPending().some(x => x.player === p.id && key(x.track, x.rev) === k && x.ms <= ms)) return false;
    writePending([...readPending(), { player: p.id, track, rev, ms, crashes, device: DEVICE }]);
    return true;
  }

  return { getPlayer, clearPlayer, register, login, leaderboard, myRank, syncBest, bestAll, submit, flush, device: DEVICE };
})();
