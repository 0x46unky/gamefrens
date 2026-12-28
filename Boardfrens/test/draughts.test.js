// node test/draughts.test.js [Partien Schwer gegen Mittel] – Regeln, Rücknahme und Computergegner von Dame
const assert = require('assert');
require('../js/games/draughts.js'); require('../js/core.js');
const { draughts: G } = globalThis.Games, { replay, undoFor } = globalThis.Core;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const copy = s => ({ ...s, board: s.board.slice(), hit: s.hit.slice(), seen: { ...s.seen } });
const sq = n => 'abcdefgh'.indexOf(n[0]) + (8 - n[1]) * 8, mv = (a, b) => sq(a) * 64 + sq(b);
const make = (turn, pieces) => { const s = G.create(); s.board.fill(-1); s.turn = turn; for (const [n, v] of Object.entries(pieces)) { assert(((sq(n) >> 3) + sq(n)) & 1, n); s.board[sq(n)] = v; } return s; };
const list = s => G.moves(s).sort((a, b) => a - b), want = (...ms) => ms.map(m => mv(...m.split('-'))).sort((a, b) => a - b);
const play = (a, b) => { const s = G.create(); let n = 0; while (!s.result) { const m = G.think(s, s.turn ? b : a, rnd); assert(G.legal(s, m)); G.apply(s, m); n++; } return s.result; };
const duel = (hi, lo, n) => { let p = 0; const e = []; for (let i = 0; i < n; i++) { const r = i % 2 ? play(lo, hi) : play(hi, lo); p += r.winner < 0 ? 0.5 : r.winner === i % 2 ? 1 : 0; e.push(r.winner < 0 ? r.why : r.winner === i % 2 ? '+' : '-'); } console.log(' ', e.join(' ')); return p / n; };
if (process.argv[2]) { console.log('schwer gegen mittel', duel(3, 2, +process.argv[2])); process.exit(); }

// Zahl aller Zugfolgen. Solange keine Dame entsteht, gelten dieselben Werte wie bei englischer Dame (bekannt)
const perft = (s, d) => { if (!d) return 1; let n = 0; for (const m of G.moves(s)) { const t = copy(s); G.apply(t, m); n += t.chain !== null ? perft(t, d) : perft(t, d - 1); } return n; };
assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(d => perft(G.create(), d)), [7, 49, 302, 1469, 7361, 36768, 179740]);
for (const bad of [[0], [mv('a3', 'a4')], [mv('a3', 'c5')], [mv('b6', 'a5')], [mv('a3', 'b4'), mv('c3', 'd4')], ['x'], [null], [-1]]) assert.equal(replay('draughts', bad), null, JSON.stringify(bad));

