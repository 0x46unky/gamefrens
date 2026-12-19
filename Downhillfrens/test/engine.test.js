// Node-Test der Spiellogik: node test/engine.test.js
// Der Autopilot muss jede Strecke ins Ziel fahren; gemeldet werden Zeit, Stürze und wo sie passieren.
global.TRACKS = require('../js/tracks.js');
const Engine = require('../js/engine.js');
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); process.exitCode = 1; } };

// Rad steht auf ebenem Start still
{
  const g = Engine.create({ trackId: 'forest' });
  for (let i = 0; i < 420; i++) Engine.update(g, {}, Engine.P.dt);
  const b = g.bike;
  assert(g.phase === 'play', 'Countdown endet nicht');
  assert(b.cR && b.cF, 'Rad steht nicht auf beiden Rädern');
  assert(Math.abs(b.a) < 0.1 && g.crashes === 0, 'Rad liegt schief oder ist gestürzt');
}

let maxSpeed = 0;
for (const def of TRACKS.DEFS) {
  const g = Engine.create({ trackId: def.id });
  const crashes = [];
  let steps = 0;
  while (g.phase !== 'done' && steps < 120 * 400) {
    Engine.update(g, Engine.autopilot(g), Engine.P.dt);
    for (const e of g.events) if (e.type === 'crash') crashes.push(`${e.kind}@${e.x.toFixed(0)}`);
    g.events.length = 0;
    maxSpeed = Math.max(maxSpeed, Math.hypot(g.bike.vx, g.bike.vy));
    steps++;
  }
  const tr = g.track;
  console.log(`${def.id.padEnd(8)} Länge ${tr.finishX.toFixed(0)} m, Höhe ${(tr.maxY - tr.minY).toFixed(0)} m, ` +
    `${g.finish != null ? 'Ziel ' + g.finish.toFixed(1) + ' s' : 'NICHT im Ziel (x=' + g.bike.x.toFixed(0) + ')'}, Stürze ${crashes.length} ${crashes.join(' ')}`);
  assert(g.finish != null, `${def.id}: Autopilot kommt nicht ins Ziel`);
  assert(crashes.length <= 1, `${def.id}: zu viele Stürze des Autopiloten`);
}
console.log('Höchsttempo', (maxSpeed * 3.6).toFixed(0), 'km/h');
