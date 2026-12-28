// node test/bench.test.js – Prüfsummen der Aufgaben, Punkteformel, Vollständigkeit der Texte
const assert = require('assert'), crypto = require('crypto');
const Tests = require('../js/tests.js'), Bench = require('../js/bench.js'), I18N = require('../js/i18n.js');

for (const n of [0, 64, 1024]) {
  const d = Uint8Array.from({ length: n }, (_, i) => i * 7);
  const own = [...Tests.sha256(d)].map(w => (w >>> 0).toString(16).padStart(8, '0')).join('');
  assert.equal(own, crypto.createHash('sha256').update(d).digest('hex'), 'SHA-256 mit ' + n + ' Bytes');
}
assert.equal(Tests.LIST[0].expect, 1031130, 'Primzahlen bis 16 Millionen (bekannter Wert)');
for (const t of Tests.LIST) {
  const run = t.setup();
  for (let i = 0; i < 3; i++) assert.equal(run(), t.expect, t.id + ', Durchgang ' + (i + 1));
  assert(t.ref > 0);
  for (const l of ['de', 'en']) assert(I18N[l]['t_' + t.id] && I18N[l]['d_' + t.id], 'Text ' + t.id);
}
assert.deepEqual(Object.keys(I18N.de).sort(), Object.keys(I18N.en).sort(), 'Texte DE = EN');
const html = require('fs').readFileSync(__dirname + '/../index.html', 'utf8');
for (const m of html.matchAll(/data-i18n(?:-\w+)?="(\w+)"/g)) assert(I18N.de[m[1]], 'Text fehlt: ' + m[1]);

const ms = f => Object.fromEntries(Tests.LIST.map(t => [t.id, { single: t.ref * f, multi: t.ref * f / 4 }]));
assert.deepEqual(Bench.score(ms(1)), { single: 1000, multi: 4000, total: 2000, int: 1000, float: 1000 });
assert.equal(Bench.score(ms(0.5)).single, 2000, 'halbe Zeit = doppelte Punkte');
assert.equal(Bench.typical([90, 10, 11, 12, 300]), 11, 'Ausreißer zählen nicht');
assert.equal(Bench.combined([{ times: [1, 1], total: 100 }, { times: [1, 1], total: 100 }]), 25, 'zwei Kerne, je 2 in 100 ms');
assert.equal(Bench.spread([[10, 10], [20, 20]]), 0);
assert.equal(Bench.spread([[10, 15], [30, 20]]), 50, 'Schwankung in Prozent, Reihenfolge egal');
console.log('bestanden');
