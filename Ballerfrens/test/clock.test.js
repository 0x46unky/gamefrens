// Plattform-Uhr im Mehrspieler: Gastgeber + 2 Mitspieler auf „Uhrwerk“, 40–140 ms Verzögerung, versetzter Start,
// ein Hänger von 1,5 s. Anna und der Gastgeber stehen auf beweglichen Plattformen. node test/clock.test.js
const MAPS = require('../js/maps.js');
global.MAPS = MAPS;
const Engine = require('../js/engine.js');
Engine._setMaps(MAPS);
global.Engine = Engine;
const Net = require('../js/net.js');
const R = Engine.RULES;
const q = (l, f) => l.slice().sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * f))];

function run(sync) {
  const ids = ['host', 'anna', 'ben'], startAt = { host: 0, anna: 90, ben: 160 };
  let now = 5000, r = 7;
  const rnd = () => { r = (r * 1103515245 + 12345) & 0x7fffffff; return r / 0x7fffffff; };
  const queue = [], skew = { host: 0, anna: 7000, ben: -3000 };       // Uhren der Geräte sind verschieden
  const peers = ids.map(me => {
    const isHost = me === 'host';
    const g = Engine.create({ mapId: 'clockwork', players: ids.map(id => ({ id, name: id, remote: id !== me })), seed: 5, duration: 300, authority: isHost });
    const p = { me, g };
    p.net = Net.create(g, { meId: me, hostId: 'host', isHost, later: () => {}, clock: () => now + skew[me],
      send: (event, d) => { const msg = { id: me, ...d }; if (!sync) delete msg.k;
        for (const o of ids) if (o !== me) queue.push({ to: o, event, msg: JSON.stringify(msg), at: now + 40 + rnd() * 100 }); } });
    return p;
  });
  const by = Object.fromEntries(peers.map(p => [p.me, p]));
  const plats = by.host.g.map.movers.filter(b => !b.pitch && !b.roll);
  const seat = { host: plats[0].i, anna: plats[1].i };
  const T0 = now, diff = [], ride = [], jumps = [], early = [], go = {};
  const last = {};
  for (let f = 0; f < 60 * 30; f++) {
    now += 1000 / 60;
    const t = now - T0;
    queue.sort((a, b) => a.at - b.at);
    while (queue.length && queue[0].at <= now) { const m = queue.shift(); if (now >= T0 + startAt[m.to]) by[m.to].net.receive(m.event, JSON.parse(m.msg), now + skew[m.to]); }
    for (const p of peers) {
      if (t < startAt[p.me]) continue;
      if (p.me === 'ben' && t > 12000 && t < 13500) continue;          // Hänger
      const me = p.g.balls.find(b => b.id === p.me);
      if (seat[p.me] != null && !p.seated) {                            // auf die Plattform setzen
        const b = p.g.map.boxes[seat[p.me]]; p.seated = true;
        me.p = [b.c[0], b.max[1] + R.radius, b.c[2]]; me.v = [0, 0, 0];
      }
      p.net.smooth(1 / 60, now + skew[p.me]);
      Engine.update(p.g, { [p.me]: {} }, 1 / 60);
      for (const e of p.g.events) if (e.t === 'go') go[p.me] = Math.round(t);
      p.net.afterStep(p.g.events); p.net.update(1 / 60); p.g.events.length = 0;
      // Bewegt sich eine Plattform je Bild ruckartig?
      p.g.map.movers.forEach((b, i) => { const k = p.me + i; if (last[k]) jumps.push(Math.hypot(...b.c.map((v, j) => v - last[k][j])) * 60 / Math.max(0.1, Math.hypot(...b.move.axis) * 1.35 * 2 * Math.PI / b.move.period)); last[k] = b.c.slice(); });
    }
    if (t < 400) continue;
    for (const id of ['anna', 'ben']) {
      if (id === 'ben' && t > 12000 && t < 17000) continue;            // Hänger und Aufholen
      const d = Math.max(...by[id].g.map.movers.map((b, i) => Math.hypot(...b.c.map((v, k) => v - by.host.g.map.movers[i].c[k]))));
      (t < 3500 ? early : diff).push(d);
    }
    // Fahrgast: Abstand zwischen dem fremden Ball und seiner Plattform in der eigenen Ansicht
    if (t > 4000) for (const [seer, rider] of [['host', 'anna'], ['anna', 'host']]) {
      const g = by[seer].g, b = g.balls.find(x => x.id === rider), box = g.map.boxes[seat[rider]];
      const own = by[rider].g, ob = own.balls.find(x => x.id === rider), obox = own.map.boxes[seat[rider]];
      ride.push(Math.hypot(...b.p.map((v, k) => (v - box.c[k]) - (ob.p[k] - obox.c[k]))));
    }
  }
  return { diff, ride, jumps, early, go, clocks: peers.map(p => p.g.clock.toFixed(2)).join('/') };
}

const show = (name, x) => console.log(`${name}: Plattformen daneben Median ${(q(x.diff, 0.5) * 100).toFixed(1)} cm, 95 % ${(q(x.diff, 0.95) * 100).toFixed(1)}, max ${(q(x.diff, 1) * 100).toFixed(1)}`
  + ` · Fahrgast gegen seine Plattform 95 % ${(q(x.ride, 0.95) * 100).toFixed(1)} cm · Tempo höchstens ${q(x.jumps, 1).toFixed(2)}× · Start (ms) ${JSON.stringify(x.go)} · Uhren ${x.clocks}`);
const off = run(false), on = run(true);
show('ohne Abgleich', off);
show('mit Abgleich ', on);
const fail = m => { console.error('FEHLER:', m); process.exitCode = 1; };
if (q(on.diff, 0.95) > 0.1) fail('Plattformen stehen nicht gleich');
if (q(on.ride, 0.95) > 0.15) fail('Fahrgäste sitzen nicht richtig auf ihrer Plattform');
if (Math.max(...Object.values(on.go)) - Math.min(...Object.values(on.go)) > 60) fail('Start nicht gleichzeitig');
if (q(on.jumps, 1) > 1.6) fail('Plattformen springen');
