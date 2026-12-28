// Node-Test: Gastgeber und zwei Mitspieler mit Laufzeit und Schwankung. Geprüft wird, ob die Vorausberechnung des
// eigenen Kopfs mit dem Gastgeber übereinstimmt und ob alle dieselben Ausfälle und Plätze sehen.
const fs = require('fs'), path = require('path');
const src = ['predict.js', 'engine.js'].map(f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8')).join('\n');
const { Game, STEP_MS, BATCH_STEPS, RULES, mulberry32 } =
  new Function(src + '\nreturn { Game, STEP_MS, BATCH_STEPS, RULES, mulberry32 };')();

const quant = (list, q) => (list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] : 0);

/** Lenkt von Hindernissen weg, sonst zufällig; tick = Zeit der Position. */
function bot(g, s, tick, rnd, mem) {
  const free = da => {
    for (let d = 6; d < 60; d += 3) {
      const a = s.a + da * Math.min(1, d / 25);
      const x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d;
      if (x < 3 || y < 3 || x >= g.w - 3 || y >= g.h - 3) return d;
      const k = (y | 0) * g.w + (x | 0);
      if (g.stamp[k] && !(g.owner[k] === s.color && g.stamp[k] > tick - 12)) return d;
    }
    return 60;
  };
  const f = [free(-1.2), free(0), free(1.2)];
  if (f[1] < 45) return f[0] > f[2] ? -1 : 1;
  if (rnd() < 0.05) mem.v = Math.floor(rnd() * 3) - 1;
  return mem.v || 0;
}

function round({ seed, lat, jitter, loss = 0 }) {
  const rnd = mulberry32(seed * 7 + 1);
  const players = ['h', 'a', 'b'].map(id => ({ id, name: id }));
  const dies = {};
  const make = (id, opt) => new Game({ players, seed, ...opt, onEvent: e => {
    if (e.type === 'die') (dies[id] ??= []).push(e.id);
    if (id === 'h' && e.type === 'step' && (host.tick % BATCH_STEPS === 0 || host.status === 'over')) {
      const msg = JSON.stringify(host.takeOutbox());
      for (const c of clients) send(c.down, lat[c.id], () => c.g.applyState(JSON.parse(msg)));
    }
  } });
  const send = (line, ms, fn) => { // Reihenfolge bleibt erhalten (WebSocket)
    line.last = Math.max(line.last || 0, now + ms + rnd() * jitter);
    if (loss && rnd() < loss) return;
    line.push({ at: line.last, fn });
  };
  let now = 0;
  const host = make('h', {});
  const clients = ['a', 'b'].map(id => ({ id, g: make(id, { remote: true, me: id }), up: [], down: [], mem: {}, seen: new Map() }));
  const truth = { a: [], b: [] }, hm = {};
  const own = [], jumps = [];
  const START = 1000;
  while (host.status === 'playing' && now < 200000) {
    now += 8;
    for (const c of clients) {
      for (const l of [c.up, c.down]) while (l.length && l[0].at <= now) l.shift().fn();
      if (c.g.status !== 'playing' || now < START + lat[c.id] - 150) continue;
      const before = c.g.ptick;
      c.g.update(8);
      const p = c.g.me.pred;
      if (p && c.g.ptick !== before) c.seen.set(c.g.ptick, [p.x, p.y, p.stuck]);
      if (p) {
        const head = [p.x + p.ox, p.y + p.oy];
        if (c.head) jumps.push(Math.hypot(head[0] - c.head[0], head[1] - c.head[1]));
        c.head = head;
        if (now % 48 === 0) {
          const v = bot(c.g, { ...p, color: c.g.me.color }, c.g.ptick, rnd, c.mem);
          if (v !== c.v) { c.v = v; c.g.steerMe(v); }
        }
      }
      const m = c.g.takeInput();
      if (m) { const s = JSON.stringify(m); send(c.up, lat[c.id], () => host.receive(c.id, JSON.parse(s))); }
    }
    if (now >= START) {
      if (now % 48 === 0) host.setSteer('h', bot(host, host.snakes[0], host.tick, rnd, hm));
      const t0 = host.tick;
      host.update(8);
      if (host.tick !== t0) for (const id of ['a', 'b']) { const s = host.snake(id); if (s.alive) truth[id][host.tick] = [s.x, s.y]; }
    }
  }
  for (let i = 0; i < 200; i++) { now += 8; for (const c of clients) while (c.down.length && c.down[0].at <= now) c.down.shift().fn(); }
  for (const c of clients) truth[c.id].forEach((q, k) => {
    const s = c.seen.get(k);
    if (s && !s[2] && k > 25) own.push(Math.hypot(s[0] - q[0], s[1] - q[1])); // die ersten 0,5 s misst sich der Vorlauf ein
  });
  if (!loss) for (const c of clients) {
    if (players.some(p => !c.g.places || c.g.places[p.id] !== host.places[p.id])) throw new Error(`Seed ${seed}: Plätze verschieden`);
    if (dies[c.id].slice().sort().join() !== dies.h.slice().sort().join()) throw new Error(`Seed ${seed}: Ausfälle verschieden`);
    c.g.snakes.forEach((s, i) => { if (s.px.length !== host.snakes[i].px.length) throw new Error('Spur verschieden lang'); });
  }
  return { own, jumps, ticks: host.tick, lead: clients.map(c => Math.round(c.g.clock.lead)) };
}

for (const [name, opt, limit] of [
  ['20/40 ms, ±10', { lat: { a: 20, b: 40 }, jitter: 10 }, 0.3],
  ['50/90 ms, ±30', { lat: { a: 50, b: 90 }, jitter: 30 }, 0.3],
  ['120/200 ms, ±80', { lat: { a: 120, b: 200 }, jitter: 80 }, 3],
  ['60/80 ms, ±30, 3 % Verlust', { lat: { a: 60, b: 80 }, jitter: 30, loss: 0.03 }, 3],
]) {
  const own = [], jumps = []; let ticks = 0, lead;
  for (let seed = 1; seed <= 12; seed++) { const r = round({ seed, ...opt }); own.push(...r.own); jumps.push(...r.jumps); ticks += r.ticks; lead = r.lead; }
  const p95 = quant(own, 0.95);
  console.log(`${name}: ${Math.round(ticks / 50)} s · eigener Kopf daneben: Median ${quant(own, 0.5).toFixed(2)}, 95 % ${p95.toFixed(2)}, max ${quant(own, 1).toFixed(1)} · größter Bildsprung ${quant(jumps, 0.999).toFixed(1)} · Vorlauf ${lead.join('/')} ms`);
  if (!own.length || p95 > limit) throw new Error('Vorhersage zu ungenau');
}
console.log('Alles ok');
