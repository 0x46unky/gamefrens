// node test/chess.test.js [Partien Schwer gegen Mittel] – Regeln und Computergegner von Schach
const assert = require('assert');
require('../js/games/chess.js'); require('../js/core.js');
const { chess: G } = globalThis.Games, { replay, undoFor } = globalThis.Core;
let seed = 7;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const sq = n => 'abcdefgh'.indexOf(n[0]) + (8 - n[1]) * 8, mv = n => sq(n) + sq(n.slice(2)) * 64 + (n[4] ? ' nbrq'.indexOf(n[4]) + 1 : 0) * 4096;
const name = m => 'abcdefgh'[m & 7] + (8 - (m >> 3 & 7)) + 'abcdefgh'[m >> 6 & 7] + (8 - (m >> 9 & 7)) + (m >> 12 ? ' nbrq'[(m >> 12) - 1] : '');
function fen(f) {
  const [b, t, c, e, h] = f.split(' '), s = G.create();
  s.board = [...b.replaceAll('/', '').replace(/\d/g, d => '.'.repeat(+d))].map(x => (x === '.' ? 0 : ' pnbrqk'.indexOf(x.toLowerCase()) + (x === x.toLowerCase() ? 8 : 0)));
  s.turn = t === 'b' ? 1 : 0; s.castle = 'KQkq'.split('').reduce((n, x, i) => n | (c.includes(x) ? 1 << i : 0), 0); s.ep = e === '-' || !e ? -1 : sq(e); s.half = +h || 0; s.seen = {}; s.check = G.position(s).inCheck();
  return s;
}
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0';
const play = (a, b, cap = 300) => { const s = G.create(); let n = 0; while (!s.result && n++ < cap) { const m = G.think(s, s.turn ? b : a, rnd); assert(G.legal(s, m)); G.apply(s, m); } return s.result || { winner: -1, why: 'Abbruch' }; };
const duel = (hi, lo, n, o = 0) => { let p = 0; const e = []; for (let i = o; i < n + o; i++) { const r = i % 2 ? play(lo, hi) : play(hi, lo); p += r.winner < 0 ? 0.5 : r.winner === i % 2 ? 1 : 0; e.push(r.winner < 0 ? r.why : r.winner === i % 2 ? '+' : '-'); } console.log(' ', e.join(' ')); return p / n; };
if (process.argv[2]) { seed += +process.argv[3] || 0; console.log('schwer gegen mittel', duel(3, 2, +process.argv[2], +process.argv[3] || 0)); process.exit(); }

