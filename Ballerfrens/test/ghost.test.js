// Geist: Aufzeichnung einer Fahrt und Abspielen. node test/ghost.test.js
const MAPS = require('../js/maps.js');
global.MAPS = MAPS;
const Engine = require('../js/engine.js');
Engine._setMaps(MAPS);
const Ghost = require('../js/ghost.js');
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); process.exitCode = 1; } };

for (const mapId of ['skypath', 'waves']) {
  const g = Engine.create({ mapId, players: [{ id: 'b', name: 'B', bot: 'hard' }], seed: 5, duration: 300 });
  const b = g.balls[0];
  const rec = Ghost.recorder(mapId);
  const truth = [];
  let lastGate = 0, falls = 0;
  while (b.finish == null && g.time < 200) {
    Engine.tick(g, {});
    if (g.phase !== 'play') continue;
    for (const e of g.events) if (e.t === 'fall') falls++;
    g.events.length = 0;
    if (b.gate > lastGate) { lastGate = b.gate; if (b.finish == null) rec.gates.push(g.time); }
    Ghost.record(rec, b, g.time);
    if (g.step % 7 === 0) truth.push([g.time, b.p.slice(), b.out > 0]);
  }
  const data = Ghost.finish(rec, b.finish);
  const json = JSON.stringify(data);
  // Abweichung des Geists von der echten Fahrt (ohne Zeitpunkte rund um Abstürze)
  let err = 0, n = 0, worst = 0;
  for (const [t, p, out] of truth) {
    if (out) continue;
    const s = Ghost.sample(data, t);
    if (s.out) continue;
    const e = Math.hypot(s.p[0] - p[0], s.p[1] - p[1], s.p[2] - p[2]);
    if (e > 3) continue;            // Neustart-Sprung
    err += e; n++; worst = Math.max(worst, e);
  }
  console.log(`${mapId}: Zielzeit ${data.time.toFixed(1)} s, ${data.p.length / 5} Proben, Tore ${data.gates.map(x => x.toFixed(1)).join('/')}, ` +
    `${(json.length / 1024).toFixed(1)} KB, Abstürze ${falls}, Geist im Mittel ${(err / n * 100).toFixed(1)} cm daneben (max ${(worst * 100).toFixed(0)} cm)`);
  assert(err / n < 0.15, 'Geist zu ungenau');
  assert(data.gates.length === g.gates.length - 1, 'Torzeiten fehlen');
  const s = Ghost.sample(data, data.time + 5);
  assert(s.done, 'Geist nach dem Ziel nicht fertig');
}
