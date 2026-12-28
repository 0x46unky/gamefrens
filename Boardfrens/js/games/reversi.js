// Reversi: Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Feld = Reihe * 8 + Spalte, von oben links. Zug = Feld. Kann der Gegner nicht ziehen, bleibt man am Zug (passed = wer aussetzt).
(root => {
  const DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];
  // Für jedes Feld die Strahlen in alle Richtungen, die mindestens zwei Felder lang sind
  const RAYS = Array.from({ length: 64 }, (_, c) => DIRS.map(d => {
    const ray = [];
    for (let a = c, b = c + d; b >= 0 && b < 64 && Math.abs((b & 7) - (a & 7)) <= 1; a = b, b += d) ray.push(b);
    return ray;
  }).filter(r => r.length > 1));

  // ---------- Regeln ----------
  /** result: null oder { winner: 0 | 1 | -1 } */
  function create() {
    const board = new Array(64).fill(-1);
    board[27] = board[36] = 1; board[28] = board[35] = 0;
    return { board, turn: 0, last: null, flipped: [], passed: -1, result: null };
  }
  /** Steine, die p mit einem Zug auf c umdreht. */
  function flips(board, c, p) {
    const out = [];
    if (board[c] >= 0) return out;
    for (const ray of RAYS[c]) {
      let k = 0;
      while (k < ray.length && board[ray[k]] === 1 - p) k++;
      if (k && k < ray.length && board[ray[k]] === p) for (let i = 0; i < k; i++) out.push(ray[i]);
    }
    return out;
  }
  const movesOf = (board, p) => { const out = []; for (let c = 0; c < 64; c++) if (flips(board, c, p).length) out.push(c); return out; };
  const moves = s => (s.result ? [] : movesOf(s.board, s.turn));
  const legal = (s, m) => !s.result && Number.isInteger(m) && m >= 0 && m < 64 && flips(s.board, m, s.turn).length > 0;
  const count = (s, p) => s.board.reduce((n, x) => n + (x === p), 0);

  /** Zug ausführen (verändert s). false, wenn er nicht erlaubt ist. */
  function apply(s, m) {
    if (!legal(s, m)) return false;
    const p = s.turn;
    s.flipped = flips(s.board, m, p);
    for (const c of s.flipped) s.board[c] = p;
    s.board[m] = p;
    s.last = m;
    s.passed = -1;
    if (movesOf(s.board, 1 - p).length) s.turn = 1 - p;
    else if (movesOf(s.board, p).length) s.passed = 1 - p;
    else { const d = count(s, 0) - count(s, 1); s.result = { winner: d > 0 ? 0 : d < 0 ? 1 : -1 }; }
    return true;
  }

  // ---------- Computergegner ----------
  // Reihenfolge der Suche: Ecken zuerst, Felder neben den Ecken zuletzt
  const RANK = [9, 1, 7, 6, 6, 7, 1, 9, 1, 0, 3, 3, 3, 3, 0, 1, 7, 3, 5, 4, 4, 5, 3, 7, 6, 3, 4, 2, 2, 4, 3, 6];
  const rank = c => RANK[c < 32 ? c : 63 - c];
  const ORDER = [...Array(64).keys()].sort((a, b) => rank(b) - rank(a));
  const CORNERS = [[0, 1, 8, 9], [7, 6, 15, 14], [56, 57, 48, 49], [63, 62, 55, 54]];
  const WIN = 100000, BITS = 18;
  const final = d => (d > 0 ? WIN + d : d < 0 ? d - WIN : 0);   // Endstand: Hauptsache gewinnen, dann möglichst hoch

  /** Alpha-Beta-Suche mit schrittweiser Vertiefung; gegen Ende rechnet sie bis zum letzten Feld. */
  function search(s, maxDepth, ms) {
    const b = Int8Array.from(s.board);
    let seed = 99, h1 = 0, h2 = 0, nodes = 0, stop = false;
    const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return seed ^ (seed >>> 13); };
    const z1 = Int32Array.from({ length: 128 }, rnd), z2 = Int32Array.from({ length: 128 }, rnd);
    const mask = (1 << BITS) - 1;
    const tKey = new Int32Array(mask + 1), tVal = new Int32Array(mask + 1), tDep = new Int8Array(mask + 1), tKind = new Int8Array(mask + 1), tMove = new Int8Array(mask + 1);
    b.forEach((p, c) => { if (p >= 0) { h1 ^= z1[c * 2 + p]; h2 ^= z2[c * 2 + p]; } });

    const can = (c, p) => {
      const rays = RAYS[c];
      for (let r = 0; r < rays.length; r++) {
        const ray = rays[r];
        if (b[ray[0]] !== 1 - p) continue;
        for (let k = 1; k < ray.length; k++) { const x = b[ray[k]]; if (x === p) return true; if (x < 0) break; }
      }
      return false;
    };
    const flip = (c, p) => { b[c] = p; h1 ^= z1[c * 2] ^ z1[c * 2 + 1]; h2 ^= z2[c * 2] ^ z2[c * 2 + 1]; };
    function put(c, p) {
      const f = flips(b, c, p);
      for (const x of f) flip(x, p);
      b[c] = p; h1 ^= z1[c * 2 + p]; h2 ^= z2[c * 2 + p];
      return f;
    }
    function take(c, p, f) {
      b[c] = -1; h1 ^= z1[c * 2 + p]; h2 ^= z2[c * 2 + p];
      for (const x of f) flip(x, 1 - p);
    }
    const diff = p => { let d = 0; for (let c = 0; c < 64; c++) d += b[c] < 0 ? 0 : b[c] === p ? 1 : -1; return d; };

    /** Bewertung für p: Ecken, Beweglichkeit, wenige offen liegende Steine. */
    function rate(p) {
      let v = 0, mob = 0, open = 0;
      for (let c = 0; c < 64; c++) {
        if (b[c] >= 0) continue;
        if (can(c, p)) mob++;
        if (can(c, 1 - p)) mob--;
        const rays = RAYS[c];
        for (let r = 0; r < rays.length; r++) { const x = b[rays[r][0]]; if (x >= 0) open += x === p ? -1 : 1; }
      }
      for (const [k, e1, e2, x] of CORNERS) {
        if (b[k] >= 0) {
          v += b[k] === p ? 90 : -90;
          for (const e of [e1, e2]) if (b[e] === b[k]) v += b[k] === p ? 15 : -15;
        } else {
          if (b[x] >= 0) v += b[x] === p ? -40 : 40;
          for (const e of [e1, e2]) if (b[e] >= 0) v += b[e] === p ? -15 : 15;
        }
      }
      return v + mob * 9 + open * 2;
    }

    function nega(p, depth, alpha, beta, passed) {
      if ((++nodes & 511) === 0 && Date.now() > end) { stop = true; return 0; }
      if (depth <= 0) {
        if (exact) return final(diff(p));
        return rate(p);
      }
      const slot = (h1 ^ p) & mask;
      let first = -1;
      if (tKind[slot] && tKey[slot] === h2) {
        first = tMove[slot];
        const v = tVal[slot], k = tKind[slot];
        if (tDep[slot] >= depth && (k === 1 || (k === 2 && v >= beta) || (k === 3 && v <= alpha))) return v;
      }
      const a0 = alpha;
      let best = -Infinity, bestMove = -1;
      for (let i = -1; i < 64; i++) {
        const c = i < 0 ? first : ORDER[i];
        if (c < 0 || (i >= 0 && c === first) || b[c] >= 0 || !can(c, p)) continue;
        const f = put(c, p);
        const v = -nega(1 - p, depth - 1, -beta, -alpha, false);
        take(c, p, f);
        if (stop) return 0;
        if (v > best) { best = v; bestMove = c; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      if (bestMove < 0) return passed ? final(diff(p)) : -nega(1 - p, depth, -beta, -alpha, true); // Aussetzen kostet keine Tiefe
      tKey[slot] = h2; tVal[slot] = best; tDep[slot] = depth; tMove[slot] = bestMove;
      tKind[slot] = best >= beta ? 2 : best <= a0 ? 3 : 1;
      return best;
    }

    const end = Date.now() + ms, p = s.turn, empty = b.reduce((n, x) => n + (x < 0), 0);
    let exact = false, reached = 0;
    let list = ORDER.filter(c => b[c] < 0 && can(c, p)).map(m => ({ m, v: 0 }));
    if (list.length > 1 || maxDepth >= empty) for (let depth = 1; depth <= Math.min(maxDepth, empty); depth++) {
      exact = depth === empty;                    // Brett voll: nicht mehr schätzen, sondern zählen
      if (exact) tKind.fill(0);
      const cur = [];
      let alpha = -Infinity;
      for (const { m } of list) {
        const f = put(m, p);
        const v = -nega(1 - p, depth - 1, -Infinity, -alpha, false);
        take(m, p, f);
        if (stop) break;
        cur.push({ m, v });
        if (v > alpha) alpha = v;
      }
      if (stop) break;
      list = cur.sort((x, y) => y.v - x.v);
      reached = depth;
    }
    return { move: list[0].m, value: list[0].v, depth: reached, exact: reached === empty, nodes };
  }

  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. */
  function think(s, level, random = Math.random) {
    const all = moves(s), any = () => all[Math.floor(random() * all.length)];
    if (level >= 3) return 64 - count(s, -1) <= 6 && random() < 0.5 ? any() : search(s, 60, 700).move; // Abwechslung am Anfang
    if (level === 2) return random() < 0.1 ? any() : search(s, 2, 700).move;
    // Leicht: dreht oft einfach die meisten Steine um – ein typischer Anfängerfehler
    if (random() < 0.5) return any();
    return all.reduce((a, c) => (flips(s.board, c, s.turn).length > flips(s.board, a, s.turn).length ? c : a));
  }

  root.Games = root.Games || {};
  root.Games.reversi = { id: 'reversi', seats: 2, single: true, create, legal, moves, apply, flips, count, think, search };
})(typeof self !== 'undefined' ? self : globalThis);
