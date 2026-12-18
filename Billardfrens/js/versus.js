// Mehrspieler: Raum über Supabase Realtime, Lobby, Spielstart.
// Billard ist rundenbasiert und die Physik auf allen Geräten bitgenau gleich. Darum wird nur der Stoß gesendet
// ("shot": Richtung, Kraft, Lage der Weißen) – alle rechnen ihn selbst. Wer am Zug ist, schickt beim Zielen
// laufend seine Queue-Richtung ("aim"). Der Gastgeber ist Schiedsrichter: er schickt nach jedem Stoß und alle
// 2 s den Stand ("state"); daran richten sich alle aus (Zeitüberschreitung, Spieler weg, verpasster Stoß).
// Jeder Teilnehmer hat eine zufällige Sitzungs-ID – die geheime Spieler-ID wird nie gesendet.
const Versus = (() => {
  const HELLO_MS = 2000;        // "ich bin da" an alle
  const TIMEOUT_MS = 7000;      // ohne Lebenszeichen gilt ein Teilnehmer als weg
  const STATE_TIMEOUT_MS = 9000;// ohne Stand vom Gastgeber gilt das Spiel als abgebrochen
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  let channel = null;
  let room = null;            // Raumcode
  let me = null;              // { id, name, joinedAt }
  const peers = new Map();    // id -> { id, name, joinedAt, lastSeen, matchId }
  // { id, seed, players: [{id, name}], host, spectator, ended, lastState }
  let match = null;
  let helloTimer = null;
  let pruneTimer = null;
  const listeners = {};

  const emit = (event, data) => listeners[event] && listeners[event](data);
  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)),
    b => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const normalizeCode = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  // ---------- Raum ----------
  async function join(code, name) {
    await leave();
    room = normalizeCode(code) || newCode();
    me = { id: uuid(), name: String(name).slice(0, 20), joinedAt: Date.now(), rules: me ? me.rules : 'eight' };
    peers.clear();
    match = null;
    channel = new Realtime.Channel('billard-room-' + room);
    channel
      .on('status', s => {
        emit('status', s);
        if (s === 'joined') hello();
      })
      .on('hello', onHello)
      .on('bye', p => { if (p && p.id) dropPeer(p.id); })
      .on('start', onStart)
      .on('state', onState)
      .on('shot', onShot)
      .on('aim', onAim);
    await channel.join();
    helloTimer = setInterval(hello, HELLO_MS);
    pruneTimer = setInterval(prune, 1000);
    emit('change');
    return room;
  }

  async function leave() {
    clearInterval(helloTimer);
    clearInterval(pruneTimer);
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
    channel.send('hello', { id: me.id, name: me.name, joinedAt: me.joinedAt, rules: me.rules, matchId: match && !match.ended ? match.id : null });
  }

  function onHello(p) {
    if (!p || !p.id || p.id === me.id) return;
    const known = peers.get(p.id);
    if (!known && peers.size + 1 >= MAX_PLAYERS * 2) return;
    peers.set(p.id, {
      id: String(p.id), name: String(p.name || '?').slice(0, 20), joinedAt: Number(p.joinedAt) || Date.now(),
      lastSeen: Date.now(), matchId: p.matchId || null, rules: p.rules === 'ffa' ? 'ffa' : 'eight',
    });
    if (!known || known.rules !== peers.get(p.id).rules) emit('change');
    if (!known) hello(); // Neuling: sofort antworten, damit er uns sieht
  }

  function dropPeer(id) {
    if (!peers.has(id)) return;
    peers.delete(id);
    if (match && !match.ended) {
      if (id === match.host) abort();
      else if (match.host === me.id && match.players.some(p => p.id === id)) emit('gone', id);
    }
    emit('change');
  }

  function abort() {
    if (!match || match.ended) return;
    match.ended = true;
    hello();
    emit('abort');
  }

  function prune() {
    const now = Date.now();
    for (const p of [...peers.values()]) if (now - p.lastSeen > TIMEOUT_MS) dropPeer(p.id);
    if (match && !match.ended && match.host !== me.id && now - match.lastState > STATE_TIMEOUT_MS) abort();
  }

  /** Alle Teilnehmer, nach Beitrittszeit sortiert; der erste ist Gastgeber. */
  function members() {
    const all = [me, ...peers.values()].filter(Boolean);
    return all.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }
  const isHost = () => !!me && members()[0].id === me.id;
  /** Spielart, die der Gastgeber gewählt hat: 'eight' (1 gegen 1) oder 'ffa'. */
  const rules = () => (me ? members()[0].rules || 'eight' : 'eight');
  function setRules(r) { if (!me) return; me.rules = r === 'ffa' ? 'ffa' : 'eight'; hello(); emit('change'); }
  /** Wie viele mitspielen dürfen. */
  const maxPlayers = () => (rules() === 'eight' ? 2 : MAX_PLAYERS);
  /** Läuft gerade ein Spiel (bei uns oder laut den anderen)? */
  const busyPeers = () => (match && !match.ended) || [...peers.values()].some(p => p.matchId);

  // ---------- Spiel ----------
  function start() {
    if (!isHost() || busyPeers()) return false;
    const players = members().slice(0, maxPlayers()).map(p => ({ id: p.id, name: p.name }));
    if (players.length < 2) return false;
    // Reihenfolge am Tisch auslosen
    for (let i = players.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [players[i], players[j]] = [players[j], players[i]];
    }
    const msg = { matchId: uuid(), seed: crypto.getRandomValues(new Uint32Array(1))[0], players, host: me.id, rules: me.rules };
    channel.send('start', msg);
    onStart(msg);
    return true;
  }

  function onStart(p) {
    if (!p || !p.matchId || !Array.isArray(p.players) || !p.host) return;
    if (match && match.id === p.matchId) return;
    const r = p.rules === 'ffa' ? 'ffa' : 'eight';
    const players = p.players.slice(0, r === 'eight' ? 2 : MAX_PLAYERS)
      .filter(x => x && x.id)
      .map(x => ({ id: String(x.id), name: String(x.name || '?').slice(0, 20) }));
    if (players.length < 2) return;
    match = {
      id: p.matchId, seed: Number(p.seed) >>> 0, players, host: String(p.host), rules: r,
      spectator: !players.some(x => x.id === me.id), ended: false,
      lastState: Date.now(),
    };
    for (const x of players) {
      const peer = peers.get(x.id);
      if (peer) peer.matchId = match.id;
    }
    emit('start', match);
  }

  function onState(p) {
    if (!p || !match || match.ended || p.m !== match.id || match.host === me.id || !p.s) return;
    match.lastState = Date.now();
    const host = peers.get(match.host);
    if (host) host.lastSeen = Date.now();
    emit('state', p.s);
  }

  function onShot(p) {
    if (!p || !match || match.ended || p.m !== match.id) return;
    const shot = { dx: num(p.dx), dy: num(p.dy), p: num(p.p), cx: num(p.cx), cy: num(p.cy) };
    if (shot.dx === null || shot.dy === null || shot.p === null) return;
    emit('shot', { id: String(p.id), n: p.n | 0, shot });
  }

  function onAim(p) {
    if (!p || !match || match.ended || p.m !== match.id) return;
    const dx = num(p.dx), dy = num(p.dy);
    if (dx === null || dy === null) return;
    emit('aim', { id: String(p.id), dx, dy, p: num(p.p) || 0, cx: num(p.cx), cy: num(p.cy) });
  }

  /** Gastgeber: Stand an alle. Ein Endstand geht sicherheitshalber dreimal raus. */
  function sendState(s) {
    if (!channel || !match) return;
    const msg = { m: match.id, s };
    channel.send('state', msg);
    if (s.over) {
      setTimeout(() => channel && channel.send('state', msg), 400);
      setTimeout(() => channel && channel.send('state', msg), 1200);
    }
  }

  /** Eigener Stoß an alle. */
  function sendShot(n, shot) {
    if (!channel || !match || match.ended) return;
    channel.send('shot', { m: match.id, id: me.id, n, ...shot });
  }

  /** Eigene Queue-Richtung (und Lage der Weißen) an alle. */
  function sendAim(aim) {
    if (!channel || !match || match.ended) return;
    channel.send('aim', { m: match.id, id: me.id, ...aim });
  }

  /** Spiel ist vorbei (vom Spiel aufgerufen). */
  function endMatch() {
    if (!match || match.ended) return;
    match.ended = true;
    hello();
  }

  return {
    join, leave, start, sendState, sendShot, sendAim, endMatch, isHost, members, normalizeCode, rules, setRules, maxPlayers,
    MAX_PLAYERS,
    on(event, fn) { listeners[event] = fn; },
    get room() { return room; },
    get me() { return me; },
    get match() { return match; },
    get peers() { return peers; },
    get busy() { return busyPeers(); },
    get connected() { return !!channel && channel.state === 'joined'; },
  };
})();
