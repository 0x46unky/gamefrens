// VS-Modus: Raum über Supabase Realtime, Lobby, Rundenstart, Angriffe, Auswertung.
// Jeder Teilnehmer hat eine zufällige Sitzungs-ID – die geheime Spieler-ID wird nie gesendet.
const Versus = (() => {
  const HELLO_MS = 2000;      // "ich bin da" an alle
  const TIMEOUT_MS = 7000;    // ohne Lebenszeichen gilt ein Teilnehmer als weg
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX_PLAYERS = 8;

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  let channel = null;
  let room = null;            // Raumcode
  let me = null;              // { id, name, joinedAt }
  const peers = new Map();    // id -> { id, name, joinedAt, lastSeen, snap, score, lines, pending, matchId }
  let match = null;           // { id, seed, players: [id], alive: Set, places: Map, ended }
  let helloTimer = null;
  let tickTimer = null;
  let listeners = {};

  const emit = (event, data) => listeners[event] && listeners[event](data);

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)),
    b => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const normalizeCode = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  // ---------- Raum ----------
  async function join(code, name) {
    await leave();
    room = normalizeCode(code) || newCode();
    me = { id: uuid(), name: String(name).slice(0, 20), joinedAt: Date.now() };
    peers.clear();
    match = null;
    channel = new Realtime.Channel('fren-room-' + room);
    channel
      .on('status', s => {
        emit('status', s);
        if (s === 'joined') hello();
      })
      .on('hello', onHello)
      .on('bye', p => { if (p && p.id) dropPeer(p.id); })
      .on('start', onStart)
      .on('state', onState)
      .on('attack', onAttack)
      .on('ko', p => p && p.matchId === (match && match.id) && knockOut(p.id));
    await channel.join();
    helloTimer = setInterval(hello, HELLO_MS);
    tickTimer = setInterval(prune, 1000);
    emit('change');
    return room;
  }

  async function leave() {
    clearInterval(helloTimer);
    clearInterval(tickTimer);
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
    if (!channel) return;
    channel.send('hello', { id: me.id, name: me.name, joinedAt: me.joinedAt, matchId: match && !match.ended ? match.id : null });
  }

  function onHello(p) {
    if (!p || !p.id || p.id === me.id) return;
    const known = peers.get(p.id);
    if (!known && peers.size + 1 >= MAX_PLAYERS * 2) return;
    peers.set(p.id, {
      ...(known || { snap: '', score: 0, lines: 0, pending: 0 }),
      id: p.id, name: String(p.name || '?').slice(0, 20), joinedAt: Number(p.joinedAt) || Date.now(),
      lastSeen: Date.now(), matchId: p.matchId || null,
    });
    if (!known) { hello(); emit('change'); } // Neuling: sofort antworten, damit er uns sieht
  }

  function dropPeer(id) {
    if (!peers.has(id)) return;
    peers.delete(id);
    if (match && !match.ended && match.alive.has(id)) knockOut(id);
    emit('change');
  }

  function prune() {
    const now = Date.now();
    for (const p of [...peers.values()]) if (now - p.lastSeen > TIMEOUT_MS) dropPeer(p.id);
  }

  /** Alle Teilnehmer, nach Beitrittszeit sortiert; der erste ist Gastgeber. */
  function members() {
    const all = [me, ...peers.values()].filter(Boolean);
    return all.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }
  const isHost = () => !!me && members()[0].id === me.id;
  /** Läuft gerade eine Runde (bei uns oder laut den anderen)? */
  const busyPeers = () => (match && !match.ended) || [...peers.values()].some(p => p.matchId);

  // ---------- Runde ----------
  function start() {
    if (!isHost() || (match && !match.ended)) return false;
    const players = members().slice(0, MAX_PLAYERS).map(p => p.id);
    if (players.length < 2) return false;
    const msg = { matchId: uuid(), seed: crypto.getRandomValues(new Uint32Array(1))[0], players };
    channel.send('start', msg);
    onStart(msg);
    return true;
  }

  function onStart(p) {
    if (!p || !p.matchId || !Array.isArray(p.players)) return;
    if (match && match.id === p.matchId) return;
    const inMatch = p.players.includes(me.id);
    match = {
      id: p.matchId, seed: Number(p.seed) >>> 0, players: p.players.slice(0, MAX_PLAYERS),
      alive: new Set(p.players), places: new Map(), ended: false, spectator: !inMatch,
    };
    for (const id of match.players) {
      const peer = peers.get(id);
      if (peer) Object.assign(peer, { snap: '', score: 0, lines: 0, pending: 0, matchId: match.id });
    }
    emit('start', match);
  }

  function onState(p) {
    const peer = p && peers.get(p.id);
    if (!peer) return;
    peer.snap = typeof p.snap === 'string' ? p.snap.slice(0, COLS * ROWS) : '';
    peer.score = Number(p.score) || 0;
    peer.lines = Number(p.lines) || 0;
    peer.pending = Number(p.pending) || 0;
    peer.lastSeen = Date.now();
    emit('state', peer);
  }

  function onAttack(p) {
    if (!p || !match || match.ended || p.matchId !== match.id || p.to !== me.id) return;
    if (!match.alive.has(me.id)) return;
    const from = peers.get(p.from);
    emit('attack', { lines: Math.max(0, Math.min(10, Number(p.lines) || 0)), from: from ? from.name : '?' });
  }

  /** Eigenen Spielstand senden (vom Spiel regelmäßig aufgerufen). */
  function sendState(game) {
    if (!channel || !match) return;
    channel.send('state', {
      id: me.id, snap: game.snapshot(), score: game.score, lines: game.lines, pending: game.pendingLines,
    });
  }

  /** Müllreihen an einen zufälligen noch lebenden Gegner schicken. */
  function sendAttack(lines) {
    if (!channel || !match || match.ended) return null;
    const targets = [...match.alive].filter(id => id !== me.id);
    if (!targets.length) return null;
    const to = targets[Math.floor(Math.random() * targets.length)];
    channel.send('attack', { matchId: match.id, from: me.id, to, lines });
    const target = peers.get(to);
    return target ? target.name : null;
  }

  /** Selbst ausgeschieden. */
  function reportKO() {
    if (!match || match.ended || !match.alive.has(me.id)) return;
    channel.send('ko', { matchId: match.id, id: me.id });
    knockOut(me.id);
  }

  function knockOut(id) {
    if (!match || match.ended || !match.alive.has(id)) return;
    match.places.set(id, match.alive.size);
    match.alive.delete(id);
    emit('ko', { id, place: match.places.get(id), isMe: id === me.id });
    if (match.alive.size <= 1) {
      for (const last of match.alive) match.places.set(last, 1);
      match.ended = true;
      emit('end', standings());
    }
  }

  /** Platzierungen der Runde: [{ id, name, place, isMe }]. */
  function standings() {
    if (!match) return [];
    return match.players.map(id => {
      const p = id === me.id ? me : peers.get(id);
      return { id, name: p ? p.name : '?', place: match.places.get(id) || null, isMe: id === me.id };
    }).sort((a, b) => (a.place || 99) - (b.place || 99));
  }

  return {
    join, leave, start, sendState, sendAttack, reportKO, isHost, members, standings, normalizeCode,
    on(event, fn) { listeners[event] = fn; },
    get room() { return room; },
    get me() { return me; },
    get match() { return match; },
    get peers() { return peers; },
    get busy() { return busyPeers(); },
    get connected() { return !!channel && channel.state === 'joined'; },
  };
})();
