// node test/boxes.test.js [Partien Schwer gegen Mittel] [Spieler] – Regeln, Rücknahme und Computergegner von Käsekästchen
const assert = require('assert');
require('../js/games/boxes.js'); require('../js/core.js');
const { boxes: G } = globalThis.Games, { replay, undoFor, setup } = globalThis.Core;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const play = (a, b) => { const s = G.create(); while (!s.result) { const t = Date.now(), m = G.think(s, s.turn ? b : a, rnd); slow = Math.max(slow, Date.now() - t); assert(G.apply(s, m)); } return s; };
let slow = 0;
const duel = (hi, lo, n) => { let w = 0; for (let i = 0; i < n; i++) w += (i % 2 ? play(lo, hi) : play(hi, lo)).result.winner === i % 2; return w / n; };
// Anteil der Siege für einen Schweren gegen lauter Mittlere (Gleichstand zählt anteilig); fair wäre 1 / n
const table = (n, games, hi = 3, lo = 2, pace = 1) => { let w = 0; for (let i = 0; i < games; i++) { const s = G.create(setup(Array(n).fill({}))); while (!s.result) { const t = Date.now(); assert(G.apply(s, G.think(s, s.turn === i % n ? hi : lo, rnd, pace))); slow = Math.max(slow, Date.now() - t); } const { winner, top } = s.result; w += winner === i % n ? 1 : top && top.includes(i % n) ? 1 / top.length : 0; } return w / games; };
if (process.argv[3] > 2) { console.log(process.argv[3], 'Spieler, schwer gegen mittel', table(+process.argv[3], +process.argv[2], 3, 2, 0.2), 'längster Zug', slow, 'ms'); process.exit(); }
if (process.argv[2]) { console.log('schwer gegen mittel', duel(3, 2, +process.argv[2]), 'längster Zug', slow, 'ms'); process.exit(); }

// Regeln: Kästchen oben links hat die Linien 0, 5, 30, 31; wer schließt, bleibt dran
for (const bad of [[60], [-1], ['0'], [null], [1.5], [3, 3]]) assert.equal(replay('boxes', bad), null, JSON.stringify(bad));
let s = replay('boxes', [0, 5, 30]); assert.equal(s.turn, 1); assert.deepEqual(G.closes(s, 31), [0]);
G.apply(s, 31); assert.equal(s.turn, 1); assert.deepEqual(s.closed, [0]); assert.equal(s.boxes[0], 1);
G.apply(s, 59); assert.equal(s.turn, 0); assert.deepEqual(s.closed, []);
s = replay('boxes', [0, 5, 30, 1, 6, 32]); assert.deepEqual(G.closes(s, 31), [0, 1], 'eine Linie, zwei Kästchen');
// Rücknahme: immer nur die letzte eigene Linie, auch nach einem Kästchen
assert.deepEqual(undoFor('boxes', [0, 5, 30, 31, 59], 1), [0, 5, 30, 31]); assert.deepEqual(undoFor('boxes', [0, 5, 30, 31, 59], 0), [0, 5]);

for (let n = 0; n < 300; n++) {
  const s = G.create(), log = [];
  while (!s.result) { const p = s.turn, m = G.moves(s), mv = m[Math.floor(rnd() * m.length)]; assert(G.apply(s, mv)); log.push(mv); if (!s.result) assert.equal(s.turn, s.closed.length ? p : 1 - p); }
  assert.equal(log.length, 60); assert.equal(G.count(s, 0) + G.count(s, 1), 25); assert(G.count(s, s.result.winner) > 12);
  if (n < 20) assert.deepEqual(replay('boxes', log), s);
}

// Drei und vier Spieler: Reihenfolge, Sieger und geteilte Spitze
let shared = 0;
for (let n = 0; n < 600; n++) {
  const seats = 3 + n % 2, T = setup(Array(seats).fill({})), s = G.create(T), log = [];
  while (!s.result) { const p = s.turn, m = G.moves(s), mv = m[Math.floor(rnd() * m.length)]; assert(G.apply(s, mv)); log.push(mv); if (!s.result) assert.equal(s.turn, s.closed.length ? p : (p + 1) % seats); }
  const c = s.bots.map((_, p) => G.count(s, p)), most = Math.max(...c); assert.equal(c.reduce((a, b) => a + b), 25);
  const top = [...c.keys()].filter(p => c[p] === most); shared += top.length > 1; assert.deepEqual(s.result, top.length > 1 ? { winner: -1, top } : { winner: top[0] });
  if (n < 20) assert.deepEqual(replay('boxes', log, T), s);
}
assert(shared > 10);
// Vertretung durch den Computer: nur für Menschen in Online-Partien, zählt nicht als Zug
const O = setup([{ anchor: 'a' }, { bot: 3 }, { anchor: 'b' }]);
for (const bad of [['b1'], ['h0'], ['b3'], ['b0', 'b0'], ['bx']]) assert.equal(replay('boxes', bad, O), null, bad.join());
assert.equal(replay('boxes', ['b0'], setup([{}, {}])), null);
s = replay('boxes', [0, 'b2', 5, 'h2'], O); assert.deepEqual([s.turn, s.bots], [2, [0, 3, 0]]);
assert.deepEqual(undoFor('boxes', [0, 5, 'b2', 30, 'b0'], 0, O), []); assert.deepEqual(undoFor('boxes', [0, 5, 30, 1, 6], 0, O), [0, 5, 30]);

// Suche mit den ausgesiebten Zügen gegen stures Durchrechnen aller Züge auf kleinen Brettern
let checked = 0;
for (const [w, h, open, n] of [[3, 3, 13, 250], [4, 3, 14, 200], [5, 2, 14, 200], [4, 4, 14, 200], [5, 5, 14, 200]]) for (let k = 0; k < n; k++) {
  const L = G.layout(w, h), on = Array(L.lines).fill(false), order = [...on.keys()];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.slice(open).forEach(l => { on[l] = true; });
  const free = order.slice(0, open), memo = new Map();
  const plain = left => {
    if (!left) return 0;
    if (memo.has(left)) return memo.get(left);
    let best = -99;
    free.forEach((l, i) => { if (!(left >> i & 1)) return; on[l] = true; const c = L.NEXT[l].filter(b => b >= 0 && L.SIDES[b].every(x => on[x])).length, r = plain(left ^ 1 << i); on[l] = false; best = Math.max(best, c ? c + r : -r); });
    memo.set(left, best); return best;
  };
  const want = plain((1 << open) - 1), got = G.solver(L, on).solve(1e6, rnd);
  assert.equal(got.value, want, JSON.stringify({ w, h, free }));
  // auch der Zug selbst muss diesen Wert bringen
  const i = free.indexOf(got.move); on[got.move] = true; const c = L.NEXT[got.move].filter(b => b >= 0 && L.SIDES[b].every(x => on[x])).length, r = plain((1 << open) - 1 ^ 1 << i); assert.equal(c ? c + r : -r, want);
  checked++;
}
console.log('Suche geprüft an', checked, 'Stellungen');

const v = duel(2, 1, 100); console.log('mittel gegen leicht', v); assert(v > 0.85);
const v3 = duel(3, 2, 6); console.log('schwer gegen mittel', v3, 'längster Zug', slow, 'ms'); assert(v3 > 0.6); assert(slow < 1500);
for (const n of [3, 4]) { const v = table(n, 12, 3, 2, 0.1); console.log(n, 'Spieler, schwer gegen mittel', v.toFixed(2)); assert(v > 1 / n); }
console.log('ok');
