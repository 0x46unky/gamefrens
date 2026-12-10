// Spiellogik ohne DOM. Läuft solo im Browser des Spielers und im Mehrspieler nur beim Gastgeber.
// Die anderen bekommen alle 5 Schritte einen Stand (takeOutbox → applyState) und spielen ihn mit etwa
// einem Paket Abstand ab: Panzer werden zwischen zwei Ständen verschoben, Geschosse aus Ort und
// Geschwindigkeit im (bei allen gleichen) Labyrinth weitergerechnet – samt Abprallen.
const TANK_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
const MAX_PLAYERS = 8;
const STEP_MS = 20;        // ein Rechenschritt (50 je Sekunde)
const STEP_S = STEP_MS / 1000;
const BATCH_STEPS = 5;     // so oft geht ein Stand an die Mitspieler (10 Pakete/s)
const CELL = 56;           // Kantenlänge einer Labyrinth-Zelle (Einheiten)
const WALL = 5;            // Wanddicke
const IDLE_INPUT = 4;      // keine Taste gedrückt (siehe Game.setInput)

// Labyrinth (Zellen) je Spielerzahl; solo gilt der erste Eintrag.
const GRIDS = [null, [10, 7], [8, 6], [9, 6], [10, 7], [11, 7], [12, 8], [12, 8], [13, 9]];
const gridSize = n => GRIDS[Math.max(1, Math.min(MAX_PLAYERS, n | 0))];
const fieldSize = n => gridSize(n).map(c => c * CELL);

const RULES = {
  tankR: 9,                // Größe eines Panzers (Radius)
  speed: 80,               // vorwärts, Einheiten/s
  reverse: 55,             // rückwärts
  turn: 3.2,               // Drehen: Bogenmaß je Sekunde
  fireEvery: 15,           // höchstens ein Schuss alle 15 Schritte (300 ms) …
  maxBullets: 5,           // … und höchstens 5 gleichzeitig je Panzer
  bulletR: 2.5,
  bulletSpeed: 165,
  bulletLife: 350,         // Schritte (7 s)
  selfGrace: 8,            // so lange kann das eigene Geschoss den Schützen nicht treffen
  openWalls: 0.3,          // Anteil der Innenwände, die zusätzlich wegfallen (ergibt Schleifen)
  // solo
  lives: 3,
  maxLives: 5,
  respawnSteps: 75,        // 1,5 s nach einem Treffer
  shieldSteps: 100,        // danach 2 s unverwundbar
  levelDelay: 100,         // 2 s bis zum nächsten Level
  aiWake: 50,              // Computer-Panzer warten zu Levelbeginn 1 s
  killPoints: 100,
  levelBonus: 50,          // × Level
  timeBonusSec: 60,        // für jede Sekunde unter 60 s …
  timeBonusPer: 10,        // … 10 Punkte
  // Mehrspieler
  matchMs: 180000,         // Spiel dauert 3 Minuten
  roundMaxSteps: 3000,     // eine Runde höchstens 60 s
  roundEndDelay: 60,       // nach dem vorletzten Treffer noch 1,2 s (Geschosse fliegen weiter)
  roundPause: 100,         // 2 s Pause bis zur nächsten Runde
  hitPoints: 1,            // Treffer auf einen anderen Panzer
  winPoints: 1,            // als Letzter übrig
};

