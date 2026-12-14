// Mehrspieler: Raum über Supabase Realtime, Lobby, Rennstart, Positionen.
// Anders als bei den Arena-Spielen rechnet hier JEDER seinen eigenen Gleiter und schickt 15×/s seinen Stand
// ("car"). Der Gastgeber (älteste Sitzung) startet das Rennen und rechnet zusätzlich die Computer-Fahrer ("bots").
// Jeder Teilnehmer hat eine zufällige Sitzungs-ID – die geheime Spieler-ID wird nie gesendet.
const Versus = (() => {
  const HELLO_MS = 2000;
  const TIMEOUT_MS = 7000;
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX_PLAYERS = 8;

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

  let channel = null, room = null, me = null, match = null;
  const peers = new Map();
  let helloTimer = null, pruneTimer = null;
  const listeners = {};
  const emit = (event, data) => listeners[event] && listeners[event](data);

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)),
    b => CODE_CHARS[b % CODE_CHARS.length]).join('');
  const normalizeCode = code => String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

  async function join(code, name, craft = 0) {
    await leave();
    room = normalizeCode(code) || newCode();
    me = { id: uuid(), name: String(name).slice(0, 20), joinedAt: Date.now(), craft: craftNum(craft) };
    peers.clear();
    match = null;
    channel = new Realtime.Channel('turbo-room-' + room);
    channel
      .on('status', s => { emit('status', s); if (s === 'joined') hello(); })
      .on('hello', onHello)
      .on('bye', p => { if (p && p.id) dropPeer(p.id); })
      .on('start', onStart)
      .on('car', p => { if (valid(p)) { touch(p.id); emit('car', p); } })
      .on('bots', p => { if (valid(p) && p.id === match.host) { touch(p.id); emit('bots', p); } })
      .on('done', p => { if (valid(p)) emit('done', p); });
    await channel.join();
    helloTimer = setInterval(hello, HELLO_MS);
    pruneTimer = setInterval(prune, 1000);
    emit('change');
    return room;
  }

  const craftNum = x => (Number.isInteger(+x) && +x >= 0 && +x < 6 ? +x : 0);
  /** Eigenen Gleiter ändern (Lobby). */
  function setCraft(k) { if (!me) return; me.craft = craftNum(k); hello(); emit('change'); }

  const valid = p => p && match && p.m === match.id && typeof p.id === 'string';
  function touch(id) { const p = peers.get(id); if (p) p.lastSeen = Date.now(); }

  async function leave() {
    clearInterval(helloTimer);
    clearInterval(pruneTimer);
    if (channel) { channel.send('bye', { id: me.id }); channel.close(); }
    channel = null; room = null; match = null;
    peers.clear();
  }

  function hello() {
    if (!channel) return;
    channel.send('hello', { id: me.id, name: me.name, joinedAt: me.joinedAt, craft: me.craft, matchId: match && !match.ended ? match.id : null });
  }

  function onHello(p) {
    if (!p || !p.id || p.id === me.id) return;
    const known = peers.get(p.id);
    if (!known && peers.size + 1 >= MAX_PLAYERS * 2) return;
    peers.set(p.id, {
      id: String(p.id), name: String(p.name || '?').slice(0, 20), joinedAt: Number(p.joinedAt) || Date.now(),
      lastSeen: Date.now(), matchId: p.matchId || null, craft: craftNum(p.craft),
    });
    if (!known || known.craft !== craftNum(p.craft)) emit('change');
    if (!known) hello();
  }

  function dropPeer(id) {
    if (!peers.has(id)) return;
    peers.delete(id);
    if (match && !match.ended && match.players.some(p => p.id === id)) emit('gone', id);
    emit('change');
  }

  function prune() {
    const now = Date.now();
    for (const p of [...peers.values()]) if (now - p.lastSeen > TIMEOUT_MS) dropPeer(p.id);
  }

  function members() {
    const all = [me, ...peers.values()].filter(Boolean);
    return all.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
  }
  const isHost = () => !!me && members()[0].id === me.id;
  const busyPeers = () => (match && !match.ended) || [...peers.values()].some(p => p.matchId);

  /** Gastgeber startet. opts: { track, difficulty, bots } */
  function start(opts) {
    if (!isHost() || busyPeers()) return false;
    const players = members().slice(0, MAX_PLAYERS).map(p => ({ id: p.id, name: p.name, craft: p.craft }));
    if (players.length < 2) return false;
    // Startplätze zufällig
    for (let i = players.length - 1; i > 0; i--) {
      const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
      [players[i], players[j]] = [players[j], players[i]];
    }
    const msg = {
      matchId: uuid(), seed: crypto.getRandomValues(new Uint32Array(1))[0], players, host: me.id,
      track: opts.track, difficulty: opts.difficulty, bots: !!opts.bots,
    };
    channel.send('start', msg);
    onStart(msg);
    return true;
  }

  function onStart(p) {
    if (!p || !p.matchId || !Array.isArray(p.players) || !p.host) return;
    if (match && match.id === p.matchId) return;
    const players = p.players.slice(0, MAX_PLAYERS).filter(x => x && x.id)
      .map(x => ({ id: String(x.id), name: String(x.name || '?').slice(0, 20), craft: craftNum(x.craft) }));
    if (players.length < 2) return;
    match = {
      id: p.matchId, seed: Number(p.seed) >>> 0, players, host: String(p.host),
      track: String(p.track || 'neon'), difficulty: String(p.difficulty || 'normal'), bots: !!p.bots,
      spectator: !players.some(x => x.id === me.id), ended: false,
    };
    for (const x of players) { const peer = peers.get(x.id); if (peer) peer.matchId = match.id; }
    emit('start', match);
  }

  function send(event, payload) {
    if (!channel || !match) return;
    channel.send(event, { m: match.id, id: me.id, ...payload });
  }

  function endMatch() {
    if (!match || match.ended) return;
    match.ended = true;
    hello();
  }

  return {
    join, leave, start, send, setCraft, endMatch, isHost, members, normalizeCode, MAX_PLAYERS,
    on(event, fn) { listeners[event] = fn; },
    get room() { return room; },
    get me() { return me; },
    get match() { return match; },
    get peers() { return peers; },
    get busy() { return busyPeers(); },
    get connected() { return !!channel && channel.state === 'joined'; },
  };
})();
