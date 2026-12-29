// Käsekästchen (5 × 5 Kästchen): Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Zug = Nummer der Linie: erst alle waagerechten (Reihe * W + Spalte), dann alle senkrechten (Reihe * (W + 1) + Spalte).
// Wer ein Kästchen schließt, bleibt am Zug. 25 Kästchen sind ungerade, darum gibt es kein Unentschieden.
(root => {
  const W = 5, H = 5;

  /** Aufbau eines Bretts: SIDES = die vier Linien je Kästchen, NEXT = die ein oder zwei Kästchen je Linie (-1 = Rand). */
  function layout(w, h) {
    const across = (h + 1) * w, lines = across + h * (w + 1), SIDES = [], NEXT = Array.from({ length: lines }, () => [-1, -1]);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const b = r * w + c, v = across + r * (w + 1) + c;
      SIDES.push([b, b + w, v, v + 1]);
      NEXT[b][1] = b; NEXT[b + w][0] = b; NEXT[v][1] = b; NEXT[v + 1][0] = b;
    }
    return { w, h, lines, boxes: w * h, across, SIDES, NEXT };
  }
  const MAIN = layout(W, H);

  // ---------- Regeln ----------
  /** lines und boxes: -1 frei, sonst Platz. closed: mit dem letzten Zug geschlossene Kästchen. */
  const create = () => ({ lines: Array(MAIN.lines).fill(-1), boxes: Array(MAIN.boxes).fill(-1), turn: 0, last: null, closed: [], result: null });
  const legal = (s, m) => !s.result && Number.isInteger(m) && m >= 0 && m < MAIN.lines && s.lines[m] < 0;
  const moves = s => (s.result ? [] : s.lines.flatMap((p, m) => (p < 0 ? [m] : [])));
  const count = (s, p) => s.boxes.reduce((n, x) => n + (x === p), 0);
  /** Kästchen, die der Zug m schließen würde. */
  const closes = (s, m) => MAIN.NEXT[m].filter(b => b >= 0 && MAIN.SIDES[b].every(l => l === m || s.lines[l] >= 0));

  /** Zug ausführen (verändert s). false, wenn er nicht erlaubt ist. */
  function apply(s, m) {
    if (!legal(s, m)) return false;
    s.closed = closes(s, m);
    s.lines[m] = s.turn;
    s.last = m;
    for (const b of s.closed) s.boxes[b] = s.turn;
    if (!s.boxes.includes(-1)) s.result = { winner: count(s, 0) > count(s, 1) ? 0 : 1 };
    else if (!s.closed.length) s.turn = 1 - s.turn;
    return true;
  }

  // ---------- Computergegner ----------
  // Rechnet nur mit Linien und Zahl der Seiten je Kästchen; Werte sind "eigene minus gegnerische" noch kommende Kästchen.
  // Kette = Kästchen mit zwei Seiten, die über offene Linien zusammenhängen: Wer sie öffnet, verschenkt sie ganz.
  const BITS = 18;

  function solver(L, drawn) {
    const { SIDES, NEXT } = L, on = Uint8Array.from(drawn, x => (x ? 1 : 0)), sides = new Uint8Array(L.boxes);
    SIDES.forEach((ls, b) => { for (const l of ls) sides[b] += on[l]; });
    let left = sides.reduce((n, x) => n + (x < 4), 0), h1 = 0, h2 = 0, seed = 77;
    const rnd = () => { seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0; return seed ^ (seed >>> 13); };
    const z1 = Int32Array.from({ length: L.lines }, rnd), z2 = Int32Array.from({ length: L.lines }, rnd);
    on.forEach((x, l) => { if (x) { h1 ^= z1[l]; h2 ^= z2[l]; } });

    /** Linie ziehen; gibt die Zahl der geschlossenen Kästchen zurück. */
    function put(l) {
      const [a, b] = NEXT[l];
      let n = 0;
      on[l] = 1; h1 ^= z1[l]; h2 ^= z2[l];
      if (a >= 0 && ++sides[a] === 4) n++;
      if (b >= 0 && ++sides[b] === 4) n++;
      left -= n;
      return n;
    }
    function take(l, n) {
      const [a, b] = NEXT[l];
      on[l] = 0; h1 ^= z1[l]; h2 ^= z2[l]; left += n;
      if (a >= 0) sides[a]--;
      if (b >= 0) sides[b]--;
    }
    const other = (l, b) => (NEXT[l][0] === b ? NEXT[l][1] : NEXT[l][0]);
    const openLine = (b, not) => { for (const l of SIDES[b]) if (!on[l] && l !== not) return l; return -1; };
    const safe = l => { const [a, b] = NEXT[l]; return (a < 0 || sides[a] < 2) && (b < 0 || sides[b] < 2); };

    /** Von Kästchen b (drei Seiten) aus: Linien des Laufs, an deren Ende er offen ist oder auf ein zweites Dreier-Kästchen trifft. */
    function run(b) {
      const ls = [];
      let l = openLine(b, -1), n = 1, closed = false;
      for (;;) {
        ls.push(l);
        const c = other(l, b);
        if (c < 0 || sides[c] < 2) break;
        n++;
        if (sides[c] === 3) { closed = true; break; }
        b = c;
        l = openLine(b, l);
      }
      return { ls, n, closed };
    }
    /** Alle Ketten: { l: Linie zum Öffnen, n: Länge, loop: Ring }. */
    function chains() {
      const seen = new Uint8Array(L.boxes), out = [];
      for (let s = 0; s < L.boxes; s++) {
        if (sides[s] !== 2 || seen[s]) continue;
        seen[s] = 1;
        let n = 1, inner = -1, loop = false, first = -1;
        for (const start of SIDES[s]) {
          if (on[start] || loop) continue;
          if (first < 0) first = start;
          let l = start, b = s;
          for (;;) {
            const c = other(l, b);
            if (c < 0 || sides[c] !== 2) break;
            inner = l;
            if (c === s) { loop = true; break; }
            if (seen[c]) break;
            seen[c] = 1; n++;
            b = c;
            l = openLine(b, l);
          }
        }
        // Mitten in der Kette öffnen: bei zwei Kästchen kann der andere dann nichts zurücklassen
        out.push({ l: inner < 0 ? first : inner, n, loop });
      }
      return out.sort((a, b) => a.n - b.n);
    }

    /**
     * Züge, unter denen immer ein bester ist. Kästchen nimmt man grundsätzlich mit; nur am Ende einer Kette lohnt es sich
     * manchmal, die letzten zwei (im Ring vier) liegen zu lassen, damit der andere danach die nächste Kette öffnen muss.
     */
    function options() {
      const tails = [];
      for (let b = 0; b < L.boxes; b++) {
        if (sides[b] !== 3) continue;
        const r = run(b);
        if (r.closed ? r.n !== 4 : r.n !== 2) return [r.ls[0]];
        tails.push(r);
      }
      const two = tails.filter(r => !r.closed), four = tails.filter(r => r.closed);   // ein Ring kommt doppelt vor (beide Enden)
      if (two.length + four.length / 2 > 1) return tails.map(r => r.ls[0]);
      if (tails.length) return [tails[0].ls[0], tails[0].ls[1]];
      const out = [];
      for (let l = 0; l < L.lines; l++) if (!on[l] && safe(l) && !twin(l)) out.push(l);
      for (const c of chains()) out.push(c.l);
      return out;
    }
    /** Hat das Kästchen in der Ecke noch eine zweite freie Randlinie, ist es egal, welche man nimmt. */
    function twin(l) {
      const [a, b] = NEXT[l];
      if (a >= 0 && b >= 0) return false;
      for (const k of SIDES[a < 0 ? b : a]) if (k < l && !on[k] && (NEXT[k][0] < 0 || NEXT[k][1] < 0)) return true;
      return false;
    }

    // Vollständige Suche mit Merktabelle
    const mask = (1 << BITS) - 1;
    let tKey, tVal, tKind, tMove, end = Infinity, stop = false, nodes = 0;
    function nega(alpha, beta) {
      if (!left) return 0;
      if ((++nodes & 255) === 0 && Date.now() > end) { stop = true; return 0; }
      if (left <= alpha) return left;             // mehr als alle übrigen geht nicht
      if (-left >= beta) return -left;
      const slot = h1 & mask;
      let first = -1;
      if (tKind[slot] && tKey[slot] === h2) {
        const v = tVal[slot], k = tKind[slot];
        if (k === 1 || (k === 2 && v >= beta) || (k === 3 && v <= alpha)) return v;
        first = tMove[slot];
      }
      const list = options(), a0 = alpha, i = list.indexOf(first);
      if (i > 0) { list.splice(i, 1); list.unshift(first); }
      let best = -Infinity, bestMove = -1;
      for (const l of list) {
        const v = tryLine(l, alpha, beta);
        if (stop) return 0;
        if (v > best) { best = v; bestMove = l; }
        if (v > alpha) alpha = v;
        if (alpha >= beta) break;
      }
      tKey[slot] = h2; tVal[slot] = best; tMove[slot] = bestMove;
      tKind[slot] = best >= beta ? 2 : best <= a0 ? 3 : 1;
      return best;
    }
    function tryLine(l, alpha, beta) {
      const n = put(l), v = n ? n + nega(alpha - n, beta - n) : -nega(-beta, -alpha);
      take(l, n);
      return v;
    }
    /** Bester Zug bis zum Ende gerechnet, oder null, wenn die Zeit nicht reicht. */
    function solve(ms, random) {
      tKey = new Int32Array(mask + 1); tVal = new Int8Array(mask + 1); tKind = new Uint8Array(mask + 1); tMove = new Int8Array(mask + 1);
      end = Date.now() + ms; stop = false; nodes = 0;
      let move = -1, value = -Infinity;
      for (const l of shuffle(options(), random)) {
        const v = tryLine(l, value, Infinity);
        if (stop) return null;
        if (v > value) { value = v; move = l; }
      }
      return { move, value, nodes };
    }

    /** Eine Partie überschlagen: nehmen, was da ist, zufällig sichere Linien, dann die Ketten der Länge nach. Wert für den am Zug. */
    function playout(random) {
      const undo = [], go = l => { const n = put(l); undo.push(l, n); return n; };
      let sign = 1, v = 0;
      const grab = () => { for (let b = 0; b < L.boxes; b++) while (sides[b] === 3) { let c = b; while (c >= 0 && sides[c] === 3) { const l = openLine(c, -1), d = other(l, c); v += sign * go(l); c = d; } } };
      grab();
      const free = [];
      for (let l = 0; l < L.lines; l++) if (!on[l] && safe(l)) free.push(l);
      for (const l of shuffle(free, random)) if (safe(l)) { go(l); sign = -sign; }
      const order = [], keep = v, dir = sign;
      while (left) { const c = chains()[0]; order.push(c); go(c.l); grab(); }
      let rest = 0;                               // von hinten: Wert für den, der die nächste Kette öffnen muss
      for (let i = order.length - 1; i >= 0; i--) {
        const { n, loop } = order[i];
        rest = -Math.max(n + rest, n > 2 ? n - (loop ? 8 : 4) - rest : -Infinity);
      }
      for (let i = undo.length - 2; i >= 0; i -= 2) take(undo[i], undo[i + 1]);
      return keep + dir * rest;
    }
    /** Zug mit den besten Aussichten aus vielen überschlagenen Partien; lead = bisheriger Vorsprung. */
    function sample(ms, lead, random) {
      const until = Date.now() + ms;
      let list = options().map(l => ({ l, sum: 0, n: 0 }));
      while (list.length > 1 && Date.now() < until) {
        const stage = Math.max(1, (until - Date.now()) / Math.ceil(Math.log2(list.length) + 1)), t = Date.now() + stage;
        do {
          for (const e of list) {
            const n = put(e.l), r = playout(random), v = lead + (n ? n + r : -r);
            take(e.l, n);
            e.sum += (v > 0 ? 1 : 0) + v * 0.01;
            e.n++;
          }
        } while (Date.now() < t);
        list = list.sort((a, b) => b.sum / b.n - a.sum / a.n).slice(0, Math.ceil(list.length / 2));   // die schlechtere Hälfte fällt weg
      }
      return list[0].l;
    }
    return { options, chains, safe, solve, sample, get capture() { return sides.findIndex(x => x === 3); }, line: b => openLine(b, -1) };
  }
  function shuffle(a, random) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; }
    return a;
  }

  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. */
  function think(s, level, random = Math.random) {
    const all = moves(s), any = list => list[Math.floor(random() * list.length)], x = solver(MAIN, s.lines.map(p => p >= 0));
    const safe = all.filter(x.safe);
    if (level >= 3) {
      const opts = x.options();
      if (opts.length === 1) return opts[0];
      const exact = safe.length <= 22 ? x.solve(450, random) : null;
      return exact ? exact.move : x.sample(350, count(s, s.turn) - count(s, 1 - s.turn), random);
    }
    // Mittel nimmt jedes Kästchen, meidet Geschenke und opfert die kürzeste Kette; Leicht passt oft nicht auf
    if (random() < (level === 2 ? 0.04 : 0.35)) return any(all);
    if (x.capture >= 0) return x.line(x.capture);
    return safe.length ? any(safe) : level === 2 ? x.chains()[0].l : any(all);
  }

  root.Games = root.Games || {};
  root.Games.boxes = { id: 'boxes', seats: 2, single: true, W, H, ACROSS: MAIN.across, create, legal, moves, apply, count, closes, think, layout, solver };
})(typeof self !== 'undefined' ? self : globalThis);
