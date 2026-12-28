// Mehrspieler: Raum über Supabase Realtime (Broadcast), Lobby, Partie.
// Brettspiele brauchen kein Tempo, aber Geduld: Handys schlafen ein, Nachrichten gehen verloren. Darum schickt jeder
// Spieler bei jeder Änderung und alle 3 s die ganze Partie ("game": Spiel, Spieler, Zugliste, Zähler rev). Es gilt
// die neueste: höhere Runde r, dann höheres rev; bei Gleichstand die des ersten Spielers. Wer etwas verpasst hat
// oder später als Zuschauer dazukommt, ist so nach spätestens 3 s wieder auf dem Stand.
// Jeder Teilnehmer hat eine zufällige Sitzungs-ID – die geheime Spieler-ID wird nie gesendet.
const Versus = (() => {
  const HELLO_MS = 2000;
  const SYNC_MS = 3000;
  const AWAY_MS = 8000;          // so lange nichts gehört: "gerade nicht erreichbar"
  const TIMEOUT_MS = 8000;       // in der Lobby gilt er dann als weg …
  const MATCH_TIMEOUT_MS = 120000; // … in einer laufenden Partie erst nach 2 Minuten
  const MAX_ROOM = 8;
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  let channel = null;
  let room = null;
  let me = null;              // { id, name, joinedAt, game }
  const peers = new Map();    // id -> { id, name, joinedAt, game, lastSeen }
  let match = null;           // { id, r, game, players: [{id, name}], rev, log, over, aborted }
  let timers = [];
  let lastPrune = 0;
  const listeners = {};

  const emit = (event, data) => listeners[event] && listeners[event](data);
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const normalizeCode = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const gameId = g => (Object.hasOwn(Games, String(g)) ? String(g) : 'four');

  // ---------- Raum ----------
  async function join(code, name, game) {
    leave();
    room = normalizeCode(code) || newCode();
    me = { id: uuid(), name: String(name).slice(0, 20), joinedAt: Date.now(), game: gameId(game) };
    channel = new Realtime.Channel('board-room-' + room);
    channel
      .on('status', s => { emit('status', s); if (s === 'joined') { hello(); sync(); } })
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
    if (channel) channel.send('hello', { id: me.id, name: me.name, joinedAt: me.joinedAt, game: me.game });
  }

  function onHello(p) {
    if (!p || !p.id || p.id === me.id) return;
    const id = String(p.id), known = peers.get(id);
    if (!known && peers.size + 1 >= MAX_ROOM) return;
    const game = gameId(p.game);
    peers.set(id, { id, name: String(p.name || '?').slice(0, 20), joinedAt: Number(p.joinedAt) || Date.now(), game, lastSeen: Date.now() });
    if (!known) { hello(); sync(); }  // Neuling: sofort antworten, damit er uns und die Partie sieht
    if (!known || known.game !== game) emit('change');
  }

  function dropPeer(id) {
    const p = peers.get(id);
    if (!p) return;
    peers.delete(id);
    if (active() && seatOf(id) >= 0) abort(p.name);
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
      const limit = active() && seatOf(p.id) >= 0 ? MATCH_TIMEOUT_MS : TIMEOUT_MS;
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

  const active = () => !!match && !match.over && !match.aborted;
  const seatOf = id => (match ? match.players.findIndex(p => p.id === id) : -1);
  const mySeat = () => (me ? seatOf(me.id) : -1);
  const isAway = id => { const p = peers.get(id); return id !== me.id && (!p || Date.now() - p.lastSeen > AWAY_MS); };

  // ---------- Partie ----------
  /** Gastgeber: neue Partie. Bei gleicher Besetzung wechselt der Anfang, sonst wird ausgelost. */
  function start() {
    if (!channel || !isHost() || active()) return false;
    const g = game(), seats = Games[g].seats;
    const players = members().slice(0, seats).map(p => ({ id: p.id, name: p.name }));
    if (players.length < 2) return false;
    if (match && match.players.length === players.length && players.every(p => seatOf(p.id) >= 0)) {
      players.sort((a, b) => seatOf(a.id) - seatOf(b.id));
      players.push(players.shift());
    } else {
      for (let i = players.length - 1; i > 0; i--) {
        const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
        [players[i], players[j]] = [players[j], players[i]];
      }
    }
    match = { id: uuid(), r: (match ? match.r : 0) + 1, game: g, players, rev: 0, log: [], over: false, aborted: false };
    sync();
    emit('start', match);
    return true;
  }

  /** Eigener Zug (oder zugestimmte Rücknahme): neue Zugliste für alle. */
  function update(log) {
    if (!active() || mySeat() < 0) return;
    match.log = log;
    match.rev++;
    match.over = !!Core.replay(match.game, log).result;
    sync();
  }

  function sync() {
    if (!channel || !match || match.aborted || mySeat() < 0) return;
    channel.send('game', { id: me.id, m: match.id, r: match.r, g: match.game, players: match.players, rev: match.rev, log: match.log });
  }

  function onGame(p) {
    if (!p || !p.m || !Array.isArray(p.players) || !Object.hasOwn(Games, String(p.g))) return;
    const from = peers.get(String(p.id));
    if (from) from.lastSeen = Date.now();
    const r = p.r | 0, rev = p.rev | 0;
    if (match && p.m === match.id) {
      if (match.aborted) { channel.send('end', { m: match.id }); return; } // er weiß noch nicht, dass sie abgebrochen ist
      if (rev < match.rev) return;
      if (rev === match.rev && (seatOf(String(p.id)) !== 0 || JSON.stringify(p.log) === JSON.stringify(match.log))) return;
    } else if (match && (r < match.r || (r === match.r && String(p.m) < match.id))) return;
    const state = Core.replay(p.g, p.log);
    if (!state) return;
    const players = p.players.slice(0, Games[p.g].seats).filter(x => x && x.id).map(x => ({ id: String(x.id), name: String(x.name || '?').slice(0, 20) }));
    if (players.length < 2 || !players.some(x => x.id === String(p.id))) return;
    const fresh = !match || p.m !== match.id;
    match = { id: String(p.m), r, game: p.g, players: fresh ? players : match.players, rev, log: p.log, over: !!state.result, aborted: false };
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
    join, leave, start, update, ask, deny, members, isHost, game, setGame, normalizeCode, seatOf, mySeat, isAway, active,
    on(event, fn) { listeners[event] = fn; },
    get room() { return room; },
    get me() { return me; },
    get match() { return match; },
  };
})();
