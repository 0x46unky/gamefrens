// Mehrspieler-Test ohne Netz: Gastgeber + 2 Mitspieler + 2 Computer-Bälle, 40–140 ms Verzögerung.
// node test/net.test.js
const MAPS = require('../js/maps.js');
global.MAPS = MAPS;
const Engine = require('../js/engine.js');
Engine._setMaps(MAPS);
global.Engine = Engine;
const Net = require('../js/net.js');
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); process.exitCode = 1; } };

const ids = ['host', 'anna', 'ben'];
const players = [...ids.map(id => ({ id, name: id })), { id: 'b0', name: 'Murmel', bot: 'normal' }, { id: 'b1', name: 'Flummi', bot: 'normal' }];
let now = 0;
const queue = [];
let sent = 0;
const timers = [];
let seedR = 99;
const rnd = () => { seedR = (seedR * 1103515245 + 12345) & 0x7fffffff; return seedR / 0x7fffffff; };

const peers = ids.map(me => {
  const isHost = me === 'host';
  const g = Engine.create({
    players: players.map(p => ({ ...p, remote: p.id !== me && !(p.bot && isHost) })),
    seed: 5, duration: 90, authority: isHost,
  });
  const peer = { me, g, isHost, finals: 0 };
  peer.net = Net.create(g, {
    meId: me, hostId: 'host', isHost,
    later: (fn, ms) => timers.push({ fn, at: now + ms }),
    clock: () => now,
    send: (event, payload) => {
      sent++;
      const msg = JSON.stringify({ id: me, ...payload });
      for (const other of ids) if (other !== me) queue.push({ to: other, event, msg, at: now + 40 + rnd() * 100 });
    },
  });
  return peer;
});
const byMe = Object.fromEntries(peers.map(p => [p.me, p]));

// Menschliche Eingabe: Richtung Gegner rollen, schießen, ab und zu hüpfen
function humanInput(g, me) {
  const b = g.balls.find(x => x.id === me);
  const other = g.balls.filter(x => x !== b && !x.out).sort((x, y) => Math.hypot(x.p[0] - b.p[0], x.p[2] - b.p[2]) - Math.hypot(y.p[0] - b.p[0], y.p[2] - b.p[2]))[0];
  if (!other) return {};
  let dx = other.p[0] - b.p[0], dz = other.p[2] - b.p[2];
  const d = Math.hypot(dx, dz) || 1;
  // in der Mitte bleiben
  const cx = -b.p[0], cz = -b.p[2];
  dx = dx / d * 0.5 + cx * 0.08; dz = dz / d * 0.5 + cz * 0.08;
  return { mx: dx, mz: dz, fire: true, jump: rnd() < 0.003 };
}

const STEP = 1 / 60;
let hitsApplied = 0, falls = 0, errSum = 0, errN = 0;
const errs = [];
for (let frame = 0; frame < 60 * 97; frame++) {
  now += STEP * 1000;
  // Nachrichten zustellen
  queue.sort((a, b) => a.at - b.at);
  while (queue.length && queue[0].at <= now) {
    const m = queue.shift();
    const p = byMe[m.to];
    const r = p.net.receive(m.event, JSON.parse(m.msg), now);
    if (r === 'final') p.finals++;
  }
  for (const t of timers.filter(t => t.at <= now)) { timers.splice(timers.indexOf(t), 1); t.fn(); }
  for (const p of peers) {
    const inputs = { [p.me]: humanInput(p.g, p.me) };
    Engine.update(p.g, inputs, STEP);
    p.net.smooth(STEP, now);
    for (const e of p.g.events) {
      if (e.t === 'hit' && e.net && p.g.balls.find(b => b.id === e.id).ctrl !== 'remote') hitsApplied++;
      if (e.t === 'fall' && !e.net && p.g.balls.find(b => b.id === e.id).ctrl !== 'remote') falls++;
    }
    p.net.afterStep(p.g.events);
    p.net.update(STEP);
    p.g.events.length = 0;
  }
  // Abweichung: wie gut sieht der Gastgeber die Mitspieler?
  if (frame % 6 === 0) {
    for (const id of ['anna', 'ben']) {
      const own = byMe[id].g.balls.find(b => b.id === id), seen = byMe.host.g.balls.find(b => b.id === id);
      if (!own.out && !seen.out) { const e = Math.hypot(own.p[0] - seen.p[0], own.p[1] - seen.p[1], own.p[2] - seen.p[2]); errSum += e; errN++; errs.push(e); }
    }
  }
}
// Restliche Nachrichten
queue.sort((a, b) => a.at - b.at);
for (const m of queue) { const p = byMe[m.to]; if (p.net.receive(m.event, JSON.parse(m.msg), now) === 'final') p.finals++; }

const board = p => p.g.balls.map(b => `${b.id}:${b.score}/${b.kos}/${b.falls}`).join(' ');
for (const p of peers) console.log(p.me.padEnd(5), board(p), p.isHost ? '' : `(Endstand ${p.finals}×)`);
console.log(`Nachrichten: ${(sent / 97).toFixed(0)}/s gesamt · Treffer beim Besitzer angewandt: ${hitsApplied} · Abstürze: ${falls} · Gastgeber sieht Mitspieler im Mittel ${(errSum / errN).toFixed(2)} m daneben`);
errs.sort((a, b) => a - b);
console.log(`Abweichung: Median ${errs[errs.length >> 1].toFixed(2)} m · 90 % unter ${errs[Math.floor(errs.length * 0.9)].toFixed(2)} m · größte ${errs[errs.length - 1].toFixed(2)} m`);
assert(board(byMe.anna) === board(byMe.host) && board(byMe.ben) === board(byMe.host), 'Punktestand unterschiedlich');
const totalFalls = byMe.host.g.balls.reduce((s, b) => s + b.falls, 0);
assert(totalFalls === falls, `Abstürze: Gastgeber zählt ${totalFalls}, gerechnet ${falls}`);
assert(hitsApplied > 0, 'keine Treffer bei Mitspielern angekommen');
assert(errSum / errN < 1.0, 'Mitspieler zu ungenau');
