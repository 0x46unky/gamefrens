// Schach: Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Feld = Reihe * 8 + Spalte von oben links (a8 = 0, h1 = 63). Platz 0 steht unten und beginnt (sonst "Weiß").
// Figur: 0 leer, sonst Art (1 Bauer, 2 Springer, 3 Läufer, 4 Turm, 5 Dame, 6 König) + 8 für Platz 1.
// Zug = von + nach * 64 + Umwandlung * 4096 (Art der neuen Figur).
(root => {
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
  const steps = list => Array.from({ length: 64 }, (_, c) => list.map(([r, f]) => [(c >> 3) + r, (c & 7) + f]).filter(([r, f]) => r >= 0 && r < 8 && f >= 0 && f < 8).map(([r, f]) => r * 8 + f));
  const KNIGHT = steps([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]);
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];   // 0–3 gerade, 4–7 schräg
  const KING = steps(DIRS);
  const RAYS = Array.from({ length: 64 }, (_, c) => DIRS.map(([dr, df]) => {
    const ray = [];
    for (let r = (c >> 3) + dr, f = (c & 7) + df; r >= 0 && r < 8 && f >= 0 && f < 8; r += dr, f += df) ray.push(r * 8 + f);
    return ray;
  }));
  const HITS = [0, 1].map(s => steps(s ? [[1, -1], [1, 1]] : [[-1, -1], [-1, 1]]));  // Felder, die ein Bauer angreift
  // Rochaderechte: 1 kurz, 2 lang für Platz 0, 4 kurz, 8 lang für Platz 1. Bewegt sich etwas von/nach hier, erlischt das Recht.
  const KEEP = new Array(64).fill(15);
  KEEP[60] = 12; KEEP[63] = 14; KEEP[56] = 13; KEEP[4] = 3; KEEP[7] = 11; KEEP[0] = 7;

  let seed = 20260101;
  const rnd32 = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return seed ^ (seed >>> 13); };
  const Z = [0, 1].map(() => ({ piece: Int32Array.from({ length: 1024 }, rnd32), castle: Int32Array.from({ length: 16 }, rnd32), ep: Int32Array.from({ length: 64 }, rnd32), turn: rnd32() }));

  // ---------- Stellung ----------
  /** Veränderliche Stellung mit Ausführen und Zurücknehmen; Grundlage für Regeln und Suche. */
  class Position {
    constructor(board, turn, castle, ep, half) {
      this.b = Int8Array.from(board);
      this.turn = turn; this.castle = castle; this.ep = ep; this.half = half;
      this.king = [this.b.indexOf(K), this.b.indexOf(K + 8)];
      this.stack = [];
      this.h1 = this.hash(0); this.h2 = this.hash(1);
    }
    hash(i) {
      const z = Z[i];
      let h = z.castle[this.castle] ^ (this.turn ? z.turn : 0) ^ (this.ep >= 0 ? z.ep[this.ep] : 0);
      this.b.forEach((v, c) => { if (v) h ^= z.piece[c * 16 + v]; });
      return h;
    }
    mix(c, v) { this.h1 ^= Z[0].piece[c * 16 + v]; this.h2 ^= Z[1].piece[c * 16 + v]; }

    /** Wird Feld c von Seite s angegriffen? */
    attacked(c, s) {
      const b = this.b, o = s * 8;
      for (const x of HITS[1 - s][c]) if (b[x] === P + o) return true;
      for (const x of KNIGHT[c]) if (b[x] === N + o) return true;
      const rays = RAYS[c];
      for (let d = 0; d < 8; d++) {
        const ray = rays[d], slider = (d < 4 ? R : B) + o;
        for (let i = 0; i < ray.length; i++) {
          const v = b[ray[i]];
          if (!v) continue;
          if (v === slider || v === Q + o || (i === 0 && v === K + o)) return true;
          break;
        }
      }
      return false;
    }
    inCheck() { return this.attacked(this.king[this.turn], 1 - this.turn); }

    /** Züge ohne Rücksicht auf den eigenen König; mit takes nur Schlagzüge und Umwandlungen zur Dame. */
    pseudo(takes = false) {
      const { b, turn } = this, out = [], enemy = v => v && v >> 3 !== turn;
      for (let a = 0; a < 64; a++) {
        const v = b[a];
        if (!v || v >> 3 !== turn) continue;
        const type = v & 7;
        if (type === P) {
          const d = turn ? 8 : -8, last = turn ? 6 : 1, row = a >> 3;
          const add = c => { if (row === last) for (const q of takes ? [Q] : [Q, N, R, B]) out.push(a | c << 6 | q << 12); else out.push(a | c << 6); };
          if (!b[a + d]) {
            if (!takes || row === last) add(a + d);
            if (!takes && row === (turn ? 1 : 6) && !b[a + 2 * d]) out.push(a | (a + 2 * d) << 6);
          }
          for (const c of HITS[turn][a]) if (enemy(b[c]) || c === this.ep) add(c);
        } else if (type === N || type === K) {
          for (const c of (type === N ? KNIGHT : KING)[a]) if (b[c] ? enemy(b[c]) : !takes) out.push(a | c << 6);
          if (type === K && !takes) {
            const right = this.castle >> (turn * 2);
            if (right & 3 && !this.attacked(a, 1 - turn)) {
              if (right & 1 && !b[a + 1] && !b[a + 2] && !this.attacked(a + 1, 1 - turn)) out.push(a | (a + 2) << 6);
              if (right & 2 && !b[a - 1] && !b[a - 2] && !b[a - 3] && !this.attacked(a - 1, 1 - turn)) out.push(a | (a - 2) << 6);
            }
          }
        } else {
          for (let d = type === B ? 4 : 0; d < (type === R ? 4 : 8); d++) for (const c of RAYS[a][d]) {
            if (b[c]) { if (enemy(b[c])) out.push(a | c << 6); break; }
            if (!takes) out.push(a | c << 6);
          }
        }
      }
      return out;
    }

    /** Zug ausführen. false (und nichts verändert), wenn der eigene König danach im Schach steht. */
    make(m) {
      const { b, turn } = this, a = m & 63, c = m >> 6 & 63, v = b[a], type = v & 7;
      const x = type === P && c === this.ep ? c + (turn ? -8 : 8) : c, taken = b[x];
      this.stack.push(m, taken, this.castle, this.ep, this.half, this.h1, this.h2);
      if (taken) { b[x] = 0; this.mix(x, taken); }
      const w = m >> 12 ? (m >> 12) + turn * 8 : v;
      b[a] = 0; b[c] = w;
      this.mix(a, v); this.mix(c, w);
      if (type === K) {
        this.king[turn] = c;
        if (Math.abs(c - a) === 2) { const from = c > a ? a + 3 : a - 4, to = (a + c) / 2, r = b[from]; b[from] = 0; b[to] = r; this.mix(from, r); this.mix(to, r); }
      }
      const castle = this.castle & KEEP[a] & KEEP[c];
      let ep = -1;
      // En passant nur merken, wenn dort wirklich ein gegnerischer Bauer steht
      if (type === P && Math.abs(c - a) === 16) for (const n of HITS[turn][(a + c) / 2]) if ((n >> 3) === (c >> 3) && b[n] === P + (1 - turn) * 8) ep = (a + c) / 2;
      this.h1 ^= Z[0].castle[this.castle] ^ Z[0].castle[castle] ^ Z[0].turn ^ (this.ep >= 0 ? Z[0].ep[this.ep] : 0) ^ (ep >= 0 ? Z[0].ep[ep] : 0);
      this.h2 ^= Z[1].castle[this.castle] ^ Z[1].castle[castle] ^ Z[1].turn ^ (this.ep >= 0 ? Z[1].ep[this.ep] : 0) ^ (ep >= 0 ? Z[1].ep[ep] : 0);
      this.castle = castle; this.ep = ep;
      this.half = taken || type === P ? 0 : this.half + 1;
      this.turn = 1 - turn;
      if (this.attacked(this.king[turn], 1 - turn)) { this.unmake(); return false; }
      return true;
    }
    unmake() {
      const s = this.stack, b = this.b;
      this.h2 = s.pop(); this.h1 = s.pop(); this.half = s.pop(); this.ep = s.pop(); this.castle = s.pop();
      const taken = s.pop(), m = s.pop(), turn = this.turn = 1 - this.turn, a = m & 63, c = m >> 6 & 63, v = m >> 12 ? P + turn * 8 : b[c], type = v & 7;
      b[a] = v; b[c] = 0;
      if (taken) b[type === P && c === this.ep ? c + (turn ? -8 : 8) : c] = taken;
      if (type === K) {
        this.king[turn] = a;
        if (Math.abs(c - a) === 2) { const from = c > a ? a + 3 : a - 4, to = (a + c) / 2; b[from] = b[to]; b[to] = 0; }
      }
    }
    legal() { return this.pseudo().filter(m => { if (!this.make(m)) return false; this.unmake(); return true; }); }

    /** Reicht das Material auf keiner Seite mehr zum Matt? */
    dead() {
      const minor = [];
      for (let c = 0; c < 64; c++) { const t = this.b[c] & 7; if (!t || t === K) continue; if (t !== N && t !== B) return false; minor.push([t, (c >> 3) + c & 1]); }
      return minor.length < 2 || minor.every(([t, color]) => t === B && color === minor[0][1]);
    }
  }

  // ---------- Regeln ----------
  /** result: null oder { winner: 0 | 1 | -1, why: 'mate' | 'stalemate' | 'repeat' | 'fifty' | 'material' } */
  function create() {
    const back = [R, N, B, Q, K, B, N, R], board = [...back.map(t => t + 8), ...Array(8).fill(P + 8), ...Array(32).fill(0), ...Array(8).fill(P), ...back];
    const s = { board, turn: 0, castle: 15, ep: -1, half: 0, from: null, last: null, gone: null, rook: null, check: false, seen: {}, result: null };
    s.seen[key(s)] = 1;
    return s;
  }
  const position = s => new Position(s.board, s.turn, s.castle, s.ep, s.half);
  const key = s => [s.board.map(v => v.toString(16)).join(''), s.turn, s.castle, s.ep].join(' ');
  const moves = s => (s.result ? [] : position(s).legal());
  const legal = (s, m) => Number.isInteger(m) && moves(s).includes(m);

  /** Zug ausführen (verändert s). false, wenn er nicht erlaubt ist. */
  function apply(s, m) {
    if (!legal(s, m)) return false;
    const p = position(s), a = m & 63, c = m >> 6 & 63, type = s.board[a] & 7;
    const x = type === P && c === s.ep ? c + (s.turn ? -8 : 8) : c;
    s.gone = s.board[x] ? { cell: x, piece: s.board[x] } : null;
    s.rook = type === K && Math.abs(c - a) === 2 ? { from: c > a ? a + 3 : a - 4, to: (a + c) / 2 } : null;
    s.from = a; s.last = c;
    const mover = s.turn;
    p.make(m);
    s.board = Array.from(p.b); s.turn = p.turn; s.castle = p.castle; s.half = p.half;
    const next = p.legal();
    // En passant zählt nur, wenn der Zug wirklich erlaubt ist (wichtig für die Stellungswiederholung)
    s.ep = p.ep >= 0 && next.some(k => (k >> 6 & 63) === p.ep && (s.board[k & 63] & 7) === P) ? p.ep : -1;
    s.check = p.inCheck();
    if (!s.half) s.seen = {};
    const k = key(s);
    s.seen[k] = (s.seen[k] || 0) + 1;
    if (!next.length) s.result = s.check ? { winner: mover, why: 'mate' } : { winner: -1, why: 'stalemate' };
    else if (p.dead()) s.result = { winner: -1, why: 'material' };
    else if (s.seen[k] >= 3) s.result = { winner: -1, why: 'repeat' };
    else if (s.half >= 100) s.result = { winner: -1, why: 'fifty' };
    return true;
  }

  // ---------- Bewertung ----------
  const WORTH = [0, 100, 320, 335, 500, 950, 0], PHASE = [0, 0, 1, 1, 2, 4, 0];
  const mid = c => 3.5 - Math.max(Math.abs((c & 7) - 3.5), Math.abs((c >> 3) - 3.5));   // 0 Rand … 3 Mitte
  // Feldwerte aus Sicht von Platz 0 für Mittelspiel (0) und Endspiel (1)
  const SQUARE = [0, 1].map(end => Array.from({ length: 7 }, (_, t) => Int16Array.from({ length: 64 }, (_, c) => {
    const f = c & 7, up = 7 - (c >> 3), center = f === 3 || f === 4;
    if (t === P) return end ? up * 8 : up * 3 + (center ? [0, -18, 8, 22, 26, 20, 10, 0][up] : f === 2 && up === 3 ? 10 : 0);
    if (t === N) return mid(c) * 11 - 20 - (up ? 0 : 8);
    if (t === B) return mid(c) * 5 - (up ? 0 : 14);
    if (t === R) return (up === 6 ? 18 : 0) + (end || up ? 0 : center ? 6 : 0);
    if (t === Q) return end ? mid(c) * 6 : mid(c) * 2 - (up > 2 ? 4 : 0);
    if (t === K) return end ? mid(c) * 14 - 20 : up ? -20 - up * 18 : [22, 32, 16, -8, 0, -8, 34, 22][f];
    return 0;
  })));

  /** Bewertung aus Sicht des Spielers am Zug. */
  function evaluate(p) {
    const b = p.b, mg = [0, 0], eg = [0, 0], pawns = [new Int8Array(10), new Int8Array(10)], front = [new Int8Array(10), new Int8Array(10)].map((a, s) => a.fill(s ? 0 : 7)), bishops = [0, 0], heavy = [0, 0];
    let phase = 0;
    for (let c = 0; c < 64; c++) if ((b[c] & 7) === P) {
      const s = b[c] >> 3, f = (c & 7) + 1, r = c >> 3;
      pawns[s][f]++;
      front[s][f] = s ? Math.max(front[s][f], r) : Math.min(front[s][f], r);
    }
    for (let c = 0; c < 64; c++) {
      const v = b[c];
      if (!v) continue;
      const s = v >> 3, t = v & 7, q = s ? c ^ 56 : c, f = (c & 7) + 1;
      let m = WORTH[t] + SQUARE[0][t][q], e = WORTH[t] + SQUARE[1][t][q];
      phase += PHASE[t];
      if (t === P) {
        if (!pawns[s][f - 1] && !pawns[s][f + 1]) { m -= 10; e -= 14; }
        if (pawns[s][f] > 1) { m -= 7; e -= 14; }
        // Freibauer: kein gegnerischer Bauer mehr davor, auch nicht nebenan
        let free = true;
        for (let r = q - 8; r >= 0 && free; r -= 8) for (let k = -1; k <= 1; k++) { const g = (r & 7) + k; if (g >= 0 && g < 8 && b[s ? (r - (r & 7) + g) ^ 56 : r - (r & 7) + g] === P + (1 - s) * 8) free = false; }
        if (free) { const up = 7 - (q >> 3); m += up * up * 2; e += up * up * 4; }
      } else if (t === B || t === R) {
        let n = 0;
        for (let d = t === B ? 4 : 0; d < (t === B ? 8 : 4); d++) for (const x of RAYS[c][d]) { n++; if (b[x]) break; }
        m += n * 3 - 15; e += n * 3 - 15;
        if (t === B) bishops[s]++;
        else if (!pawns[s][f]) m += pawns[1 - s][f] ? 10 : 20;
      } else if (t === K) {
        for (const x of KING[c]) if (b[x] === P + s * 8) m += 9;
      }
      if (t !== K && t !== P) heavy[s] += WORTH[t];
      mg[s] += m; eg[s] += e;
    }
    for (const s of [0, 1]) {
      if (bishops[s] > 1) { mg[s] += 25; eg[s] += 40; }
      // Gegner hat nur noch den König: an den Rand treiben und den eigenen König heranführen
      if (heavy[s] >= 500 && !heavy[1 - s] && !pawns[1 - s].some(Boolean)) {
        const [x, y] = [p.king[1 - s], p.king[s]];
        eg[s] += (3 - mid(x)) * 25 + (7 - Math.max(Math.abs((x & 7) - (y & 7)), Math.abs((x >> 3) - (y >> 3)))) * 12;
      }
    }
    phase = Math.min(24, phase);
    const v = Math.round(((mg[0] - mg[1]) * phase + (eg[0] - eg[1]) * (24 - phase)) / 24);
    return (p.turn ? -v : v) + 8;
  }

  // ---------- Suche ----------
  const WIN = 100000, BITS = 19;
  let table = null;
  /** Alpha-Beta-Suche: schrittweise tiefer, Zugtabelle, Ruhesuche, Nullzug, verkürzte Suche für späte Züge. */
  function search(s, maxDepth, ms) {
    const p = position(s), end = Date.now() + ms, mask = (1 << BITS) - 1;
    table = table || { key: new Int32Array(mask + 1), move: new Int32Array(mask + 1), val: new Int32Array(mask + 1), dep: new Int8Array(mask + 1), kind: new Int8Array(mask + 1) };
    table.kind.fill(0);
    const T = table, killers = [], hist = new Int32Array(16 * 64);
    let nodes = 0, stop = false;
    // Frühere Stellungen der Partie, um Wiederholungen zu erkennen
    const past = Object.keys(s.seen).map(k => { const [bd, turn, castle, ep] = k.split(' '); const q = new Position([...bd].map(x => parseInt(x, 16)), +turn, +castle, +ep, 0); return [q.h1, q.h2]; });
    const path = [];
    const known = () => { for (let i = path.length - 2; i >= 0; i -= 2) if (path[i] === p.h1 && path[i + 1] === p.h2) return true; return past.some(([a, b]) => a === p.h1 && b === p.h2); };

    function order(list, first, ply) {
      const b = p.b, k = killers[ply] || [], score = list.map(m => {
        if (m === first) return 1e9;
        const taken = b[m >> 6 & 63] & 7;
        if (taken || m >> 12) return 1e7 + taken * 100 + (m >> 12) * 90 - (b[m & 63] & 7);
        if (m === k[0]) return 9e6;
        if (m === k[1]) return 8e6;
        return hist[b[m & 63] * 64 + (m >> 6 & 63)];
      });
      return i => {                       // nächstbesten Zug nach vorn holen
        let j = i;
        for (let n = i + 1; n < list.length; n++) if (score[n] > score[j]) j = n;
        const m = list[j], v = score[j]; list[j] = list[i]; score[j] = score[i]; list[i] = m; score[i] = v;
        return m;
      };
    }
    const timeUp = () => { if ((++nodes & 1023) === 0 && Date.now() > end) stop = true; return stop; };

    /** Ruhesuche: nur noch Schlagzüge, bis nichts mehr hängt. */
    function quiet(alpha, beta, ply) {
      if (timeUp()) return 0;
      const base = evaluate(p);
      if (base >= beta || ply > 90) return base;
      let best = base;
      if (base > alpha) alpha = base;
      const list = p.pseudo(true), next = order(list, -1, ply);
      for (let i = 0; i < list.length; i++) {
        const m = next(i);
        if (base + WORTH[p.b[m >> 6 & 63] & 7] + (m >> 12 ? 850 : 0) + 200 < alpha) continue;
        if (!p.make(m)) continue;
        const v = -quiet(-beta, -alpha, ply + 1);
        p.unmake();
        if (stop) return 0;
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      return best;
    }

    function nega(depth, alpha, beta, ply, nullOk) {
      if (timeUp()) return 0;
      if (p.half >= 100 || known()) return 0;
      const check = p.inCheck();
      if (check) depth++;
      if (depth <= 0 || ply > 90) return quiet(alpha, beta, ply);
      const slot = p.h1 & mask;
      let first = -1;
      if (T.kind[slot] && T.key[slot] === p.h2) {
        first = T.move[slot];
        let v = T.val[slot];                    // Matt ist ab dieser Stellung gezählt gespeichert
        if (v > WIN - 500) v -= ply; else if (v < 500 - WIN) v += ply;
        const k = T.kind[slot];
        if (T.dep[slot] >= depth && (k === 1 || (k === 2 && v >= beta) || (k === 3 && v <= alpha))) return v;
      }
      path.push(p.h1, p.h2);
      if (nullOk && !check && depth >= 3 && Math.abs(beta) < WIN - 500 && p.b.some(v => v && v >> 3 === p.turn && (v & 7) > P && (v & 7) < K) && evaluate(p) >= beta) {
        const { ep, h1, h2 } = p;               // Nullzug: Ist die Stellung selbst ohne eigenen Zug zu gut?
        p.turn = 1 - p.turn; p.ep = -1; p.h1 ^= Z[0].turn ^ (ep >= 0 ? Z[0].ep[ep] : 0); p.h2 ^= Z[1].turn ^ (ep >= 0 ? Z[1].ep[ep] : 0);
        const v = -nega(depth - 3, -beta, 1 - beta, ply + 1, false);
        p.turn = 1 - p.turn; p.ep = ep; p.h1 = h1; p.h2 = h2;
        if (stop || v >= beta) { path.length -= 2; return stop ? 0 : beta; }
      }
      const a0 = alpha, list = p.pseudo(), next = order(list, first, ply);
      let best = -Infinity, bestMove = -1, n = 0;
      for (let i = 0; i < list.length; i++) {
        const m = next(i), calm = !p.b[m >> 6 & 63] && !(m >> 12), h = p.b[m & 63] * 64 + (m >> 6 & 63);
        if (!p.make(m)) continue;
        n++;
        let v;
        if (n === 1) v = -nega(depth - 1, -beta, -alpha, ply + 1, true);
        else {
          const less = calm && !check && depth >= 3 && n > 4 ? (n > 14 && depth > 4 ? 2 : 1) : 0;
          v = -nega(depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
          if (v > alpha && (less || v < beta)) v = -nega(depth - 1, -beta, -alpha, ply + 1, true);
        }
        p.unmake();
        if (stop) break;
        if (v > best) { best = v; bestMove = m; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) {
          if (calm) { const k = killers[ply] || (killers[ply] = []); if (k[0] !== m) { k[1] = k[0]; k[0] = m; } hist[h] += depth * depth; }
          break;
        }
      }
      path.length -= 2;
      if (stop) return 0;
      if (!n) return check ? ply - WIN : 0;
      T.key[slot] = p.h2; T.move[slot] = bestMove; T.dep[slot] = depth;
      T.kind[slot] = best >= beta ? 2 : best <= a0 ? 3 : 1;
      T.val[slot] = best > WIN - 500 ? best + ply : best < 500 - WIN ? best - ply : best;
      return best;
    }

    let list = p.legal(), value = 0, reached = 0;
    { const next = order(list, -1, 0); for (let i = 0; i < list.length; i++) next(i); }
    if (list.length > 1) for (let depth = 1; depth <= maxDepth && !stop; depth++) {
      let alpha = -Infinity, best = -1;
      path.push(p.h1, p.h2);
      for (let i = 0; i < list.length; i++) {
        p.make(list[i]);
        let v = -nega(depth - 1, i ? -alpha - 1 : -Infinity, i ? -alpha : Infinity, 1, true);
        if (i && v > alpha && !stop) v = -nega(depth - 1, -Infinity, -alpha, 1, true);
        p.unmake();
        if (stop) break;
        if (v > alpha) { alpha = v; best = i; }
      }
      path.length = 0;
      if (best >= 0) { value = alpha; list.unshift(...list.splice(best, 1)); }  // auch eine angefangene Tiefe zählt: der bisher beste Zug kam zuerst
      if (!stop) reached = depth;
      if (Math.abs(value) > WIN - 500) break;
    }
    return { move: list[0], value, depth: reached, nodes };
  }

  // ---------- Computergegner ----------
  const sq = n => 'abcdefgh'.indexOf(n[0]) + (8 - n[1]) * 8;
  const FIRST = ['e2e4', 'e2e4', 'd2d4', 'd2d4', 'g1f3', 'c2c4'], REPLY = { e4: ['e7e5', 'e7e5', 'c7c5', 'e7e6', 'c7c6'], d4: ['d7d5', 'g8f6'], f3: ['d7d5', 'g8f6'], c4: ['e7e5', 'g8f6'] };
  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. */
  function think(s, level, random = Math.random) {
    const any = list => list[Math.floor(random() * list.length)], code = n => sq(n) + sq(n.slice(2)) * 64;
    // Erster Zug: gängige Eröffnungen zur Abwechslung
    const start = create().board;
    if (level > 1 && s.board.filter(Boolean).length === 32) {
      const diff = s.board.map((v, c) => (v !== start[c] ? c : -1)).filter(c => c >= 0);
      if (!diff.length && !s.turn) return code(any(FIRST));
      if (diff.length === 2 && s.turn) { const book = REPLY['abcdefgh'[s.last & 7] + (8 - (s.last >> 3))]; if (book) return code(any(book)); }
    }
    if (level >= 3) return search(s, 60, 1000).move;
    if (level === 2) return random() < 0.06 ? any(moves(s)) : search(s, 2, 1000).move;
    return random() < 0.4 ? any(moves(s)) : search(s, 1, 1000).move;
  }

  root.Games = root.Games || {};
  root.Games.chess = { id: 'chess', seats: 2, create, legal, moves, apply, think, search, position, key };
})(typeof self !== 'undefined' ? self : globalThis);
