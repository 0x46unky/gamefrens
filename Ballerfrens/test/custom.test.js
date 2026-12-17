// Node-Test der eigenen Strecken (Strecken-Editor, js/custom.js): node test/custom.test.js
const store = new Map();
global.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
const MAPS = require('../js/maps.js');
global.MAPS = MAPS;
const Custom = require('../js/custom.js');
const Engine = require('../js/engine.js');
Engine._setMaps(MAPS);
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); process.exitCode = 1; } };

// Werte werden begrenzt, Unbekanntes fällt weg
const c = Custom.clean({ id: 'böse', name: '  Sehr   langer Name der viel zu lang ist  ', steps: [['plat', 999, -5, 99], ['quatsch', 1], ['gate'], ['ramp'], 'x'] });
assert(/^u[a-z0-9]+$/.test(c.id), 'neue ID statt ungültiger');
assert(c.name.length <= 24 && !c.name.includes('  '), 'Name gekürzt');
assert(JSON.stringify(c.steps) === JSON.stringify([['plat', 60, 1, 2, 0], ['gate', 2.4], ['ramp', 8, 2, 3, 0]]), 'Werte begrenzt: ' + JSON.stringify(c.steps));

// Jeder Baustein einzeln und alle zusammen lassen sich bauen; Start nicht im Quader
for (const k of Custom.ORDER) {
  const d = Custom.build({ steps: [['plat'], [k], ['plat']] });
  assert(d.boxes.length >= 3 && d.gates.length >= 1, k + ': gebaut');
}
// Zufällige Strecken (wie aus einem fremden Code): bauen ohne Fehler, Wegenetz, Start frei
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
let built = 0;
for (let n = 0; n < 150; n++) {
  const steps = [];
  for (let i = 0; i < 4 + Math.floor(rnd() * 20); i++) {
    const k = Custom.ORDER[Math.floor(rnd() * Custom.ORDER.length)], sp = Custom.SPEC[k];
    steps.push([k, ...sp.p.map(q => q[3] + rnd() * (q[4] - q[3]))]);
  }
  try {
    const d = Custom.build({ steps });
    const m = Engine.buildMap(d);
    assert(!d.spawns.some(s => m.boxes.some(b => Engine.sphereBox(s[0], s[1], s[2], 0.45, b))), 'Start im Quader');
    built++;
  } catch (e) { assert(false, 'Zufallsstrecke ' + n + ': ' + e.message); }
}
console.log('Zufallsstrecken gebaut:', built, 'von 150');

// Teilen per Code: hin und zurück, auch mit Umlauten; Unsinn wird abgelehnt
const t = Custom.save({ name: 'Ölrutsche ß', steps: Custom.defaultSteps() });
const code = Custom.encode(t);
const back = Custom.decode('Hier mein Code: ' + code + ' viel Spaß');
assert(back && back.name === 'Ölrutsche ß' && JSON.stringify(back.steps) === JSON.stringify(t.steps) && back.id !== t.id, 'Code hin und zurück');
assert(Custom.decode('BF1.kaputt!!') === null && Custom.decode('') === null && Custom.decode('BF1.' + Buffer.from('{"s":[]}').toString('base64')) === null, 'ungültige Codes');
console.log('Code der Beispielstrecke:', code.length, 'Zeichen');

// Fassung ändert sich mit den Bausteinen (Bestzeit und Geist gelten je Fassung)
const r1 = Custom.build(t).rev, t2 = { ...t, steps: [...t.steps, ['gap', 3], ['plat']] };
assert(r1 !== Custom.build(t2).rev && r1 === Custom.build(t).rev, 'Fassung');

