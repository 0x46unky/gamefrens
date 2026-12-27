// Node-Test der Spiellogik: node test/engine.test.js
global.SONGS = require('../js/songs.js');
const Engine = require('../js/engine.js');
let fails = 0;
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); fails++; process.exitCode = 1; } };
const key = n => n.step + ':' + n.lane;

for (const song of SONGS.LIST) {
  const charts = {};
  for (const d of Engine.DIFFS) charts[d] = Engine.buildChart(song, d);
  const len = SONGS.length(song);
  console.log(`${song.id.padEnd(10)} ${song.bpm} BPM, ${SONGS.bars(song).length} Takte, ${len.toFixed(0)} s – Noten ` +
    Engine.DIFFS.map(d => `${d} ${charts[d].length}`).join(', '));
  // Stufen bauen aufeinander auf
  const med = new Set(charts.medium.map(key)), hard = new Set(charts.hard.map(key));
  assert(charts.easy.every(n => med.has(key(n))), `${song.id}: leicht ⊄ mittel`);
  assert(charts.medium.every(n => hard.has(key(n))), `${song.id}: mittel ⊄ schwer`);
  assert(charts.easy.length < charts.medium.length && charts.medium.length < charts.hard.length, `${song.id}: Stufen nicht steigend`);
  // sortiert, alle Spuren vorhanden, nicht mehr als 2 gleichzeitig auf leicht
  for (const d of Engine.DIFFS) {
    const c = charts[d];
    assert(c.every((n, i) => !i || c[i - 1].t <= n.t), `${song.id}/${d}: nicht sortiert`);
    assert(c.every(n => n.lane < Engine.laneCount(song)), `${song.id}/${d}: Spur zu viel`);
    const at = new Map();
    for (const n of c) at.set(n.step, [...(at.get(n.step) || []), n.lane]);
    assert([...at.values()].every(v => new Set(v).size === v.length && v.filter(l => l !== 2).length <= 2), `${song.id}/${d}: mehr als zwei Hände nötig`);
    if (Engine.laneCount(song) === 5) assert(c.every(n => (n.lane === 3) === 'tm'.includes(n.kind) && (n.lane === 4) === (n.kind === 'f')), `${song.id}/${d}: Tom auf falscher Spur`);
    assert(Array.from({ length: Engine.laneCount(song) }, (_, l) => l).every(l => c.some(n => n.lane === l)), `${song.id}/${d}: Spur fehlt`);
    assert(c[c.length - 1].t < len, `${song.id}/${d}: Note nach Liedende`);
  }
  const per = new Map();
  for (const n of charts.easy) per.set(n.step, (per.get(n.step) || 0) + 1);
  assert([...per.values()].every(v => v <= 2), `${song.id}: leicht hat 3 Noten zugleich`);
  // auf leicht nur Viertel
  assert(charts.easy.every(n => n.step % 4 === 0), `${song.id}: leicht nicht nur Viertel`);

  // Perfekter Autospieler
  for (const d of Engine.DIFFS) {
    const g = Engine.create(song, d);
    for (const n of g.chart) { Engine.update(g, n.t); Engine.hit(g, n.lane, n.t + 0.01); }
    Engine.update(g, g.end + 0.1);
    const r = Engine.result(g);
    assert(g.done, `${song.id}/${d}: nicht fertig`);
    assert(r.grade === 'S' && r.full && r.counts.perfect === r.notes, `${song.id}/${d}: Autospieler nicht perfekt`);
    assert(r.score === Engine.maxScore(song, d), `${song.id}/${d}: Punkte ≠ Höchstwert`);
  }
  // Niemand spielt: alles daneben
  {
    const g = Engine.create(song, 'medium');
    Engine.update(g, g.end + 1);
    const r = Engine.result(g);
    assert(r.counts.miss === r.notes && r.score === 0 && r.grade === 'D' && g.done, `${song.id}: Leerlauf falsch`);
  }
}

// Zeitfenster und Fehlschläge
{
  const song = SONGS.get('pocket');
  const g = Engine.create(song, 'hard');
  const n = g.lanes[1][0];
  let e = Engine.hit(g, 1, n.t - 0.06);
  assert(e.type === 'hit' && e.judge === 'good', 'Gut-Fenster');
  const n2 = g.lanes[1][1];
  e = Engine.hit(g, 1, n2.t + 0.12);
  assert(e.type === 'hit' && e.judge === 'ok', 'OK-Fenster');
  assert(g.combo === 2, 'Serie zählt');
  e = Engine.hit(g, 1, n2.t + 0.5);
  const free = !g.lanes[1].some(x => !x.res && Math.abs(x.t - (n2.t + 0.5)) <= Engine.WIN.ok);
  if (free) assert(e.type === 'extra' && g.combo === 0, 'Fehlschlag bricht Serie');
  // zu früh = gar nicht getroffen
  const n3 = g.lanes[0].find(x => !x.res && x.t > n2.t + 1);
  e = Engine.hit(g, 0, n3.t - 0.2);
  assert(!n3.res, 'Schlag 200 ms zu früh darf nicht zählen');
}
assert(Engine.multFor(0) === 1 && Engine.multFor(8) === 2 && Engine.multFor(24) === 4 && Engine.multFor(99) === 4, 'Multiplikator');

console.log(fails ? `${fails} Fehler` : 'Alles ok');
