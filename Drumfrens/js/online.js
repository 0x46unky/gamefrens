// Spieler und Online-Bestenliste über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
// Bestpunktzahl je Lied, Stufe und Fassung (rev); gemeldet wird nur, was die schon gemeldete Punktzahl schlägt.
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  // Ein Profil für ganz Gamefrens (gleiche Adresse = gleicher Speicher): { id, name } oder 'guest' (bewusst abgemeldet)
  const FRENS_KEY = 'frens.player';
  const OLD_PLAYER_KEYS = ['baller.player', 'fren.player', 'ratne.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'bomb.player', 'turbo.player'];
  const PENDING_KEY = 'drum.pending';
  const SENT_KEY = 'drum.sent';        // schon gemeldete Bestwerte dieses Geräts: { 'lied.stufe.rN': Punkte }
  const BEST_ALL_KEY = 'drum.bestAll'; // eigene Bestwerte aller Geräte vom Server: { player, best: { 'lied.stufe.rN': { score, acc, d } } }
  const DEVICE = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0) ? 'mobile' : 'pc';
  const RETRY_DELAY = 2300;            // Server erlaubt ein Ergebnis je 2 Sekunden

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
    const id = p ? p.id : '', last = localStorage.getItem('drum.playerSeen');
    if (last !== id) { localStorage.setItem('drum.playerSeen', id); localStorage.removeItem(SENT_KEY); }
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
    const name = await rpc('drum_player', { p_player: id });
    if (!name) throw new Error('unknown_code');
    const player = { id, name };
    setPlayer(player);
    localStorage.removeItem(SENT_KEY);
    return player;
  }

  // ---------- Bestenliste ----------
  const key = (song, diff, rev) => `${song}.${diff}.r${rev}`;
  const leaderboard = (song, diff, rev, limit = 20) => rpc('drum_leaderboard', { p_song: song, p_diff: diff, p_rev: rev, p_limit: limit });
  async function myRank(song, diff, rev) {
    const p = getPlayer();
    if (!p) return null;
    const rows = await rpc('drum_my_rank', { p_player: p.id, p_song: song, p_diff: diff, p_rev: rev });
    return rows && rows[0] ? rows[0] : null;
  }

  /** Eigene Bestwerte aller Geräte holen; „schon gemeldet“ auf den Stand des Servers setzen. true = Anzeige geändert. */
  async function syncBest() {
    const p = getPlayer();
    if (!p) return false;
    const rows = (await rpc('drum_my_best', { p_player: p.id })) || [];
    if ((getPlayer() || {}).id !== p.id) return false;
    const best = {}, sent = readJSON(SENT_KEY, {});
    for (const r of rows) {
      const k = key(r.song, r.diff, r.rev);
      best[k] = { score: r.score, acc: r.acc, d: r.device };
      // Server kennt nur den besten Wert über alle Geräte – stammt er von diesem Gerät, gilt er als gemeldet
      if (r.device === DEVICE && (sent[k] == null || r.score > sent[k])) sent[k] = r.score;
    }
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
    const before = localStorage.getItem(BEST_ALL_KEY), now = JSON.stringify({ player: p.id, best });
    localStorage.setItem(BEST_ALL_KEY, now);
    return before !== now;
  }
  /** Bester Wert des Spielers über alle Geräte (vom Server): { score, acc, d } oder null. */
  function bestAll(song, diff, rev) {
    const b = readJSON(BEST_ALL_KEY, {});
    return b.player === (getPlayer() || {}).id && b.best ? b.best[key(song, diff, rev)] || null : null;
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
        await rpc('drum_submit', {
          p_player: e.player, p_song: e.song, p_diff: e.diff, p_rev: e.rev, p_score: e.score,
          p_acc: e.acc, p_combo: e.combo, p_notes: e.notes, p_device: e.device,
        });
        const sent = readJSON(SENT_KEY, {}), k = key(e.song, e.diff, e.rev);
        if (sent[k] == null || e.score > sent[k]) { sent[k] = e.score; localStorage.setItem(SENT_KEY, JSON.stringify(sent)); }
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) console.warn('Drumfrens: Ergebnis verworfen', err.message);
        else return false;   // offline o. Ä.: später erneut
      }
      list = readPending().slice(1);
      writePending(list);
    }
    return true;
  }
  /** Ergebnis melden, wenn es die schon gemeldete Punktzahl schlägt. true = vorgemerkt. */
  function submit(song, diff, rev, r) {
    const p = getPlayer();
    if (!p || !(r.score > 0) || !(r.notes >= 10)) return false;
    const k = key(song, diff, rev), sent = readJSON(SENT_KEY, {});
    if (sent[k] != null && sent[k] >= r.score) return false;
    if (readPending().some(x => x.player === p.id && key(x.song, x.diff, x.rev) === k && x.score >= r.score)) return false;
    writePending([...readPending(), {
      player: p.id, song, diff, rev, score: r.score, acc: Math.max(0, Math.min(1000, Math.round(r.acc * 1000))),
      combo: r.maxCombo, notes: r.notes, device: DEVICE,
    }]);
    return true;
  }

  return { getPlayer, clearPlayer, register, login, leaderboard, myRank, syncBest, bestAll, submit, flush, device: DEVICE };
})();
