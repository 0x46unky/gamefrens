// Spiellogik ohne DOM: Spielfeld, Steine, Punkte, Müllreihen.
const COLS = 11;
const ROWS = 21;
const HIDDEN = 2;              // verdeckte Zeilen oberhalb des sichtbaren Felds
const TOTAL_ROWS = ROWS + HIDDEN;

const LOCK_DELAY = 500;        // ms Liegezeit, bevor ein Stein festsitzt
const MAX_LOCK_RESETS = 15;    // so oft verlängert Bewegen die Liegezeit
const SOFT_DROP_MS = 65;       // ms je Reihe bei gedrückter Taste (höchstens so schnell)

// Formen als Raster; '#' = belegt. Alle Drehungen werden daraus berechnet.
const SHAPES = {
  I: ['....', '####', '....', '....'],
  O: ['##', '##'],
  T: ['.#.', '###', '...'],
  S: ['.##', '##.', '...'],
  Z: ['##.', '.##', '...'],
  J: ['#..', '###', '...'],
  L: ['..#', '###', '...'],
};
const TYPES = Object.keys(SHAPES);

/** Zellen [x, y] je Drehung (0–3) und Stein. */
const ROTATIONS = (() => {
  const out = {};
  for (const type of TYPES) {
    const rows = SHAPES[type];
    const n = rows.length;
    let cells = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') cells.push([x, y]); }));
    out[type] = [];
    for (let r = 0; r < 4; r++) {
      out[type].push(cells);
      cells = cells.map(([x, y]) => [n - 1 - y, x]); // im Uhrzeigersinn
    }
    out[type].size = n;
  }
  return out;
})();

// Ausweichpositionen beim Drehen (eigene, einfache Reihenfolge).
const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [-2, 0], [2, 0], [0, 1]];

// Punkte für 0–4 Reihen (× Level) und Angriff (Müllreihen) im VS-Modus.
const LINE_POINTS = [0, 100, 300, 500, 800];
const ATTACK = [0, 0, 1, 2, 4];

/** Zufallszahlen mit Seed (mulberry32), damit alle Spieler einer Runde dieselben Steine bekommen. */
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fallzeit je Reihe in ms für ein Level. */
const gravityMs = level => Math.max(40, Math.round(800 * Math.pow(0.84, level - 1)));

class Game {
  /**
   * @param {object} o
   * @param {number} o.seed  Startwert für die Steinfolge
   * @param {(e: object) => void} [o.onEvent]  Ereignisse: lock, clear, attack, garbage, over
   */
  constructor({ seed = Date.now(), onEvent = () => {} } = {}) {
    this.rng = makeRng(seed);
    this.garbageRng = makeRng(seed ^ 0x9E3779B9);
    this.onEvent = onEvent;
    this.board = Array.from({ length: TOTAL_ROWS }, () => Array(COLS).fill(null));
    this.bag = [];
    this.queue = [];
    this.hold = null;
    this.holdUsed = false;
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.combo = -1;
    this.pieces = 0;
    this.time = 0;              // gespielte Zeit in ms
    this.status = 'playing';    // playing | over
    this.pendingGarbage = [];   // [{ lines, hole }]
    this.softDrop = false;      // Taste gedrückt
    this.softBlocked = false;   // neuer Stein: erst nach Loslassen wieder schnell
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.active = null;
    this.fillQueue();
    this.spawn();
  }

  // ---------- Steinfolge ----------
  fillQueue() {
    while (this.queue.length < 6) {
      if (!this.bag.length) {
        this.bag = [...TYPES];
        for (let i = this.bag.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
        }
      }
      this.queue.push(this.bag.pop());
    }
  }

  spawn(type = null) {
    if (!type) { type = this.queue.shift(); this.fillQueue(); }
    const size = ROTATIONS[type].size;
    const piece = { type, rot: 0, x: Math.floor((COLS - size) / 2), y: HIDDEN - 1 };
    if (this.collides(piece)) piece.y--;
    if (this.collides(piece)) { this.active = piece; this.gameOver(); return; }
    this.active = piece;
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
  }

  // ---------- Prüfen ----------
  cells(p = this.active) {
    return ROTATIONS[p.type][p.rot].map(([x, y]) => [p.x + x, p.y + y]);
  }

  collides(p) {
    return this.cells(p).some(([x, y]) =>
      x < 0 || x >= COLS || y >= TOTAL_ROWS || (y >= 0 && this.board[y][x]));
  }

  onGround() {
    return this.collides({ ...this.active, y: this.active.y + 1 });
  }

  /** y-Position, an der der Stein beim Fallenlassen landet (für den Geisterstein). */
  ghostY() {
    const p = { ...this.active };
    while (!this.collides({ ...p, y: p.y + 1 })) p.y++;
    return p.y;
  }

