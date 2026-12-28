// Dame (deutsche Regeln, 8 × 8): Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Feld = Reihe * 8 + Spalte von oben links, gespielt wird auf den dunklen (unten links ist dunkel). Platz 0 steht unten.
// Brett: -1 leer, sonst Seite (Bit 0) + 2 für eine Dame. Zug = von * 64 + nach; bei Mehrfachsprüngen ist jeder Sprung ein Zug.
(root => {
  const QUIET = 60;        // so viele Züge in Folge ohne Schlagen und ohne Steinzug = unentschieden
  const dark = c => ((c >> 3) + c) & 1;
  const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];   // 0, 1 = nach oben (Platz 0), 2, 3 = nach unten (Platz 1)
  const RAYS = Array.from({ length: 64 }, (_, c) => DIRS.map(([dr, dc]) => {
    const ray = [];
    for (let r = (c >> 3) + dr, k = (c & 7) + dc; r >= 0 && r < 8 && k >= 0 && k < 8; r += dr, k += dc) ray.push(r * 8 + k);
    return ray;
  }));
  const HIT = 9;           // in Suche und Zugliste: schon übersprungener Stein, liegt noch und sperrt
  const lastRow = (c, p) => (p ? c >= 56 : c < 8);

  // ---------- Züge ----------
  /** Sprünge des Steins auf a (hängt sie an out an). Die Dame springt aus beliebiger Entfernung, setzt aber direkt dahinter auf. */
  function jumps(b, a, out) {
    const v = b[a], enemy = 1 - (v & 1), king = v > 1, lo = king || !(v & 1) ? 0 : 2, hi = king || v & 1 ? 4 : 2;
    for (let d = lo; d < hi; d++) {
      const ray = RAYS[a][d];
      let k = 0;
      if (king) while (k < ray.length && b[ray[k]] < 0) k++;
      if (k + 1 < ray.length) { const x = b[ray[k]]; if (x >= 0 && x !== HIT && (x & 1) === enemy && b[ray[k + 1]] < 0) out.push(a * 64 + ray[k + 1]); }
    }
    return out;
  }
  function slides(b, a, out) {
    const v = b[a], king = v > 1, lo = king || !(v & 1) ? 0 : 2, hi = king || v & 1 ? 4 : 2;
    for (let d = lo; d < hi; d++) for (const c of RAYS[a][d]) { if (b[c] >= 0) break; out.push(a * 64 + c); if (!king) break; }
    return out;
  }
  function gen(b, p, chain) {
    if (chain >= 0) return jumps(b, chain, []);
    const out = [];
    for (let a = 0; a < 64; a++) if (b[a] >= 0 && b[a] !== HIT && (b[a] & 1) === p) jumps(b, a, out);
    if (!out.length) for (let a = 0; a < 64; a++) if (b[a] >= 0 && b[a] !== HIT && (b[a] & 1) === p) slides(b, a, out);
    return out;
  }
  /** Übersprungenes Feld eines Zuges (direkt vor dem Ziel) oder -1. */
  function jumped(b, m) {
    const a = m >> 6, c = m & 63, x = c - (Math.sign((c >> 3) - (a >> 3)) * 8 + Math.sign((c & 7) - (a & 7)));
    return x !== a && b[x] >= 0 ? x : -1;
  }

  // ---------- Regeln ----------
  /** chain: Stein, der weiterspringen muss, sonst null. hit: dabei schon übersprungene Felder. gone: zuletzt entfernte Steine. */
  function create() {
    const board = Array.from({ length: 64 }, (_, c) => (!dark(c) ? -1 : c < 24 ? 1 : c >= 40 ? 0 : -1));
    return { board, turn: 0, chain: null, hit: [], gone: [], from: null, last: null, quiet: 0, seen: {}, result: null };
  }
  const view = s => { const b = s.board.slice(); for (const c of s.hit) b[c] = HIT; return b; };
  const moves = s => (s.result ? [] : gen(view(s), s.turn, s.chain ?? -1));
  const legal = (s, m) => Number.isInteger(m) && moves(s).includes(m);
  const mustJump = s => { const b = view(s), m = moves(s)[0]; return m !== undefined && jumped(b, m) >= 0; };

  /** Zug ausführen (verändert s). false, wenn er nicht erlaubt ist. */
  function apply(s, m) {
    if (!legal(s, m)) return false;
    const p = s.turn, a = m >> 6, c = m & 63, man = s.board[a] < 2, x = jumped(s.board, m), crown = man && lastRow(c, p);
    s.board[a] = -1;
    s.board[c] = crown ? p + 2 : man ? p : p + 2;
    s.from = a;
    s.last = c;
    s.gone = [];
    s.chain = null;
    if (x >= 0) {
      s.hit.push(x);
      // Weiterspringen ist Pflicht; mit der Umwandlung zur Dame endet der Zug
      if (!crown && jumps(view(s), c, []).length) { s.chain = c; return true; }
      s.gone = s.hit.map(cell => ({ cell, piece: s.board[cell] }));
      for (const g of s.gone) s.board[g.cell] = -1;
      s.hit = [];
    }
    if (x >= 0 || man) { s.quiet = 0; s.seen = {}; } else s.quiet++;
    s.turn = 1 - p;
    if (!s.board.some(v => v >= 0 && (v & 1) === s.turn)) s.result = { winner: p };
    else if (!moves(s).length) s.result = { winner: p, why: 'stuck' };
    else {
      const key = s.turn + s.board.map(v => v + 1).join('');
      s.seen[key] = (s.seen[key] || 0) + 1;
      if (s.seen[key] >= 3) s.result = { winner: -1, why: 'repeat' };
      else if (s.quiet >= QUIET) s.result = { winner: -1, why: 'kings' };
    }
    return true;
  }

  // ---------- Computergegner ----------
  const WIN = 100000, BITS = 18;
  /** Wert je Feld und Steinart für die eigene Seite: vorrücken, Grundreihe halten, Mitte. */
  const VALUE = [0, 1, 2, 3].map(v => Array.from({ length: 64 }, (_, c) => {
    const r = c >> 3, k = c & 7, up = v & 1 ? r : 7 - r, mid = 3.5 - Math.abs(k - 3.5);
    return v > 1 ? 330 + Math.round(4 * Math.min(mid, 3.5 - Math.abs(r - 3.5))) : 100 + up * 4 + Math.round(mid * 2) + (up === 0 ? 12 : 0) + (up === 6 ? 15 : 0);
  }));
  function rate(b, p) {
    let v = 0, n = 0, m = 0;
    for (let c = 0; c < 64; c++) { const x = b[c]; if (x < 0) continue; n++; const w = VALUE[x][c]; if ((x & 1) === p) { v += w; m++; } else { v -= w; m--; } }
    return v + m * (24 - n);      // im Vorteil lohnt es sich abzutauschen
  }
  const evaluate = s => rate(s.board, s.turn);

  /** Alpha-Beta-Suche mit schrittweiser Vertiefung. Solange geschlagen werden muss, wird weitergerechnet. */
  function search(s, maxDepth, ms, useTable = true) {
    const b = Int8Array.from(view(s));
    let turn = s.turn, hits = s.hit.slice(), h1 = 0, h2 = 0, nodes = 0, stop = false, seed = 4711;
    const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return seed ^ (seed >>> 13); };
    const z1 = Int32Array.from({ length: 256 }, rnd), z2 = Int32Array.from({ length: 256 }, rnd);
    const mask = (1 << BITS) - 1;
    const tKey = new Int32Array(mask + 1), tVal = new Int32Array(mask + 1), tMove = new Int16Array(mask + 1), tDep = new Int8Array(mask + 1), tKind = new Int8Array(mask + 1);
    const mix = (c, v) => { h1 ^= z1[c * 4 + v]; h2 ^= z2[c * 4 + v]; };
    b.forEach((v, c) => { if (v >= 0 && v !== HIT) mix(c, v); });

    /** Zug ausführen, bewerten, zurücknehmen. Wert aus Sicht dessen, der zieht. */
    function tryMove(m, depth, alpha, beta, ply) {
      const a = m >> 6, c = m & 63, v = b[a], x = jumped(b, m), p = turn, crown = v < 2 && lastRow(c, p), w = crown ? v + 2 : v;
      const o1 = h1, o2 = h2, old = x >= 0 ? b[x] : -1;
      b[a] = -1; b[c] = w; mix(a, v); mix(c, w);
      if (x >= 0) { b[x] = HIT; mix(x, old); hits.push(x); }
      let r;
      if (x >= 0 && !crown && jumps(b, c, []).length) r = nega(depth, alpha, beta, ply + 1, c);
      else {
        const hs = hits;
        for (const k of hs) b[k] = -1;
        hits = [];
        turn = 1 - p;
        r = -nega(depth - 1, -beta, -alpha, ply + 1, -1);
        turn = p;
        hits = hs;
        for (const k of hs) b[k] = HIT;
      }
      if (x >= 0) { hits.pop(); b[x] = old; }
      b[c] = -1; b[a] = v; h1 = o1; h2 = o2;
      return r;
    }

    function nega(depth, alpha, beta, ply, chain) {
      if ((++nodes & 1023) === 0 && Date.now() > end) { stop = true; return 0; }
      const slot = (h1 ^ turn) & mask, table = useTable && chain < 0;
      let first = -1;
      if (table && tKind[slot] && tKey[slot] === (h2 ^ turn)) {
        first = tMove[slot];
        let v = tVal[slot];                       // Siege sind ab dieser Stellung gezählt gespeichert
        if (v > WIN - 500) v -= ply; else if (v < 500 - WIN) v += ply;
        const k = tKind[slot];
        if (tDep[slot] >= depth && (k === 1 || (k === 2 && v >= beta) || (k === 3 && v <= alpha))) return v;
      }
      const list = gen(b, turn, chain);
      if (!list.length) return ply - WIN;
      if (depth <= 0 && chain < 0 && jumped(b, list[0]) < 0) return rate(b, turn);
      if (first >= 0) { const i = list.indexOf(first); if (i > 0) { list.splice(i, 1); list.unshift(first); } }
      const a0 = alpha;
      let best = -Infinity, bestMove = -1;
      for (const m of list) {
        const v = tryMove(m, depth, alpha, beta, ply);
        if (stop) return 0;
        if (v > best) { best = v; bestMove = m; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      if (table) {
        tKey[slot] = h2 ^ turn; tMove[slot] = bestMove; tDep[slot] = Math.max(depth, -100);
        tKind[slot] = best >= beta ? 2 : best <= a0 ? 3 : 1;
        tVal[slot] = best > WIN - 500 ? best + ply : best < 500 - WIN ? best - ply : best;
      }
      return best;
    }

    // Stellungen, die schon da waren, meiden: beim dritten Mal wäre es unentschieden
    function seen(m) {
      const c = { ...s, board: s.board.slice(), hit: s.hit.slice(), seen: {} };
      apply(c, m);
      const k = c.quiet ? Object.keys(c.seen)[0] : null;
      return (k && s.seen[k]) || 0;
    }
    const end = Date.now() + ms;
    let list = gen(b, turn, s.chain ?? -1).map(m => ({ m, v: 0, seen: seen(m) })), reached = 0;
    if (list.length > 1) for (let depth = 1; depth <= maxDepth; depth++) {
      const cur = [];
      let alpha = -Infinity;
      for (const e of list) {
        let v = e.seen >= 2 ? 0 : tryMove(e.m, depth, alpha, Infinity, 0);
        if (stop) break;
        if (e.seen === 1) v -= 15;
        cur.push({ ...e, v });
        if (v > alpha) alpha = v;
      }
      if (stop) break;
      list = cur.sort((x, y) => y.v - x.v);
      reached = depth;
      if (Math.abs(list[0].v) > WIN - 500) break;
    }
    return { move: list[0].m, value: list[0].v, depth: reached, nodes };
  }

  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. */
  function think(s, level, random = Math.random) {
    const all = moves(s), any = () => all[Math.floor(random() * all.length)];
    if (level >= 3) return s.board.filter(v => v >= 0).length === 24 && s.board.filter((v, c) => v === 1 && c < 24).length === 12 && random() < 0.5 ? any() : search(s, 60, 700).move;
    if (level === 2) return random() < 0.08 ? any() : search(s, 3, 700).move;
    return random() < 0.5 ? any() : search(s, 1, 700).move;
  }

  root.Games = root.Games || {};
  root.Games.draughts = { id: 'draughts', seats: 2, create, legal, moves, apply, mustJump, think, search, evaluate };
})(typeof self !== 'undefined' ? self : globalThis);
