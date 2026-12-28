// node test/four.test.js – Regeln, Rücknahme und Computergegner von Vier in einer Reihe
const assert = require('assert');
require('../js/games/four.js'); require('../js/core.js');
const { four } = globalThis.Games, { replay, undoFor } = globalThis.Core;
const I18N = require('../js/i18n.js');
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };

// Regeln
assert.deepEqual(replay('four', [0, 1, 0, 1, 0, 1, 0]).result, { winner: 0, cells: [0, 7, 14, 21] });
assert.equal(replay('four', [0, 0, 1, 1, 2, 2, 3]).result.winner, 0);
assert.equal(replay('four', [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]).result.winner, 0);
assert.equal(replay('four', [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]).result.winner, 0);
assert.equal(replay('four', [0, 1, 0, 1, 0, 1, 0, 1]), null, 'nach dem Ende kein Zug');
assert.equal(replay('four', [0, 0, 0, 0, 0, 0, 0]), null, 'Spalte voll');
for (const bad of [[7], [-1], ['0'], [null], [1.5], 'x', null]) assert.equal(replay('four', bad), null);
assert.equal(replay('toString', []), null);
assert.equal(replay('four', [2, 2, 2, 3, 3, 3, 3, 2]).result, null, 'kein Umbruch über den Rand');

// Vergleich mit einer unabhängigen, einfachen Gewinnprüfung
const naive = b => { for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) for (const [x, y] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
  const p = b[r * 7 + c]; if (p < 0) continue; let k = 1;
  while (k < 4 && c + k * x >= 0 && c + k * x < 7 && r + k * y < 6 && b[(r + k * y) * 7 + c + k * x] === p) k++; if (k === 4) return p; } return -1; };
let draws = 0;
for (let n = 0; n < 5000; n++) { const s = four.create(); while (!s.result) { assert.equal(naive(s.board), -1); const m = four.moves(s); four.apply(s, m[Math.floor(rnd() * m.length)]); } assert.equal(naive(s.board), s.result.winner); draws += s.result.winner < 0; }
assert(draws > 0);

// Rücknahme
assert.deepEqual(undoFor('four', [3, 3, 2], 0), [3, 3]);
assert.deepEqual(undoFor('four', [3, 3, 2], 1), [3]);
assert.deepEqual(undoFor('four', [3, 3], 0), []);
assert.equal(undoFor('four', [3], 1), null);

// Computer: Suche stimmt mit vollständigem Minimax überein (Sieg in höchstens 5 Halbzügen; die Suche sieht Gewinnzüge einen Halbzug voraus)
const forced = (s, d) => { if (s.result) return s.result.winner < 0 ? 0 : -1; if (!d) return 0; let best = -1;
  for (const m of four.moves(s)) { const t = structuredClone(s); const me = s.turn; four.apply(t, m); const v = t.result ? (t.result.winner === me ? 1 : 0) : -forced(t, d - 1); if (v > best) best = v; if (best === 1) break; } return best; };
let decided = 0;
for (let n = 0; n < 150; n++) { const s = four.create(); for (let k = 8 + Math.floor(rnd() * 14); k-- && !s.result;) { const m = four.moves(s); four.apply(s, m[Math.floor(rnd() * m.length)]); }
  if (s.result) continue; const f = forced(s, 5), r = four.search(s, 4, 1e6); if (f) decided++;
  assert.equal(r.value > 9900 ? 1 : r.value < -9900 ? -1 : 0, f, JSON.stringify(s.board)); }
assert(decided > 20);

const play = (a, b) => { const s = four.create(); while (!s.result) { const m = four.think(s, s.turn ? b : a, rnd); assert(four.legal(s, m)); four.apply(s, m); } return s.result.winner; };
const duel = (hi, lo, n) => { let p = 0; for (let i = 0; i < n; i++) { const w = i % 2 ? play(lo, hi) : play(hi, lo); p += w < 0 ? 0.5 : w === i % 2 ? 1 : 0; } return p / n; };
const ml = duel(2, 1, 60); console.log('mittel gegen leicht', ml); assert(ml > 0.85);
const t0 = Date.now(); let r = four.search(four.create(), 42, 700); console.log('schwer, leeres Brett: Tiefe', r.depth, 'Zug', r.move, Date.now() - t0, 'ms'); assert(r.depth >= 10);
if (process.argv[2]) { const sm = duel(3, 2, +process.argv[2]); console.log('schwer gegen mittel', sm); assert(sm > 0.7); }

assert.deepEqual(Object.keys(I18N.de).sort(), Object.keys(I18N.en).sort());
console.log('ok');
