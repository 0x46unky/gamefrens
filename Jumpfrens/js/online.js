// Spieler, Ergebnisse, Bestenlisten und Geister über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  // Ein Profil für ganz Gamefrens (gleiche Adresse = gleicher Speicher): alle Spiele lesen und schreiben FRENS_KEY,
  // { id, name } oder 'guest' (bewusst abgemeldet). Die alten Einträge je Spiel dienen nur der einmaligen Übernahme.
  const FRENS_KEY = 'frens.player';
  const OLD_PLAYER_KEYS = ['jump.player', 'fren.player', 'ratne.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'bomb.player', 'turbo.player', 'baller.player'];
  const PENDING_KEY = 'jump.pending';
  const RETRY_DELAY = 3500;                // Server erlaubt ein Ergebnis alle 3 Sekunden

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
    return p;
  }
  const setPlayer = p => localStorage.setItem(FRENS_KEY, JSON.stringify(p));
  /** Abmelden: bewusst als Gast – gilt für alle Spiele. */
  const clearPlayer = () => localStorage.setItem(FRENS_KEY, 'guest');

  async function register(name) {
    const id = await rpc('register_player', { p_name: name });
    const player = { id, name };
    setPlayer(player);
    return player;
  }

  async function login(code) {
    const name = await rpc('jump_player', { p_player: code });
    if (!name) throw new Error('unknown_code');
    const player = { id: code, name };
    setPlayer(player);
    return player;
  }

  async function myBest(id, day) {
    const rows = await rpc('jump_my_best', { p_player: id, p_day: day });
    return rows && rows[0] ? rows[0] : null;
  }

  const leaderboard = (limit = 20) => rpc('jump_leaderboard', { p_limit: limit });
  const dailyLeaderboard = (day, limit = 20) => rpc('jump_daily_leaderboard', { p_day: day, p_limit: limit });
  const ghosts = (day, limit = 6) => rpc('jump_daily_ghosts', { p_day: day, p_limit: limit });

  // ---------- Ergebnisse mit Warteschlange (falls offline oder zu schnell) ----------
  const readPending = () => {
    try { return JSON.parse(localStorage.getItem(PENDING_KEY)) || []; } catch (_) { return []; }
  };
  const writePending = list => localStorage.setItem(PENDING_KEY, JSON.stringify(list));

  let flushing = null;

  /** Überträgt alle offenen Ergebnisse. true, wenn die Warteschlange danach leer ist. */
  function flush() {
    // flushing erst über .finally() zurücksetzen (siehe Snekfrens v6)
    if (!flushing) flushing = sendQueue().finally(() => { flushing = null; });
    return flushing;
  }

  async function sendQueue() {
    let list = readPending();
    while (list.length) {
      const e = list[0];
      try {
        await rpc('jump_submit_score', {
          p_player: e.player, p_score: e.score, p_distance: e.distance, p_coins: e.coins,
          p_duration_ms: e.duration, p_day: e.day, p_inputs: e.inputs,
        });
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input|bad_day/i.test(err.message)) {
          console.warn('Jumpfrens: result discarded', err.message);
        } else {
          return false; // offline o. Ä.: später erneut
        }
      }
      list = readPending().slice(1);
      writePending(list);
    }
    return true;
  }

  /** @param {{score, distance, coins, time, day, inputs}} r  day/inputs nur beim Tageslauf */
  function submitScore(playerId, r) {
    writePending([...readPending(), {
      player: playerId, score: r.score, distance: r.distance, coins: r.coins,
      duration: Math.round(r.time), day: r.day || null, inputs: r.day ? r.inputs : null,
    }]);
    return flush();
  }

  return {
    getPlayer, clearPlayer, register, login, myBest, leaderboard, dailyLeaderboard, ghosts,
    submitScore, flush,
  };
})();
