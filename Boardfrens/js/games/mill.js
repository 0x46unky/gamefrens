// Mühle: Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Punkte 0–23 zeilenweise von oben links. Züge: setzen = Punkt, ziehen = 100 + von * 24 + nach, wegnehmen = 1000 + Punkt.
// Wer eine Mühle schließt, bleibt am Zug und nimmt als eigenen Zug einen Stein weg.
(root => {
  const N = 24, STONES = 9, QUIET = 100;       // QUIET: so viele Züge in Folge ohne Wegnehmen = unentschieden
  const LINES = [
    ...Array.from({ length: 8 }, (_, i) => [i * 3, i * 3 + 1, i * 3 + 2]),
    [0, 9, 21], [3, 10, 18], [6, 11, 15], [1, 4, 7], [16, 19, 22], [8, 12, 17], [5, 13, 20], [2, 14, 23],
  ];
  const OF = Array.from({ length: N }, (_, i) => LINES.filter(l => l.includes(i)));
  const NEAR = Array.from({ length: N }, (_, i) => [...new Set(LINES.flatMap(l => {
    const k = l.indexOf(i);
    return k < 0 ? [] : [l[k - 1], l[k + 1]].filter(x => x !== undefined);
  }))]);

  // ---------- Regeln ----------
  /** result: null oder { winner: 0 | 1 | -1, why: 'few' | 'stuck' | 'repeat' | 'quiet' } */
  const create = () => ({
    board: new Array(N).fill(-1), hand: [STONES, STONES], turn: 0, take: false, result: null,
    last: null, from: null, mill: [], gone: null, quiet: 0, seen: {},
  });
  const onBoard = (s, p) => s.board.reduce((n, x) => n + (x === p), 0);
  const inMill = (s, c) => OF[c].some(l => l.every(i => s.board[i] === s.board[c]));

  /** Alle erlaubten Züge des Spielers am Zug. */
  function moves(s) {
    if (s.result) return [];
    const { board, turn } = s, out = [];
    if (s.take) {
      const all = [];
      board.forEach((p, c) => { if (p === 1 - turn) all.push(c); });
      const free = all.filter(c => !inMill(s, c));   // Steine in Mühlen sind geschützt, solange es andere gibt
      return (free.length ? free : all).map(c => 1000 + c);
    }
    if (s.hand[turn] > 0) { board.forEach((p, c) => { if (p < 0) out.push(c); }); return out; }
    const fly = onBoard(s, turn) === 3;
    board.forEach((p, a) => {
      if (p !== turn) return;
      if (fly) board.forEach((q, b) => { if (q < 0) out.push(100 + a * N + b); });
      else for (const b of NEAR[a]) if (board[b] < 0) out.push(100 + a * N + b);
    });
    return out;
  }
  const legal = (s, m) => Number.isInteger(m) && moves(s).includes(m);

  /** Zug ausführen (verändert s). false, wenn er nicht erlaubt ist. */
  function apply(s, m) {
    if (!legal(s, m)) return false;
    const p = s.turn;
    s.gone = null;
    if (m >= 1000) {
      const c = m - 1000;
      s.gone = { cell: c, side: s.board[c] };
      s.board[c] = -1;
      s.take = false;
      s.quiet = 0;
      s.seen = {};
    } else {
      let to = m;
      s.from = null;
      s.mill = [];
      if (m >= 100) {
        s.from = Math.floor((m - 100) / N);
        to = (m - 100) % N;
        s.board[s.from] = -1;
        s.quiet++;
      } else s.hand[p]--;
      s.board[to] = p;
      s.last = to;
      const closed = OF[to].filter(l => l.every(i => s.board[i] === p));
      if (closed.length) { s.mill = [...new Set(closed.flat())]; s.take = true; return true; }
    }
    s.turn = 1 - p;
    if (s.hand[s.turn] + onBoard(s, s.turn) < 3) s.result = { winner: p, why: 'few' };
    else if (!moves(s).length) s.result = { winner: p, why: 'stuck' };
    else if (s.hand[0] + s.hand[1] === 0) {
      const key = s.turn + s.board.map(x => x + 1).join('');
      s.seen[key] = (s.seen[key] || 0) + 1;
      if (s.seen[key] >= 3) s.result = { winner: -1, why: 'repeat' };
      else if (s.quiet >= QUIET) s.result = { winner: -1, why: 'quiet' };
    }
    return true;
  }

  // ---------- Computergegner ----------
  const bits = a => a.reduce((m, i) => m | 1 << i, 0);
  const LINE = LINES.map(bits), PLINES = OF.map(ls => ls.map(bits)), NB = NEAR.map(bits), ALL = (1 << N) - 1;
  const WIN = 100000, TBITS = 18;
  function pop(x) { x -= (x >> 1) & 0x555555; x = (x & 0x333333) + ((x >> 2) & 0x333333); return (((x + (x >> 4)) & 0x0f0f0f) * 0x010101 >> 16) & 0xff; }

  /** Bewertung für Seite 0: Steine, offene Zweier, geschlossene Mühlen, Beweglichkeit. */
  function rate(a, b, ha, hb) {
    let v = 100 * (pop(a) + ha - pop(b) - hb);
    const free = ALL & ~(a | b);
    for (let i = 0; i < 16; i++) {
      const l = LINE[i], x = pop(l & a), y = pop(l & b);
      if (x === 3) v += 12; else if (y === 3) v -= 12;
      else if (x === 2 && !y) v += 14; else if (y === 2 && !x) v -= 14;
    }
    let mob = 0;
    for (let c = 0; c < N; c++) {
      const k = 1 << c;
      if (a & k) mob += pop(NB[c] & free) || -1; else if (b & k) mob -= pop(NB[c] & free) || -1;
    }
    return v + mob * (ha + hb ? 3 : 6);
  }
  const evaluate = s => rate(bits(s.board.flatMap((p, i) => (p === 0 ? [i] : []))), bits(s.board.flatMap((p, i) => (p === 1 ? [i] : []))), s.hand[0], s.hand[1]) * (s.turn ? -1 : 1);

  /** Alpha-Beta-Suche mit schrittweiser Vertiefung. Wegnehmen kostet keine Suchtiefe. */
  function search(s, maxDepth, ms, useTable = true) {
    const bb = [0, 0], hand = s.hand.slice();
    s.board.forEach((p, i) => { if (p >= 0) bb[p] |= 1 << i; });
    let turn = s.turn, take = s.take, nodes = 0, stop = false;
    const mask = (1 << TBITS) - 1;
    const kA = new Int32Array(mask + 1), kB = new Int32Array(mask + 1), tv = new Int32Array(mask + 1), tm = new Int16Array(mask + 1), td = new Int8Array(mask + 1), tk = new Int8Array(mask + 1);
    const milled = (c, own) => PLINES[c].some(l => (own & l) === l);

    function gen() {
      const me = bb[turn], op = bb[1 - turn], free = ALL & ~(me | op), out = [];
      if (take) {
        for (let c = 0; c < N; c++) if (op & 1 << c && !milled(c, op)) out.push(1000 + c);
        if (!out.length) for (let c = 0; c < N; c++) if (op & 1 << c) out.push(1000 + c);
        return out;
      }
      // Züge, die eine Mühle schließen, zuerst
      const add = (m, c, own) => { if (milled(c, own | 1 << c)) out.unshift(m); else out.push(m); };
      if (hand[turn]) { for (let c = 0; c < N; c++) if (free & 1 << c) add(c, c, me); return out; }
      const fly = pop(me) === 3;
      for (let a = 0; a < N; a++) {
        if (!(me & 1 << a)) continue;
        const to = fly ? free : NB[a] & free, own = me & ~(1 << a);
        for (let b = 0; b < N; b++) if (to & 1 << b) add(100 + a * N + b, b, own);
      }
      return out;
    }

    /** Zug ausführen, bewerten, zurücknehmen. Wert aus Sicht dessen, der zieht. */
    function tryMove(m, depth, alpha, beta, ply) {
      const p = turn, b0 = bb[0], b1 = bb[1], h = hand[p], tk0 = take;
      if (m >= 1000) { bb[1 - p] &= ~(1 << m - 1000); take = false; }
      else {
        let to = m;
        if (m >= 100) { to = (m - 100) % N; bb[p] &= ~(1 << Math.floor((m - 100) / N)); } else hand[p]--;
        bb[p] |= 1 << to;
        take = milled(to, bb[p]);
      }
      let v;
      const d = m >= 1000 ? depth : depth - 1;
      if (take) v = nega(d, alpha, beta, ply + 1);
      else { turn = 1 - p; v = -nega(d, -beta, -alpha, ply + 1); }
      turn = p; bb[0] = b0; bb[1] = b1; hand[p] = h; take = tk0;
      return v;
    }

    function nega(depth, alpha, beta, ply) {
      if (!take && pop(bb[turn]) + hand[turn] < 3) return ply - WIN;
      if ((++nodes & 1023) === 0 && Date.now() > end) { stop = true; return 0; }
      const ka = bb[0] | turn << 24 | (take ? 1 << 25 : 0), kb = bb[1] | hand[0] << 24 | hand[1] << 28;
      const slot = (Math.imul(ka, 0x9e3779b1) ^ Math.imul(kb, 0x85ebca6b)) >>> (32 - TBITS);
      let first = -1;
      if (useTable && tk[slot] && kA[slot] === ka && kB[slot] === kb) {
        first = tm[slot];
        let v = tv[slot];                          // Siege sind ab dieser Stellung gezählt gespeichert
        if (v > WIN - 500) v -= ply; else if (v < 500 - WIN) v += ply;
        if (td[slot] >= depth && (tk[slot] === 1 || (tk[slot] === 2 && v >= beta) || (tk[slot] === 3 && v <= alpha))) return v;
      }
      const list = gen();
      if (!list.length) return ply - WIN;
      if (depth <= 0 && !take) return (turn ? -1 : 1) * rate(bb[0], bb[1], hand[0], hand[1]);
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
      if (useTable) {
        kA[slot] = ka; kB[slot] = kb; tm[slot] = bestMove; td[slot] = depth;
        tk[slot] = best >= beta ? 2 : best <= a0 ? 3 : 1;
        tv[slot] = best > WIN - 500 ? best + ply : best < 500 - WIN ? best - ply : best;
      }
      return best;
    }

    // Stellungen, die schon da waren, meiden: beim dritten Mal wäre es unentschieden
    function seen(m) {
      if (s.take || !Object.keys(s.seen).length) return 0;
      const c = { ...s, board: s.board.slice(), hand: s.hand.slice(), seen: {} };
      apply(c, m);
      const k = Object.keys(c.seen)[0];
      return (k && s.seen[k]) || 0;
    }
    const end = Date.now() + ms;
    let list = gen().map(m => ({ m, v: 0, seen: seen(m) })), reached = 0;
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
      list = cur.sort((a, b) => b.v - a.v);
      reached = depth;
      if (Math.abs(list[0].v) > WIN - 500) break;
    }
    return { move: list[0].m, value: list[0].v, depth: reached, nodes };
  }

  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. */
  function think(s, level, random = Math.random) {
    const all = moves(s), any = list => list[Math.floor(random() * list.length)];
    if (level >= 3) {
      if (s.hand[0] + s.hand[1] >= 2 * STONES - 1) return any(all.filter(m => [4, 10, 13, 19].includes(m))); // Abwechslung am Anfang
      return search(s, 40, 700).move;
    }
    if (level === 2) return random() < 0.1 ? any(all) : search(s, 2, 700).move;
    // Leicht: schließt meistens eine Mühle, übersieht aber vieles
    if (random() < 0.45) return search(s, 1, 700).move;
    return any(all);
  }

  root.Games = root.Games || {};
  root.Games.mill = { id: 'mill', seats: 2, N, STONES, LINES, NEAR, create, legal, moves, apply, think, search, evaluate };
})(typeof self !== 'undefined' ? self : globalThis);
