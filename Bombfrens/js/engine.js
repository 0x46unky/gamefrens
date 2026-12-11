// Spiellogik: Raster mit festen Mauern und Kisten, Bomben mit Kreuz-Explosion und Kettenreaktion,
// Extras, Runden, schrumpfendes Feld, Computer-Gegner. Nur der Gastgeber (oder solo) rechnet;
// Mitspieler übernehmen den Stand (applyState) und sagen nur die eigene Bewegung voraus.
const BOMB_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
const MAX_PLAYERS = 8;
const IDLE_INPUT = 0;            // Eingabe = Richtung (0 keine, 1 hoch, 2 rechts, 3 runter, 4 links) + 5 × Bombe
const BATCH_STEPS = 6;           // Gastgeber schickt alle 6 Schritte den Stand (10/s)
const CELL = 32;                 // Einheiten je Feld (Zeichnen)

const RULES = {
  TPS: 60,
  fuseMs: 2400,
  chainMs: 80,                   // von einer Flamme getroffene Bombe geht kurz danach hoch
  flameMs: 550,
  speed0: 3.6, speedStep: 0.55, speedLvMax: 6,       // Felder je Sekunde
  range0: 2, rangeMax: 9,
  bombs0: 1, bombsMax: 8,
  crateChance: 0.72,
  powerChance: 0.34,
  roundMs: 120000,               // danach wächst das Feld von außen zu
  shrinkMs: 170,
  matchWins: 3,                  // Mehrspieler: wer zuerst 3 Runden gewinnt
  roundEndMs: 1500,              // Nachlauf, bevor eine Runde gewertet wird
  interMs: 2600,                 // Pause zwischen Runden
  soloLives: 3,
  pts: { crate: 10, kill: 200, levelBase: 300, levelStep: 100, timeBonusSec: 45, timeBonusPerSec: 10 },
};

const TILE = { FLOOR: 0, WALL: 1, CRATE: 2, BURN: 3 };
const POWER = { NONE: 0, BOMB: 1, RANGE: 2, SPEED: 3 };
const DIRS = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]];

/** Feldgröße (Spalten, Zeilen) für n Teilnehmer – immer ungerade, damit das Säulenraster aufgeht. */
function gridSize(n) {
  if (n <= 2) return [13, 11];
  if (n <= 4) return [15, 13];
  if (n <= 6) return [19, 13];
  return [21, 15];
}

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

class Game {
  /**
   * @param {{players:{id,name,bot?}[], seed:number, onEvent?:Function, remote?:boolean}} opts
   * Solo: genau ein Spieler – die Computer-Gegner legt das Spiel selbst an.
   */
  constructor({ players, seed, onEvent = () => {}, remote = false }) {
    this.solo = players.length === 1;
    this.remote = remote;
    this.seed = seed >>> 0;
    this.rand = makeRng(this.seed);
    this.onEvent = onEvent;
    this.status = 'playing';       // playing | over | idle
    this.phase = 'round';          // round | end | inter
    this.tick = 0;
    this.time = 0;                 // Spielzeit gesamt (ms)
    this.roundTime = 0;
    this.round = 0;
    this.level = 1;
    this.lives = RULES.soloLives;
    this.places = null;
    this.events = [];              // für Mitspieler: [id, typ, arg, x, y, Zeit]
    this.evId = 0;
    this.lastEv = 0;
    this.acc = 0;
    this.actors = players.slice(0, MAX_PLAYERS).map((p, i) => this.newActor(p, i));
    this.bombs = [];
    this.levelStart = 0;
    if (this.solo) this.actors[0].score = 0;
    const n = this.solo ? 1 + this.botCount() : this.actors.length;
    [this.cols, this.rows] = gridSize(n);
    this.grid = new Uint8Array(this.cols * this.rows);
    this.power = new Uint8Array(this.cols * this.rows);
    this.flame = new Float32Array(this.cols * this.rows);
    this.flameOwner = new Int8Array(this.cols * this.rows);
    if (!remote) this.startRound();
    else this.buildGrid(); // Vorschau, bis der erste Stand kommt
  }

  get w() { return this.cols * CELL; }
  get h() { return this.rows * CELL; }
  idx(x, y) { return y * this.cols + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.cols && y < this.rows; }
  actor(id) { return this.actors.find(a => a.id === id); }
  get timeLeft() { return Math.max(0, RULES.roundMs - this.roundTime); }
  get enemiesLeft() { return this.actors.filter(a => a.bot && a.alive).length; }

