// node test/reversi.test.js [Partien Schwer gegen Mittel] – Regeln, Rücknahme und Computergegner von Reversi
const assert = require('assert');
require('../js/games/reversi.js'); require('../js/core.js');
const { reversi: G } = globalThis.Games, { replay, undoFor } = globalThis.Core;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const copy = s => ({ ...s, board: s.board.slice() });
const play = (a, b) => { const s = G.create(); while (!s.result) { const m = G.think(s, s.turn ? b : a, rnd); assert(G.legal(s, m)); G.apply(s, m); } return s; };
const duel = (hi, lo, n) => { let p = 0; const all = []; for (let i = 0; i < n; i++) { const s = i % 2 ? play(lo, hi) : play(hi, lo), w = s.result.winner; p += w < 0 ? 0.5 : w === i % 2 ? 1 : 0; all.push(G.count(s, i % 2) + ':' + G.count(s, 1 - i % 2)); } console.log(' ', all.join(' ')); return p / n; };
if (process.argv[2]) { console.log('schwer gegen mittel', duel(3, 2, +process.argv[2])); process.exit(); }

// Zahl aller Zugfolgen gegen die bekannten Werte (prüft Zugregeln vollständig)
const perft = (s, d) => { if (!d) return 1; let n = 0; for (const m of G.moves(s)) { const t = copy(s); G.apply(t, m); n += perft(t, d - 1); } return n; };
assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(d => perft(G.create(), d)), [4, 12, 56, 244, 1396, 8200, 55092]);
for (const bad of [[0], [27], [64], [-1], ['19'], [null], [1.5], [19, 19]]) assert.equal(replay('reversi', bad), null, JSON.stringify(bad));

// Zufallspartien: Aussetzen, Ende und Sieger stimmen; Rücknahme nimmt auch nach Aussetzen nur einen eigenen Zug
let passes = 0, draws = 0, early = 0;
for (let n = 0; n < 600; n++) {
  const s = G.create(), log = [];
  while (!s.result) {
    const p = s.turn, m = G.moves(s); assert(m.length); const mv = m[Math.floor(rnd() * m.length)]; G.apply(s, mv); log.push(mv);
    if (s.passed >= 0) { passes++; assert.equal(s.passed, 1 - p); assert.equal(s.turn, p); assert.equal(G.moves({ ...s, turn: 1 - p }).length, 0);
      if (passes < 40) assert.deepEqual(undoFor('reversi', [...log, G.moves(s)[0]], p), log); }
  }
  assert.equal(G.moves({ ...s, result: null, turn: 0 }).length + G.moves({ ...s, result: null, turn: 1 }).length, 0);
  const d = G.count(s, 0) - G.count(s, 1); assert.equal(s.result.winner, d > 0 ? 0 : d < 0 ? 1 : -1); draws += !d; early += G.count(s, -1) > 0;
  if (n < 20) assert.deepEqual(replay('reversi', log), s);
}
console.log('ausgesetzt', passes, 'unentschieden', draws, 'vor vollem Brett zu Ende', early); assert(passes && early);

// Endspiel: Suche findet genau das Ergebnis eines einfachen Minimax
const score = (s, p) => { const d = G.count(s, p) - G.count(s, 1 - p); return d > 0 ? 100000 + d : d < 0 ? d - 100000 : 0; };
const plain = (s, p) => { if (s.result) return score(s, p); const vs = G.moves(s).map(m => { const t = copy(s); G.apply(t, m); return plain(t, p); }); return s.turn === p ? Math.max(...vs) : Math.min(...vs); };
let checked = 0;
for (let n = 0; n < 150; n++) { const s = G.create(); while (!s.result && G.count(s, -1) > 7) { const m = G.moves(s); G.apply(s, m[Math.floor(rnd() * m.length)]); }
  if (s.result) continue; const r = G.search(s, 60, 1e6); assert(r.exact); assert.equal(r.value, plain(s, s.turn), JSON.stringify(s.board)); checked++; }
assert(checked > 80);

const v = duel(2, 1, 40); console.log('mittel gegen leicht', v); assert(v > 0.8);
let s = replay('reversi', []); for (let i = 0; i < 20; i++) G.apply(s, G.think(s, 2, rnd));
let r = G.search(s, 60, 700); console.log('Mittelspiel Tiefe', r.depth, r.nodes); assert(r.depth >= 5);
console.log('ok');