// Speichern, eintragen (vor dem Testgelände), löschen
Custom.save(t2);
const defs = Custom.sync();
const ids = MAPS.list.map(d => d.id);
assert(defs.length === 1 && defs[0].own && ids.indexOf(t.id) === ids.indexOf('testground') - 1, 'eingetragen vor dem Testgelände');
assert(MAPS.pool().some(d => d.id === t.id) && !MAPS.forMode('race').some(d => d.id === t.id), 'im Streckenpool, nicht bei den Rennen');
// Online-Pool: eigene Strecke bekommt Online-Angaben, fremde wird eingetragen; live nur in passender Fassung
const own = MAPS.byId(t.id);
Custom.syncOnline([{ id: t.id, name: 'x', steps: [], rev: own.rev, author: 'Ich', author_ms: 9000, drivers: '2' },
  { id: 'ufremd123', name: 'Fremde Bahn', steps: Custom.defaultSteps(), rev: 1234, author: 'Du', author_ms: 8000, drivers: 0 }]);
const fr = MAPS.byId('ufremd123');
assert(own.online && own.online.drivers === 2 && Custom.live(own) && own.boxes.length > 3, 'eigene Strecke online');
assert(fr.id === 'ufremd123' && fr.remote && !fr.own && fr.online.author === 'Du' && !Custom.live(fr), 'fremde Strecke (falsche Fassung nicht live)');
assert(MAPS.pool().map(d => d.id).join() === [t.id, 'ufremd123'].join(), 'Reihenfolge im Pool: eigene zuerst');
Custom.syncOnline([]);
assert(!MAPS.list.some(d => d.id === 'ufremd123') && !own.online, 'Pool neu geladen');
Custom.remove(t.id);
assert(!Custom.get(t.id) && !MAPS.list.some(d => d.id === t.id), 'gelöscht');

// Computer-Bälle schaffen die Beispielstrecke
Custom.register({ id: 'ubeispiel', name: 'Beispiel', steps: Custom.defaultSteps() });
const g = Engine.create({ mapId: 'ubeispiel', players: [1, 2, 3].map(i => ({ id: 'b' + i, name: 'B' + i, bot: 'normal' })), seed: 3, duration: 120 });
while (g.phase !== 'over') Engine.tick(g, {});
const done = g.balls.filter(b => b.finish != null).length;
console.log('Beispielstrecke: Computer-Bälle im Ziel', done, 'von 3');
assert(done >= 2, 'Computer-Bälle auf der Beispielstrecke');

// Neue Teile (v39): Röhre hält den Ball (auch quer gelenkt und springend), Halfpipe lässt ihn hochrollen,
// Klebefläche bremst auf ≈ 3 m/s, geneigte Fläche lässt ihn zur tiefen Seite rollen
function roll(steps, inp, secs, at) {
  const d = Custom.register({ id: 'uteile01', name: 'Teile', steps });
  const g2 = Engine.create({ mapId: d.id, players: [{ id: 'me', name: 'x' }], seed: 1 });
  g2.phase = 'play';
  const b = g2.balls[0]; b.p = at.slice(); b.v = [0, 0, 0];
  let maxY = -99, minY = 99, vSticky = 0, maxX = 0, onSticky = 0;
  for (let i = 0; i < secs * 120; i++) {
    Engine.tick(g2, { me: inp(b, i) });
    const gb = b.groundBox != null ? g2.map.boxes[b.groundBox] : null;
    onSticky = gb && gb.sticky ? onSticky + 1 : 0;
    if (onSticky > 60) vSticky = Math.max(vSticky, Math.hypot(b.v[0], b.v[2]));   // nach 0,5 s darauf
    maxY = Math.max(maxY, b.p[1]); minY = Math.min(minY, b.p[1]); maxX = Math.max(maxX, b.p[0]);
  }
  Custom.unregister(d.id);
  return { b, maxY, minY, vSticky, maxX };
}
const tube = roll([['tube', 30, 3.5, 0], ['plat', 6]], (b, i) => ({ mx: i % 240 < 120 ? 1 : -1, mz: -0.25, jump: i % 25 === 0 }), 5, [0, 10.6, -9]);
console.log('Röhre: Höhe', (tube.minY - 10).toFixed(2), 'bis', (tube.maxY - 10).toFixed(2), 'm, Stürze', tube.b.falls);
assert(tube.b.falls === 0 && tube.maxY - 10 < 3.5 && tube.minY - 10 > 0.3, 'Röhre hält den Ball');
const hp = roll([['halfpipe', 30, 6, 0], ['plat', 6]], (b, i) => ({ mx: Math.sign(Math.sin(i / 70)), mz: -0.25 }), 5, [0, 10.6, -9]);
console.log('Halfpipe: hoch bis', (hp.maxY - 10.5).toFixed(2), 'm, Stürze', hp.b.falls);
assert(hp.b.falls === 0 && hp.maxY - 10.5 > 1, 'Halfpipe: an den Seiten hoch');
const st = roll([['plat', 20], ['sticky', 10], ['plat', 10]], () => ({ mx: 0, mz: -1 }), 6, [0, 10.6, -2]);
console.log('Klebefläche: höchstens', st.vSticky.toFixed(1), 'm/s');
assert(st.vSticky > 0 && st.vSticky < 3.5, 'Klebefläche bremst');
const tl = roll([['plat', 20, 8, 0, 20], ['plat', 4]], () => ({ mx: 0, mz: 0 }), 3, [0, 11.2, -12]);
console.log('Neigung 20° rechts: nach 3 s', tl.maxX.toFixed(2), 'm nach rechts');
assert(tl.maxX > 1, 'geneigte Fläche: rollt zur tiefen Seite');

