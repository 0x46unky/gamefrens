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
assert(JSON.stringify(c.steps) === JSON.stringify([['plat', 40, 1, 2], ['gate'], ['ramp', 8, 2, 3]]), 'Werte begrenzt: ' + JSON.stringify(c.steps));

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
const ids = MAPS.forMode('race').map(d => d.id);
assert(defs.length === 1 && ids.indexOf(t.id) === ids.indexOf('testground') - 1, 'eingetragen vor dem Testgelände');
assert(MAPS.forMode('race', false).some(d => d.id === t.id), 'im Mehrspieler wählbar');
Custom.remove(t.id);
assert(!Custom.get(t.id) && !MAPS.list.some(d => d.id === t.id), 'gelöscht');

// Computer-Bälle schaffen die Beispielstrecke
Custom.register({ id: 'ubeispiel', name: 'Beispiel', steps: Custom.defaultSteps() });
const g = Engine.create({ mapId: 'ubeispiel', players: [1, 2, 3].map(i => ({ id: 'b' + i, name: 'B' + i, bot: 'normal' })), seed: 3, duration: 120 });
while (g.phase !== 'over') Engine.tick(g, {});
const done = g.balls.filter(b => b.finish != null).length;
console.log('Beispielstrecke: Computer-Bälle im Ziel', done, 'von 3');
assert(done >= 2, 'Computer-Bälle auf der Beispielstrecke');
