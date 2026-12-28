// Vier in einer Reihe: Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Zug = Spalte 0–6. Feld = Reihe * 7 + Spalte, Reihe 0 ist unten.
(root => {
  const W = 7, H = 6, N = W * H;

  // Alle 69 möglichen Viererreihen und je Feld die Reihen, die es berührt
  const LINES = [];
  const OF = Array.from({ length: N }, () => []);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
      const ec = c + 3 * dc, er = r + 3 * dr;
      if (ec < 0 || ec >= W || er >= H) continue;
      const line = [0, 1, 2, 3].map(k => (r + k * dr) * W + c + k * dc);
      line.forEach(i => OF[i].push(LINES.length));
      LINES.push(line);
    }
  }

  // ---------- Regeln ----------
  /** result: null, solange gespielt wird, sonst { winner: 0 | 1 | -1 (unentschieden), cells: [...] } */
  const create = () => ({ board: new Array(N).fill(-1), height: new Array(W).fill(0), turn: 0, count: 0, last: null, result: null });

  const legal = (s, m) => !s.result && Number.isInteger(m) && m >= 0 && m < W && s.height[m] < H;
  const moves = s => [0, 1, 2, 3, 4, 5, 6].filter(m => legal(s, m));

  /** Zug ausführen (verändert s). false, wenn er nicht erlaubt ist. */
  function apply(s, m) {
    if (!legal(s, m)) return false;
    const cell = s.height[m]++ * W + m;
    s.board[cell] = s.turn;
    s.count++;
    s.last = cell;
    const won = OF[cell].map(l => LINES[l]).filter(line => line.every(i => s.board[i] === s.turn));
    if (won.length) s.result = { winner: s.turn, cells: [...new Set(won.flat())] };
    else if (s.count === N) s.result = { winner: -1, cells: [] };
    else s.turn = 1 - s.turn;
    return true;
  }

  // ---------- Computergegner ----------
  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  const WEIGHT = [0, 1, 5, 24, 0];     // Wert einer Reihe mit k eigenen und keinem fremden Stein
  const WIN = 10000;                   // Sieg mit dem n-ten Stein zählt WIN - n (früher ist besser)
  const BITS = 19;

  /** Alpha-Beta-Suche mit schrittweiser Vertiefung, Zugtabelle und mitgeführter Bewertung. */
  function search(s, maxDepth, ms) {
    const board = Int8Array.from(s.board), height = s.height.slice();
    const cnt = [new Int8Array(LINES.length), new Int8Array(LINES.length)];
    let turn = s.turn, count = s.count, score = 0, nodes = 0, h1 = 0, h2 = 0, stop = false;
    let seed = 12345;
    const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return seed ^ (seed >>> 13); };
    const z1 = Int32Array.from({ length: 2 * N }, rnd), z2 = Int32Array.from({ length: 2 * N }, rnd);
    const mask = (1 << BITS) - 1;
    const tKey = new Int32Array(mask + 1), tVal = new Int16Array(mask + 1), tInfo = new Int16Array(mask + 1);
    const value = l => { const a = cnt[0][l], b = cnt[1][l]; return a && b ? 0 : WEIGHT[a] - WEIGHT[b]; };

    function put(cell, p, d) { // d = 1 setzen, -1 wegnehmen
      const c = cnt[p], of = OF[cell];
      for (let k = 0; k < of.length; k++) { const l = of[k]; score -= value(l); c[l] += d; score += value(l); }
      h1 ^= z1[cell * 2 + p]; h2 ^= z2[cell * 2 + p];
    }
    board.forEach((p, i) => { if (p >= 0) put(i, p, 1); });

    const wins = (cell, p) => { const c = cnt[p], of = OF[cell]; for (let k = 0; k < of.length; k++) if (c[of[k]] === 3) return true; return false; };
    function winningMove() {
      for (let c = 0; c < W; c++) if (height[c] < H && wins(height[c] * W + c, turn)) return c;
      return -1;
    }
    function step(m) { put(height[m]++ * W + m, turn, 1); turn = 1 - turn; count++; }
    function back(m) { turn = 1 - turn; count--; put(--height[m] * W + m, turn, -1); }

    function nega(depth, alpha, beta) {
      if (count === N) return 0;
      if (winningMove() >= 0) return WIN - count - 1;
      if (depth <= 0) return turn ? -score : score;
      if ((++nodes & 1023) === 0 && Date.now() > end) { stop = true; return 0; }
      const slot = (h1 ^ turn) & mask;
      let first = -1;
      if (tKey[slot] === h2 && tInfo[slot]) {   // tInfo: Tiefe * 32 + Art * 8 + Zug
        const info = tInfo[slot], kind = (info >> 3) & 3, v = tVal[slot];
        first = info & 7;
        if (info >> 5 >= depth && (kind === 1 || (kind === 2 && v >= beta) || (kind === 3 && v <= alpha))) return v;
      }
      const a0 = alpha;
      let best = -Infinity, bestMove = 7;
      for (let k = -1; k < W; k++) {
        const m = k < 0 ? first : ORDER[k];
        if (m < 0 || m > 6 || (k >= 0 && m === first) || height[m] >= H) continue;
        step(m);
        const v = -nega(depth - 1, -beta, -alpha);
        back(m);
        if (stop) return 0;
        if (v > best) { best = v; bestMove = m; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      tKey[slot] = h2; tVal[slot] = best;
      tInfo[slot] = depth * 32 + (best >= beta ? 2 : best <= a0 ? 3 : 1) * 8 + bestMove;
      return best;
    }

    const end = Date.now() + ms;
    const now = winningMove();
    if (now >= 0) return { move: now, value: WIN - count - 1, depth: 1, all: null };
    let list = ORDER.filter(m => height[m] < H).map(m => ({ m, v: 0 }));
    let done = list, reached = 0;
    for (let depth = 1; depth <= Math.min(maxDepth, N - count); depth++) {
      const cur = [];
      let alpha = -Infinity;
      for (const { m } of list) {
        step(m);
        const v = -nega(depth - 1, -Infinity, -alpha);
        back(m);
        if (stop) break;
        cur.push({ m, v });
        if (v > alpha) alpha = v;
      }
      if (stop) break;
      cur.sort((a, b) => b.v - a.v);       // stabil: bei Gleichstand bleibt der bisher beste vorn
      list = done = cur;
      reached = depth;
      if (Math.abs(cur[0].v) > WIN - 100) break; // Ausgang steht fest
    }
    return { move: done[0].m, value: done[0].v, depth: reached };
  }

  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. */
  function think(s, level, random = Math.random) {
    const all = moves(s);
    if (level >= 3) {
      if (s.count < 2 && random() < 0.35 && s.height[3] === 0) return random() < 0.5 ? 2 : 4; // etwas Abwechslung am Anfang
      return search(s, N, 700).move;
    }
    if (level === 2) return random() < 0.08 ? search(s, 2, 700).move : search(s, 4, 700).move;
    // Leicht: gewinnt, wenn es geht, übersieht aber manche Drohung und spielt sonst locker um die Mitte
    const wins = p => all.find(m => { const t = { ...s, board: s.board.slice(), height: s.height.slice(), turn: p }; apply(t, m); return t.result && t.result.winner === p; });
    const mine = wins(s.turn);
    if (mine !== undefined) return mine;
    const other = wins(1 - s.turn);
    if (other !== undefined && random() < 0.7) return other;
    const bag = all.flatMap(m => Array(4 - Math.abs(3 - m)).fill(m));
    return bag[Math.floor(random() * bag.length)];
  }

  root.Games = root.Games || {};
  root.Games.four = { id: 'four', seats: 2, W, H, create, legal, moves, apply, think, search };
})(typeof self !== 'undefined' ? self : globalThis);