// Stein: schlägt nur vorwärts, Schlagzwang
assert.deepEqual(list(make(0, { c3: 0, d2: 1, a7: 1 })), want('c3-b4', 'c3-d4'));
assert.deepEqual(list(make(0, { c3: 0, d4: 1, g1: 0 })), want('c3-e5'));
// Mehrfachsprung: Weg frei wählbar, muss zu Ende gesprungen werden, Steine verschwinden erst danach
let s = make(0, { c1: 0, d2: 1, d4: 1, f4: 1, h8: 1 });
assert(G.apply(s, mv('c1', 'e3'))); assert(s.chain === sq('e3') && s.turn === 0 && s.board[sq('d2')] === 1);
assert.deepEqual(list(s), want('e3-c5', 'e3-g5')); assert(G.apply(s, mv('e3', 'c5')));
assert(s.turn === 1 && s.board[sq('d2')] < 0 && s.board[sq('d4')] < 0 && s.board[sq('f4')] === 1 && s.gone.length === 2);
// Umwandlung beendet den Zug, auch wenn die neue Dame weiter schlagen könnte
s = make(0, { c5: 0, d6: 1, f6: 1, a3: 1 }); s.board[sq('d6')] = 1; assert(G.apply(s, mv('c5', 'e7'))); assert(s.turn === 1);
s = make(0, { d6: 0, e7: 1, g7: 1, a3: 1 }); assert(G.apply(s, mv('d6', 'f8'))); assert(s.board[sq('f8')] === 2 && s.turn === 1 && s.chain === null);
// Dame: zieht beliebig weit, schlägt aus der Ferne, setzt direkt dahinter auf, nicht über zwei Steine
assert.equal(G.moves(make(0, { d4: 2, h8: 1, a7: 1 })).length > 0, true);
assert.deepEqual(list(make(0, { a1: 2, h4: 1 })), want('a1-b2', 'a1-c3', 'a1-d4', 'a1-e5', 'a1-f6', 'a1-g7', 'a1-h8'));
assert.deepEqual(list(make(0, { a1: 2, e5: 1 })), want('a1-f6'));
assert(!G.mustJump(make(0, { a1: 2, e5: 1, f6: 1 }))); assert(!G.mustJump(make(0, { a1: 2, c3: 0, d4: 1 })) || !G.legal(make(0, { a1: 2, c3: 0, d4: 1 }), mv('a1', 'e5')));
assert.deepEqual(list(make(1, { h8: 3, e5: 0 })), want('h8-d4'));
// Übersprungene Steine sperren, bis der Zug zu Ende ist, und zählen nur einmal
s = make(0, { a1: 2, b2: 1, d4: 1, f4: 1, h6: 1 }); assert(G.apply(s, mv('a1', 'c3'))); assert(!G.moves(s).includes(mv('c3', 'a1')));
// Verlust: kein Stein mehr / kein Zug mehr
s = make(0, { c3: 0, d4: 1 }); G.apply(s, mv('c3', 'e5')); assert.deepEqual(s.result, { winner: 0 });
s = make(0, { a5: 1, b4: 0, d2: 0, c1: 0 }); s.board[sq('c3')] = 0; s.board[sq('d2')] = -1; s.board[sq('d2')] = 0; assert(G.apply(s, mv('c1', 'b2'))); assert.deepEqual(s.result, { winner: 0, why: 'stuck' });
// Rücknahme nimmt den ganzen Mehrfachsprung zurück
const log = []; s = G.create(); let got = false;
for (let n = 0; n < 400 && !got; n++) { log.length = 0; s = G.create(); while (!s.result) { const p = s.turn, m = G.moves(s), x = m[Math.floor(rnd() * m.length)], chain = s.chain !== null; G.apply(s, x); log.push(x);
  if (chain && s.chain === null && !s.result) { const u = undoFor('draughts', log, p), b = replay('draughts', u); assert(u.length <= log.length - 2 && b.turn === p && b.chain === null); got = true; break; } } }
assert(got);

// Zufallspartien enden immer, Bestand passt
const ends = {}; let longest = 0;
for (let n = 0; n < 800; n++) { const s = G.create(); let k = 0, left = 24; while (!s.result) { const m = G.moves(s); G.apply(s, m[Math.floor(rnd() * m.length)]); k++; left -= s.gone.length; assert.equal(s.board.filter(v => v >= 0).length, left); assert(!s.board.some((v, c) => (v === 0 && c < 8) || (v === 1 && c >= 56))); }
  const w = s.result.why || 'alle'; ends[w] = (ends[w] || 0) + 1; longest = Math.max(longest, k); }
console.log('Enden', ends, 'längste', longest); assert(longest < 2000);

// Suche gegen einfaches Minimax mit denselben Regeln
const plain = (s, d, ply) => { if (s.result) return ply - 100000; if (d <= 0 && s.chain === null && !G.mustJump(s)) return G.evaluate(s); let best = -Infinity;
  for (const m of G.moves(s)) { const t = copy(s); t.quiet = 0; t.seen = {}; G.apply(t, m); const v = t.chain !== null ? plain(t, d, ply + 1) : -plain(t, d - 1, ply + 1); if (v > best) best = v; } return best; };
let checked = 0;
for (let n = 0; n < 450; n++) { const s = G.create(); for (let k = Math.floor(rnd() * 70); k-- && !s.result;) { const m = G.moves(s); G.apply(s, m[Math.floor(rnd() * m.length)]); }
  if (s.result || G.moves(s).length < 2) continue; s.seen = {}; s.quiet = 0; const v = plain(s, 3, 0);
  for (const table of [false, true]) { const r = G.search(s, 3, 1e6, table); if (r.depth === 3) assert.equal(r.value, v, JSON.stringify(s)); } checked++; }
assert(checked > 100);

const v = duel(2, 1, 30); console.log('mittel gegen leicht', v); assert(v > 0.85);
const r = G.search(G.create(), 60, 700); console.log('Anfang Tiefe', r.depth, r.nodes); assert(r.depth >= 7);
console.log('ok');
