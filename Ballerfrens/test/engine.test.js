// Node-Test der Spiellogik: node test/engine.test.js
const MAPS = require('../js/maps.js');
global.MAPS = MAPS;
const Engine = require('../js/engine.js');
Engine._setMaps(MAPS);
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); process.exitCode = 1; } };

const map = Engine.buildMap(MAPS.byId('park'));
const nav = map.nav;
const counts = { walk: 0, jump: 0, pad: 0 };
nav.nodes.forEach(n => n.edges.forEach(e => counts[e.type]++));
console.log('Wegenetz:', nav.nodes.length, 'Punkte', counts);
// Jede Insel soll von der Mitte aus erreichbar sein
const start = Engine.nearestNode(nav, [0, 0.5, -5]);
let unreachable = 0;
for (const n of nav.nodes) if (n !== start && !Engine.findPath(nav, start, n)) unreachable++;
console.log('von der Mitte unerreichbar:', unreachable);
assert(unreachable < nav.nodes.length * 0.1, 'zu viele unerreichbare Punkte');

// Ball fällt auf die Mitte und bleibt liegen
let g = Engine.create({ players: [{ id: 'me', name: 'Ich' }], seed: 3 });
for (let i = 0; i < 600; i++) Engine.tick(g, {});
const me = g.balls[0];
console.log('Ruhelage', me.p.map(v => v.toFixed(3)).join(' '), 'Boden', me.ground);
assert(me.ground && Math.abs(me.p[1] - 0.5) < 0.02, 'Ball liegt nicht auf der Mitte');

// Hüpfen: Scheitel ~1,8 m
g.phase = 'play';
let maxY = 0;
const inp = { me: { jump: true } };
for (let i = 0; i < 200; i++) { Engine.tick(g, inp); inp.me.jump = false; maxY = Math.max(maxY, me.p[1]); }
console.log('Sprunghöhe', (maxY - 0.5).toFixed(2));
assert(maxY - 0.5 > 1.6 && maxY - 0.5 < 2.1, 'Sprunghöhe');

// Rampe nach Norden hinauf rollen
me.p = [0, 0.6, -4]; me.v = [0, 0, 0];
for (let i = 0; i < 400; i++) Engine.tick(g, { me: { mx: 0, mz: -1 } });
console.log('nach Rampe', me.p.map(v => v.toFixed(2)).join(' '));
assert(me.p[1] > 3.3 && me.p[2] < -14, 'Rampe hinauf');

// Volle Runde: 1 untätiger Spieler + 5 Computer
for (const skill of ['easy', 'normal', 'hard']) {
  g = Engine.create({ players: [{ id: 'me', name: 'Ich' }, ...[1, 2, 3, 4, 5].map(i => ({ id: 'b' + i, name: 'Bot' + i, bot: skill }))], seed: 7, duration: 180 });
  let shots = 0, hits = 0, ticks = 0, inside = 0;
  const t0 = Date.now();
  while (g.phase !== 'over' && ticks < 120 * 200) {
    Engine.tick(g, {});
    ticks++;
    for (const e of g.events) { if (e.t === 'shot') shots++; if (e.t === 'hit') hits++; }
    g.events.length = 0;
    for (const b of g.balls) if (!b.out) for (const box of g.map.boxes) { const h = Engine.sphereBox(b.p[0], b.p[1], b.p[2], 0.3, box); if (h) inside++; }
  }
  const ms = (Date.now() - t0) / ticks;
  console.log(`${skill}: ${shots} Schüsse, ${hits} Treffer, tief im Quader ${inside}, ${ms.toFixed(3)} ms/Schritt`);
  console.log('  ' + Engine.ranking(g).map(b => `${b.name} ${b.score} (KO ${b.kos}, ab ${b.falls})`).join(' | '));
  assert(inside === 0, 'Ball steckt im Quader');
}