  // ---------- Bewegen ----------
  afterMove() {
    if (this.onGround() && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  move(dx) {
    if (this.status !== 'playing') return false;
    const p = { ...this.active, x: this.active.x + dx };
    if (this.collides(p)) return false;
    this.active = p;
    this.afterMove();
    return true;
  }

  rotate(dir) {
    if (this.status !== 'playing' || this.active.type === 'O') return false;
    const rot = (this.active.rot + (dir > 0 ? 1 : 3)) % 4;
    for (const [kx, ky] of KICKS) {
      const p = { ...this.active, rot, x: this.active.x + kx, y: this.active.y + ky };
      if (!this.collides(p)) {
        this.active = p;
        this.afterMove();
        return true;
      }
    }
    return false;
  }

  /** Taste für schnelleres Fallen gedrückt/losgelassen. */
  setSoftDrop(on) {
    this.softDrop = on;
    if (!on) this.softBlocked = false;
  }

  hardDrop() {
    if (this.status !== 'playing') return;
    const y = this.ghostY();
    this.score += 2 * (y - this.active.y);
    this.active.y = y;
    this.lock();
  }

  holdPiece() {
    if (this.status !== 'playing' || this.holdUsed) return;
    const current = this.active.type;
    if (this.hold) this.spawn(this.hold);
    else this.spawn();
    this.hold = current;
    this.holdUsed = true;
  }

  // ---------- Zeit ----------
  update(dt) {
    if (this.status !== 'playing') return;
    this.time += dt;
    if (this.onGround()) {
      this.lockTimer += dt;
      if (this.lockTimer >= LOCK_DELAY) this.lock();
      return;
    }
    this.lockTimer = 0;
    const fast = this.softDrop && !this.softBlocked;
    const step = fast ? Math.min(SOFT_DROP_MS, gravityMs(this.level)) : gravityMs(this.level);
    // Angesammelte Zeit aus dem langsamen Tempo nicht im schnellen Tempo nachholen
    // (sonst springt der Stein beim Drücken von ↓ mehrere Reihen auf einmal)
    this.fallTimer = Math.min(this.fallTimer, step) + dt;
    while (this.fallTimer >= step && this.status === 'playing') {
      this.fallTimer -= step;
      if (this.onGround()) break;
      this.active.y++;
      if (fast) this.score += 1;
    }
  }

  // ---------- Festsetzen, Reihen, Müll ----------
  lock() {
    const cells = this.cells();
    for (const [x, y] of cells) if (y >= 0) this.board[y][x] = this.active.type;
    this.pieces++;
    this.holdUsed = false;

    const full = [];
    for (let y = 0; y < TOTAL_ROWS; y++) if (this.board[y].every(Boolean)) full.push(y);
    const n = full.length;

    if (n) {
      for (const y of full) {
        this.board.splice(y, 1);
        this.board.unshift(Array(COLS).fill(null));
      }
      this.combo++;
      const perfect = this.board.every(row => row.every(c => !c));
      this.score += LINE_POINTS[n] * this.level + 50 * Math.min(4, Math.max(0, this.combo)) * this.level;
      this.lines += n;
      this.level = 1 + Math.floor(this.lines / 10);

      // Angriff: zuerst wartenden eigenen Müll aufheben, Rest geht an den Gegner
      let attack = ATTACK[n] + (this.combo >= 2 ? Math.min(3, Math.floor(this.combo / 2)) : 0) + (perfect ? 4 : 0);
      while (attack > 0 && this.pendingGarbage.length) {
        const g = this.pendingGarbage[0];
        const used = Math.min(attack, g.lines);
        g.lines -= used;
        attack -= used;
        if (!g.lines) this.pendingGarbage.shift();
      }
      this.onEvent({ type: 'clear', lines: n, combo: this.combo, perfect, rows: full });
      if (attack > 0) this.onEvent({ type: 'attack', lines: attack });
    } else {
      this.combo = -1;
      this.applyGarbage();
    }

    this.onEvent({ type: 'lock' });
    if (this.status !== 'playing') return;
    // Stein komplett im verdeckten Bereich festgesetzt: Spielende
    if (!n && cells.every(([, y]) => y < HIDDEN)) { this.gameOver(); return; }
    // Gedrückte Taste wirkt nicht auf den nächsten Stein weiter
    if (this.softDrop) this.softBlocked = true;
    this.spawn();
  }

  /** Müllreihen vormerken (kommen beim nächsten Festsetzen ohne Reihe dazu). */
  receiveGarbage(lines) {
    if (this.status !== 'playing' || lines <= 0) return;
    this.pendingGarbage.push({ lines, hole: Math.floor(this.garbageRng() * COLS) });
    this.onEvent({ type: 'garbage', lines });
  }

  get pendingLines() {
    return this.pendingGarbage.reduce((s, g) => s + g.lines, 0);
  }

  applyGarbage() {
    let budget = 8; // höchstens 8 Reihen auf einmal
    while (this.pendingGarbage.length && budget > 0) {
      const g = this.pendingGarbage[0];
      const k = Math.min(g.lines, budget);
      for (let i = 0; i < k; i++) {
        const top = this.board.shift();
        if (top.some(Boolean)) { this.board.unshift(top); this.gameOver(); return; }
        const row = Array(COLS).fill('G');
        row[g.hole] = null;
        this.board.push(row);
      }
      g.lines -= k;
      budget -= k;
      if (!g.lines) this.pendingGarbage.shift();
    }
  }

  gameOver() {
    if (this.status === 'over') return;
    this.status = 'over';
    this.onEvent({ type: 'over' });
  }

  /** Sichtbares Feld als Text (ROWS×COLS, '.' = leer), mit aktivem Stein – für die Gegneranzeige. */
  snapshot() {
    const grid = this.board.slice(HIDDEN).map(row => row.map(c => c || '.'));
    if (this.active && this.status === 'playing') {
      for (const [x, y] of this.cells()) if (y >= HIDDEN) grid[y - HIDDEN][x] = this.active.type;
    }
    return grid.map(r => r.join('')).join('');
  }
}