// Röhre (v40): Trichter lenkt seitlich versetzte Bälle hinein (ohne Trichter stoßen sie an die Stirnkante); Winkel bis
// −85° (fast senkrecht, unten Auffangfläche) und bis +30° – über alle Winkel kommt der Ball heil 5 m hinter das Röhrenende
function through(deg, d, len, funnel, x) {
  const steps = [['plat', deg > 0 ? 24 : 4, 6], ['tube', len, d, deg, funnel]];
  const pre = Custom.build({ steps });
  const endZ = Math.min(...pre.boxes.map(b => b.c[2] - b.h[2]));      // grob: Ende des Gebauten
  const dd = Custom.register({ id: 'uroehre01', name: 'Röhre', steps: [...steps, ['plat', 30, 12]] });
  const gt = Engine.create({ mapId: dd.id, players: [{ id: 'me', name: 'x' }], seed: 1 });
  gt.phase = 'play';
  const b = gt.balls[0]; b.p = [x, 10.6, -2]; b.v = [0, 0, 0];
  let ok = false;
  for (let i = 0; i < 2400 && !b.falls && !ok; i++) { Engine.tick(gt, { me: { mx: 0, mz: -1 } }); ok = b.p[2] < endZ - 5 && b.ground; }
  Custom.unregister(dd.id);
  return ok;
}
assert(!through(0, 3.5, 12, 0, -1.6), 'ohne Trichter: versetzt stößt der Ball an');
assert(through(0, 3.5, 12, 1, -1.6) && through(0, 3.5, 12, 1, 2.2), 'Trichter lenkt hinein');
let tubeOk = 0, tubeN = 0;
for (let deg = -85; deg <= 30; deg += 5) for (const [d, len] of [[2.5, 4], [3.5, 10], [6, 30]]) for (const [f, x] of [[0, 0], [1, -1.6]]) {
  tubeN++;
  if (through(deg, d, len, f, x)) tubeOk++; else assert(false, `Röhre ${deg}° d${d} L${len} Trichter ${f} x${x}`);
}
console.log('Röhre über alle Winkel (−85° … +30°):', tubeOk, 'von', tubeN, 'Fahrten heil hindurch');

