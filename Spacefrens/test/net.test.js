// Node-Test: Gastgeber und zwei Mitspieler mit Laufzeit und Schwankung. Geprüft wird, ob das vorausberechnete eigene
// Schiff und die Brocken mit dem Gastgeber übereinstimmen und ob Ereignisse, Punkte und Plätze überall gleich sind.
const fs = require('fs'), path = require('path');
const src = ['predict.js', 'engine.js'].map(f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8')).join('\n');
const { Game, BATCH_STEPS, mulberry32, dwrap } =
  new Function(src + '\nreturn { Game, BATCH_STEPS, mulberry32, dwrap };')();

const quant = (list, q) => (list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] : 0);

function round({ seed, lat, jitter, loss = 0, seconds = 25 }) {
  const rnd = mulberry32(seed * 7 + 1);
  const ids = ['h', 'a', 'b'];
  const players = ids.map(id => ({ id, name: id }));
  const count = {}, truth = [];
  let now = 0;
  const send = (line, ms, fn) => { // Reihenfolge bleibt erhalten (WebSocket)
    line.last = Math.max(line.last || 0, now + ms + rnd() * jitter);
    if (loss && rnd() < loss) return;
    line.push({ at: line.last, fn });
  };
  const make = (id, opt) => new Game({ players, seed, ...opt, onEvent: e => {
    const c = (count[id] ??= {});
    c[e.type] = (c[e.type] || 0) + 1;
    if (id !== 'h' || e.type !== 'step') return;
    truth[host.tick] = { ships: host.ships.map(s => (s.dead || s.out ? null : [s.x, s.y])), rocks: new Map(host.rocks.map(r => [r.id, [r.x, r.y]])) };
    if (host.tick % BATCH_STEPS && host.status !== 'over') return;
    const msg = JSON.stringify(host.takeOutbox());
    bytes = Math.max(bytes, msg.length);
    for (const c of clients) send(c.down, lat[c.id], () => c.g.applyState(JSON.parse(msg)));
  } });
  let bytes = 0;
  const host = make('h', {});
  const clients = ['a', 'b'].map(id => ({ id, g: make(id, { remote: true, me: id }), up: [], down: [] }));
  const own = [], rocks = [], jumps = [];
  let missing = 0, seenRocks = 0;
  const START = 1000;
  const END = START + seconds * 1000;
  while (host.status === 'playing' && now < 200000) {
    now += 8;
    for (const [i, c] of clients.entries()) {
      for (const l of [c.up, c.down]) while (l.length && l[0].at <= now) l.shift().fn();
      if (c.g.status !== 'playing' || now < START + lat[c.id] - 150) continue;
      const before = c.g.tick, me = c.g.me;
      c.g.update(8);
      if (c.g.tick !== before && now < END) {
        const snap = { t: c.g.tick, me: me.dead || me.out ? null : [me.x, me.y], rocks: c.g.rocks.map(r => [r.id, r.x, r.y]) };
        (c.snaps ??= []).push(snap);
        const head = snap.me && [me.x + me.ox, me.y + me.oy];
        if (head && c.head) jumps.push(Math.hypot(dwrap(head[0] - c.head[0], c.g.w), dwrap(head[1] - c.head[1], c.g.h)) / (c.g.tick - before));
        c.head = head;
      }
      if (rnd() < 0.03) c.g.steerMe(Math.floor(rnd() * 6));
      const m = c.g.takeInput();
      if (m) { const s = JSON.stringify(m); send(c.up, lat[c.id], () => host.receive(c.id, JSON.parse(s))); }
      c.i = i + 1;
    }
    if (now >= START) {
      if (rnd() < 0.03) host.setInput('h', Math.floor(rnd() * 6));
      if (now >= END) for (const id of ['h', 'b', 'a']) host.kill(id); // Runde beenden
      host.update(8);
    }
  }
  for (let i = 0; i < 200; i++) { now += 8; for (const c of clients) while (c.down.length && c.down[0].at <= now) c.down.shift().fn(); }
  for (const c of clients) for (const sn of c.snaps || []) {
    const tr = truth[sn.t];
    if (!tr || sn.t < 25) continue; // die ersten 0,5 s misst sich der Vorlauf ein
    const q = tr.ships[c.i];
    if (sn.me && q) own.push(Math.hypot(dwrap(sn.me[0] - q[0], host.w), dwrap(sn.me[1] - q[1], host.h)));
    for (const [id, x, y] of sn.rocks) {
      seenRocks++;
      const r = tr.rocks.get(id);
      if (r) rocks.push(Math.hypot(dwrap(x - r[0], host.w), dwrap(y - r[1], host.h))); else missing++;
    }
  }
  for (const c of clients) {
    if (!loss && players.some(p => !c.g.places || c.g.places[p.id] !== host.places[p.id])) throw new Error(`Seed ${seed}: Plätze verschieden`);
    if (!loss && c.g.ships.some((s, i) => s.score !== host.ships[i].score)) throw new Error(`Seed ${seed}: Punkte verschieden`);
  }
  return { own, rocks, jumps, missing, seenRocks, bytes, count, ticks: host.tick, lead: clients.map(c => Math.round(c.g.clock.lead)) };
}

for (const [name, opt, limit] of [
  ['20/40 ms, ±10', { lat: { a: 20, b: 40 }, jitter: 10 }, 0.5],
  ['50/90 ms, ±30', { lat: { a: 50, b: 90 }, jitter: 30 }, 0.5],
  ['120/200 ms, ±80', { lat: { a: 120, b: 200 }, jitter: 80 }, 6],
  ['60/80 ms, ±30, 3 % Verlust', { lat: { a: 60, b: 80 }, jitter: 30, loss: 0.03 }, 6],
]) {
  const own = [], rocks = [], jumps = []; let ticks = 0, missing = 0, seen = 0, bytes = 0, lead;
  const ev = { h: {}, a: {}, b: {} };
  for (let seed = 1; seed <= 8; seed++) {
    const r = round({ seed, ...opt });
    for (const [l, m] of [[own, r.own], [rocks, r.rocks], [jumps, r.jumps]]) for (const v of m) l.push(v);
    ticks += r.ticks; missing += r.missing; seen += r.seenRocks; bytes = Math.max(bytes, r.bytes); lead = r.lead;
    for (const id in ev) for (const k in r.count[id]) ev[id][k] = (ev[id][k] || 0) + r.count[id][k];
  }
  const p95 = quant(own, 0.95);
  console.log(`${name}: ${Math.round(ticks / 50)} s · eigenes Schiff daneben: Median ${quant(own, 0.5).toFixed(2)}, 95 % ${p95.toFixed(2)}, max ${quant(own, 1).toFixed(0)}`
    + ` · Brocken 95 % ${quant(rocks, 0.95).toFixed(2)}, falsch ${(missing / seen * 100).toFixed(1)} % · Bewegung je Schritt 99,9 % ${quant(jumps, 0.999).toFixed(1)}`
    + ` · Vorlauf ${lead.join('/')} ms · Paket ≤ ${bytes} B`);
  const pick = id => ['boom', 'crash', 'out', 'life', 'wave'].map(k => ev[id][k] || 0).join('/');
  console.log(`   boom/crash/out/life/wave: Gastgeber ${pick('h')} · a ${pick('a')} · b ${pick('b')}`);
  if (!own.length || p95 > limit) throw new Error('Vorhersage zu ungenau');
}
console.log('Alles ok');