/** Zufallszahlen mit Seed (mulberry32). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const q10 = v => Math.round(v * 10);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const normAngle = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];
const DIR_ANGLE = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
const EVENT_TYPES = new Set(['boom', 'fire', 'round', 'rwin', 'out', 'level', 'clear', 'life']);

/** Labyrinth aus Zellen; Wände liegen auf den Zellkanten. Gleicher Seed → gleiches Labyrinth. */
class Maze {
  constructor(cols, rows, seed) {
    this.cols = cols;
    this.rows = rows;
    this.w = cols * CELL;
    this.h = rows * CELL;
    this.seed = seed >>> 0;
    const rng = mulberry32(this.seed);
    // hw[y][x]: Wand oben an Zelle (x, y), y = 0 … rows; vw[y][x]: Wand links an Zelle (x, y), x = 0 … cols
    this.hw = Array.from({ length: rows + 1 }, () => new Array(cols).fill(true));
    this.vw = Array.from({ length: rows }, () => new Array(cols + 1).fill(true));

    // Irrgarten mit Tiefensuche: jede Zelle erreichbar …
    const seen = new Uint8Array(cols * rows);
    const start = [Math.floor(rng() * cols), Math.floor(rng() * rows)];
    const stack = [start];
    seen[start[1] * cols + start[0]] = 1;
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const opts = [];
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[ny * cols + nx]) opts.push(d);
      }
      if (!opts.length) { stack.pop(); continue; }
      const d = opts[Math.floor(rng() * opts.length)];
      this.setWall(x, y, d, false);
      const nx = x + DX[d], ny = y + DY[d];
      seen[ny * cols + nx] = 1;
      stack.push([nx, ny]);
    }
    // … dann ein Teil der Innenwände weg, damit es Schleifen und Ausweichwege gibt
    for (let y = 1; y < rows; y++) for (let x = 0; x < cols; x++) if (this.hw[y][x] && rng() < RULES.openWalls) this.hw[y][x] = false;
    for (let y = 0; y < rows; y++) for (let x = 1; x < cols; x++) if (this.vw[y][x] && rng() < RULES.openWalls) this.vw[y][x] = false;

    this.buildRects();
  }

  wall(x, y, d) {
    if (d === 0) return this.hw[y][x];
    if (d === 1) return this.vw[y][x + 1];
    if (d === 2) return this.hw[y + 1][x];
    return this.vw[y][x];
  }

  setWall(x, y, d, v) {
    if (d === 0) this.hw[y][x] = v;
    else if (d === 1) this.vw[y][x + 1] = v;
    else if (d === 2) this.hw[y + 1][x] = v;
    else this.vw[y][x] = v;
  }

  /** Wände als Rechtecke (zusammenhängende Stücke zusammengefasst), je Zelle die nahen Rechtecke. */
  buildRects() {
    const T = WALL / 2;
    const rects = [];
    for (let y = 0; y <= this.rows; y++) {
      for (let x = 0; x < this.cols;) {
        if (!this.hw[y][x]) { x++; continue; }
        let e = x;
        while (e + 1 < this.cols && this.hw[y][e + 1]) e++;
        rects.push({ x0: x * CELL - T, x1: (e + 1) * CELL + T, y0: y * CELL - T, y1: y * CELL + T });
        x = e + 1;
      }
    }
    for (let x = 0; x <= this.cols; x++) {
      for (let y = 0; y < this.rows;) {
        if (!this.vw[y][x]) { y++; continue; }
        let e = y;
        while (e + 1 < this.rows && this.vw[e + 1][x]) e++;
        rects.push({ x0: x * CELL - T, x1: x * CELL + T, y0: y * CELL - T, y1: (e + 1) * CELL + T });
        y = e + 1;
      }
    }
    this.rects = rects;
    const M = 14; // reicht für Panzer (Radius 9) und Geschosse am Zellrand
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
    for (const r of rects) {
      const cx0 = clamp(Math.floor((r.x0 - M) / CELL), 0, this.cols - 1), cx1 = clamp(Math.floor((r.x1 + M) / CELL), 0, this.cols - 1);
      const cy0 = clamp(Math.floor((r.y0 - M) / CELL), 0, this.rows - 1), cy1 = clamp(Math.floor((r.y1 + M) / CELL), 0, this.rows - 1);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) this.cells[cy * this.cols + cx].push(r);
    }
  }

  cellAt(x, y) {
    return clamp(Math.floor(y / CELL), 0, this.rows - 1) * this.cols + clamp(Math.floor(x / CELL), 0, this.cols - 1);
  }

  /** Wände in der Nähe eines Punkts. */
  near(x, y) { return this.cells[this.cellAt(x, y)]; }

  /** Freie Sicht von a nach b (keine Wand dazwischen)? */
  clear(ax, ay, bx, by) {
    const dist = Math.hypot(bx - ax, by - ay);
    const n = Math.ceil(dist / 4);
    for (let i = 1; i < n; i++) {
      const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n;
      for (const r of this.near(x, y)) {
        if (x > r.x0 - 1.5 && x < r.x1 + 1.5 && y > r.y0 - 1.5 && y < r.y1 + 1.5) return false;
      }
    }
    return true;
  }

  /** Wegstrecke (in Zellen) jeder Zelle bis zur Zielzelle (Breitensuche). */
  flow(goal) {
    const dist = new Int16Array(this.cols * this.rows).fill(-1);
    dist[goal] = 0;
    const queue = [goal];
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i], x = c % this.cols, y = (c / this.cols) | 0;
      for (let d = 0; d < 4; d++) {
        if (this.wall(x, y, d)) continue;
        const n = (y + DY[d]) * this.cols + x + DX[d];
        if (dist[n] < 0) { dist[n] = dist[c] + 1; queue.push(n); }
      }
    }
    return dist;
  }

  /** Nächste Zelle auf dem Weg zum Ziel (laut flow), oder -1. */
  nextCell(flow, c) {
    const x = c % this.cols, y = (c / this.cols) | 0;
    let best = -1;
    for (let d = 0; d < 4; d++) {
      if (this.wall(x, y, d)) continue;
      const n = (y + DY[d]) * this.cols + x + DX[d];
      if (flow[n] >= 0 && flow[n] < flow[c] && (best < 0 || flow[n] < flow[best])) best = n;
    }
    return best;
  }

  center(c) { return [(c % this.cols + 0.5) * CELL, (((c / this.cols) | 0) + 0.5) * CELL]; }

  /** Startplätze für n Panzer: möglichst weit auseinander, Blick in einen freien Gang. */
  spawns(n) {
    const rng = mulberry32(this.seed ^ 0x5bd1e995);
    const { cols, rows } = this;
    const corners = [0, cols - 1, (rows - 1) * cols, rows * cols - 1];
    const chosen = [corners[Math.floor(rng() * 4)]];
    const xy = c => [c % cols, (c / cols) | 0];
    while (chosen.length < n) {
      let best = -1, bestD = -1;
      for (let c = 0; c < cols * rows; c++) {
        if (chosen.includes(c)) continue;
        const [x, y] = xy(c);
        let d = Infinity;
        for (const o of chosen) { const [ox, oy] = xy(o); d = Math.min(d, (x - ox) ** 2 + (y - oy) ** 2); }
        d += rng() * 0.5;
        if (d > bestD) { bestD = d; best = c; }
      }
      chosen.push(best);
    }
    return chosen.map(c => {
      const [x, y] = xy(c);
      // in Richtung Feldmitte schauen, sofern dort keine Wand ist
      const tx = cols / 2 - 0.5 - x, ty = rows / 2 - 0.5 - y;
      let bestDir = 1, bestScore = -Infinity;
      for (let d = 0; d < 4; d++) {
        const s = (this.wall(x, y, d) ? -100 : 0) + DX[d] * tx + DY[d] * ty;
        if (s > bestScore) { bestScore = s; bestDir = d; }
      }
      const [cx, cy] = this.center(c);
      return { x: cx, y: cy, a: DIR_ANGLE[bestDir] };
    });
  }
}

