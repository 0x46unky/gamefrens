// Spiellogik ohne DOM: Schacht, 3D-Steine, Drehen um drei Achsen, Ebenen, Punkte.
// Koordinaten: x nach rechts, y nach unten (Bildschirm), z in die Tiefe (0 = Öffnung oben).
const COLS = 6;      // Breite (x)
const ROWS = 6;      // Höhe (y)
const DEPTH = 14;    // Tiefe (z)
const LAYER_SIZE = COLS * ROWS;

const LOCK_DELAY = 500;        // ms Liegezeit, bevor ein Stein festsitzt
const MAX_LOCK_RESETS = 15;    // so oft verlängert Bewegen die Liegezeit
const SOFT_DROP_MS = 50;       // ms je Ebene bei gedrückter Taste (höchstens so schnell)
const LAYERS_PER_LEVEL = 5;

// Steine als Zellen [x, y, z] relativ zur Drehzelle [0, 0, 0].
// Flache Steine liegen in der Ebene, die letzten drei sind echte 3D-Steine.
const SHAPES = {
  I3: [[-1, 0, 0], [0, 0, 0], [1, 0, 0]],
  V:  [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
  I:  [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]],
  O:  [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]],
  T:  [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0]],
  S:  [[-1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  L:  [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [1, 1, 0]],
  A:  [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 1]],  // Schraube links
  B:  [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 1]],  // Schraube rechts
  Y:  [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]],  // Dreibein
};
const TYPES = Object.keys(SHAPES);

// Drehung um +90° je Achse (dir = -1: dreimal = -90°). Passt zu Render.rotFn.
const ROT90 = {
  x: ([x, y, z]) => [x, -z, y],
  y: ([x, y, z]) => [z, y, -x],
  z: ([x, y, z]) => [-y, x, z],
};
function rotateCells(cells, axis, dir) {
  let out = cells;
  for (let i = 0; i < (dir > 0 ? 1 : 3); i++) out = out.map(ROT90[axis]);
  return out;
}

// Ausweichpositionen beim Drehen.
const KICKS = [
  [0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1],
  [-2, 0, 0], [2, 0, 0], [0, -2, 0], [0, 2, 0], [0, 0, -2],
];

// Punkte für 0–4 Ebenen (× Level).
const LAYER_POINTS = [0, 250, 700, 1400, 2500];

/** Zufallszahlen mit Seed (mulberry32), damit später im VS alle dieselben Steine bekommen. */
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

/** Fallzeit je Ebene in ms für ein Level. */
const gravityMs = level => Math.max(140, Math.round(2000 * Math.pow(0.85, level - 1)));

const emptyLayer = () => Array.from({ length: ROWS }, () => Array(COLS).fill(null));

class Game {
  /**
   * @param {object} o
   * @param {number} o.seed  Startwert für die Steinfolge
   * @param {(e: object) => void} [o.onEvent]  Ereignisse: lock, clear, over
   */
  constructor({ seed = Date.now(), onEvent = () => {} } = {}) {
    this.rng = makeRng(seed);
    this.onEvent = onEvent;
    this.board = Array.from({ length: DEPTH }, emptyLayer); // board[z][y][x]
    this.bag = [];
    this.queue = [];
    this.hold = null;
    this.holdUsed = false;
    this.score = 0;
    this.layers = 0;
    this.level = 1;
    this.combo = -1;
    this.pieces = 0;
    this.time = 0;
    this.status = 'playing';    // playing | over
    this.softDrop = false;
    this.softBlocked = false;
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    this.nextId = 1;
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
    const cells = SHAPES[type].map(c => [...c]);
    const min = i => Math.min(...cells.map(c => c[i]));
    const max = i => Math.max(...cells.map(c => c[i]));
    const piece = {
      id: this.nextId++,
      type,
      cells,
      x: Math.floor((COLS - (max(0) - min(0) + 1)) / 2) - min(0),
      y: Math.floor((ROWS - (max(1) - min(1) + 1)) / 2) - min(1),
      z: -min(2) || 0,
    };
    this.active = piece;
    this.fallTimer = 0;
    this.lockTimer = 0;
    this.lockResets = 0;
    if (this.collides(piece)) this.gameOver();
  }