  newActor(p, i) {
    return {
      id: String(p.id), name: String(p.name || ''), color: i, bot: !!p.bot,
      x: 1.5, y: 1.5, face: 3, input: IDLE_INPUT, bombWas: false, alive: true,
      maxBombs: RULES.bombs0, range: RULES.range0, speedLv: 0, active: 0,
      wins: 0, kills: 0, score: 0, ai: null, net: null,
    };
  }

  botCount() { return Math.min(MAX_PLAYERS - 1, this.level); }

  emit(type, arg = 0, x = 0, y = 0) {
    const e = { type, arg, x, y };
    this.onEvent(e);
    if (!this.remote && !this.solo && type !== 'step') {
      this.events.push([++this.evId, type, arg, Math.round(x * 10), Math.round(y * 10), this.time]);
    }
  }

  // ---------- Aufbau ----------
  buildGrid() {
    const { cols, rows } = this;
    this.grid.fill(TILE.FLOOR);
    this.power.fill(POWER.NONE);
    this.flame.fill(0);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const border = x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
        if (border || (x % 2 === 0 && y % 2 === 0)) this.grid[this.idx(x, y)] = TILE.WALL;
      }
    }
  }

  spawnPoints() {
    const { cols: c, rows: r } = this;
    const mx = (c - 1) / 2 % 2 === 0 ? (c - 1) / 2 - 1 : (c - 1) / 2;
    const my = (r - 1) / 2 % 2 === 0 ? (r - 1) / 2 - 1 : (r - 1) / 2;
    return [[1, 1], [c - 2, r - 2], [c - 2, 1], [1, r - 2], [mx, 1], [mx, r - 2], [1, my], [c - 2, my]];
  }

  startRound() {
    if (this.solo) {
      // Gegner für das Level (bei Neustart nach Tod gleiche Anzahl)
      const me = this.actors[0];
      const bots = this.botCount();
      this.actors = [me];
      for (let i = 0; i < bots; i++) this.actors.push(this.newActor({ id: 'bot' + i, name: '', bot: true }, i + 1));
      [this.cols, this.rows] = gridSize(1 + bots);
      this.grid = new Uint8Array(this.cols * this.rows);
      this.power = new Uint8Array(this.cols * this.rows);
      this.flame = new Float32Array(this.cols * this.rows);
      this.flameOwner = new Int8Array(this.cols * this.rows);
    }
    this.round++;
    this.roundTime = 0;
    this.levelStart = this.time;
    this.phase = 'round';
    this.endAt = 0;
    this.bombs = [];
    this.shrinkList = null;
    this.shrinkPos = 0;
    this.shrinkT = 0;
    this.buildGrid();
    const spawns = this.spawnPoints();
    // um die Startpunkte frei lassen (Manhattan-Abstand ≤ 2)
    const keep = new Set();
    for (let i = 0; i < this.actors.length; i++) {
      const [sx, sy] = spawns[i];
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dy) <= 2 && this.inside(sx + dx, sy + dy)) keep.add(this.idx(sx + dx, sy + dy));
      }
    }
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] === TILE.FLOOR && !keep.has(i) && this.rand() < RULES.crateChance) this.grid[i] = TILE.CRATE;
    }
    this.actors.forEach((a, i) => {
      const [sx, sy] = spawns[i];
      Object.assign(a, {
        x: sx + 0.5, y: sy + 0.5, face: 3, alive: true, maxBombs: RULES.bombs0, range: RULES.range0,
        speedLv: 0, active: 0, bombWas: false, ai: a.bot ? this.newAi() : null,
      });
      if (a.bot) a.input = IDLE_INPUT;
    });
    this.emit(this.solo ? 'level' : 'round', this.solo ? this.level : this.round);
  }

  // ---------- Eingabe ----------
  setInput(id, v) {
    const a = this.actor(id);
    if (a && Number.isInteger(v) && v >= 0 && v <= 9) a.input = v;
  }

  kill(id) {
    const a = this.actor(id);
    if (a && a.alive) this.die(a, -1);
  }

  // ---------- Bewegung ----------
  /** Darf a das Feld betreten? Bomben halten auf, außer man steht noch darauf. */
  free(x, y, a) {
    if (!this.inside(x, y)) return false;
    if (this.grid[this.idx(x, y)] !== TILE.FLOOR) return false;
    for (const b of this.bombs) {
      if (b.x === x && b.y === y && !(b.pass && b.pass.has(a.id))) return false;
    }
    return true;
  }

  speedOf(a) {
    let s = RULES.speed0 + a.speedLv * RULES.speedStep;
    if (a.bot && a.ai) s *= a.ai.speedF;
    return s;
  }

  /** Bewegt a um dist Felder in Richtung dir; hilft um Ecken und rastet in die Spur ein. */
  move(a, dir, dist) {
    if (!dir) return;
    a.face = dir;
    const [dx, dy] = DIRS[dir];
    const hor = dx !== 0;
    const d = hor ? dx : dy;
    // along = Achse der Bewegung, cross = quer dazu
    const getA = () => (hor ? a.x : a.y);
    const getC = () => (hor ? a.y : a.x);
    const setA = v => { if (hor) a.x = v; else a.y = v; };
    const setC = v => { if (hor) a.y = v; else a.x = v; };
    const cellFree = (al, cr) => (hor ? this.free(al, cr, a) : this.free(cr, al, a));

    const ca = Math.floor(getA());
    const cc = Math.floor(getC());
    const off = getC() - (cc + 0.5);
    if (Math.abs(off) > 1e-4) {
      const s = Math.sign(off);
      if (!cellFree(ca + d, cc) && Math.abs(off) > 0.2 && cellFree(ca, cc + s) && cellFree(ca + d, cc + s)) {
        // Ecke: in die Nachbarspur rutschen
        const target = cc + s + 0.5;
        const step = Math.min(dist, Math.abs(target - getC()));
        setC(getC() + s * step);
        return;
      }
      const step = Math.min(dist, Math.abs(off));
      setC(getC() - s * step);
      dist -= step;
      if (dist <= 0) return;
    }
    const center = ca + 0.5;
    let n = getA() + d * dist;
    if (!cellFree(ca + d, cc)) {
      n = d > 0 ? Math.min(n, Math.max(getA(), center)) : Math.max(n, Math.min(getA(), center));
    }
    setA(n);
  }

  // ---------- Schritt ----------
  update(dt) {
    if (this.status !== 'playing') return;
    if (this.remote) { this.remoteUpdate(dt); return; }
    this.acc += dt;
    const ms = 1000 / RULES.TPS;
    let n = 0;
    while (this.acc >= ms && n < 30 && this.status === 'playing') {
      this.step(ms);
      this.acc -= ms;
      n++;
    }
  }

  step(ms) {
    this.tick++;
    this.time += ms;
    if (this.phase === 'inter') {
      if (this.time >= this.interUntil) this.startRound();
      this.emit('step');
      return;
    }
    this.roundTime += ms;

    for (const a of this.actors) {
      if (!a.alive) continue;
      if (a.bot) this.think(a, ms);
      const dir = a.input % 5;
      const bomb = a.input >= 5;
      a.moving = dir !== 0;
      this.move(a, dir, this.speedOf(a) * ms / 1000);
      if (bomb && !a.bombWas) this.placeBomb(a);
      a.bombWas = bomb;
    }

    // Bomben, auf denen niemand mehr steht, halten ab jetzt auf
    for (const b of this.bombs) {
      if (!b.pass) continue;
      for (const id of [...b.pass]) {
        const a = this.actor(id);
        if (!a || !a.alive || Math.abs(a.x - (b.x + 0.5)) >= 0.95 || Math.abs(a.y - (b.y + 0.5)) >= 0.95) b.pass.delete(id);
      }
    }

    // Zündschnüre
    for (const b of this.bombs) b.t -= ms;
    let guard = 0;
    while (guard++ < 64) {
      const i = this.bombs.findIndex(b => b.t <= 0);
      if (i < 0) break;
      const [b] = this.bombs.splice(i, 1);
      this.explode(b);
    }

    // Flammen
    for (let i = 0; i < this.flame.length; i++) {
      if (this.flame[i] <= 0) continue;
      this.flame[i] -= ms;
      if (this.flame[i] <= 0) {
        this.flame[i] = 0;
        if (this.grid[i] === TILE.BURN) {
          this.grid[i] = TILE.FLOOR;
          if (this.rand() < RULES.powerChance) this.power[i] = 1 + Math.floor(this.rand() * 3);
        }
      }
    }

    // Einsammeln und Treffer
    for (const a of this.actors) {
      if (!a.alive) continue;
      const i = this.idx(Math.floor(a.x), Math.floor(a.y));
      if (this.flame[i] > 0) { this.die(a, this.flameOwner[i]); continue; }
      const p = this.power[i];
      if (p) {
        this.power[i] = 0;
        if (p === POWER.BOMB) a.maxBombs = Math.min(RULES.bombsMax, a.maxBombs + 1);
        else if (p === POWER.RANGE) a.range = Math.min(RULES.rangeMax, a.range + 1);
        else a.speedLv = Math.min(RULES.speedLvMax, a.speedLv + 1);
        this.emit('pick', a.color * 4 + p, a.x, a.y);
      }
    }

    if (this.roundTime > RULES.roundMs) this.shrink(ms);
    this.checkEnd();
    this.emit('step');
  }

  placeBomb(a) {
    if (a.active >= a.maxBombs) return false;
    const x = Math.floor(a.x), y = Math.floor(a.y);
    if (this.grid[this.idx(x, y)] !== TILE.FLOOR || this.bombs.some(b => b.x === x && b.y === y)) return false;
    const pass = new Set();
    for (const o of this.actors) {
      if (o.alive && Math.abs(o.x - (x + 0.5)) < 0.95 && Math.abs(o.y - (y + 0.5)) < 0.95) pass.add(o.id);
    }
    this.bombs.push({ x, y, t: RULES.fuseMs, range: a.range, owner: a.color, pass });
    a.active++;
    this.emit('bomb', a.color, x + 0.5, y + 0.5);
    return true;
  }

  explode(b) {
    const owner = this.actors.find(a => a.color === b.owner);
    if (owner) owner.active = Math.max(0, owner.active - 1);
    const burn = (x, y) => {
      const i = this.idx(x, y);
      this.flame[i] = RULES.flameMs;
      this.flameOwner[i] = b.owner;
    };
    burn(b.x, b.y);
    for (let d = 1; d <= 4; d++) {
      const [dx, dy] = DIRS[d];
      for (let k = 1; k <= b.range; k++) {
        const x = b.x + dx * k, y = b.y + dy * k;
        if (!this.inside(x, y)) break;
        const i = this.idx(x, y);
        const tile = this.grid[i];
        if (tile === TILE.WALL) break;
        if (tile === TILE.CRATE) {
          this.grid[i] = TILE.BURN;
          burn(x, y);
          if (this.solo && owner && !owner.bot) owner.score += RULES.pts.crate;
          break;
        }
        if (tile === TILE.BURN) { burn(x, y); break; }
        burn(x, y);
        this.power[i] = 0;
        for (const o of this.bombs) if (o.x === x && o.y === y) o.t = Math.min(o.t, RULES.chainMs);
      }
    }
    this.emit('boom', b.owner, b.x + 0.5, b.y + 0.5);
  }

  die(a, killerColor) {
    a.alive = false;
    const killer = this.actors.find(o => o.color === killerColor);
    if (killer && killer !== a) {
      killer.kills++;
      if (this.solo && !killer.bot && a.bot) killer.score += RULES.pts.kill;
    }
    this.emit('die', a.color, a.x, a.y);
  }

  /** Nach Ablauf der Rundenzeit wächst das Feld von außen nach innen zu. */
  shrink(ms) {
    if (!this.shrinkList) {
      const list = [];
      let x0 = 1, y0 = 1, x1 = this.cols - 2, y1 = this.rows - 2;
      while (x0 <= x1 && y0 <= y1) {
        for (let x = x0; x <= x1; x++) list.push([x, y0]);
        for (let y = y0 + 1; y <= y1; y++) list.push([x1, y]);
        if (y1 > y0) for (let x = x1 - 1; x >= x0; x--) list.push([x, y1]);
        if (x1 > x0) for (let y = y1 - 1; y > y0; y--) list.push([x0, y]);
        x0++; y0++; x1--; y1--;
      }
      this.shrinkList = list;
      this.emit('shrink');
    }
    this.shrinkT -= ms;
    while (this.shrinkT <= 0 && this.shrinkPos < this.shrinkList.length) {
      const [x, y] = this.shrinkList[this.shrinkPos++];
      const i = this.idx(x, y);
      if (this.grid[i] === TILE.WALL) continue;
      this.shrinkT += RULES.shrinkMs;
      this.grid[i] = TILE.WALL;
      this.power[i] = 0;
      this.flame[i] = 0;
      this.bombs = this.bombs.filter(b => {
        if (b.x !== x || b.y !== y) return true;
        const o = this.actors.find(a => a.color === b.owner);
        if (o) o.active = Math.max(0, o.active - 1);
        return false;
      });
      for (const a of this.actors) {
        if (a.alive && Math.floor(a.x) === x && Math.floor(a.y) === y) this.die(a, -1);
      }
    }
  }

  checkEnd() {
    if (this.phase !== 'round' && this.phase !== 'end') return;
    if (this.solo) {
      const me = this.actors[0];
      const botsAlive = this.actors.some(a => a.bot && a.alive);
      if (this.phase === 'round' && (!me.alive || !botsAlive)) {
        this.phase = 'end';
        this.endAt = this.time + RULES.roundEndMs;
      }
      if (this.phase === 'end' && this.time >= this.endAt) {
        if (!me.alive) {
          this.lives--;
          this.emit('lost', this.lives);
          if (this.lives <= 0) { this.status = 'over'; this.emit('over'); return; }
        } else {
          const sec = (this.time - this.levelStart) / 1000;
          const P = RULES.pts;
          const bonus = P.levelBase + P.levelStep * this.level
            + Math.max(0, Math.round(P.timeBonusSec - sec)) * P.timeBonusPerSec;
          me.score += bonus;
          this.emit('clear', bonus);
          this.level++;
        }
        this.phase = 'inter';
        this.interUntil = this.time + RULES.interMs;
      }
      return;
    }
    const alive = this.actors.filter(a => a.alive);
    if (this.phase === 'round' && alive.length <= 1) {
      this.phase = 'end';
      this.endAt = this.time + RULES.roundEndMs;
    }
    if (this.phase === 'end' && this.time >= this.endAt) {
      const left = this.actors.filter(a => a.alive);
      const winner = left.length === 1 ? left[0] : null;
      if (winner) winner.wins++;
      this.emit('rwin', winner ? winner.color : 9);
      if (winner && winner.wins >= RULES.matchWins) {
        const order = [...this.actors].sort((a, b) => b.wins - a.wins || b.kills - a.kills || a.color - b.color);
        this.places = {};
        order.forEach((a, i) => { this.places[a.id] = i + 1; });
        this.status = 'over';
        this.emit('over');
        return;
      }
      this.phase = 'inter';
      this.interUntil = this.time + RULES.interMs;
    }
  }

  // ---------- Computer-Gegner ----------
  newAi() {
    const d = Math.min(1, (this.level - 1) / 7);
    return {
      d, path: [], think: 0, reactMs: 280 - 190 * d, speedF: 0.78 + 0.22 * d,
      aggro: 0.35 + 0.55 * d, wander: 0,
    };
  }

  /** Zeit (ms) bis jedes Feld brennt; Infinity = sicher. Berücksichtigt Kettenreaktionen. */
  dangerMap(extraBomb = null) {
    const n = this.grid.length;
    const danger = new Float32Array(n).fill(Infinity);
    for (let i = 0; i < n; i++) if (this.flame[i] > 0) danger[i] = 0;
    const bombs = this.bombs.map(b => ({ ...b }));
    if (extraBomb) bombs.push(extraBomb);
    // Kettenreaktion: Zündzeit = min(eigene, Zündzeit einer Bombe, deren Flamme sie erreicht)
    for (let pass = 0; pass < 4; pass++) {
      for (const b of bombs) {
        for (const o of bombs) {
          if (o === b || o.t <= b.t) continue;
          if (this.reaches(b, o.x, o.y)) o.t = b.t + RULES.chainMs;
        }
      }
    }
    for (const b of bombs) {
      for (const [x, y] of this.blastCells(b)) {
        const i = this.idx(x, y);
        danger[i] = Math.min(danger[i], Math.max(0, b.t));
      }
    }
    return danger;
  }

  blastCells(b) {
    const cells = [[b.x, b.y]];
    for (let d = 1; d <= 4; d++) {
      const [dx, dy] = DIRS[d];
      for (let k = 1; k <= b.range; k++) {
        const x = b.x + dx * k, y = b.y + dy * k;
        if (!this.inside(x, y)) break;
        const tile = this.grid[this.idx(x, y)];
        if (tile === TILE.WALL) break;
        cells.push([x, y]);
        if (tile !== TILE.FLOOR) break;
      }
    }
    return cells;
  }

  reaches(b, x, y) {
    if (b.x !== x && b.y !== y) return false;
    return this.blastCells(b).some(([cx, cy]) => cx === x && cy === y);
  }

  /**
   * Breitensuche über begehbare Felder. Ein Feld ist erlaubt, wenn man es nicht kurz vor oder während
   * seines Brennens erreicht. goal(x, y, dist) → true beendet die Suche. Liefert den Weg (ohne Start).
   */
  search(a, danger, goal, maxDist = 60, careful = true) {
    const sx = Math.floor(a.x), sy = Math.floor(a.y);
    const msPerCell = 1000 / this.speedOf(a);
    const prev = new Int32Array(this.grid.length).fill(-2);
    const dist = new Int16Array(this.grid.length);
    const start = this.idx(sx, sy);
    prev[start] = -1;
    const queue = [start];
    for (let qi = 0; qi < queue.length; qi++) {
      const i = queue[qi];
      const x = i % this.cols, y = (i - x) / this.cols;
      if (goal(x, y, dist[i], i)) {
        const path = [];
        for (let c = i; c !== start; c = prev[c]) path.push(c);
        return path.reverse();
      }
      if (dist[i] >= maxDist) continue;
      for (let d = 1; d <= 4; d++) {
        const nx = x + DIRS[d][0], ny = y + DIRS[d][1];
        if (!this.free(nx, ny, a)) continue;
        const ni = this.idx(nx, ny);
        if (prev[ni] !== -2) continue;
        const arrive = (dist[i] + 1) * msPerCell;
        const t = danger[ni];
        // nicht hinein, wenn es dort brennt, solange man durchläuft (mit Puffer)
        if (careful && t < Infinity && arrive + msPerCell * 0.6 > t - 120 && arrive < t + RULES.flameMs + 150) continue;
        if (!careful && t < Infinity && arrive > t - 40 && arrive < t + RULES.flameMs) continue;
        prev[ni] = i;
        dist[ni] = dist[i] + 1;
        queue.push(ni);
      }
    }
    return null;
  }

  think(a, ms) {
    const ai = a.ai;
    ai.think -= ms;
    const cx = Math.floor(a.x), cy = Math.floor(a.y);
    const here = this.idx(cx, cy);
    const centered = Math.abs(a.x - (cx + 0.5)) < 0.12 && Math.abs(a.y - (cy + 0.5)) < 0.12;

    if (ai.think <= 0 && (centered || !ai.path.length)) {
      ai.think = ai.reactMs * (0.7 + 0.6 * this.rand());
      this.plan(a, here);
    }

    // Weg abfahren
    let dir = 0;
    let bomb = false;
    if (ai.bombNow) { bomb = true; ai.bombNow = false; }
    while (ai.path.length && ai.path[0] === here && centered) ai.path.shift();
    if (ai.path.length && ai.path[0] !== here) {
      const next = ai.path[0];
      const nx = next % this.cols, ny = (next - nx) / this.cols;
      if (nx > cx) dir = 2; else if (nx < cx) dir = 4; else if (ny > cy) dir = 3; else if (ny < cy) dir = 1;
      if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) { ai.path = []; dir = 0; ai.think = 0; }
      else if (dir && !this.free(nx, ny, a)) { ai.path = []; dir = 0; ai.think = 0; }
    } else if (!centered) {
      // zur Feldmitte
      const ox = a.x - (cx + 0.5), oy = a.y - (cy + 0.5);
      if (Math.abs(ox) > Math.abs(oy)) dir = ox > 0 ? 4 : 2; else dir = oy > 0 ? 1 : 3;
    }
    a.input = dir + (bomb ? 5 : 0);
  }

  plan(a, here) {
    const ai = a.ai;
    const danger = this.dangerMap();
    const pathTo = i => { ai.path = i; };

    // 1. In Gefahr: zum nächsten sicheren Feld
    if (danger[here] < Infinity) {
      const safe = (x, y, d, i) => danger[i] === Infinity && d > 0;
      const p = this.search(a, danger, safe) || this.search(a, danger, safe, 60, false);
      pathTo(p || []);
      return;
    }

    const enemies = this.actors.filter(o => o !== a && o.alive && (this.solo ? (!o.bot || this.rand() < 0.15) : true));
    const cx = here % this.cols, cy = (here - cx) / this.cols;

    // 2. Bombe legen, wenn sie etwas trifft und es danach einen Fluchtweg gibt
    if (a.active < a.maxBombs && !this.bombs.some(b => b.x === cx && b.y === cy)) {
      const test = { x: cx, y: cy, t: RULES.fuseMs, range: a.range };
      const cells = this.blastCells(test);
      const hitsCrate = cells.some(([x, y]) => this.grid[this.idx(x, y)] === TILE.CRATE);
      const hitsEnemy = enemies.some(o => cells.some(([x, y]) => Math.floor(o.x) === x && Math.floor(o.y) === y));
      const wants = (hitsEnemy && this.rand() < ai.aggro) || (hitsCrate && this.rand() < 0.85);
      if (wants) {
        const dz = this.dangerMap({ ...test, pass: new Set([a.id]) });
        const bombs = this.bombs;
        this.bombs = [...bombs, { ...test, pass: new Set([a.id]) }];
        const esc = this.search(a, dz, (x, y, d, i) => dz[i] === Infinity && d > 0, 12);
        this.bombs = bombs;
        if (esc) { ai.bombNow = true; ai.path = esc; return; }
      }
    }

    // 3. Ziel suchen: Extra in der Nähe, Gegner jagen, oder an eine Kiste heran
    const enemyCells = new Set(enemies.map(o => this.idx(Math.floor(o.x), Math.floor(o.y))));
    const hunt = this.rand() < ai.aggro;
    const p = this.search(a, danger, (x, y, d, i) => {
      if (d === 0) return false;
      if (danger[i] < Infinity) return false;
      if (this.power[i] && d <= 10) return true;
      if (hunt) {
        // Feld in Reichweite eines Gegners (gleiche Zeile/Spalte)
        for (const e of enemyCells) {
          const ex = e % this.cols, ey = (e - ex) / this.cols;
          if ((ex === x && Math.abs(ey - y) <= a.range) || (ey === y && Math.abs(ex - x) <= a.range)) {
            if (this.reaches({ x, y, range: a.range }, ex, ey)) return true;
          }
        }
      }
      for (let k = 1; k <= 4; k++) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
        if (this.inside(nx, ny) && this.grid[this.idx(nx, ny)] === TILE.CRATE) return true;
      }
      return false;
    });
    if (p && p.length) { ai.path = p.slice(0, 6); return; }

    // 4. Herumlaufen
    const opts = [];
    for (let d = 1; d <= 4; d++) {
      const nx = cx + DIRS[d][0], ny = cy + DIRS[d][1];
      if (this.free(nx, ny, a) && danger[this.idx(nx, ny)] === Infinity) opts.push(this.idx(nx, ny));
    }
    ai.path = opts.length ? [opts[Math.floor(this.rand() * opts.length)]] : [];
  }

  // ---------- Übertragung (Gastgeber → Mitspieler) ----------
  gridString() {
    const ch = ['0', '1', '2', '3'];
    const pw = ['', 'b', 'r', 's'];
    let s = '';
    for (let i = 0; i < this.grid.length; i++) s += this.power[i] && this.grid[i] === TILE.FLOOR ? pw[this.power[i]] : ch[this.grid[i]];
    return s;
  }

  takeOutbox() {
    this.events = this.events.filter(e => this.time - e[5] < 1500);
    const flames = [];
    for (let i = 0; i < this.flame.length; i++) {
      if (this.flame[i] > 0) flames.push(i, Math.round(this.flame[i] / 10), this.flameOwner[i]);
    }
    return {
      st: this.status === 'over' ? 1 : 0,
      ph: this.phase,
      r: this.round,
      tm: Math.round(this.roundTime),
      c: this.cols,
      g: this.gridString(),
      f: flames,
      b: this.bombs.map(b => [this.idx(b.x, b.y), Math.round(b.t / 10), b.range, b.owner]),
      a: this.actors.map(a => [Math.round(a.x * 100), Math.round(a.y * 100), a.input % 5, a.face, a.alive ? 1 : 0,
        a.maxBombs, a.range, a.speedLv, a.wins, a.kills]),
      e: this.events.map(e => e.slice(0, 5)),
      p: this.places,
    };
  }

  /** Mitspieler: Stand vom Gastgeber übernehmen. */
  applyState(s, myId) {
    if (!s || !Array.isArray(s.a) || typeof s.g !== 'string') return;
    const cols = s.c | 0;
    const rows = Math.round(s.g.length / cols);
    if (cols !== this.cols || rows !== this.rows) {
      this.cols = cols; this.rows = rows;
      this.grid = new Uint8Array(cols * rows);
      this.power = new Uint8Array(cols * rows);
      this.flame = new Float32Array(cols * rows);
      this.flameOwner = new Int8Array(cols * rows);
    }
    const map = { 0: [0, 0], 1: [1, 0], 2: [2, 0], 3: [3, 0], b: [0, 1], r: [0, 2], s: [0, 3] };
    for (let i = 0; i < s.g.length; i++) {
      const m = map[s.g[i]] || [0, 0];
      this.grid[i] = m[0];
      this.power[i] = m[1];
    }
    this.flame.fill(0);
    for (let k = 0; k + 2 < s.f.length; k += 3) {
      this.flame[s.f[k]] = s.f[k + 1] * 10;
      this.flameOwner[s.f[k]] = s.f[k + 2];
    }
    const now = performance.now();
    s.a.forEach((v, i) => {
      const a = this.actors[i];
      if (!a) return;
      const x = v[0] / 100, y = v[1] / 100;
      const wasAlive = a.alive;
      const isMe = a.id === myId;
      a.alive = !!v[4];
      a.maxBombs = v[5]; a.range = v[6]; a.speedLv = v[7]; a.wins = v[8]; a.kills = v[9];
      if (!a.net) a.net = { px: x, py: y, pt: now, x, y, t: now };
      else Object.assign(a.net, { px: a.net.x, py: a.net.y, pt: a.net.t, x, y, t: now });
      const jump = Math.abs(a.x - x) + Math.abs(a.y - y);
      if (isMe) {
        // eigene Figur: lokal vorausgesagt, nur bei großem Unterschied oder neuer Runde einrasten
        if (jump > 1.1 || !wasAlive || !a.alive || s.r !== this.round) { a.x = x; a.y = y; }
      } else {
        a.face = v[3];
        if (jump > 2 || s.r !== this.round) { a.x = x; a.y = y; a.net.px = x; a.net.py = y; }
      }
    });
    this.round = s.r;
    this.phase = s.ph;
    this.roundTime = s.tm;
    this.bombs = s.b.map(([i, t, range, owner]) => {
      const x = i % this.cols, y = (i - x) / this.cols;
      const pass = new Set(this.actors.filter(a => a.alive && Math.abs(a.x - (x + 0.5)) < 0.95
        && Math.abs(a.y - (y + 0.5)) < 0.95).map(a => a.id));
      return { x, y, t: t * 10, range, owner, pass };
    });
    for (const e of s.e || []) {
      if (e[0] <= this.lastEv) continue;
      this.lastEv = e[0];
      this.onEvent({ type: e[1], arg: e[2], x: e[3] / 10, y: e[4] / 10 });
    }
    if (s.p) this.places = s.p;
    if (s.st === 1 && this.status !== 'over') { this.status = 'over'; this.onEvent({ type: 'over' }); }
  }

  /** Mitspieler zwischen den Ständen: eigene Figur bewegen, andere glatt nachziehen. */
  remoteUpdate(dt) {
    this.roundTime += dt;
    for (const b of this.bombs) b.t = Math.max(0, b.t - dt);
    for (let i = 0; i < this.flame.length; i++) if (this.flame[i] > 0) this.flame[i] = Math.max(0, this.flame[i] - dt);
    const now = performance.now();
    for (const a of this.actors) {
      if (!a.net) continue;
      if (a.id === this.myId) {
        if (!a.alive || this.phase === 'inter') continue;
        const dir = (this.myInput || 0) % 5;
        a.moving = dir !== 0;
        if (dir) this.move(a, dir, this.speedOf(a) * dt / 1000);
        else {
          // stehend: langsam zum Stand des Gastgebers
          const dx = a.net.x - a.x, dy = a.net.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 0.02) { const s = Math.min(1, 3 * dt / 1000 / d); a.x += dx * s; a.y += dy * s; }
        }
      } else {
        // 100 ms hinter dem neuesten Stand zwischen den letzten beiden einblenden
        const span = Math.max(1, a.net.t - a.net.pt);
        const k = Math.max(0, Math.min(1.5, (now - 100 - a.net.pt) / span));
        const nx = a.net.px + (a.net.x - a.net.px) * k;
        const ny = a.net.py + (a.net.y - a.net.py) * k;
        a.moving = Math.abs(nx - a.x) + Math.abs(ny - a.y) > 0.001;
        a.x = nx;
        a.y = ny;
      }
    }
  }
}

if (typeof module !== 'undefined') module.exports = { Game, RULES, TILE, POWER, gridSize, BOMB_COLORS, MAX_PLAYERS, CELL };