// Veröffentlichte Perft-Zahlen: prüfen Rochade, En passant, Umwandlung, Fesselungen und Schach vollständig
const perft = (p, d) => { let n = 0; for (const m of p.pseudo()) if (p.make(m)) { n += d > 1 ? perft(p, d - 1) : 1; p.unmake(); } return n; };
for (const [f, want] of [
  [START, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0', [14, 191, 2812, 43238, 674624]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0', [6, 264, 9467, 422333]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1', [44, 1486, 62379]],
]) { const p = G.position(fen(f)), h = p.h1; want.forEach((n, i) => assert.equal(perft(p, i + 1), n, f + ' ' + (i + 1))); assert.equal(p.h1, h); }

// Regeln über die Spielschnittstelle
const run = (...ms) => replay('chess', ms.map(mv));
assert.deepEqual(run('f2f3', 'e7e5', 'g2g4', 'd8h4').result, { winner: 1, why: 'mate' });
for (const bad of [['e2e5'], ['e7e5'], ['e1e2'], ['e2e4', 'e7e5', 'e1g1']]) assert.equal(run(...bad), null);
for (const bad of [[null], ['e2e4'], [-1], [1.5], [mv('e2e4') + 5 * 4096], [1e9]]) assert.equal(replay('chess', bad), null, JSON.stringify(bad));
let s = run('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1'); assert(s.board[62] === 6 && s.board[61] === 4 && !s.board[63] && s.castle === 12); assert.deepEqual(s.rook, { from: 63, to: 61 });
s = run('e2e4', 'a7a6', 'e4e5', 'd7d5'); assert.equal(s.ep, sq('d6')); assert(G.apply(s, mv('e5d6'))); assert(!s.board[sq('d5')] && s.gone.cell === sq('d5'));
s = run('e2e4', 'a7a6', 'e4e5', 'd7d5', 'a2a3', 'a6a5'); assert(!G.legal(s, mv('e5d6')));
s = fen('8/P6k/8/8/8/8/8/K7 w - - 0'); assert(!G.legal(s, mv('a7a8'))); assert.equal(G.moves(s).filter(m => m >> 12).length, 4); G.apply(s, mv('a7a8n')); assert.equal(s.result.why, 'material');
s = fen('7k/5Q2/8/8/8/8/8/K7 w - - 0'); G.apply(s, mv('f7g6')); assert.deepEqual(s.result, { winner: -1, why: 'stalemate' });
s = fen('8/7k/8/8/8/8/8/KR6 w - - 99'); G.apply(s, mv('b1b2')); assert.equal(s.result.why, 'fifty');
s = run('g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'); assert.equal(s.result, null); G.apply(s, mv('f6g8')); assert.equal(s.result.why, 'repeat');
for (const [f, dead] of [['k7/8/8/8/8/8/8/KN6', 1], ['kb6/8/8/8/8/8/8/K1B5', 1], ['kb6/8/8/8/8/8/8/KB6', 0], ['k1b5/8/8/8/8/8/8/KB6', 1], ['k7/8/8/8/8/8/8/KNN5', 0], ['k7/8/8/8/8/8/P7/K7', 0]]) assert.equal(G.position(fen(f + ' w - - 0')).dead(), !!dead, f);
assert.deepEqual(undoFor('chess', [mv('e2e4'), mv('e7e5')], 0), []);

// Zufallspartien: Prüfsumme bleibt stimmig, Nachspielen ergibt dasselbe
const ends = {};
for (let n = 0; n < 60; n++) { const s = G.create(), log = [], p = G.position(s); while (!s.result) { const m = G.moves(s), x = m[Math.floor(rnd() * m.length)]; assert(G.apply(s, x)); log.push(x); p.make(x); assert(p.h1 === p.hash(0) && p.h2 === p.hash(1)); assert.deepEqual([...p.b], s.board); assert(s.board[p.king[0]] === 6 && s.board[p.king[1]] === 14); } ends[s.result.why] = (ends[s.result.why] || 0) + 1; if (n < 4) assert.deepEqual(replay('chess', log), s); }
console.log('Enden', ends);

// Computer: erzwungene Matts (jede Lösung zählt, solange das Matt gleich schnell kommt)
for (const [f, n] of [['6k1/5ppp/8/8/8/8/8/K2R4 w - - 0', 1], ['r5rk/5p1p/5R2/4B3/8/8/7P/7K w - - 0', 3], ['r1bq2r1/b4pk1/p1pp1p2/1p2pP2/1P2P1PB/3P4/1PPQ2P1/R3K2R w - - 0', 2], ['kbK5/pp6/1P6/8/8/8/8/R7 w - - 0', 2]]) { const r = G.search(fen(f), 12, 6000); console.log('Matt in', n, name(r.move), 'Wert', r.value, 'Tiefe', r.depth); assert.equal(r.value, 100000 - (2 * n - 1), f); }
// Dame oder Turm gegen König wird gewonnen
for (const f of ['8/8/8/3k4/8/8/8/KQ6 w - - 0', '8/8/8/3k4/8/8/8/KR6 w - - 0']) { const s = fen(f); let n = 0; while (!s.result && n++ < 100) G.apply(s, G.search(s, 30, 60).move); console.log('Endspiel', s.result, n); assert.equal(s.result && s.result.why, 'mate'); }
// Gewinnstellung nicht durch Wiederholung verschenken, verlorene Figur sehen
assert.equal(name(G.search(fen('rnb1kbnr/pppp1ppp/8/4p1q1/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0'), 5, 3000).move), 'c1g5');
const v = duel(2, 1, 12); console.log('mittel gegen leicht', v); assert(v > 0.75);
const r = G.search(fen(START), 60, 1000); console.log('Anfang Tiefe', r.depth, r.nodes, name(r.move)); assert(r.depth >= 5);
console.log('ok');
