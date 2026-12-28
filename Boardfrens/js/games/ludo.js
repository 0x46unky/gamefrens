// Ludo für 2–4 Spieler: Regeln und Computergegner. Läuft im Browser, im Worker und in Node.
// Lage einer Figur: -1 im Haus, 0–39 auf der Bahn (gezählt ab dem eigenen Startfeld), 40–43 im Ziel.
// Einträge der Zugliste:
//   'r' + Glied   würfeln (Glied der Würfelkette, siehe Core.chain; Computer würfeln mit bloßem 'r')
//   0–3           diese Figur ziehen
//   'b' + Platz   Spieler ist weg, der Computer übernimmt; 'h' + Platz: er ist wieder da
// Der Würfel entsteht aus allen bisher aufgedeckten Gliedern (pool). Züge fließen bewusst nicht ein, sonst könnte man
// durch die Wahl des Zuges den nächsten Wurf beeinflussen. Online deckt darum vor Beginn jeder erst ein Glied auf (mix).
(root => {
  const TRACK = 40, GOAL = 44;

  function create(table) {
    const seats = table ? table.seats : [{ bot: 0 }, { bot: 0 }], n = seats.length;
    const s = {
      n, arm: n === 2 ? [0, 2] : seats.map((_, i) => i),   // zu zweit gegenüber
      pos: seats.map(() => [-1, -1, -1, -1]), turn: 0, phase: 'roll', die: null, dieBy: null, tries: 3, result: null,
      bots: seats.map(x => x.bot | 0), chain: seats.map(x => x.anchor || null), used: seats.map(() => 0),
      pool: root.Core.hash((table && table.seed || '') + seats.map(x => x.anchor || '-').join()),
      moved: null, hit: null, idle: false,
    };
    s.mix = seats.map((x, i) => (x.anchor ? i : -1)).filter(i => i >= 0);
    if (s.mix.length) { s.phase = 'mix'; s.turn = s.mix[0]; }
    return s;
  }

  const field = (s, p, at) => (at >= 0 && at < TRACK ? (s.arm[p] * 10 + at) % TRACK : -1);
  /** Ziel der Figur i mit der gewürfelten Zahl oder null, wenn sie nicht ziehen kann. */
  function target(s, i, die = s.die) {
    const own = s.pos[s.turn], from = own[i];
    if (from < 0) return die === 6 && !own.includes(0) ? 0 : null;
    const to = from + die;
    if (to >= GOAL || own.includes(to)) return null;
    // Im Ziel darf man nicht überspringen
    for (let k = Math.max(TRACK, from + 1); k < to; k++) if (own.includes(k)) return null;
    return to;
  }
  /** Erlaubte Figuren. Pflicht: mit einer 6 aus dem Haus; das Startfeld räumen, solange noch jemand im Haus ist. */
  function pieces(s) {
    const own = s.pos[s.turn], home = own.indexOf(-1);
    if (home >= 0) {
      if (target(s, home) !== null) return [home];
      const start = own.indexOf(0);
      if (start >= 0 && target(s, start) !== null) return [start];
    }
    return [0, 1, 2, 3].filter(i => own[i] >= 0 && target(s, i) !== null);
  }
  const moves = s => (s.result ? [] : s.phase === 'move' ? pieces(s) : ['roll']);
  /** 'roll' ist der Wunsch zu würfeln; den Eintrag dazu bildet die Oberfläche. */
  const legal = (s, m) => moves(s).includes(m);

  /** Keine Figur unterwegs, und im Ziel ist alles aufgerückt: dann hat man drei Versuche für eine 6. */
  function locked(s, p) {
    const own = s.pos[p], inGoal = own.filter(a => a >= TRACK).length;
    return own.every(a => a < 0 || a >= GOAL - inGoal) && inGoal < 4;
  }
  function begin(s, p) { s.turn = p; s.phase = 'roll'; s.tries = locked(s, p) ? 3 : 1; }

  function apply(s, m) {
    if (s.result) return false;
    if (typeof m === 'string' && /^[bh][0-3]$/.test(m)) {
      const p = +m[1], bot = m[0] === 'b';
      if (p >= s.n || !s.chain[p] || !!s.bots[p] === bot) return false;   // nur Plätze von Menschen in Online-Partien
      s.bots[p] = bot ? 2 : 0;
      return true;
    }
    const p = s.turn;
    if (s.phase !== 'move') {
      if (typeof m !== 'string' || !/^r([0-9a-f]{16})?$/.test(m)) return false;
      const part = m.slice(1);
      if (s.chain[p] && !s.bots[p]) {
        if (!part || root.Core.hash(part) !== s.chain[p]) return false;   // passt nicht zur Festlegung
        s.chain[p] = part;
        s.used[p]++;
      } else if (part && s.mix.length) return false;                      // online würfeln Computer ohne eigenes Zutun
      s.pool = root.Core.hash(s.pool + part);
      s.moved = s.hit = null;
      s.idle = false;
      if (s.phase === 'mix') {
        const next = s.mix[s.mix.indexOf(p) + 1];
        if (next === undefined) begin(s, 0); else s.turn = next;
        return true;
      }
      s.die = parseInt(s.pool.slice(0, 8), 16) % 6 + 1;
      s.dieBy = p;
      s.tries--;
      if (pieces(s).length) s.phase = 'move';
      else { s.idle = true; if (s.die === 6) s.tries = 1; if (!s.tries) begin(s, (p + 1) % s.n); }
      return true;
    }
    if (!Number.isInteger(m) || !pieces(s).includes(m)) return false;
    const own = s.pos[p], from = own[m], to = target(s, m), at = field(s, p, to);
    own[m] = to;
    s.moved = { seat: p, i: m, from, to };
    s.hit = null;
    if (at >= 0) for (let q = 0; q < s.n; q++) if (q !== p) { const i = s.pos[q].findIndex(a => field(s, q, a) === at); if (i >= 0) { s.hit = { seat: q, i, from: s.pos[q][i] }; s.pos[q][i] = -1; } }
    if (own.every(a => a >= TRACK)) s.result = { winner: p };
    else begin(s, s.die === 6 ? p : (p + 1) % s.n);
    return true;
  }

  // ---------- Computergegner ----------
  /** Gefahr für Seite p auf einem Bahnfeld: wie viele fremde Figuren mit einem Wurf dorthin kommen. */
  function danger(s, p, at) {
    const f = field(s, p, at);
    if (f < 0) return 0;
    let n = 0;
    for (let q = 0; q < s.n; q++) if (q !== p) {
      for (const a of s.pos[q]) if (a >= 0 && a < TRACK) { const gap = (f - field(s, q, a) + TRACK) % TRACK; if (gap >= 1 && gap <= 6 && a + gap < TRACK) n++; }
      if (f === s.arm[q] * 10 && s.pos[q].includes(-1)) n++;
    }
    return n;
  }
  /** Zug des Computers. level 1 = leicht, 2 = mittel, 3 = schwer. Bei gleichem Stand immer derselbe, damit online alle dasselbe rechnen. */
  function think(s, level) {
    if (s.phase !== 'move') return 'r';
    const p = s.turn, list = pieces(s), own = s.pos[p], luck = parseInt(s.pool.slice(8, 12), 16);
    // Leicht würfelt den Zug aus, Mittel macht das bei jedem dritten Zug
    if (level <= 1 || (level === 2 && luck % 3 === 0)) return list[(luck >> 4) % list.length];
    // Gewichte mit je 3000 Partien abgestimmt: Vorsicht lohnt sich, aber umso weniger, je mehr mitspielen
    const fear = level < 3 ? 0 : [0, 0, 0.06, 0.03, 0.01][s.n];
    const cost = a => (a < 0 || a >= TRACK ? 0 : danger(s, p, a) * (15 + a) * fear);
    const score = i => {
      const from = own[i], to = target(s, i), at = field(s, p, to);
      let v = to * 0.05 + cost(from) - cost(to);                     // eher die vordere Figur
      if (at >= 0) for (let q = 0; q < s.n; q++) if (q !== p) for (const a of s.pos[q]) if (field(s, q, a) === at) v += 12 + a * 0.8;
      if (to >= TRACK && from < TRACK) v += 8;
      return v;
    };
    return list.reduce((a, b) => (score(b) > score(a) ? b : a));
  }

  root.Games = root.Games || {};
  root.Games.ludo = { id: 'ludo', seats: 4, noUndo: true, TRACK, create, legal, moves, apply, target, field, think };
})(typeof self !== 'undefined' ? self : globalThis);
