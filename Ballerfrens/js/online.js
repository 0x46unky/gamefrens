// Spieler und Online-Bestenliste über Supabase (RPC-Funktionen, siehe supabase/schema.sql).
// Ein Eintrag (entry): { kind: 'race' | 'battle', map, rev, bots, skill }
//   Rennen: Bestzeit je Strecke und Fassung; Kampf: Bestpunkte je Karte, Gegnerzahl und Stärke.
//   Gemeinsame Liste, aber je Spieler ein Eintrag pro Gerät (Handy = Touch-Steuerung, PC = Tastatur/Maus).
const Online = (() => {
  const API = `https://${SUPABASE_PROJECT}.supabase.co/rest/v1/rpc/`;
  // Ein Profil für ganz Gamefrens (gleiche Adresse = gleicher Speicher): alle Spiele lesen und schreiben FRENS_KEY,
  // { id, name } oder 'guest' (bewusst abgemeldet). Die alten Einträge je Spiel dienen nur der einmaligen Übernahme.
  const FRENS_KEY = 'frens.player';
  const OLD_PLAYER_KEYS = ['baller.player', 'fren.player', 'ratne.player', 'fren3d.player', 'snek.player', 'curve.player', 'space.player', 'tank.player', 'jump.player', 'bomb.player', 'turbo.player'];
  const PENDING_KEY = 'baller.pending';
  const SENT_KEY = 'baller.sent2';         // schon gemeldete Bestwerte: { key: Wert } (2: seit es das Gerät gibt)
  // Gerät wie bei der Steuerung im Spiel: mit Touch gibt es Joystick und Tasten
  const DEVICE = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0) ? 'mobile' : 'pc';
  const GHOST_PENDING_KEY = 'baller.ghostPending';  // offene Geister: { 'strecke.rN': { player, device, data } }
  const GHOST_SENT_KEY = 'baller.ghostSent';        // schon hochgeladene Geister: { 'strecke.rN': Zeit in s }
  const RETRY_DELAY = 1300;                // Server erlaubt ein Ergebnis je Sekunde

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
    const id = p ? p.id : '', last = localStorage.getItem('baller.playerSeen');
    if (last === null) localStorage.setItem('baller.playerSeen', id);
    else if (last !== id) { localStorage.setItem('baller.playerSeen', id); localStorage.removeItem(SENT_KEY); localStorage.removeItem(GHOST_SENT_KEY); }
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
    const name = await rpc('baller_player', { p_player: id });
    if (!name) throw new Error('unknown_code');
    const player = { id, name };
    setPlayer(player);
    localStorage.removeItem(SENT_KEY);
    localStorage.removeItem(GHOST_SENT_KEY);
    return player;
  }

  // ---------- Bestenliste ----------
  const isRace = e => e.kind === 'race';
  /** Gruppe, in der verglichen wird (Rennen ohne Gegnerzahl/Stärke). */
  const keyOf = e => isRace(e) ? `race:${e.map}:${e.rev}` : `battle:${e.map}:${e.bots}:${e.skill}`;
  const better = (e, a, b) => isRace(e) ? a < b : a > b;
  const params = e => ({ p_kind: e.kind, p_map: e.map, p_rev: e.rev || 1, p_bots: e.bots, p_skill: e.skill });

  const leaderboard = (e, limit = 20) => rpc('baller_leaderboard', { ...params(e), p_limit: limit });
  /** Eigene Platzierungen, eine Zeile je Gerät: [{ device, value, rank, total }]. */
  async function myRanks(e) {
    const p = getPlayer();
    if (!p) return [];
    return (await rpc('baller_my_rank', { p_player: p.id, ...params(e) })) || [];
  }
  /** Eigene Platzierung mit diesem Gerät. */
  async function myRank(e) {
    return (await myRanks(e)).find(r => r.device === DEVICE) || null;
  }

  // ---------- Eigene Bestwerte von allen Geräten (Abgleich wie myBest bei den anderen Spielen) ----------
  // Getrennt von den Bestwerten im Browser (baller.best = nur dieses Gerät): sonst würden Zeiten vom Handy beim
  // Nachmelden als PC-Zeiten in die Bestenliste gehen. Gleiche Schlüssel wie baller.best, Wert { v, d (Gerät) }.
  const BEST_ALL_KEY = 'baller.bestAll';
  const bestAll = () => { const b = readJSON(BEST_ALL_KEY, {}); return b.player === (getPlayer() || {}).id ? b.best || {} : {}; };
  /**
   * Bestwerte des Spielers vom Server holen (je Gerät) und merken: der beste über alle Geräte für die Anzeige.
   * „Schon gemeldet“ dieses Geräts wird auf den Stand des Servers gesetzt – so meldet submit() danach genau die
   * Bestwerte aus dem Browser nach, die dem Server fehlen. true, wenn sich die Anzeige geändert hat.
   */
  async function syncBest() {
    const p = getPlayer();
    if (!p) return false;
    const rows = (await rpc('baller_my_best', { p_player: p.id })) || [];
    if ((getPlayer() || {}).id !== p.id) return false;
    const best = {}, sent = {};
    for (const r of rows) {
      const race = r.kind === 'race';
      const k = race ? `race-${r.map}.r${r.rev}` : `${r.map}-${r.bots}-${r.skill}`, v = race ? r.value / 1000 : r.value;
      if (!best[k] || (race ? v < best[k].v : v > best[k].v)) best[k] = { v, d: r.device };
      if (r.device === DEVICE) sent[keyOf({ kind: r.kind, map: r.map, rev: r.rev, bots: r.bots, skill: r.skill })] = r.value;
    }
    localStorage.setItem(SENT_KEY, JSON.stringify(sent));
    const before = localStorage.getItem(BEST_ALL_KEY), now = JSON.stringify({ player: p.id, best });
    localStorage.setItem(BEST_ALL_KEY, now);
    return before !== now;
  }

  // ---------- Ergebnisse mit Warteschlange (falls offline oder zu schnell) ----------
  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const readPending = () => readJSON(PENDING_KEY, []);
  const writePending = list => localStorage.setItem(PENDING_KEY, JSON.stringify(list));

  let flushing = null;
  /** Überträgt alle offenen Ergebnisse. true, wenn die Warteschlange danach leer ist. */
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
        await rpc('baller_submit', { p_player: e.player, ...params(e), p_value: e.value, p_device: e.device || DEVICE });
        const sent = readJSON(SENT_KEY, {}), k = keyOf(e);
        if (sent[k] == null || better(e, e.value, sent[k])) { sent[k] = e.value; localStorage.setItem(SENT_KEY, JSON.stringify(sent)); }
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) {
          console.warn('Ballerfrens: Ergebnis verworfen', err.message);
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
   * Ergebnis melden – nur wenn es den bisher gemeldeten Bestwert dieses Spielers schlägt.
   * @param {object} e      Eintrag { kind, map, rev, bots, skill }
   * @param {number} value  Rennen: Zeit in Sekunden; Kampf: Punkte
   * @returns {boolean} ob etwas in die Warteschlange kam
   */
  function submit(e, value) {
    const p = getPlayer();
    if (!p || !Number.isFinite(value)) return false;
    const v = isRace(e) ? Math.round(value * 1000) : Math.round(value);
    if (isRace(e) && !(v > 0)) return false;
    const k = keyOf(e);
    const sent = readJSON(SENT_KEY, {});
    if (sent[k] != null && !better(e, v, sent[k])) return false;
    if (readPending().some(x => x.player === p.id && keyOf(x) === k && !better(e, v, x.value))) return false;
    writePending([...readPending(), { player: p.id, kind: e.kind, map: e.map, rev: e.rev || 1, bots: e.bots, skill: e.skill, value: v, device: DEVICE }]);
    return true;
  }

  // ---------- Geister (beste Fahrt je Strecke und Gerät, Format siehe js/ghost.js) ----------
  const readGhostPending = () => readJSON(GHOST_PENDING_KEY, {});
  const hasPending = () => readPending().length > 0 || Object.keys(readGhostPending()).length > 0;
  const splitKey = k => { const m = /^(\w+)\.r(\d+)$/.exec(k); return m ? { map: m[1], rev: +m[2] } : null; };

  /** Fahrt zum Hochladen vormerken – nur wenn sie schneller ist als die schon hochgeladene bzw. vorgemerkte. */
  function submitGhost(data) {
    const p = getPlayer();
    if (!p || !data || !splitKey(data.map) || !(data.time > 0)) return false;
    const sent = readJSON(GHOST_SENT_KEY, {});
    if (sent[data.map] != null && sent[data.map] <= data.time) return false;
    const pend = readGhostPending(), old = pend[data.map];
    if (old && old.player === p.id && old.data.time <= data.time) return false;
    pend[data.map] = { player: p.id, device: DEVICE, data };
    try { localStorage.setItem(GHOST_PENDING_KEY, JSON.stringify(pend)); } catch (_) { return false; }  // Speicher voll
    return true;
  }

  async function sendGhosts() {
    for (;;) {
      const pend = readGhostPending(), k = Object.keys(pend)[0];
      if (!k) return true;
      const e = pend[k], mr = splitKey(k);
      try {
        await rpc('baller_ghost_submit', { p_player: e.player, p_map: mr.map, p_rev: mr.rev, p_device: e.device || DEVICE, p_data: e.data });
        const sent = readJSON(GHOST_SENT_KEY, {});
        if (sent[k] == null || e.data.time < sent[k]) { sent[k] = e.data.time; localStorage.setItem(GHOST_SENT_KEY, JSON.stringify(sent)); }
      } catch (err) {
        if (err.message === 'too_fast') { await new Promise(r => setTimeout(r, RETRY_DELAY)); continue; }
        if (/implausible|unknown_player|foreign key|violates|invalid input/i.test(err.message)) console.warn('Ballerfrens: Geist verworfen', err.message);
        else return false; // offline o. Ä.: später erneut
      }
      const now = readGhostPending();
      if (now[k] && now[k].data.time >= e.data.time) delete now[k];   // nicht, wenn inzwischen eine schnellere vorgemerkt ist
      localStorage.setItem(GHOST_PENDING_KEY, JSON.stringify(now));
    }
  }

  const ghostCache = new Map();   // id -> Fahrt
  /** Fahrt eines Geists laden (aus der Bestenliste oder bestGhost/myGhost). */
  async function getGhost(id) {
    if (!ghostCache.has(id)) ghostCache.set(id, await rpc('baller_ghost_get', { p_id: id }));
    return ghostCache.get(id);
  }
  /** Schnellster Geist einer Strecke: { id, name, device, time_ms } oder null. */
  async function bestGhost(map, rev) {
    const rows = await rpc('baller_ghost_best', { p_map: map, p_rev: rev });
    return rows && rows[0] ? rows[0] : null;
  }
  /** Eigener schnellster Geist (von jedem Gerät): { id, device, time_ms } oder null. */
  async function myGhost(map, rev) {
    const p = getPlayer();
    if (!p) return null;
    const rows = await rpc('baller_ghost_mine', { p_player: p.id, p_map: map, p_rev: rev });
    return rows && rows[0] ? rows[0] : null;
  }

  // ---------- Eigene Strecken (Streckenpool) ----------
  const TRACKS_KEY = 'baller.tracks';   // zuletzt geladener Pool (schneller Start, offline)
  /** Pool laden (neueste zuerst) und im Browser merken. */
  async function trackList() {
    const rows = (await rpc('baller_track_list', { p_limit: 150 })) || [];
    try { localStorage.setItem(TRACKS_KEY, JSON.stringify(rows)); } catch (_) { /* Speicher voll */ }
    return rows;
  }
  const cachedTracks = () => readJSON(TRACKS_KEY, []);
  /**
   * Eigene Strecke hochladen bzw. ersetzen. Nur nach eigener Zielankunft in dieser Fassung (timeSec = Bestzeit).
   * Fehler: no_player, implausible (z. B. Name zu kurz), taken, too_many, too_fast, offline.
   */
  async function uploadTrack(track, rev, timeSec) {
    const p = getPlayer();
    if (!p) throw new Error('no_player');
    await rpc('baller_track_upload', { p_player: p.id, p_id: track.id, p_name: track.name, p_steps: track.steps, p_rev: rev,
      p_time_ms: Math.round(timeSec * 1000) });
  }
  async function deleteTrack(id) {
    const p = getPlayer();
    if (!p) throw new Error('no_player');
    await rpc('baller_track_delete', { p_player: p.id, p_id: id });
  }

  return { getPlayer, clearPlayer, register, login, leaderboard, myRank, myRanks, submit, flush, device: DEVICE, bestAll, syncBest,
    submitGhost, getGhost, bestGhost, myGhost, trackList, cachedTracks, uploadTrack, deleteTrack };
})();
