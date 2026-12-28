// Mehrspieler: Raum über Supabase Realtime (Broadcast), Lobby, Partie.
// Brettspiele brauchen kein Tempo, aber Geduld: Handys schlafen ein, Nachrichten gehen verloren. Darum schickt jeder
// Spieler bei jeder Änderung und alle 3 s seinen Stand ("game": Spiel, Spieler, Zugliste, Zähler rev). Es gilt
// der neueste: höhere Runde r, dann höheres rev; bei Gleichstand der vom kleineren Platz (by). Wer etwas verpasst hat
// oder später als Zuschauer dazukommt, ist so nach spätestens 3 s wieder auf dem Stand.
// Lange Zuglisten gehen nur als neues Ende mit Prüfsumme raus; wem der Anfang fehlt, der fragt nach ("need").
// Spiele für mehr als zwei: Freie Plätze spielen Computer. Geht ein Spieler, läuft die Partie weiter (siehe app.js).
// Jeder Teilnehmer hat eine zufällige Sitzungs-ID – die geheime Spieler-ID wird nie gesendet.
const Versus = (() => {
  const HELLO_MS = 2000;
  const SYNC_MS = 3000;
  const AWAY_MS = 8000;          // so lange nichts gehört: "gerade nicht erreichbar"
  const TIMEOUT_MS = 8000;       // in der Lobby gilt er dann als weg …
  const MATCH_TIMEOUT_MS = 120000; // … in einer laufenden Partie erst nach 2 Minuten
  const MULTI_TIMEOUT_MS = 45000;  // … bei mehr als zwei Plätzen schneller, dann springt der Computer ein
  const SHORT_LOG = 40;          // bis hierhin immer die ganze Zugliste senden
  const MAX_ROOM = 8;
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  let channel = null;
  let room = null;
  let me = null;              // { id, name, joinedAt, game, fill, anchor }
  const peers = new Map();    // id -> dasselbe mit lastSeen
  let chains = new Map();     // eigene Würfelketten: anchor -> Kette (für jede Partie eine neue)
  let match = null;           // { id, r, game, players: [{id, name, bot, anchor}], rev, by, log, over, aborted }
  let timers = [];
  let lastPrune = 0;
  const listeners = {};

  const emit = (event, data) => listeners[event] && listeners[event](data);
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const normalizeCode = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const gameId = g => (Object.hasOwn(Games, String(g)) ? String(g) : 'four');

  /** Prüfsumme einer Zugliste (nur zum Vergleichen, FNV-1a). */
  function sum(log) {
    let h = 0x811c9dc5;
    const text = JSON.stringify(log);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 0;
  }
  const table = m => Core.setup(m.players);
  const multi = () => !!match && Games[match.game].seats > 2;
  function newChain() { const c = Core.chain(); chains.set(c.anchor, c); me.anchor = c.anchor; }

  // ---------- Raum ----------
  async function join(code, name, game, fill = 0) {
    leave();
    room = normalizeCode(code) || newCode();
    me = { id: uuid(), name: String(name).slice(0, 20), joinedAt: Date.now(), game: gameId(game), fill };
    chains = new Map();
    newChain();
    channel = new Realtime.Channel('board-room-' + room);
    channel
      .on('status', s => { emit('status', s); if (s === 'joined') { hello(); sync(); } })
      .on('need', p => { if (p && match && p.to === me.id && p.m === match.id) sync(true); })
      .on('hello', onHello)
      .on('bye', p => { if (p && p.id) dropPeer(p.id); })
      .on('game', onGame)
      .on('end', p => { if (p && match && p.m === match.id) abort(''); })
      .on('ask', p => { if (p && active() && p.m === match.id && p.rev === match.rev && mySeat() >= 0) emit('ask', seatOf(p.id)); })
      .on('deny', p => { if (p && active() && p.m === match.id) emit('deny'); });
    await channel.join();
    lastPrune = Date.now();
    timers = [setInterval(hello, HELLO_MS), setInterval(prune, 1000), setInterval(sync, SYNC_MS)];
    emit('change');
    return room;
  }

  function leave() {
    timers.forEach(clearInterval);
    timers = [];
    if (channel) {
      channel.send('bye', { id: me.id });
      channel.close();
    }
    channel = null;
    room = null;
    match = null;
    peers.clear();
  }

  function hello() {
    if (channel) channel.send('hello', { id: me.id, name: me.name, joinedAt: me.joinedAt, game: me.game, fill: me.fill, anchor: me.anchor });
  }

  const anchorOf = a => (/^[0-9a-f]{16}$/.test(a) ? a : null);

  function onHello(p) {
    if (!p || !p.id || p.id === me.id) return;
    const id = String(p.id), known = peers.get(id);
    if (!known && peers.size + 1 >= MAX_ROOM) return;
    const game = gameId(p.game);
    peers.set(id, { id, name: String(p.name || '?').slice(0, 20), joinedAt: Number(p.joinedAt) || Date.now(), game, fill: Math.max(0, Math.min(3, p.fill | 0)), anchor: anchorOf(p.anchor), lastSeen: Date.now() });
    if (!known) { hello(); sync(); }  // Neuling: sofort antworten, damit er uns und die Partie sieht
    if (!known || known.game !== game || known.fill !== peers.get(id).fill) emit('change');
  }

  function dropPeer(id) {
    const p = peers.get(id);
    if (!p) return;
    peers.delete(id);
    if (active() && seatOf(id) >= 0 && !multi()) abort(p.name);
    emit('change');
  }

  /** Partie abbrechen, weil ein Spieler weg ist. */
  function abort(name) {
    if (!active()) return;
    match.aborted = true;
    emit('abort', name);
  }

  function prune() {
    const now = Date.now();
    // Wir selbst haben geschlafen (Handy im Hintergrund): nicht den anderen anlasten
    if (now - lastPrune > 4000) for (const p of peers.values()) p.lastSeen = now;
    lastPrune = now;
    for (const p of [...peers.values()]) {
      const limit = active() && seatOf(p.id) >= 0 ? (multi() ? MULTI_TIMEOUT_MS : MATCH_TIMEOUT_MS) : TIMEOUT_MS;
      if (now - p.lastSeen > limit) dropPeer(p.id);
    }
    emit('tick');
  }

  /** Alle Teilnehmer nach Beitrittszeit; der erste ist Gastgeber. */
  const members = () => [me, ...peers.values()].filter(Boolean).sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  const isHost = () => !!me && members()[0].id === me.id;
  /** Spiel, das der Gastgeber gewählt hat. */
  const game = () => (me ? members()[0].game : 'four');
  function setGame(g) { if (me) { me.game = gameId(g); hello(); emit('change'); } }
  /** Computer auf freien Plätzen (nur bei Spielen für mehr als zwei), vom Gastgeber gewählt. */
  const fill = () => (me ? members()[0].fill | 0 : 0);
  function setFill(n) { if (me) { me.fill = n; hello(); emit('change'); } }

  const active = () => !!match && !match.over && !match.aborted;
  const seatOf = id => (match ? match.players.findIndex(p => p.id === id) : -1);
  const mySeat = () => (me ? seatOf(me.id) : -1);
  const isHere = id => !!me && (id === me.id || peers.has(id));
  const isAway = id => { const p = peers.get(id); return id !== me.id && (!p || Date.now() - p.lastSeen > AWAY_MS); };

  // ---------- Partie ----------
  /** Gastgeber: neue Partie. Bei gleicher Besetzung wechselt der Anfang, sonst wird ausgelost. */
  function start(level = 2) {
    if (!channel || !isHost() || active()) return false;
    const g = game(), seats = Games[g].seats;
    const players = members().slice(0, seats).map(p => (seats > 2 ? { id: p.id, name: p.name, anchor: p.anchor } : { id: p.id, name: p.name }));
    if (players.length < 2 || (seats > 2 && players.some(p => !p.anchor))) return false;
    if (seats > 2) for (let i = 1; i <= fill() && players.length < seats; i++) players.push({ id: 'bot' + i, name: 'Computer ' + i, bot: level });
    if (match && match.players.length === players.length && players.every(p => seatOf(p.id) >= 0)) {
      players.sort((a, b) => seatOf(a.id) - seatOf(b.id));
      players.push(players.shift());
    } else {
      for (let i = players.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
        [players[i], players[j]] = [players[j], players[i]];
      }
    }
    match = { id: uuid(), r: (match ? match.r : 0) + 1, game: g, players, rev: 0, by: 0, log: [], over: false, aborted: false };
    newChain();   // für die nächste Partie; die laufende findet ihre über den anchor
    hello();
    sync();
    emit('start', match);
    return true;
  }

  /** Eigener Zug (oder zugestimmte Rücknahme): neue Zugliste für alle. */
  function update(log) {
    if (!active() || mySeat() < 0) return;
    match.log = log;
    match.rev++;
    match.by = mySeat();
    match.over = !!Core.replay(match.game, log, table(match)).result;
    sync(false, 1);
  }

  /** Eigenen Stand senden. Bei langen Listen ohne full nur die letzten fresh Einträge. */
  function sync(full = false, fresh = 0) {
    if (!channel || !match || match.aborted || mySeat() < 0) return;
    const { log } = match, base = full || log.length <= SHORT_LOG ? 0 : log.length - fresh;
    channel.send('game', { id: me.id, m: match.id, r: match.r, g: match.game, players: match.players, rev: match.rev, by: match.by, sum: sum(log), base, log: log.slice(base) });
  }
  /** Nächstes Glied der eigenen Würfelkette für die laufende Partie. */
  function reveal(state) {
    const seat = mySeat(), c = seat >= 0 && chains.get(match.players[seat].anchor);
    return c ? c.at(state.used[seat]) : '';
  }

  function onGame(p) {
    if (!p || !p.m || !Array.isArray(p.players) || !Object.hasOwn(Games, String(p.g))) return;
    const from = peers.get(String(p.id));
    if (from) from.lastSeen = Date.now();
    const r = p.r | 0, rev = p.rev | 0, by = Number.isInteger(p.by) ? p.by : seatOf(String(p.id));
    if (match && p.m === match.id) {
      if (match.aborted) { channel.send('end', { m: match.id }); return; } // er weiß noch nicht, dass sie abgebrochen ist
      if (rev < match.rev) return;
      if (rev === match.rev && (p.sum === sum(match.log) || by >= match.by)) return;
    } else if (match && (r < match.r || (r === match.r && String(p.m) < match.id))) return;
    const fresh = !match || p.m !== match.id;
    let log = p.log;
    if (p.base > 0) {                          // nur das Ende: passt es an unsere Liste?
      log = !fresh && Array.isArray(log) && match.log.length >= p.base ? [...match.log.slice(0, p.base), ...log] : null;
      if (!log || sum(log) !== p.sum) { channel.send('need', { to: String(p.id), m: String(p.m) }); return; }
    }
    const players = fresh ? p.players.slice(0, Games[p.g].seats).filter(x => x && x.id).map(x => {
      const q = { id: String(x.id), name: String(x.name || '?').slice(0, 20) };
      if (x.bot) q.bot = Math.max(1, Math.min(3, x.bot | 0));
      if (anchorOf(x.anchor)) q.anchor = x.anchor;
      return q;
    }) : match.players;
    if (players.length < 2 || !players.some(x => x.id === String(p.id))) return;
    const state = Core.replay(p.g, log, Core.setup(players));
    if (!state) return;
    // Niemand darf sich selbst zum Computer erklären, um einem Wurf auszuweichen
    if (!fresh && by >= 0 && log.slice(match.log.length).includes('b' + by)) return;
    match = { id: String(p.m), r, game: p.g, players, rev, by, log, over: !!state.result, aborted: false };
    if (fresh) { newChain(); hello(); }
    if (!fresh) emit('log', match);
    else if (!match.over) emit('start', match);  // eine schon beendete Partie nur merken
    emit('change');
  }

  /** Gegner bitten, den eigenen letzten Zug zurücknehmen zu dürfen. */
  const ask = () => active() && channel.send('ask', { m: match.id, id: me.id, rev: match.rev });
  const deny = () => active() && channel.send('deny', { m: match.id });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !channel) return;
    channel.revive();
    prune(); hello(); sync();
  });

  return {
    join, leave, start, update, ask, deny, members, isHost, game, setGame, fill, setFill, reveal, isHere, normalizeCode, seatOf, mySeat, isAway, active,
    on(event, fn) { listeners[event] = fn; },
    get room() { return room; },
    get me() { return me; },
    get match() { return match; },
  };
})();