/**
 * Geschoss um dt Sekunden weiterbewegen; an Wänden prallt es ab. Gibt die Zahl der Abpraller zurück.
 * Wird beim Rechnen und beim Abspielen (Mitspieler) gleich benutzt.
 */
function moveBullet(maze, b, dt) {
  const dist = Math.hypot(b.vx, b.vy) * dt;
  const n = Math.max(1, Math.ceil(dist / 1.8));
  const d = dt / n;
  const br = RULES.bulletR;
  let bounces = 0;
  for (let i = 0; i < n; i++) {
    let nx = b.x + b.vx * d, ny = b.y + b.vy * d;
    for (let pass = 0; pass < 3; pass++) {
      let hit = false;
      for (const r of maze.near(nx, ny)) {
        const x0 = r.x0 - br, x1 = r.x1 + br, y0 = r.y0 - br, y1 = r.y1 + br;
        if (nx <= x0 || nx >= x1 || ny <= y0 || ny >= y1) continue;
        const inX = b.x > x0 && b.x < x1;
        const inY = b.y > y0 && b.y < y1;
        // von der Seite → waagerecht abprallen, von oben/unten → senkrecht, auf eine Ecke → beides
        if (!inX) { b.vx = -b.vx; nx = b.x; }
        if (!inY) { b.vy = -b.vy; ny = b.y; }
        if (inX && inY) { b.vx = -b.vx; b.vy = -b.vy; nx = b.x; ny = b.y; }
        hit = true;
        bounces++;
        break;
      }
      if (!hit) break;
    }
    b.x = nx;
    b.y = ny;
  }
  return bounces;
}

/** Panzer aus Wänden und vom Rand wegschieben. */
function pushOut(maze, t) {
  const R = RULES.tankR;
  for (let pass = 0; pass < 2; pass++) {
    for (const r of maze.near(t.x, t.y)) {
      const cx = clamp(t.x, r.x0, r.x1), cy = clamp(t.y, r.y0, r.y1);
      const dx = t.x - cx, dy = t.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= R * R) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        t.x += dx / d * (R - d);
        t.y += dy / d * (R - d);
      } else {
        // Mittelpunkt in der Wand: auf kürzestem Weg hinaus
        const out = [t.x - r.x0, r.x1 - t.x, t.y - r.y0, r.y1 - t.y];
        const m = Math.min(...out);
        if (m === out[0]) t.x = r.x0 - R; else if (m === out[1]) t.x = r.x1 + R;
        else if (m === out[2]) t.y = r.y0 - R; else t.y = r.y1 + R;
      }
    }
  }
  t.x = clamp(t.x, R, maze.w - R);
  t.y = clamp(t.y, R, maze.h - R);
}

class Game {
  /**
   * @param {{players: {id: string, name?: string}[], seed: number, onEvent?: Function, remote?: boolean, portrait?: boolean}} opts
   * remote: Mitspieler/Zuschauer – rechnet nicht selbst, sondern spielt die Stände des Gastgebers ab.
   * portrait: solo im Hochformat – Labyrinth hochkant (Spalten und Zeilen getauscht).
   */
  constructor({ players, seed = 1, onEvent = null, remote = false, portrait = false }) {
    this.players = players.slice(0, MAX_PLAYERS);
    this.solo = this.players.length === 1;
    this.remote = remote;
    [this.cols, this.rows] = gridSize(this.players.length);
    if (this.solo && portrait) [this.cols, this.rows] = [this.rows, this.cols];
    this.w = this.cols * CELL;
    this.h = this.rows * CELL;
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.onEvent = onEvent || (() => {});
    this.status = 'playing';   // playing | over (Vorschau: idle)
    this.tick = 0;
    this.acc = 0;
    this.places = null;        // { id: Platz } am Ende
    this.events = [];
    this.round = 0;            // Mehrspieler: Runde; solo: Level
    this.phase = 'play';       // play | ending | pause (Mehrspieler), play | clear (solo)
    this.phaseAt = 0;
    this.roundStart = 0;
    this.nextId = 1;
    this.bullets = [];         // { id, x, y, vx, vy, c (Farbe des Schützen), born, ttl }
    this.mazes = new Map();
    this.flowMap = null;       // solo: Wege zum Spieler (für die Computer-Panzer)
    // Gastgeber: was seit dem letzten Stand passiert ist
    this.log = [];
    this.prevLog = [];         // Ereignisse des vorigen Stands gehen noch einmal mit (falls ein Paket verloren geht)
    this.gone = [];
    this.seq = 0;
    this.sentTick = 0;
    // Mitspieler: empfangene Stände, Abspielzeit (in Schritten, mit Bruchteil)
    this.snaps = [];
    this.rt = 0;
    this.buffering = true;
    this.goneAt = new Map();
    this.seenEvents = new Map(); // Ereignis → Schritt (doppelt empfangene nur einmal auslösen)

    this.tanks = this.players.map((p, i) => this.makeTank(p, i, false));
    // Das erste Labyrinth entsteht bei allen gleich (gleicher Seed) – so sieht man es schon im Countdown.
    this.nextRound();
  }

