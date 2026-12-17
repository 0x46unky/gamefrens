// Mehrspieler: Raum über Supabase Realtime, Lobby, Rundenstart, Weiterleitung der Spielnachrichten an Net.
// Wie bei Turbofrens rechnet JEDER seinen eigenen Ball; der Gastgeber (älteste Sitzung) startet die Runde,
// rechnet die Computer-Bälle, entscheidet Treffer und führt die Punkte (siehe js/net.js).
// Jeder Teilnehmer hat eine zufällige Sitzungs-ID – die geheime Spieler-ID wird nie gesendet.
const Versus = (() => {
  const HELLO_MS = 2000;
  const TIMEOUT_MS = 7000;
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const MAX_PLAYERS = 8;
  const GAME_EVENTS = ['ball', 'bots', 'shot', 'hit', 'fall', 'quit'];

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

  async function join(code, name) {
    await leave();
    room = normalizeCode(code) || newCode();
    me = { id: uuid(), name: String(name).slice(0, 20), joinedAt: Date.now() };
    peers.clear();
    match = null;
    channel = new Realtime.Channel('baller-room-' + room);
    channel
      .on('status', s => { emit('status', s); if (s === 'joined') hello(); })
      .on('hello', onHello)
      .on('bye', p => { if (p && p.id) dropPeer(p.id); })
      .on('start', onStart);
    for (const ev of GAME_EVENTS) {
      channel.on(ev, p => {
        if (!p || !match || p.m !== match.id || typeof p.id !== 'string') return;
        touch(p.id);
        emit('game', { event: ev, data: p });
      });
    }
    await channel.join();
    helloTimer = setInterval(hello, HELLO_MS);
    pruneTimer = setInterval(prune, 1000);
    emit('change');
    return room;
  }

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
    channel.send('hello', { id: me.id, name: me.name, joinedAt: me.joinedAt, matchId: match && !match.ended ? match.id : null });
  }

  function onHello(p) {
    if (!p || !p.id || p.id === me.id) return;
    const known = peers.get(p.id);
    if (!known && peers.size + 1 >= MAX_PLAYERS * 2) return;
    peers.set(p.id, {
      id: String(p.id), name: String(p.name || '?').slice(0, 20), joinedAt: Number(p.joinedAt) || Date.now(),
      lastSeen: Date.now(), matchId: p.matchId || null,
    });
    if (!known || known.matchId !== (p.matchId || null)) emit('change');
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

  /** Gastgeber startet. opts: { bots (Anzahl Computer-Bälle), skill } */
  function start(opts) {
    if (!isHost() || busyPeers()) return false;
    const players = members().slice(0, MAX_PLAYERS).map(p => ({ id: p.id, name: p.name }));
    if (players.length < 2) return false;
    const msg = {
      matchId: uuid(), seed: crypto.getRandomValues(new Uint32Array(1))[0], players, host: me.id,
      bots: Math.max(0, Math.min(MAX_PLAYERS - players.length, opts.bots | 0)), skill: opts.skill,
      duration: opts.duration, map: opts.map, track: opts.track,
    };
    channel.send('start', msg);
    onStart(msg);
    return true;
  }

  function onStart(p) {
    if (!p || !p.matchId || !Array.isArray(p.players) || !p.host) return;
    if (match && match.id === p.matchId) return;
    const players = p.players.slice(0, MAX_PLAYERS).filter(x => x && x.id)
      .map(x => ({ id: String(x.id), name: String(x.name || '?').slice(0, 20) }));
    if (players.length < 2) return;
    // eigene Strecke des Gastgebers: aus den mitgeschickten Bausteinen nachbauen (nur für diese Sitzung, nicht gespeichert)
    // Hat man sie schon in derselben Fassung (eigene oder aus dem Streckenpool), bleibt die vorhandene; sonst als Gast-Strecke
    // (guest: nicht im eigenen Streckenpool, beim nächsten Laden des Pools wieder weg)
    if (p.track && typeof Custom !== 'undefined' && /^u[a-z0-9]{4,12}$/.test(p.map)) {
      const have = MAPS.list.find(x => x.custom && x.id === p.map);
      if (!have || have.rev !== Custom.rev(Custom.clean(p.track).steps)) {
        const d = Custom.register({ ...p.track, id: p.map });
        if (d) d.guest = true;
      }
    }
    match = {
      id: p.matchId, seed: Number(p.seed) >>> 0, players, host: String(p.host),
      bots: Math.max(0, Math.min(MAX_PLAYERS - players.length, Number(p.bots) | 0)),
      skill: ['easy', 'normal', 'hard'].includes(p.skill) ? p.skill : 'normal',
      duration: Math.max(20, Math.min(600, Number(p.duration) || 180)),
      map: MAPS.list.some(x => x.id === p.map) ? p.map : 'park',
      spectator: !players.some(x => x.id === me.id), ended: false,
    };
    for (const x of players) { const peer = peers.get(x.id); if (peer) peer.matchId = match.id; }
    emit('start', match);
  }

  function send(event, payload) {
    if (!channel || !match) return;
    channel.send(event, { ...payload, m: match.id, id: me.id });
  }

  function endMatch() {
    if (!match || match.ended) return;
    match.ended = true;
    hello();
    emit('change');
  }

  return {
    join, leave, start, send, endMatch, isHost, members, normalizeCode, MAX_PLAYERS,
    on(event, fn) { listeners[event] = fn; },
    get room() { return room; },
    get me() { return me; },
    get match() { return match; },
    get peers() { return peers; },
    get busy() { return busyPeers(); },
    get connected() { return !!channel && channel.state === 'joined'; },
  };
})();
