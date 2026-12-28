// node test/mill.test.js [Partien Schwer gegen Mittel] – Regeln, Rücknahme und Computergegner von Mühle
const assert = require('assert');
require('../js/games/mill.js'); require('../js/core.js');
const { mill: G } = globalThis.Games, { replay, undoFor } = globalThis.Core;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const mv = (a, b) => 100 + a * 24 + b, take = c => 1000 + c;
const make = (w, b, turn = 0, hand = [0, 0]) => { const s = G.create(); w.forEach(c => { s.board[c] = 0; }); b.forEach(c => { s.board[c] = 1; }); s.turn = turn; s.hand = hand; return s; };

// Brett: 16 Mühlen, 32 Verbindungen, alle gegenseitig
assert.equal(G.LINES.length, 16); assert.equal(G.NEAR.flat().length, 64);
G.NEAR.forEach((ns, a) => ns.forEach(b => assert(G.NEAR[b].includes(a))));
G.LINES.flat().reduce((n, c) => (n[c]++, n), Array(24).fill(0)).forEach(n => assert.equal(n, 2));

// Setzen, Mühle, Wegnehmen
let s = replay('mill', [0, 9, 1, 10, 2]);
assert(s.take && s.turn === 0); assert.deepEqual(G.moves(s), [take(9), take(10)]);
s = replay('mill', [0, 9, 1, 10, 2, take(9)]);
assert(!s.take && s.turn === 1 && s.board[9] === -1 && s.hand[0] === 6 && s.hand[1] === 7);
for (const bad of [[0, 0], [24], [-1], [mv(0, 1)], [take(0)], [0, 9, 1, 10, 2, 5], [0, 9, 1, 10, 2, take(0)], ['0'], [null]]) assert.equal(replay('mill', bad), null, JSON.stringify(bad));
// Geschützte Steine: nur wenn alle in Mühlen stehen, darf einer daraus genommen werden
s = make([0, 1, 14, 20], [3, 4, 5, 18]); assert(G.apply(s, mv(14, 2))); assert.deepEqual(G.moves(s), [take(18)]);
s = make([0, 1, 14, 20], [3, 4, 5]); assert(G.apply(s, mv(14, 2))); assert.deepEqual(G.moves(s), [take(3), take(4), take(5)]);
assert(G.apply(s, take(3))); assert.deepEqual(s.result, { winner: 0, why: 'few' });
// Ziehen nur entlang der Linien, springen mit drei Steinen
assert(!G.legal(make([0, 1, 14, 20], [3, 4, 18]), mv(0, 23))); assert(G.legal(make([0, 1, 14], [3, 4, 18]), mv(0, 23)));
// Eingesperrt
s = make([1, 9, 4, 13, 22], [0, 2, 21, 23]); s.board[14] = 0; s.board[13] = -1; s.board[22] = -1; s.board[19] = 0;
assert(G.apply(s, mv(19, 22))); assert.deepEqual(s.result, { winner: 0, why: 'stuck' });
// Dreimal dieselbe Stellung
s = make([0, 4, 14, 20], [3, 7, 18, 23]); for (let i = 0; !s.result && i < 20; i++) assert(G.apply(s, [mv(0, 1), mv(3, 10), mv(1, 0), mv(10, 3)][i % 4]));
assert.equal(s.result.why, 'repeat');
// Rücknahme nimmt Mühle und Wegnehmen zusammen zurück
assert.deepEqual(undoFor('mill', [0, 9, 1, 10, 2, take(9), 5], 0), [0, 9, 1, 10]); assert.deepEqual(undoFor('mill', [0, 9, 1, 10, 2], 0), [0, 9, 1, 10]);

// Zufallspartien: Bestand stimmt immer, jede endet
const why = {}; let longest = 0;
for (let n = 0; n < 1500; n++) { const s = G.create(), log = []; const lost = [0, 0];
  while (!s.result) { const all = G.moves(s); assert(all.length); const m = all[Math.floor(rnd() * all.length)]; if (m >= 1000) lost[1 - s.turn]++; G.apply(s, m); log.push(m);
    for (const p of [0, 1]) assert.equal(s.board.filter(x => x === p).length + s.hand[p] + lost[p], 9); }
  why[s.result.why] = (why[s.result.why] || 0) + 1; longest = Math.max(longest, log.length); if (n < 30) assert.deepEqual(replay('mill', log), s); }
console.log('Enden', why, 'längste Partie', longest); assert(longest < 2000);

// Suche gegen einfaches Minimax mit denselben Regeln (Wegnehmen zählt nicht als Tiefe)
const copy = s => ({ ...s, board: s.board.slice(), hand: s.hand.slice(), seen: {}, quiet: 0 });
const plain = (s, d, ply) => { if (s.result) return ply - 100000; if (d <= 0 && !s.take) return G.evaluate(s); let best = -Infinity;
  for (const m of G.moves(s)) { const t = copy(s); G.apply(t, m); const nd = m >= 1000 ? d : d - 1; const v = t.take ? plain(t, nd, ply + 1) : -plain(t, nd, ply + 1); if (v > best) best = v; } return best; };
let checked = 0;
for (let n = 0; n < 120; n++) { const s = G.create(); for (let k = Math.floor(rnd() * 60); k-- && !s.result;) { const m = G.moves(s); G.apply(s, m[Math.floor(rnd() * m.length)]); }
  if (s.result || G.moves(s).length < 2) continue; const c = copy(s);
  for (const table of [false, true]) { let want = -Infinity; for (const m of G.moves(c)) { const t = copy(c); G.apply(t, m); const d = m >= 1000 ? 2 : 1; const v = t.take ? plain(t, d, 1) : -plain(t, d, 1); if (v > want) want = v; }
    const r = G.search(c, 2, 1e6, table); if (Math.abs(r.value) < 99000 || r.depth === 2) assert.equal(r.value, want, JSON.stringify(c)); }
  checked++; }
assert(checked > 60);

const play = (a, b) => { const s = G.create(); while (!s.result) { const m = G.think(s, s.turn ? b : a, rnd); assert(G.legal(s, m)); G.apply(s, m); } return s.result; };
const duel = (hi, lo, n) => { let p = 0; const ends = []; for (let i = 0; i < n; i++) { const r = i % 2 ? play(lo, hi) : play(hi, lo); p += r.winner < 0 ? 0.5 : r.winner === i % 2 ? 1 : 0; ends.push(r.why); } console.log(' ', ends.join(' ')); return p / n; };
if (process.argv[2]) { const v = duel(3, 2, +process.argv[2]); console.log('schwer gegen mittel', v); }
else {
  const v = duel(2, 1, 40); console.log('mittel gegen leicht', v); assert(v > 0.85);
  for (const [n, x] of [['Setzen', replay('mill', [4, 19, 10, 13])], ['Ziehen', make([0, 4, 10, 14, 20, 16, 22], [3, 7, 18, 23, 1, 12, 19])]]) { const t = Date.now(), r = G.search(x, 40, 700); console.log(n, 'Tiefe', r.depth, r.nodes, 'Stellungen', Date.now() - t, 'ms'); assert(r.depth >= 5); }
}
console.log('ok');