  makeTank(p, i, ai) {
    return {
      id: p.id, name: p.name || '', color: i, ai: ai ? { nextShot: 0, err: 0, lx: 0, ly: 0, backUntil: 0, backRot: 1 } : null,
      x: 0, y: 0, a: 0, input: IDLE_INPUT, rot: 0, move: 0, fire: false, fireCd: 0,
      lives: RULES.lives, score: 0, kills: 0, deaths: 0, wins: 0,
      dead: false, out: false, outTick: null, respawnAt: 0, shieldUntil: 0,
    };
  }

  emit(e) { this.events.push(e); }
  flush() {
    const list = this.events;
    this.events = [];
    for (const e of list) this.onEvent(e);
  }

  /** Ereignis für die eigene Anzeige und für die Mitspieler. */
  fx(type, x, y, arg) {
    this.emit({ type, x, y, arg });
    this.log.push(`${this.tick}:${type}:${Math.round(x)}:${Math.round(y)}:${arg}`);
  }

  /** Gespielte Zeit in ms. */
  get time() { return this.tick * STEP_MS; }
  /** Mehrspieler: verbleibende Zeit in ms. */
  get timeLeft() { return Math.max(0, RULES.matchMs - this.time); }
  /** Solo: Computer-Panzer, die noch fahren. */
  get enemiesLeft() { return this.tanks.filter(t => t.ai && !t.dead).length; }

  tank(id) { return this.tanks.find(t => t.id === id); }
  bulletsOf(c) { let n = 0; for (const b of this.bullets) if (b.c === c) n++; return n; }

  mazeFor(round) {
    let m = this.mazes.get(round);
    if (!m) {
      m = new Maze(this.cols, this.rows, (this.seed ^ Math.imul(round, 0x9E3779B1)) >>> 0);
      if (this.mazes.size > 6) this.mazes.clear();
      this.mazes.set(round, m);
    }
    return m;
  }

  /**
   * Eingabe als eine Zahl 0–17: (Drehen + 1) + 3 × (Fahren + 1) + 9 × Feuer.
   * Drehen −1 links, 1 rechts; Fahren −1 rückwärts, 1 vorwärts; Feuer gedrückt halten = Dauerfeuer.
   */
  setInput(id, code) {
    const t = this.tank(id);
    if (!t || !Number.isInteger(code) || code < 0 || code > 17) return;
    t.input = code;
    t.rot = (code % 3) - 1;
    t.move = (Math.floor(code / 3) % 3) - 1;
    t.fire = code >= 9;
  }

  /** Spieler entfernen (z. B. Verbindung weg). Nur Gastgeber. */
  kill(id) {
    const t = this.tank(id);
    if (!t || t.out || this.status !== 'playing' || this.remote) return;
    t.dead = true;
    t.out = true;
    t.outTick = this.tick;
    this.fx('out', t.x, t.y, t.color);
    this.checkEnd();
    if (this.status === 'over') this.emit({ type: 'over' });
    this.flush();
  }

  update(dt) {
    if (this.status !== 'playing') return;
    if (this.remote) { this.playback(dt); return; }
    this.acc += dt;
    if (this.acc > STEP_MS * 15) this.acc = STEP_MS; // nach Hängern nicht alles nachholen
    while (this.status === 'playing' && this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      this.step();
    }
  }

  // ---------- Rechnen (solo und Gastgeber) ----------
  /** Neue Runde bzw. neues Level: neues Labyrinth, alle an ihre Startplätze. */
  nextRound() {
    this.round++;
    this.maze = this.mazeFor(this.round);
    for (const b of this.bullets) this.gone.push([b.id, this.tick]);
    this.bullets = [];
    if (this.solo) {
      // Level n: 1 + n Computer-Panzer (höchstens 7)
      const n = Math.min(MAX_PLAYERS - 1, 1 + this.round);
      this.tanks.length = 1;
      for (let i = 1; i <= n; i++) this.tanks.push(this.makeTank({ id: 'cpu' + i }, i, true));
    }
    const spots = this.maze.spawns(this.tanks.length);
    this.tanks.forEach((t, i) => {
      if (t.out) return;
      Object.assign(t, spots[i]);
      t.dead = false;
      t.fireCd = 0;
      t.respawnAt = 0;
      t.shieldUntil = 0;
      if (t.ai) { t.ai.nextShot = this.tick + RULES.aiWake; t.ai.lx = t.x; t.ai.ly = t.y; }
    });
    this.flowMap = null;
    this.phase = 'play';
    this.roundStart = this.tick;
    if (!this.remote && this.tick > 0) this.fx(this.solo ? 'level' : 'round', this.w / 2, this.h / 2, this.round);
  }