// Alle Karten: Wegenetz erreichbar, Startpunkte nicht in Quadern, Rennen von Computer-Bällen schaffbar
for (const def of MAPS.list) {
  const m = Engine.buildMap(def);
  const st = Engine.nearestNode(m.nav, def.spawns[0]);
  let unr = 0;
  for (const n of m.nav.nodes) if (n !== st && !Engine.findPath(m.nav, st, n)) unr++;
  const badSpawn = def.spawns.filter(sp => m.boxes.some(b => Engine.sphereBox(sp[0], sp[1], sp[2], 0.45, b))).length;
  let line = `${def.id}: ${m.nav.nodes.length} Punkte, unerreichbar ${unr}, Startpunkte im Quader ${badSpawn}`;
  assert(badSpawn === 0, def.id + ': Startpunkt im Quader');
  // Extrem-Strecken: nur solo, Computer-Bälle müssen sie nicht schaffen (eigener Test: test/extreme.test.js)
  if (def.mode === 'race' && !def.extreme) {
    // jedes Tor muss vom Start über das Wegenetz erreichbar sein
    // (Testgelände ohne Wegenetz: Computer-Bälle rollen direkt aufs Tor zu)
    if (!def.noNav) for (const gt of def.gates) assert(Engine.findPath(m.nav, st, Engine.nearestNode(m.nav, gt.spawn, 1)), `${def.id}: Tor nicht erreichbar`);
    for (const skill of ['easy', 'normal', 'hard']) {
      const g = Engine.create({ mapId: def.id, players: [1, 2, 3, 4].map(i => ({ id: 'b' + i, name: 'B' + i, bot: skill })), seed: 11, duration: 300 });
      // ohne Menschen endet das Rennen nur über die Zeit; nach 300 s abbrechen
      while (g.phase !== 'over') Engine.tick(g, {});
      const r = Engine.ranking(g);
      line += `\n   ${skill}: ` + r.map(b => b.finish != null ? b.finish.toFixed(1) + 's' : `Tor ${b.gate}/${def.gates.length}`).join(', ') + ` · Abstürze ${r.reduce((s, b) => s + b.falls, 0)}`;
      if (skill !== 'easy') assert(r.filter(b => b.finish != null).length >= 2, `${def.id}/${skill}: zu wenige Computer-Bälle im Ziel`);
    }
  }
  console.log(line);
}

// Rampenübergänge ohne Kanten: Oberfläche an jedem Rampenende in 2-cm-Schritten auf 7 Spuren über die Breite
// abtasten (1,2 m vor bis 1,2 m hinter dem Ende); Sprünge über das Gefälle hinaus ≥ 1 cm sind Kanten (Lippe/Stufe)
{
  let edges = 0, ramps = 0, fitted = 0, landings = 0;
  for (const def of MAPS.list) {
    const m = Engine.buildMap(def);
    for (const b of def.boxes) {
      if (b.landing) landings++;
      // Wände von Röhre und Halfpipe sind keine Fahrbahn; Röhren (15°-Stücke in Kurven, Absatz am Ende steiler Röhren)
      // prüft test/custom.test.js mit Fahrten hindurch
      if (!b.pitch || b.side || b.tube) continue;
      ramps++; if (b.fitted) fitted += b.fitted.filter(Boolean).length;
      const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw), sp = Math.sin(b.pitch), cp = Math.cos(b.pitch);
      const n = [-sy * sp, cp, -cy * sp], u = [sy * cp, sp, cy * cp], r = [cy, 0, -sy];
      const tc = [0, 1, 2].map(k => b.c[k] + n[k] * b.h[1]);
      for (const end of [-1, 1]) {
        const e = [0, 1, 2].map(k => tc[k] + u[k] * b.h[2] * end);
        // Halfpipe: schmaler Boden, außen setzen die Wände an – nur die Mittelspur
        for (const side of b.pipe ? [0] : [0, -0.9, -0.6, -0.3, 0.3, 0.6, 0.9]) {
          let prev = null, worst = 0;
          for (let s = -1.2; s <= 1.2 + 1e-9; s += 0.02) {
            const x = e[0] + sy * s * end + r[0] * side * b.h[0], z = e[2] + cy * s * end + r[2] * side * b.h[0];
            const gr = Engine.groundAt(m, x, e[1] + 2.5, z, 6);
            const h = gr ? gr.y : null;
            if (h != null && prev != null) worst = Math.max(worst, Math.abs(h - prev) - Math.abs(Math.tan(b.pitch)) * 0.02);
            prev = h;
          }
          if (worst >= 0.01) { edges++; assert(false, `${def.id}: Kante ${(worst * 100).toFixed(1)} cm am Rampenende (Kasten ${def.boxes.indexOf(b)})`); }
        }
      }
    }
  }
  console.log(`Rampen: ${ramps}, Enden an Plattformen angeschlossen: ${fitted}, Anschlussplatten: ${landings}, Kanten: ${edges}`);
}