// Röhre mit Kurve (v41): links/rechts 90°/180°, flach oder als Wendel; der Ball lenkt in seine Fahrtrichtung – er muss heil
// aus der Röhre heraus und auf der nächsten Fläche landen (wie es danach weitergeht, gestaltet der Ersteller)
function curveThrough(deg, d, len, funnel, curve, x) {
  const c = MAPS.course(0, 10, 0, 'N').start();
  c.plat(deg > 0 ? 24 : 4, 6).tube(len, d, deg, funnel, curve);
  const end = c.pos.slice(), dir = c.dir.slice();
  c.plat(30, 14); c.finish(7, 16); MAPS.fit(c.boxes);
  const low = Math.min(...c.boxes.map(b => b.c[1] + b.h[1]));
  MAPS.list.push({ id: 'ukurve01', mode: 'race', custom: true, name: { de: 'K', en: 'K' }, boxes: c.boxes, spawns: c.spawns, gates: c.gates, startYaw: c.startYaw, killY: low - 14 });
  const gk = Engine.create({ mapId: 'ukurve01', players: [{ id: 'me', name: 'x' }], seed: 1 });
  Custom.unregister('ukurve01');
  gk.phase = 'play';
  const b = gk.balls[0]; b.p = [x, 10.6, -2]; b.v = [0, 0, 0];
  let entered = false, left = false;
  for (let i = 0; i < 2400 && !b.falls; i++) {
    const gb = b.ground && b.groundBox != null ? gk.map.boxes[b.groundBox] : null;
    // hinein: auf dem Röhrenboden oder (steil, freier Fall) unter die Starthöhe gesunken; heraus: auf einer anderen Fläche
    if ((gb && gb.col === '#6fb6d9') || (deg < 0 && b.p[1] < 9)) entered = true;
    if (gb && gb.col !== '#6fb6d9' && entered) left = true;
    const sp = Math.hypot(b.v[0], b.v[2]);
    let inp = sp > 1 ? { mx: b.v[0] / sp, mz: b.v[2] / sp } : { mx: 0, mz: -1 };
    if (left && b.ground) {
      const off = (b.p[0] - end[0]) * -dir[1] + (b.p[2] - end[1]) * dir[0];
      inp = { mx: dir[0] + dir[1] * off * 0.4, mz: dir[1] - dir[0] * off * 0.4 };
    }
    Engine.tick(gk, { me: inp });
    if (left) return true;     // heil aus der Röhre heraus und auf der nächsten Fläche gelandet
  }
  return false;
}
let curveOk = 0, curveN = 0;
for (const cv of [90, -90, 180, -180]) for (const deg of [-60, -30, 0, 20]) for (const [d, len] of [[2.5, 6], [3.5, 12], [6, 30]]) for (const [f, x] of [[0, 0], [1, -1.6]]) {
  curveN++;
  if (curveThrough(deg, d, len, f, cv, x)) curveOk++; else assert(false, `Röhrenkurve ${cv} ${deg}° d${d} L${len} Trichter ${f} x${x}`);
}
console.log('Röhre mit Kurve (links/rechts, 90°/180°, flach und Wendel):', curveOk, 'von', curveN, 'Fahrten heil hindurch');

// Offizielle Strecken im Editor (v48): aus der Aufzeichnung des Baukastens übersetzt, gleiche Quader wie das Original
// (bis auf Start- und Zielfläche, die setzt der Editor in Standardgröße)
{
  let same = 0;
  const off = Custom.officials();
  for (const d of off) {
    const b = Custom.build({ id: 'ucheck01', name: 'x', steps: Custom.fromCourse(d) });
    const o = d.boxes, n = b.boxes, sh = [0, 1, 2].map(k => o[1].c[k] - n[1].c[k]);
    let ok = o.length === n.length && d.gates.length === b.gates.length;
    const fin = d.gates[d.gates.length - 1].p;     // Zielfläche liegt mittig unter dem Zieltor
    for (let i = 1; ok && i < o.length; i++) {
      const A = o[i], B = n[i];
      if (Math.abs(A.c[0] - fin[0]) < 1e-6 && Math.abs(A.c[2] - fin[2]) < 1e-6) continue;
      ok = [0, 1, 2].every(k => Math.abs(A.c[k] - B.c[k] - sh[k]) < 1e-6 && Math.abs(A.h[k] - B.h[k]) < 1e-6)
        && ['yaw', 'pitch', 'roll'].every(k => Math.abs((A[k] || 0) - (B[k] || 0)) < 1e-6)
        && JSON.stringify(A.move || null) === JSON.stringify(B.move || null);
    }
    assert(ok, d.id + ': im Editor nicht gleich');
    if (ok) same++;
  }
  console.log('Offizielle Strecken im Editor:', same, 'von', off.length, 'gleich');
  assert(off.length >= 25 && !off.some(d => ['skypath', 'tower', 'zigzag', 'waves'].includes(d.id)), 'ladbare offizielle Strecken');
}