  // ---------- Prüfen ----------
  cellsOf(p = this.active) {
    return p.cells.map(([x, y, z]) => [p.x + x, p.y + y, p.z + z]);
  }

  collides(p) {
    return this.cellsOf(p).some(([x, y, z]) =>
      x < 0 || x >= COLS || y < 0 || y >= ROWS || z < 0 || z >= DEPTH || this.board[z][y][x]);
  }

  onGround() {
    return this.collides({ ...this.active, z: this.active.z + 1 });
  }

  /** z-Position, an der der Stein beim Fallenlassen landet (für den Geisterstein). */
  ghostZ() {
    const p = { ...this.active };
    while (!this.collides({ ...p, z: p.z + 1 })) p.z++;
    return p.z;
  }

  // ---------- Bewegen ----------
  afterMove() {
    if (this.onGround() && this.lockResets < MAX_LOCK_RESETS) {
      this.lockTimer = 0;
      this.lockResets++;
    }
  }

  move(dx, dy) {
    if (this.status !== 'playing') return false;
    const p = { ...this.active, x: this.active.x + dx, y: this.active.y + dy };
    if (this.collides(p)) return false;
    this.active = p;
    this.afterMove();
    return true;
  }

  /** Drehen um Achse 'x' | 'y' | 'z', dir = ±1. */
  rotate(axis, dir) {
    if (this.status !== 'playing') return false;
    const cells = rotateCells(this.active.cells, axis, dir);
    for (const [kx, ky, kz] of KICKS) {
      const p = { ...this.active, cells, x: this.active.x + kx, y: this.active.y + ky, z: this.active.z + kz };
      if (!this.collides(p)) {
        this.active = p;
        this.afterMove();
        return true;
      }
    }
    return false;
  }

  setSoftDrop(on) {
    this.softDrop = on;
    if (!on) this.softBlocked = false;
  }

  hardDrop() {
    if (this.status !== 'playing') return;
    const z = this.ghostZ();
    this.score += 2 * (z - this.active.z);
    this.active.z = z;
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
    this.fallTimer = Math.min(this.fallTimer, step) + dt;
    while (this.fallTimer >= step && this.status === 'playing') {
      this.fallTimer -= step;
      if (this.onGround()) break;
      this.active.z++;
      if (fast) this.score += 1;
    }
  }

  // ---------- Festsetzen, Ebenen ----------
  lock() {
    for (const [x, y, z] of this.cellsOf()) this.board[z][y][x] = this.active.type;
    this.pieces++;
    this.holdUsed = false;

    const full = [];
    for (let z = 0; z < DEPTH; z++) if (this.board[z].every(row => row.every(Boolean))) full.push(z);
    const n = full.length;

    if (n) {
      for (const z of full) {
        this.board.splice(z, 1);
        this.board.unshift(emptyLayer());
      }
      this.combo++;
      const perfect = this.board.every(layer => layer.every(row => row.every(c => !c)));
      this.score += LAYER_POINTS[Math.min(4, n)] * this.level
        + 100 * Math.min(4, Math.max(0, this.combo)) * this.level
        + (perfect ? 2000 * this.level : 0);
      this.layers += n;
      this.level = 1 + Math.floor(this.layers / LAYERS_PER_LEVEL);
      this.onEvent({ type: 'clear', layers: n, combo: this.combo, perfect, zs: full });
    } else {
      this.combo = -1;
    }

    this.onEvent({ type: 'lock' });
    if (this.status !== 'playing') return;
    if (this.softDrop) this.softBlocked = true;
    this.spawn();
  }

  gameOver() {
    if (this.status === 'over') return;
    this.status = 'over';
    this.onEvent({ type: 'over' });
  }

  /** Anzahl belegter Zellen je Ebene (für die Tiefenanzeige). */
  fillCounts() {
    return this.board.map(layer => layer.reduce((s, row) => s + row.filter(Boolean).length, 0));
  }
}
