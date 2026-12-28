// Node-Test: Gastgeber und zwei Mitspieler mit Laufzeit und Schwankung. Geprüft wird, ob die vorausberechnete eigene
// Schlange Schritt für Schritt mit dem Gastgeber übereinstimmt und ob alle dieselben Ausfälle und Plätze sehen.
const fs = require('fs'), path = require('path');
const src = ['predict.js', 'engine.js'].map(f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8')).join('\n');
const { Game, DIRS, OPPOSITE, wrap, mulberry32 } =
  new Function(src + '\nreturn { Game, DIRS, OPPOSITE, wrap, mulberry32 };')();

/** Nächste Richtung: freie Zelle, möglichst Richtung Maus, manchmal zufällig. */
function bot(g, v, me, rnd) {
  const occ = new Set();
  for (const s of g.snakes) if (s.alive) for (const c of (s.id === me ? v.body : s.body)) occ.add(c.join());
  const [hx, hy] = v.body[0], m = g.mice[0];
  let best = v.dir, score = -1e9;
  for (const d of Object.keys(DIRS)) {
    if (d === OPPOSITE[v.dir]) continue;
    let x = hx, y = hy, free = 0;
    while (free < 4) { x = wrap(x + DIRS[d][0], g.w); y = wrap(y + DIRS[d][1], g.h); if (occ.has(x + ',' + y)) break; free++; }
    let sc = free * 10 + rnd() * 6 + (d === v.dir ? 2 : 0);
    if (m && ((DIRS[d][0] && Math.sign(m.x - hx) === DIRS[d][0]) || (DIRS[d][1] && Math.sign(m.y - hy) === DIRS[d][1]))) sc += 5;
    if (sc > score) { score = sc; best = d; }
  }
  return best;
}

function round({ seed, lat, jitter, loss = 0 }) {
  const rnd = mulberry32(seed * 7 + 1);
  const players = ['h', 'a', 'b'].map(id => ({ id, name: id }));
  const log = {};
  const truth = { a: [], b: [] };
  let now = 0;
  const send = (line, ms, fn) => { // Reihenfolge bleibt erhalten (WebSocket)
    line.last = Math.max(line.last || 0, now + ms + rnd() * jitter);
    if (loss && rnd() < loss) return;
    line.push({ at: line.last, fn });
  };
  const make = (id, opt) => new Game({ players, seed, ...opt, onEvent: e => {
    (log[id] ??= []).push(e);
    if (id !== 'h' || e.type !== 'step') return;
    for (const k of ['a', 'b']) { const s = host.snake(k); if (s.alive) truth[k][host.tick] = s.body.join(' '); }
    const msg = JSON.stringify(host.encode());
    for (const c of clients) send(c.down, lat[c.id], () => {
      const st = JSON.parse(msg);
      if (st.t > c.g.tick || st.p) c.g.applyState(st);
    });
  } });
  const host = make('h', {});
  const clients = ['a', 'b'].map(id => ({ id, g: make(id, { me: id }), up: [], down: [], seen: new Map() }));
  let good = 0, all = 0;
  const START = 1000;
  while (host.status === 'playing' && now < 120000) {
    now += 8;
    for (const c of clients) {
      for (const l of [c.up, c.down]) while (l.length && l[0].at <= now) l.shift().fn();
      if (c.g.status !== 'playing' || now < START + lat[c.id] - 150) continue;
      const before = c.g.ptick;
      c.g.update(8);
      const v = c.g.me.view;
      if (v && c.g.ptick !== before) {
        if (!v.stuck) c.seen.set(c.g.ptick, v.body.join(' '));
        c.turnAt = now + rnd() * 120; // Mensch drückt irgendwann im Schritt
      }
      if (v && c.turnAt && now >= c.turnAt) { c.turnAt = 0; c.g.turnMe(bot(c.g, v, c.id, rnd)); }
      const m = c.g.takeInput();
      if (m) { const s = JSON.stringify(m); send(c.up, lat[c.id], () => host.receive(c.id, JSON.parse(s))); }
    }
    if (now >= START) {
      const s = host.snakes[0];
      if (s.alive && !s.queue.length) host.turn('h', bot(host, s, 'h', rnd));
      host.update(8);
    }
  }
  for (let i = 0; i < 200; i++) { now += 8; for (const c of clients) while (c.down.length && c.down[0].at <= now) c.down.shift().fn(); }
  for (const c of clients) truth[c.id].forEach((b, k) => { if (k > 4 && c.seen.has(k)) { all++; if (c.seen.get(k) === b) good++; } });
  if (!loss && host.status === 'over') for (const c of clients) {
    if (players.some(p => !c.g.places || c.g.places[p.id] !== host.places[p.id])) throw new Error(`Seed ${seed}: Plätze verschieden`);
    const dies = id => log[id].filter(e => e.type === 'die').map(e => e.id).sort().join();
    if (dies(c.id) !== dies('h')) throw new Error(`Seed ${seed}: Ausfälle verschieden`);
  }
  const eats = id => log[id].filter(e => e.type === 'eat' && e.id === 'a').length;
  return { good, all, ticks: host.tick, eatH: eats('h'), eatA: eats('a'), lead: clients.map(c => Math.round(c.g.clock.lead)) };
}

for (const [name, opt, limit] of [
  ['20/40 ms, ±10', { lat: { a: 20, b: 40 }, jitter: 10 }, 0.99],
  ['50/90 ms, ±30', { lat: { a: 50, b: 90 }, jitter: 30 }, 0.98],
  ['120/200 ms, ±80', { lat: { a: 120, b: 200 }, jitter: 80 }, 0.9],
  ['60/80 ms, ±30, 3 % Verlust', { lat: { a: 60, b: 80 }, jitter: 30, loss: 0.03 }, 0.9],
]) {
  const sum = { good: 0, all: 0, ticks: 0, eatH: 0, eatA: 0 }; let lead;
  for (let seed = 1; seed <= 25; seed++) { const r = round({ seed, ...opt }); for (const k in sum) sum[k] += r[k]; lead = r.lead; }
  const share = sum.good / sum.all;
  console.log(`${name}: ${sum.ticks} Schritte · Vorhersage richtig ${(share * 100).toFixed(1)} % · Mäuse von a: ${sum.eatH}, gemeldet ${sum.eatA} · Vorlauf ${lead.join('/')} ms`);
  if (!(share >= limit)) throw new Error('Vorhersage zu ungenau');
}
console.log('Alles ok');