  shoot(t) {
    const S = RULES.bulletSpeed;
    const b = {
      id: this.nextId++, x: t.x, y: t.y, vx: Math.cos(t.a) * S, vy: Math.sin(t.a) * S,
      c: t.color, born: this.tick, ttl: RULES.bulletLife,
    };
    // vom Mittelpunkt bis zur Rohrmündung – steht der Panzer an einer Wand, prallt es schon hier ab
    moveBullet(this.maze, b, (RULES.tankR + 2) / S);
    this.bullets.push(b);
    if (!t.ai || !this.solo) this.fx('fire', b.x, b.y, t.color);
    else this.emit({ type: 'fire', x: b.x, y: b.y, arg: t.color });
  }

  step() {
    this.tick++;
    const maze = this.maze;
    const dt = STEP_S;
    if (this.solo) this.think();

    // 1. Panzer fahren und schießen
    for (const t of this.tanks) {
      if (t.out) continue;
      if (t.dead) {
        if (!t.respawnAt || this.tick < t.respawnAt) continue;
        this.respawn(t);
      }
      t.a = normAngle(t.a + t.rot * RULES.turn * dt);
      const v = t.move > 0 ? RULES.speed : t.move < 0 ? -RULES.reverse : 0;
      if (v) {
        for (let i = 0; i < 2; i++) {
          t.x += Math.cos(t.a) * v * dt / 2;
          t.y += Math.sin(t.a) * v * dt / 2;
          pushOut(maze, t);
        }
      }
      if (t.fireCd > 0) t.fireCd--;
      else if (t.fire && this.bulletsOf(t.color) < RULES.maxBullets) {
        this.shoot(t);
        t.fireCd = RULES.fireEvery;
      }
    }

    // 2. Panzer schieben sich gegenseitig weg
    const R2 = RULES.tankR * 2;
    for (let i = 0; i < this.tanks.length; i++) {
      const a = this.tanks[i];
      if (a.dead || a.out) continue;
      for (let j = i + 1; j < this.tanks.length; j++) {
        const b = this.tanks[j];
        if (b.dead || b.out) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= R2 || d < 1e-6) continue;
        const p = (R2 - d) / 2;
        a.x -= dx / d * p; a.y -= dy / d * p;
        b.x += dx / d * p; b.y += dy / d * p;
        pushOut(maze, a);
        pushOut(maze, b);
      }
    }

    // 3. Geschosse fliegen und prallen ab
    let bounced = false;
    for (const b of this.bullets) {
      if (moveBullet(maze, b, dt)) bounced = true;
      b.ttl--;
      if (b.born === this.tick) { b.bx = b.x; b.by = b.y; b.bvx = b.vx; b.bvy = b.vy; } // Stand am Ende des ersten Schritts
    }
    if (bounced) this.emit({ type: 'bounce' });
    this.bullets = this.bullets.filter(b => {
      if (b.ttl > 0) return true;
      this.gone.push([b.id, this.tick]);
      return false;
    });

    // 4. Treffer – auch das eigene Geschoss, sobald es die Mündung verlassen hat
    const rr = (RULES.tankR + RULES.bulletR) ** 2;
    this.bullets = this.bullets.filter(b => {
      for (const t of this.tanks) {
        if (t.dead || t.out) continue;
        if (t.color === b.c && this.tick - b.born < RULES.selfGrace) continue;
        if ((t.x - b.x) ** 2 + (t.y - b.y) ** 2 >= rr) continue;
        this.gone.push([b.id, this.tick]);
        if (this.tick >= t.shieldUntil) this.hit(t, b.c);
        return false;
      }
      return true;
    });

