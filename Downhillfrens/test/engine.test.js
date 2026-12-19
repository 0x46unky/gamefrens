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

for (const def of TRACKS.DEFS) {
  // vor Stamm, Felsblock und Stufe mindestens 8 m ruhiger Anlauf (sonst landet man aus einem Sprung direkt davor)
  def.segs.forEach((s, i) => {
    if (!['tree', 'boulder', 'up'].includes(s[0])) return;
    const p = def.segs[i - 1];
    assert(p && p[0] === 'run' && p[1] >= 8, `${def.id}: kein Anlauf vor ${s[0]} (Baustein ${i})`);
  });
  // wer nur tritt (nicht hüpft, nicht lehnt), muss irgendwo stürzen – die Hindernisse verlangen etwas
  const g = Engine.create({ trackId: def.id });
  let crashes = 0;
  for (let i = 0; i < 120 * 60 && g.phase !== 'done'; i++) {
    Engine.update(g, { pedal: true, lean: 0 }, Engine.P.dt);
    crashes += g.events.filter(e => e.type === 'crash').length;
    g.events.length = 0;
  }
  assert(crashes > 0, `${def.id}: nur treten reicht ohne Sturz – zu leicht`);
}
// zu kurzer Sprung: wer vor einem Abgrund abbremst, prallt gegen die Wand oder fällt hinein
{
  let kind = null;
  for (const id of ['forest', 'canyon']) for (const end of [8, 6, 10]) {
    if (kind === 'edge' || kind === 'fall') break;
    const g = Engine.create({ trackId: id });
    const lip = g.track.lips[0];
    kind = null;
    for (let i = 0; i < 120 * 60 && !kind; i++) {
      // kurz vor der Kante abbremsen, dann nur noch rollen: zu langsam für den Sprung
      const x = g.bike.x, inp = x < lip.x - 14 ? Engine.autopilot(g) : x < lip.x - end ? { brake: true } : {};
      Engine.update(g, inp, Engine.P.dt);
      for (const e of g.events) if (e.type === 'crash') kind = e.kind;
      g.events.length = 0;
    }
    console.log('zu kurzer Sprung', id, 'bremsen bis', end, 'm vor der Kante →', kind);
  }
  assert(kind === 'edge' || kind === 'fall', 'zu kurzer Sprung führt nicht zum Sturz');
}
