// node test/ludo.test.js – Regeln, faire Würfel und Computergegner von Ludo
const assert = require('assert');
const nodeCrypto = require('crypto');
require('../js/games/ludo.js'); require('../js/core.js');
const { ludo: G } = globalThis.Games, { replay, undoFor, hash, chain, setup, randomHex } = globalThis.Core;

// Prüfsumme gegen Node
for (const t of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'y'.repeat(200)]) assert.equal(hash(t), nodeCrypto.createHash('sha256').update(t).digest('hex').slice(0, 16), t.length);

const make = (pos, turn = 0, die = null) => { const s = G.create(setup(pos.map(() => ({})), 'x')); s.pos = pos; s.turn = turn; if (die) { s.die = die; s.phase = 'move'; } return s; };
const H = -1;
// Aus dem Haus nur mit 6 und dann Pflicht; Startfeld räumen; eigenes Feld gesperrt
assert.deepEqual(G.moves(make([[H, H, 5, 9], [H, H, H, H]], 0, 6)), [0]);
assert.deepEqual(G.moves(make([[H, 0, 5, 9], [H, H, H, H]], 0, 6)), [1]);
assert.deepEqual(G.moves(make([[H, 0, 3, 9], [H, H, H, H]], 0, 3)), [2, 3]);
assert.deepEqual(G.moves(make([[1, 0, 3, 9], [H, H, H, H]], 0, 3)), [0, 2, 3]);
// Ziel: genau treffen, nicht überspringen
assert.deepEqual(G.moves(make([[38, 41, 43, 42], [H, H, H, H]], 0, 4)), []);
assert.deepEqual(G.moves(make([[38, 41, 43, 5], [H, H, H, H]], 0, 2)), [0, 3]);
assert.deepEqual(G.moves(make([[38, 41, 43, 5], [H, H, H, H]], 0, 1)), [0, 1, 3]);
// Schlagen: zu zweit liegt der andere gegenüber (20 Felder versetzt)
let s = make([[3, H, H, H], [25, 1, H, H]], 0, 2); assert(G.apply(s, 0)); assert.deepEqual(s.hit, { seat: 1, i: 0, from: 25 }); assert(s.pos[1][0] === -1 && s.turn === 1 && s.tries === 1);
s = make([[3, H, H, H], [H, H, H, H]], 0, 2); G.apply(s, 0); assert.equal(s.tries, 3, 'niemand unterwegs: drei Versuche');
s = make([[3, H, H, H], [H, H, 43, 42]], 0, 2); G.apply(s, 0); assert.equal(s.tries, 3); s = make([[3, H, H, H], [H, H, 43, 41]], 0, 2); G.apply(s, 0); assert.equal(s.tries, 1);
s = make([[3, 41, 42, 43], [H, H, H, H]], 0, 6); G.apply(s, 0); assert.equal(s.turn, 0, 'nach einer 6 nochmal');
s = make([[39, 41, 42, 43], [H, H, H, H]], 0, 1); G.apply(s, 0); assert.deepEqual(s.result, { winner: 0 });
assert.equal(undoFor('ludo', ['r'], 0), null);

// Ganze Partien mit allen Tischgrößen
function party(players, choose, seed = randomHex()) {
  const s = G.create(setup(players, seed)), log = [];
  while (!s.result) { const m = choose(s); assert(G.apply(s, m), JSON.stringify([m, s.phase])); log.push(m);
    s.pos.forEach((own, p) => { const set = own.filter(a => a >= 0); assert.equal(new Set(set).size, set.length); });
    const f = s.pos.flatMap((own, p) => own.map(a => G.field(s, p, a)).filter(x => x >= 0)); assert.equal(new Set(f).size, f.length, 'zwei Figuren auf einem Feld'); }
  return { s, log };
}
const dice = Array(6).fill(0), lens = [];
for (const n of [2, 3, 4]) for (let k = 0; k < 150; k++) {
  const players = Array.from({ length: n }, () => ({})), { s, log } = party(players, s => (s.phase === 'move' ? G.moves(s)[0] : 'r' + randomHex()), 'S' + k);
  lens.push(log.length); if (k < 5) assert.deepEqual(replay('ludo', log, setup(players, 'S' + k)), s);
  const c = G.create(setup(players, 'S' + k)); for (const m of log) { G.apply(c, m); if (typeof m === 'string') dice[c.die - 1]++; }
}
const total = dice.reduce((a, b) => a + b), chi = dice.reduce((a, x) => a + (x - total / 6) ** 2 / (total / 6), 0);
console.log('Würfe', total, dice.join(' '), 'Chi²', chi.toFixed(1), '| Einträge je Partie: Mittel', Math.round(lens.reduce((a, b) => a + b) / lens.length), 'max', Math.max(...lens));
assert(chi < 25.7); assert(Math.max(...lens) < 4000);   // 25,7: höchstens 1 von 10000 Läufen schlägt zufällig fehl

// Online: Würfe hängen an der vorab festgelegten Kette
const ch = [chain(500), chain(500)], P = [{ anchor: ch[0].anchor }, { bot: 2 }, { anchor: ch[1].anchor }], T = setup(P), key = s => 'r' + ch[s.turn / 2].at(s.used[s.turn]);
s = G.create(T); assert.equal(s.phase, 'mix'); assert.deepEqual([s.turn, s.mix], [0, [0, 2]]);
for (const bad of ['r', 'r' + randomHex(), 'r' + ch[1].at(0), 'r' + ch[0].at(1), 0, 'b1', 'h0', 'b3', null, 'roll', 'r' + ch[0].at(0).toUpperCase() + 'x']) assert(!G.apply(s, bad), String(bad));
assert(G.apply(s, key(s))); assert.equal(s.turn, 2); assert(G.apply(s, key(s))); assert(s.phase === 'roll' && s.turn === 0 && s.die === null);
assert(!G.apply(s, 'r' + ch[0].at(0)), 'verbrauchtes Glied');
const game = party(P, s => (s.phase === 'move' ? G.think(s, s.bots[s.turn] || 2) : s.bots[s.turn] ? 'r' : key(s)), '');
assert.deepEqual(replay('ludo', game.log, T), game.s);
const i = game.log.findIndex((m, k) => k > 9 && typeof m === 'number'); const forged = game.log.slice(0, i + 4); forged[2] = 'r' + randomHex(); assert.equal(replay('ludo', forged, T), null);
// Spieler geht und kommt wieder: Kette läuft danach weiter
s = G.create(T); G.apply(s, key(s)); G.apply(s, key(s)); assert(G.apply(s, 'b0')); assert(!G.apply(s, 'b0')); assert(!G.apply(s, key(s))); assert(G.apply(s, 'r')); assert(G.apply(s, 'h0')); assert.equal(s.used[0], 1);
while (s.turn !== 0 || s.phase !== 'roll') G.apply(s, s.phase === 'move' ? G.moves(s)[0] : s.bots[s.turn] ? 'r' : key(s)); assert(G.apply(s, key(s)));

// Stärken: Sieganteil zu zweit, Anfang wechselt
const duel = (a, b, n) => { let w = 0; for (let k = 0; k < n; k++) { const first = k % 2, lv = first ? [b, a] : [a, b]; const { s } = party([{}, {}], s => G.think(s, lv[s.turn]), 'D' + k); if (s.result.winner === first) w++; } return w / n; };
const v21 = duel(2, 1, 600), v32 = duel(3, 2, 600); console.log('mittel gegen leicht', v21, 'schwer gegen mittel', v32); assert(v21 > 0.55 && v32 > 0.5);
console.log('ok');