    this.progress();
    this.checkEnd();
    this.emit({ type: 'step' });
    if (this.status === 'over') this.emit({ type: 'over' });
    this.flush();
  }

  hit(t, by) {
    t.dead = true;
    t.deaths++;
    t.fire = false;
    this.fx('boom', t.x, t.y, t.color);
    const shooter = this.tanks.find(k => k.color === by);
    if (shooter && shooter !== t) {
      shooter.kills++;
      if (!shooter.ai) shooter.score += this.solo ? RULES.killPoints : RULES.hitPoints;
    }
    if (!this.solo || t.ai) return;
    t.lives--;
    if (t.lives <= 0) {
      t.lives = 0;
      t.out = true;
      t.outTick = this.tick;
      this.fx('out', t.x, t.y, t.color);
    } else {
      t.respawnAt = this.tick + RULES.respawnSteps;
    }
  }

  /** Solo: wieder auftauchen, möglichst weit weg von den Computer-Panzern. */
  respawn(t) {
    const maze = this.maze;
    let best = 0, bestD = -1;
    for (let c = 0; c < maze.cols * maze.rows; c++) {
      const [x, y] = maze.center(c);
      let d = Infinity;
      for (const o of this.tanks) if (o !== t && !o.dead && !o.out) d = Math.min(d, (o.x - x) ** 2 + (o.y - y) ** 2);
      for (const b of this.bullets) d = Math.min(d, ((b.x - x) ** 2 + (b.y - y) ** 2) * 4);
      if (d > bestD) { bestD = d; best = c; }
    }
    [t.x, t.y] = maze.center(best);
    t.dead = false;
    t.respawnAt = 0;
    t.shieldUntil = this.tick + RULES.shieldSteps;
    t.fireCd = 0;
  }

  /** Runden- bzw. Levelablauf. */
  progress() {
    if (this.solo) {
      const me = this.tanks[0];
      if (this.phase === 'play' && !me.out && this.enemiesLeft === 0) {
        this.phase = 'clear';
        this.phaseAt = this.tick + RULES.levelDelay;
        const sec = (this.tick - this.roundStart) * STEP_S;
        const bonus = RULES.levelBonus * this.round
          + Math.max(0, Math.floor(RULES.timeBonusSec - sec)) * RULES.timeBonusPer;
        me.score += bonus;
        if (me.dead) this.respawn(me);
        me.shieldUntil = this.phaseAt; // übrige Geschosse können nicht mehr schaden
        this.fx('clear', this.w / 2, this.h / 2, bonus);
        if (me.lives < RULES.maxLives) {
          me.lives++;
          this.fx('life', me.x, me.y, me.color);
        }
      } else if (this.phase === 'clear' && this.tick >= this.phaseAt) {
        this.nextRound();
      }
      return;
    }
    const alive = this.tanks.filter(t => !t.dead && !t.out);
    if (this.phase === 'play') {
      if (alive.length <= 1) { this.phase = 'ending'; this.phaseAt = this.tick + RULES.roundEndDelay; }
      else if (this.tick - this.roundStart >= RULES.roundMaxSteps) { this.phase = 'ending'; this.phaseAt = this.tick; }
    }
    if (this.phase === 'ending' && this.tick >= this.phaseAt) {
      const left = this.tanks.filter(t => !t.dead && !t.out);
      if (left.length === 1) {
        left[0].wins++;
        left[0].score += RULES.winPoints;
        this.fx('rwin', left[0].x, left[0].y, left[0].color);
      } else {
        this.fx('rwin', this.w / 2, this.h / 2, 9); // unentschieden
      }
      this.phase = 'pause';
      this.phaseAt = this.tick + RULES.roundPause;
    } else if (this.phase === 'pause' && this.tick >= this.phaseAt) {
      this.nextRound();
    }
  }

  checkEnd() {
    if (this.status !== 'playing') return;
    const humans = this.tanks.filter(t => !t.ai);
    const active = humans.filter(t => !t.out).length;
    const over = this.solo ? active === 0 : (active <= 1 || this.time >= RULES.matchMs);
    if (!over) return;
    this.status = 'over';
    // Platz: Punkte, dann Treffer, dann weniger getroffen worden
    const order = [...humans].sort((a, b) =>
      (b.score - a.score) || (b.kills - a.kills) || (a.deaths - b.deaths) || (a.color - b.color));
    this.places = {};
    order.forEach((t, i) => { this.places[t.id] = i + 1; });
  }

  // ---------- Computer-Panzer (solo) ----------
  /** Wohin fliegt ein Schuss in Richtung a? Gibt den ersten getroffenen Panzer zurück (oder null). */
  simShot(t, a, steps = 140) {
    const S = RULES.bulletSpeed;
    const b = { x: t.x, y: t.y, vx: Math.cos(a) * S, vy: Math.sin(a) * S };
    moveBullet(this.maze, b, (RULES.tankR + 2) / S);
    const rr = (RULES.tankR + RULES.bulletR + 1) ** 2;
    for (let i = 1; i <= steps; i++) {
      moveBullet(this.maze, b, STEP_S);
      for (const o of this.tanks) {
        if (o.dead || o.out || (o === t && i < RULES.selfGrace)) continue;
        if ((o.x - b.x) ** 2 + (o.y - b.y) ** 2 < rr) return o;
      }
    }
    return null;
  }

  think() {
    const me = this.tanks[0];
    const target = !me.dead && !me.out ? me : null;
    const maze = this.maze;
    if (target && (!this.flowMap || this.tick % 10 === 0)) this.flowMap = maze.flow(maze.cellAt(target.x, target.y));
    const lvl = Math.min(1, (this.round - 1) / 6);       // 0 im ersten Level, 1 ab Level 7
    const cooldown = Math.round(75 - 45 * lvl);          // Schritte zwischen zwei Schüssen (1,5 s … 0,6 s)
    const maxB = 1 + Math.round(2 * lvl);                // eigene Geschosse gleichzeitig
    const errMax = 0.3 - 0.24 * lvl;                     // Zielfehler (Bogenmaß)
    const bankEvery = Math.round(18 - 12 * lvl);         // wie oft ein Schuss über Bande geprüft wird

    for (const t of this.tanks) {
      if (!t.ai || t.dead) continue;
      const ai = t.ai;
      t.fire = false;
      if (this.tick < this.roundStart + RULES.aiWake || !target) { t.rot = 0; t.move = 0; continue; }

      // festgefahren? kurz zurücksetzen
      if ((this.tick + t.color * 5) % 40 === 0) {
        if (t.move > 0 && Math.hypot(t.x - ai.lx, t.y - ai.ly) < 4) {
          ai.backUntil = this.tick + 18;
          ai.backRot = this.rng() < 0.5 ? -1 : 1;
        }
        ai.lx = t.x;
        ai.ly = t.y;
      }
      if ((this.tick + t.color * 7) % 50 === 0) ai.err = (this.rng() * 2 - 1) * errMax;
      if (this.tick < ai.backUntil) { t.move = -1; t.rot = ai.backRot; continue; }

      const dist = Math.hypot(target.x - t.x, target.y - t.y);
      const see = dist < 420 && maze.clear(t.x, t.y, target.x, target.y);
      let goal;
      if (see) {
        goal = Math.atan2(target.y - t.y, target.x - t.x) + ai.err;
      } else {
        const c = maze.cellAt(t.x, t.y);
        const n = maze.nextCell(this.flowMap, c);
        const [gx, gy] = maze.center(n >= 0 ? n : c);
        goal = Math.atan2(gy - t.y, gx - t.x);
      }
      const diff = normAngle(goal - t.a);
      t.rot = Math.abs(diff) < 0.06 ? 0 : Math.sign(diff);
      if (see) t.move = dist > 150 ? (Math.abs(diff) < 0.6 ? 1 : 0) : dist < 70 ? -1 : 0;
      else t.move = Math.abs(diff) < 0.7 ? 1 : 0;

      // Schießen: direkt (mit Zielfehler) oder über Bande, wenn die Vorausberechnung trifft
      if (t.fireCd || this.tick < ai.nextShot || this.bulletsOf(t.color) >= maxB) continue;
      let shoot = false;
      if (see && Math.abs(diff) < 0.1) {
        const first = this.simShot(t, t.a);
        shoot = !first || !first.ai; // nicht sich selbst oder andere Computer-Panzer treffen
      } else if ((this.tick + t.color) % bankEvery === 0) {
        shoot = this.simShot(t, t.a) === target;
      }
      if (shoot) {
        t.fire = true;
        ai.nextShot = this.tick + cooldown;
      }
    }
  }

  // ---------- Übertragung (Mehrspieler) ----------
  /**
   * Gastgeber: aktueller Stand.
   * k Panzer (je Spieler "x:y:Winkel:Punkte:Treffer:Getroffen[:Flags]", Flags d getroffen, o raus, m fährt),
   * b Geschosse ("id:x:y:vx:vy:Farbe[:geboren]" – neue mit dem Stand am Ende ihres ersten Schritts),
   * x entfernt ("id:Schritt"), e Ereignisse ("Schritt:Art:x:y:Wert", die des vorigen Stands noch einmal),
   * r Runde; im letzten Stand p die Plätze.
   * Orte und Geschwindigkeiten in Zehnteln, Winkel in Hundertstel, ids zur Basis 36.
   */
  takeOutbox() {
    const t = this.tick;
    const since = this.sentTick;
    const tank = s => {
      const fl = (s.out ? 'o' : '') + (s.dead ? 'd' : '') + (s.move && !s.dead ? 'm' : '');
      return `${q10(s.x)}:${q10(s.y)}:${Math.round(s.a * 100)}:${s.score}:${s.kills}:${s.deaths}` + (fl ? ':' + fl : '');
    };
    const bullet = b => (b.born > since && b.bx !== undefined
      ? `${b.id.toString(36)}:${q10(b.bx)}:${q10(b.by)}:${q10(b.bvx)}:${q10(b.bvy)}:${b.c}:${b.born}`
      : `${b.id.toString(36)}:${q10(b.x)}:${q10(b.y)}:${q10(b.vx)}:${q10(b.vy)}:${b.c}`);
    const msg = {
      q: ++this.seq, t, r: this.round,
      k: this.tanks.map(tank).join(','),
      b: this.bullets.map(bullet).join(','),
      x: this.gone.map(([id, tk]) => id.toString(36) + ':' + tk).join(','),
      e: [...this.prevLog, ...this.log].join(','),
    };
    this.prevLog = this.log;
    this.log = [];
    this.gone = [];
    this.sentTick = t;
    if (this.status === 'over') msg.p = this.tanks.map(s => this.places[s.id]);
    return msg;
  }

  /** Mitspieler: Stand vom Gastgeber übernehmen (wird in playback() abgespielt). */
  applyState(st) {
    if (!st || typeof st.k !== 'string' || this.status !== 'playing') return;
    const snap = this.parse(st);
    if (!this.buffering && snap.t <= this.rt) return; // zu spät, schon abgespielt
    const snaps = this.snaps;
    let i = snaps.length;
    while (i > 0 && snaps[i - 1].t > snap.t) i--;
    if (i > 0 && snaps[i - 1].t === snap.t) return;
    snaps.splice(i, 0, snap);
    snap.events = snap.events.filter(e => {
      if (this.seenEvents.has(e.key)) return false;
      this.seenEvents.set(e.key, e.tick);
      return true;
    });
    if (this.seenEvents.size > 2000) {
      for (const [k, tk] of this.seenEvents) if (tk < snap.t - 500) this.seenEvents.delete(k);
    }
    for (const [id, tk] of snap.gone) this.goneAt.set(id, tk);
    if (this.goneAt.size > 4000) this.goneAt.clear();
  }

  parse(st) {
    const int = (v, lo, hi) => Math.max(lo, Math.min(hi, parseInt(v, 10) || 0));
    const W = this.w * 10, H = this.h * 10;
    const list = (str, max) => (typeof str === 'string' && str ? str.split(',').slice(0, max) : []);
    const t = int(st.t, 0, 1e7);
    const tanks = this.tanks.map((_, i) => {
      const [x, y, a, sc, ki, de, fl = ''] = (list(st.k, MAX_PLAYERS)[i] || '').split(':');
      return {
        x: int(x, 0, W) / 10, y: int(y, 0, H) / 10, a: int(a, -700, 700) / 100,
        score: int(sc, 0, 1e6), kills: int(ki, 0, 1e6), deaths: int(de, 0, 1e6),
        dead: fl.includes('d'), out: fl.includes('o'), moving: fl.includes('m'),
      };
    });
    const bullets = new Map();
    for (const e of list(st.b, 200)) {
      const [id, x, y, vx, vy, c, born] = e.split(':');
      const n = parseInt(id, 36);
      if (!n) continue;
      const b = born === undefined ? null : int(born, 0, 1e7);
      bullets.set(n, {
        id: n, x: int(x, 0, W) / 10, y: int(y, 0, H) / 10,
        vx: int(vx, -3000, 3000) / 10, vy: int(vy, -3000, 3000) / 10,
        c: int(c, 0, MAX_PLAYERS - 1), born: b, ref: b ?? t,
      });
    }
    const events = [];
    for (const e of list(st.e, 300)) {
      const [tk, type, x, y, arg] = e.split(':');
      if (!EVENT_TYPES.has(type)) continue;
      events.push({ key: e, tick: int(tk, 0, 1e7), type, x: int(x, 0, this.w), y: int(y, 0, this.h), arg: int(arg, 0, 1e6) });
    }
    events.sort((p, q) => p.tick - q.tick);
    return {
      t, round: int(st.r, 1, 1e5), tanks, bullets,
      gone: list(st.x, 1000).map(e => e.split(':')).map(([id, tk]) => [parseInt(id, 36) || 0, int(tk, 0, 1e7)]),
      events, fired: 0,
      places: Array.isArray(st.p) ? st.p : null,
    };
  }

  playback(dt) {
    const snaps = this.snaps;
    if (!snaps.length) return;
    if (this.buffering) {
      // erst zwei Stände sammeln, damit das Abspielen trotz schwankender Laufzeit gleichmäßig bleibt
      if (snaps.length < 2 && !snaps[0].places) return;
      this.buffering = false;
      this.rt = snaps[0].t;
    }
    // etwa ein Paket hinter dem neuesten Stand bleiben: sanft schneller/langsamer, bei großem Rückstand springen
    const latest = snaps[snaps.length - 1].t;
    const lag = latest - BATCH_STEPS - this.rt;
    if (lag > BATCH_STEPS * 4) this.rt = latest - BATCH_STEPS;
    const rate = 1 + Math.max(-0.25, Math.min(0.25, lag * 0.03));
    this.rt = Math.min(latest, this.rt + (dt / STEP_MS) * rate);
    const rt = this.rt;

    for (const sn of snaps) {
      while (sn.fired < sn.events.length && sn.events[sn.fired].tick <= rt) {
        const e = sn.events[sn.fired++];
        this.emit({ type: e.type, x: e.x, y: e.y, arg: e.arg });
      }
    }
    while (snaps.length > 1 && snaps[1].t <= rt) snaps.shift();
    const a = snaps[0];
    const b = snaps[1] || null;
    this.tick = Math.floor(rt);
    this.view(a, b, rt);

    if (!b && a.places) this.finish(a.places);
    this.flush();
  }

  /** Was zur Abspielzeit rt zu sehen ist (zwischen den Ständen a und b). */
  view(a, b, rt) {
    if (a.round !== this.round) {
      this.round = a.round;
      this.maze = this.mazeFor(a.round);
    }
    const maze = this.maze;
    const same = b && b.round === a.round;
    const f = same ? (rt - a.t) / (b.t - a.t) : 0;
    this.tanks.forEach((s, i) => {
      const sa = a.tanks[i];
      const sb = same ? b.tanks[i] : sa;
      const cur = f < 0.5 ? sa : sb;
      if (sa.dead !== sb.dead) {
        const src = sa.dead ? sb : sa;
        s.x = src.x; s.y = src.y; s.a = src.a;
      } else {
        s.x = sa.x + (sb.x - sa.x) * f;
        s.y = sa.y + (sb.y - sa.y) * f;
        s.a = sa.a + normAngle(sb.a - sa.a) * f;
      }
      s.score = cur.score;
      s.kills = cur.kills;
      s.deaths = cur.deaths;
      s.dead = cur.dead;
      s.move = cur.moving ? 1 : 0;
      if (cur.out && !s.out) { s.out = true; s.outTick = this.tick; }
    });

    // Geschosse aus ihrem letzten bekannten Stand im Labyrinth weiterrechnen
    const at = o => {
      const p = { id: o.id, c: o.c, x: o.x, y: o.y, vx: o.vx, vy: o.vy };
      const ticks = rt - o.ref;
      const n = Math.floor(ticks);
      for (let i = 0; i < n; i++) moveBullet(maze, p, STEP_S);
      if (ticks > n) moveBullet(maze, p, STEP_S * (ticks - n));
      return p;
    };
    const out = [];
    for (const o of a.bullets.values()) {
      if (o.ref > rt) continue;
      if (same && !b.bullets.has(o.id)) {
        const g = this.goneAt.get(o.id);
        if (g === undefined || g <= rt) continue;
      }
      out.push(at(o));
    }
    if (same) {
      for (const o of b.bullets.values()) {
        if (a.bullets.has(o.id) || o.born === null || o.born > rt) continue;
        out.push(at(o));
      }
    }
    this.bullets = out;
  }

  finish(places) {
    this.status = 'over';
    this.places = {};
    const n = this.tanks.length;
    this.tanks.forEach((s, i) => { this.places[s.id] = Math.max(1, Math.min(n, parseInt(places[i], 10) || n)); });
    this.emit({ type: 'over' });
  }
}
