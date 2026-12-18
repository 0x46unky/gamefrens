// Billardfrens – Tisch, Physik, Regeln und Computer-Gegner. Läuft im Browser und in Node (Tests).
// Die Physik nutzt nur + − × ÷ und Math.sqrt: das Ergebnis eines Stoßes ist auf allen Geräten bitgenau gleich.
// Darum genügt es im Mehrspieler, den Stoß zu senden – alle rechnen ihn selbst.

const TABLE = {
  w: 254, h: 127,      // Spielfläche in cm (Ballmittelpunkte bleiben R vom Rand)
  r: 2.85,             // Ballradius
  corner: 8,           // Bande endet 8 cm vor der Ecke (Eckloch)
  side: 6.6,           // halbe Breite des Mittellochs
  rail: 13,            // Rahmenbreite (nur Darstellung)
};
TABLE.kitchen = TABLE.w / 4;          // Kopflinie
TABLE.foot = TABLE.w * 0.72;           // Spitze des Dreiecks

const BALL_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
const NEUTRAL_COLOR = '#8a7aa8';
const CUE_COLOR = '#f7f3ff';
const MAX_PLAYERS = 8;
// 8-Ball: zwei Gruppen (k = 0 Magenta, k = 1 Cyan) und die Schwarze (k = 8)
const EIGHT = { colors: ['#e04fd0', '#36cfe6'], black: '#231a33' };

/** Farbe einer Kugel (für 2D, 3D und Funken). */
function ballHex(b) {
  if (b.owner === -2) return CUE_COLOR;
  if (b.k === 8) return EIGHT.black;
  if (b.k === 0 || b.k === 1) return EIGHT.colors[b.k];
  if (b.c < 0) return NEUTRAL_COLOR;
  return BALL_COLORS[b.c % BALL_COLORS.length];
}

const PHYS = {
  hz: 480,             // Schritte je Sekunde
  minSpeed: 20,        // cm/s bei Kraft 0
  maxSpeed: 650,       // cm/s bei Kraft 1
  decel: 15,           // Rollreibung (cm/s²)
  drag: 0.5,           // geschwindigkeitsabhängige Bremse (1/s)
  stop: 0.8,           // darunter bleibt ein Ball liegen
  ballE: 0.95,         // Stoßzahl Ball–Ball
  cushE: 0.78,         // Stoßzahl Bande
  cushF: 0.92,         // Bande: Anteil der Geschwindigkeit entlang der Bande
  potOut: 1.5,         // so weit hinter der Bandenlinie fällt ein Ball
  maxSteps: 480 * 40,  // Sicherheitsgrenze je Stoß
};

const RULES = {
  shotMs: 40000,       // Mehrspieler: Zeit je Stoß
  serieShots: 10,      // Serie: Stöße am Anfang
  rackBonus: 5,        // Serie: Stöße für einen abgeräumten Tisch
  foulCost: 2,         // Serie: Stöße für ein Foul
  ballPoints: 10,
};

/** Wie viele eigene Bälle jeder Spieler bei n Spielern hat. */
const ballsPerPlayer = n => Math.max(2, Math.floor(15 / n));

// ---------- Banden ----------
// Strecken der Banden und der Lochkanten. Ein Ball prallt am nächsten Punkt einer Strecke ab (auch an den Enden).
const SEGMENTS = (() => {
  const { w: W, h: H, corner: c, side: s } = TABLE;
  const m = W / 2;
  const J = 5; // Länge der Lochkanten nach außen
  const list = [];
  const add = (ax, ay, bx, by) => list.push({ ax, ay, dx: bx - ax, dy: by - ay, len2: (bx - ax) ** 2 + (by - ay) ** 2 });
  add(c, 0, m - s, 0); add(m + s, 0, W - c, 0);
  add(c, H, m - s, H); add(m + s, H, W - c, H);
  add(0, c, 0, H - c); add(W, c, W, H - c);
  add(c, 0, c - 1.5, -J); add(0, c, -J, c - 1.5);
  add(W - c, 0, W - c + 1.5, -J); add(W, c, W + J, c - 1.5);
  add(c, H, c - 1.5, H + J); add(0, H - c, -J, H - c + 1.5);
  add(W - c, H, W - c + 1.5, H + J); add(W, H - c, W + J, H - c + 1.5);
  add(m - s, 0, m - s + 0.8, -J); add(m + s, 0, m + s - 0.8, -J);
  add(m - s, H, m - s + 0.8, H + J); add(m + s, H, m + s - 0.8, H + J);
  return list;
})();

/** Löcher: Mittelpunkt und Radius (Darstellung) sowie Zielpunkt für den Computer. */
const POCKETS = (() => {
  const { w: W, h: H } = TABLE;
  return [
    { x: -2, y: -2, r: 6.4, ax: 0.5, ay: 0.5 }, { x: W / 2, y: -3.6, r: 6.2, ax: W / 2, ay: -1 }, { x: W + 2, y: -2, r: 6.4, ax: W - 0.5, ay: 0.5 },
    { x: -2, y: H + 2, r: 6.4, ax: 0.5, ay: H - 0.5 }, { x: W / 2, y: H + 3.6, r: 6.2, ax: W / 2, ay: H + 1 }, { x: W + 2, y: H + 2, r: 6.4, ax: W - 0.5, ay: H - 0.5 },
  ];
})();

/** Zufallszahlen aus einem Startwert (gleiche Folge auf allen Geräten). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const speedOf = p => PHYS.minSpeed + Math.max(0, Math.min(1, p)) * (PHYS.maxSpeed - PHYS.minSpeed);

// ---------- Physik ----------
/**
 * Ein Zeitschritt für alle Bälle. rec (optional) sammelt: first (Index des ersten Balls, den die Weiße trifft),
 * potted (versenkte Indizes), sounds (für die Darstellung).
 * @returns {boolean} bewegt sich noch etwas?
 */
function stepPhysics(balls, rec) {
  const dt = 1 / PHYS.hz;
  const { w: W, h: H, r: R } = TABLE;
  const D = 2 * R, D2 = D * D;
  const n = balls.length;

  for (let i = 0; i < n; i++) {
    const b = balls[i];
    if (!b.on || (b.vx === 0 && b.vy === 0)) continue;
    const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const ns = sp - (PHYS.decel + PHYS.drag * sp) * dt;
    if (ns <= PHYS.stop) { b.vx = 0; b.vy = 0; continue; }
    const f = ns / sp;
    b.vx *= f; b.vy *= f;
    b.x += b.vx * dt; b.y += b.vy * dt;
  }

  for (let i = 0; i < n; i++) {
    const a = balls[i];
    if (!a.on) continue;
    for (let j = i + 1; j < n; j++) {
      const b = balls[j];
      if (!b.on) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx > D || dx < -D || dy > D || dy < -D) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= D2 || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const push = (D - d) / 2;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (vn > 0) {
        const k = vn * (1 + PHYS.ballE) / 2;
        a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny;
        if (rec) {
          if (rec.first < 0 && (i === 0 || j === 0)) rec.first = i === 0 ? j : i;
          if (rec.sounds) rec.sounds.push({ type: 'ball', v: vn, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        }
      }
    }
  }

  let moving = false;
  for (let i = 0; i < n; i++) {
    const b = balls[i];
    if (!b.on) continue;
    if (!(b.x >= R && b.x <= W - R && b.y >= R && b.y <= H - R)) {
      for (const s of SEGMENTS) {
        let t = ((b.x - s.ax) * s.dx + (b.y - s.ay) * s.dy) / s.len2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = s.ax + t * s.dx, py = s.ay + t * s.dy;
        const dx = b.x - px, dy = b.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R * R || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
        b.x = px + nx * R; b.y = py + ny * R;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          const tx = -ny, ty = nx;
          const vt = b.vx * tx + b.vy * ty;
          const nvn = -vn * PHYS.cushE, nvt = vt * PHYS.cushF;
          b.vx = nvn * nx + nvt * tx; b.vy = nvn * ny + nvt * ty;
          if (rec && rec.sounds) rec.sounds.push({ type: 'cushion', v: -vn, x: b.x, y: b.y });
        }
      }
      const out = PHYS.potOut;
      if (b.x < -out || b.x > W + out || b.y < -out || b.y > H + out) {
        b.on = false; b.vx = 0; b.vy = 0;
        if (rec) {
          rec.potted.push(i);
          if (rec.sounds) rec.sounds.push({ type: 'pot', v: 0, x: b.x, y: b.y, i });
        }
        continue;
      }
    }
    if (b.vx !== 0 || b.vy !== 0) moving = true;
  }
  return moving;
}

/** Stoß komplett durchrechnen (Computer-Gegner, Tests). Ändert balls. */
function runShot(balls, vx, vy) {
  balls[0].vx = vx; balls[0].vy = vy;
  const rec = { first: -1, potted: [] };
  for (let s = 0; s < PHYS.maxSteps; s++) if (!stepPhysics(balls, rec)) break;
  return rec;
}

const cloneBalls = balls => balls.map(b => ({ ...b }));

/**
 * Wohin läuft die Weiße? Erster Ball (Geisterkugel) oder Bande.
 * @returns {{t, hit, gx, gy}} hit = Index des getroffenen Balls oder -1
 */
function castAim(balls, x0, y0, dx, dy) {
  const { w: W, h: H, r: R } = TABLE;
  const D2 = 4 * R * R;
  let best = Infinity, hit = -1;
  for (let i = 1; i < balls.length; i++) {
    const c = balls[i];
    if (!c.on) continue;
    const ox = x0 - c.x, oy = y0 - c.y;
    const b = dx * ox + dy * oy;
    const cc = ox * ox + oy * oy - D2;
    const disc = b * b - cc;
    if (disc < 0) continue;
    const t = -b - Math.sqrt(disc);
    if (t > 0.01 && t < best) { best = t; hit = i; }
  }
  // Bande (vereinfacht als Rechteck)
  const tx = dx > 0 ? (W - R - x0) / dx : dx < 0 ? (R - x0) / dx : Infinity;
  const ty = dy > 0 ? (H - R - y0) / dy : dy < 0 ? (R - y0) / dy : Infinity;
  const tw = Math.max(0, Math.min(tx, ty));
  if (tw < best) { best = tw; hit = -1; }
  return { t: best, hit, gx: x0 + dx * best, gy: y0 + dy * best };
}

/** Darf die Weiße hier liegen? zone: 'kitchen' | 'all' */
function cueSpotOk(balls, x, y, zone) {
  const { w: W, h: H, r: R } = TABLE;
  if (!(x >= R && y >= R && y <= H - R && x <= (zone === 'kitchen' ? TABLE.kitchen : W - R))) return false;
  for (let i = 1; i < balls.length; i++) {
    const b = balls[i];
    if (b.on && (b.x - x) ** 2 + (b.y - y) ** 2 < (2 * R + 0.2) ** 2) return false;
  }
  return true;
}

/** Freie Stelle für die Weiße, möglichst nahe an (x, y). */
function freeCueSpot(balls, x, y, zone) {
  const { w: W, h: H, r: R } = TABLE;
  const maxX = zone === 'kitchen' ? TABLE.kitchen : W - R;
  x = Math.max(R, Math.min(maxX, x));
  y = Math.max(R, Math.min(H - R, y));
  if (cueSpotOk(balls, x, y, zone)) return { x, y };
  for (let rad = 2; rad < 300; rad += 2) {
    for (let k = 0; k < 16; k++) {
      // feste Richtungen ohne sin/cos (bitgenau gleich auf allen Geräten)
      const dirs = [[1, 0], [0.92, 0.38], [0.71, 0.71], [0.38, 0.92], [0, 1], [-0.38, 0.92], [-0.71, 0.71], [-0.92, 0.38],
        [-1, 0], [-0.92, -0.38], [-0.71, -0.71], [-0.38, -0.92], [0, -1], [0.38, -0.92], [0.71, -0.71], [0.92, -0.38]];
      const px = x + dirs[k][0] * rad, py = y + dirs[k][1] * rad;
      if (cueSpotOk(balls, px, py, zone)) return { x: px, y: py };
    }
  }
  return { x: R, y: R };
}

// ---------- Spiel ----------
class Game {
  /**
   * @param {object} o
   * @param {'serie'|'match'} o.mode
   * @param {{id, name, bot?}[]} o.players  bot: Stärke 1–3 (0 = Mensch)
   * @param {number} o.seed
   * @param {function} [o.onEvent]  ({type, ...})
   */
  constructor({ mode = 'match', rules = 'ffa', players = [], seed = 1, onEvent = null }) {
    this.mode = mode;
    this.serie = mode === 'serie';
    // 8-Ball nur für genau zwei Spieler
    this.eight = !this.serie && rules === 'eight' && players.length === 2;
    this.rules = this.serie ? 'serie' : this.eight ? 'eight' : 'ffa';
    this.groups = null;     // 8-Ball: Gruppe je Spieler [k0, k1], null = Tisch offen
    this.breakShot = true;  // nächster Stoß ist der Anstoß
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.onEvent = onEvent;
    this.players = players.slice(0, MAX_PLAYERS).map((p, i) => ({
      id: p.id, name: p.name || '', bot: p.bot || 0, color: i, out: false, left: false, place: 0,
    }));
    this.shotNo = 0;        // abgeschlossene Stöße (auch Zeitüberschreitungen)
    this.turn = 0;
    this.phase = 'aim';     // aim | roll | over
    this.hand = 'kitchen';  // Weiße frei legen: null | 'kitchen' | 'all'
    this.turnTime = 0;      // ms im aktuellen Zug
    this.time = 0;          // ms Spielzeit
    this.rec = null;
    this.acc = 0;
    // Serie
    this.score = 0;
    this.combo = 0;
    this.shotsLeft = RULES.serieShots;
    this.rack = 1;
    this.potTotal = 0;
    this.lastShot = null;   // Ergebnis des letzten Stoßes (Anzeige)
    this.setupRack();
  }

  emit(type, data = {}) { if (this.onEvent) this.onEvent({ type, ...data }); }

  setupRack() {
    const { h: H, r: R } = TABLE;
    const n = this.players.length;
    const owners = [];
    if (this.eight) {
      // 7 Magenta, 7 Cyan; Schwarze in der Mitte, hintere Ecken verschiedenfarbig
      const g = [];
      for (let i = 0; i < 7; i++) g.push(0, 1);
      for (let i = g.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [g[i], g[j]] = [g[j], g[i]];
      }
      g.splice(4, 0, 8);
      if (g[10] === g[14]) { const j = g.findIndex((k, i) => i > 10 && i < 14 && k !== g[10]); [g[14], g[j]] = [g[j], g[14]]; }
      this.setupBalls(g.map(k => ({ owner: -1, c: 0, k })));
      return;
    }
    if (this.serie) {
      for (let i = 0; i < 15; i++) owners.push(-1);
    } else {
      const k = ballsPerPlayer(n);
      for (let p = 0; p < n; p++) for (let i = 0; i < k; i++) owners.push(p);
      while (owners.length < 15) owners.push(-1);
    }
    // mischen (Startwert -> gleiche Aufstellung bei allen)
    for (let i = owners.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [owners[i], owners[j]] = [owners[j], owners[i]];
    }
    this.setupBalls(owners.map((owner, i) => ({ owner, c: this.serie ? i % BALL_COLORS.length : owner })));
  }

  /** Dreieck aufbauen; list: je Kugel { owner, c, k? } in Reihenfolge von der Spitze. */
  setupBalls(list) {
    const { h: H, r: R } = TABLE;
    const gap = 0.02;
    const rowDx = (2 * R + gap) * 0.8660254037844386;
    const balls = [{ x: TABLE.w * 0.2, y: H / 2, vx: 0, vy: 0, on: true, owner: -2, c: -1 }];
    let placed = 0;
    for (let row = 0; placed < list.length; row++) {
      const inRow = Math.min(row + 1, list.length - placed);
      for (let j = 0; j < inRow; j++) {
        balls.push({
          x: TABLE.foot + row * rowDx,
          y: H / 2 + (j - (inRow - 1) / 2) * (2 * R + gap),
          vx: 0, vy: 0, on: true, ...list[placed],
        });
        placed++;
      }
    }
    this.balls = balls;
    this.hand = 'kitchen';
  }

  get cue() { return this.balls[0]; }
  get current() { return this.players[this.turn]; }
  /** Bälle eines Spielers auf dem Tisch. */
  ballsLeft(p) {
    if (this.eight) return this.groups ? this.groupLeft(this.groups[p]) : null;
    let n = 0; for (const b of this.balls) if (b.on && b.owner === p) n++; return n;
  }
  /** 8-Ball: Kugeln einer Gruppe (k) auf dem Tisch. */
  groupLeft(k) { let n = 0; for (let i = 1; i < this.balls.length; i++) if (this.balls[i].on && this.balls[i].k === k) n++; return n; }
  /** 8-Ball: Farbe eines Spielers (null = Tisch offen). */
  groupOf(p) { return this.groups ? this.groups[p] : null; }
  objectsLeft() { let n = 0; for (let i = 1; i < this.balls.length; i++) if (this.balls[i].on) n++; return n; }
  active() { return this.players.filter(p => !p.out); }

  /** Weiße bei freiem Legen verschieben (nur in der Ziel-Phase). */
  placeCue(x, y) {
    if (this.phase !== 'aim' || !this.hand) return false;
    if (!cueSpotOk(this.balls, x, y, this.hand)) return false;
    this.cue.x = x; this.cue.y = y;
    return true;
  }

  /**
   * Stoß ausführen. shot: { dx, dy (Richtung), p (Kraft 0–1), cx, cy (Lage der Weißen, wenn frei gelegt) }
   */
  shoot(shot) {
    if (this.phase !== 'aim' || !shot) return false;
    let { dx, dy } = shot;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (!(len > 0) || !Number.isFinite(len)) return false;
    dx /= len; dy /= len;
    if (this.hand && Number.isFinite(shot.cx) && Number.isFinite(shot.cy)) this.placeCue(shot.cx, shot.cy);
    const v = speedOf(shot.p);
    this.cue.vx = dx * v; this.cue.vy = dy * v;
    this.phase = 'roll';
    this.hand = null;
    this.acc = 0;
    this.rec = { first: -1, potted: [], sounds: [] };
    this.emit('shot', { p: shot.p, by: this.turn });
    return true;
  }

  /** Echtzeit weiterrechnen (ms). */
  update(dt) {
    if (this.phase === 'over') return;
    this.time += dt;
    if (this.phase === 'aim') { this.turnTime += dt; return; }
    this.acc += dt;
    let steps = Math.floor(this.acc * PHYS.hz / 1000);
    this.acc -= steps * 1000 / PHYS.hz;
    steps = Math.min(steps, PHYS.hz); // höchstens 1 s auf einmal
    let moving = true;
    for (let s = 0; s < steps && moving; s++) moving = stepPhysics(this.balls, this.rec);
    if (this.rec.sounds.length) {
      for (const snd of this.rec.sounds) this.emit('sound', { kind: snd.type, v: snd.v, x: snd.x, y: snd.y, i: snd.i });
      this.rec.sounds.length = 0;
    }
    if (!moving) this.resolve();
  }

  /** Laufenden Stoß sofort zu Ende rechnen (z. B. Tab war im Hintergrund). */
  finish() {
    if (this.phase !== 'roll') return;
    this.rec.sounds = null;
    for (let s = 0; s < PHYS.maxSteps; s++) if (!stepPhysics(this.balls, this.rec)) break;
    for (const b of this.balls) { b.vx = 0; b.vy = 0; }
    this.rec.sounds = [];
    this.resolve();
  }

  resolve() {
    const rec = this.rec;
    for (const b of this.balls) { b.vx = 0; b.vy = 0; }
    const cue = this.cue;
    const foul = !cue.on || rec.first < 0;
    const pots = rec.potted.filter(i => i !== 0);
    const result = { foul, pots: pots.length, noHit: rec.first < 0, cueIn: !cue.on, by: this.turn };
    this.phase = 'aim';
    this.turnTime = 0;
    this.shotNo++;

    if (this.serie) {
      this.potTotal += pots.length;
      if (foul) {
        this.combo = 0;
        this.shotsLeft -= RULES.foulCost;
        result.points = 0;
      } else if (pots.length) {
        let pts = 0;
        for (let i = 0; i < pots.length; i++) { this.combo++; pts += RULES.ballPoints * this.combo; }
        this.score += pts;
        this.shotsLeft += pots.length - 1;
        result.points = pts;
      } else {
        this.combo = 0;
        this.shotsLeft -= 1;
        result.points = 0;
      }
      if (!cue.on) this.respawnCue();
      this.hand = foul ? 'all' : null;
      if (this.objectsLeft() === 0) {
        this.rack++;
        this.shotsLeft += RULES.rackBonus;
        const cx = cue.x, cy = cue.y;
        this.setupRack();
        const spot = freeCueSpot(this.balls, Math.min(cx, TABLE.kitchen), cy, 'kitchen');
        this.cue.x = spot.x; this.cue.y = spot.y;
        result.rack = this.rack;
      } else if (this.shotsLeft <= 0) {
        this.shotsLeft = 0;
        this.phase = 'over';
      }
      this.lastShot = result;
      this.emit('settled', result);
      if (this.phase === 'over') this.emit('over');
      return;
    }

    if (this.eight) return this.resolveEight(rec, result);

    // Jeder gegen jeden
    const me = this.turn;
    let good = false;
    for (const i of pots) if (this.balls[i].owner !== me) good = true;
    result.good = good && !foul;
    this.eliminate();
    if (!cue.on) this.respawnCue();
    if (this.active().length <= 1) {
      for (const p of this.players) if (!p.out) { p.out = true; p.place = 1; }
      this.phase = 'over';
      this.hand = null;
    } else if (foul) {
      this.nextTurn();
      this.hand = 'all';
    } else {
      if (!result.good || this.players[me].out) this.nextTurn();
      this.hand = null;
    }
    this.lastShot = result;
    this.emit('settled', result);
    if (this.phase === 'over') this.emit('over');
  }

  resolveEight(rec, result) {
    const me = this.turn;
    const j = eightJudge(this, rec, this.balls);
    Object.assign(result, { foul: j.foul, why: j.why, own: j.own, opp: j.opp, respot: j.respot, isBreak: j.isBreak });
    if (j.assign !== null) {
      this.groups = [0, 0];
      this.groups[me] = j.assign;
      this.groups[1 - me] = 1 - j.assign;
      result.assign = j.assign;
    }
    if (j.respot) {
      const b8 = this.balls.find(b => b.k === 8);
      const spot = freeCueSpot(this.balls, TABLE.foot, TABLE.h / 2, 'all');
      Object.assign(b8, { x: spot.x, y: spot.y, vx: 0, vy: 0, on: true });
    }
    if (!this.cue.on) this.respawnCue();
    this.breakShot = false;
    if (j.win || j.lose) {
      const w = j.win ? me : 1 - me;
      this.players.forEach((p, i) => { p.out = true; p.place = i === w ? 1 : 2; });
      this.phase = 'over';
      this.hand = null;
      result.winner = w;
      result.win = j.win;
    } else if (j.foul) {
      this.nextTurn();
      this.hand = 'all';
    } else {
      if (!j.cont) this.nextTurn();
      this.hand = null;
    }
    this.lastShot = result;
    this.emit('settled', result);
    if (this.phase === 'over') this.emit('over');
  }

  /** Spieler ohne Bälle scheiden aus; gleichzeitig Ausgeschiedene teilen sich den Platz. */
  eliminate() {
    const active = this.active();
    const gone = active.filter(p => this.ballsLeft(p.color) === 0);
    if (!gone.length) return;
    const place = active.length - gone.length + 1;
    for (const p of gone) { p.out = true; p.place = place; this.emit('out', { p: p.color }); }
  }

  respawnCue() {
    const spot = freeCueSpot(this.balls, TABLE.w * 0.2, TABLE.h / 2, 'all');
    Object.assign(this.cue, { x: spot.x, y: spot.y, vx: 0, vy: 0, on: true });
  }

  nextTurn() {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (this.turn + k) % n;
      if (!this.players[i].out) { this.turn = i; return; }
    }
  }

  /** Mehrspieler: Zeit abgelaufen – der Nächste darf die Weiße frei legen. */
  timeout() {
    if (this.phase !== 'aim' || this.serie) return;
    this.shotNo++;
    this.turnTime = 0;
    this.breakShot = false;
    this.nextTurn();
    this.hand = 'all';
    this.lastShot = { timeout: true, by: this.turn };
    this.emit('timeout');
  }

  /** Mehrspieler: jemand hat den Raum verlassen. Seine Bälle werden grau. */
  removePlayer(id) {
    const p = this.players.find(x => x.id === id);
    if (!p || p.left) return false;
    p.left = true;
    for (const b of this.balls) if (b.owner === p.color) { b.owner = -1; b.c = -1; }
    if (!p.out) {
      const active = this.active();
      p.out = true;
      p.place = active.length;
      if (this.active().length <= 1) {
        for (const q of this.players) if (!q.out) { q.out = true; q.place = 1; }
        if (this.phase === 'roll') { this.rec.sounds = null; this.finishQuiet(); }
        this.phase = 'over';
        this.emit('over');
        return true;
      }
      if (this.turn === p.color && this.phase === 'aim') { this.nextTurn(); this.hand = 'all'; this.turnTime = 0; this.shotNo++; }
    }
    return true;
  }

  finishQuiet() {
    for (let s = 0; s < PHYS.maxSteps; s++) if (!stepPhysics(this.balls, null)) break;
    for (const b of this.balls) { b.vx = 0; b.vy = 0; }
  }

  /** Stand für den Abgleich im Mehrspieler (nur in Ruhe). Zahlen ungerundet, damit alle bitgenau gleich sind. */
  getState() {
    return {
      n: this.shotNo, turn: this.turn, hand: this.hand, over: this.phase === 'over' ? 1 : 0, t: Math.round(this.turnTime),
      b: this.balls.map(b => (b.on ? [b.x, b.y, b.owner] : 0)),
      p: this.players.map(p => [p.out ? 1 : 0, p.left ? 1 : 0, p.place]),
      ls: this.lastShot,
      g: this.groups, br: this.breakShot ? 1 : 0,
    };
  }

  setState(s) {
    if (!s || !Array.isArray(s.b) || s.b.length !== this.balls.length) return false;
    this.shotNo = s.n;
    this.turn = Math.max(0, Math.min(this.players.length - 1, s.turn | 0));
    this.hand = s.hand === 'kitchen' || s.hand === 'all' ? s.hand : null;
    this.turnTime = Number(s.t) || 0;
    s.b.forEach((v, i) => {
      const b = this.balls[i];
      b.vx = 0; b.vy = 0;
      if (Array.isArray(v)) {
        b.on = true; b.x = Number(v[0]); b.y = Number(v[1]);
        if (i > 0 && Number.isInteger(v[2])) { b.owner = v[2]; if (v[2] < 0 && b.k === undefined) b.c = -1; }
      } else b.on = false;
    });
    if (Array.isArray(s.p)) s.p.forEach((v, i) => {
      const p = this.players[i];
      if (p && Array.isArray(v)) { p.out = !!v[0]; p.left = !!v[1]; p.place = v[2] | 0; }
    });
    this.lastShot = s.ls || null;
    if (this.eight) {
      this.groups = Array.isArray(s.g) && s.g.length === 2 ? [s.g[0] ? 1 : 0, s.g[1] ? 1 : 0] : null;
      this.breakShot = !!s.br;
    }
    const wasOver = this.phase === 'over';
    this.phase = s.over ? 'over' : 'aim';
    this.rec = null;
    if (this.phase === 'over' && !wasOver) this.emit('over');
    return true;
  }
}

/**
 * 8-Ball: Stoß beurteilen, ohne etwas zu ändern. balls = Lage nach dem Stoß, rec = erster Kontakt und versenkte.
 * Regeln: Anstoß lässt den Tisch offen. Danach legt die erste korrekt versenkte Farbe die Gruppen fest.
 * Foul: Weiße versenkt, nichts getroffen oder zuerst eine falsche Kugel (bei offenem Tisch: die Schwarze).
 * Schwarze: gewinnt, wenn die eigene Gruppe vorher leer war und kein Foul; sonst verloren. Beim Anstoß wird sie
 * zurückgelegt. Weiter ist dran, wer eine eigene Kugel versenkt (Anstoß: irgendeine).
 */
function eightJudge(game, rec, balls) {
  const me = game.turn;
  const isBreak = !!game.breakShot;
  const mine = game.groups ? game.groups[me] : null;
  const pots = rec.potted.filter(i => i !== 0).map(i => balls[i]);
  const eightIn = pots.some(b => b.k === 8);
  const left = k => { let n = 0; for (let i = 1; i < balls.length; i++) if (balls[i].on && balls[i].k === k) n++; return n; };
  const potsOf = k => pots.filter(b => b.k === k).length;
  const mineBefore = mine === null ? 1 : left(mine) + potsOf(mine);
  let foul = !balls[0].on || rec.first < 0;
  let why = !balls[0].on ? 'cue' : rec.first < 0 ? 'miss' : '';
  if (!foul && !isBreak) {
    const fk = balls[rec.first].k;
    if (mine === null ? fk === 8 : (mineBefore > 0 ? fk !== mine : fk !== 8)) { foul = true; why = 'wrong'; }
  }
  let win = false, lose = false, respot = false;
  if (eightIn) {
    if (isBreak) respot = true;
    else if (mine !== null && mineBefore === 0 && !foul) win = true;
    else lose = true;
  }
  let assign = null;
  if (mine === null && !foul && !isBreak && !eightIn) {
    const first = pots.find(b => b.k === 0 || b.k === 1);
    if (first) assign = first.k;
  }
  const g = mine !== null ? mine : assign;
  const own = g !== null ? potsOf(g) : 0;
  const opp = g !== null ? potsOf(1 - g) : 0;
  const cont = !foul && !lose && !win && (isBreak ? pots.length > 0 : own > 0);
  return { foul, why, win, lose, respot, assign, own, opp, cont, isBreak, eightIn };
}

/** Kugeln, die der Spieler am Zug zuerst treffen darf (Indizes). */
function legalTargets(game) {
  const balls = game.balls;
  const on = [];
  for (let i = 1; i < balls.length; i++) if (balls[i].on) on.push(i);
  if (game.serie) return on;
  if (game.eight) {
    if (game.breakShot) return on;
    const mine = game.groups ? game.groups[game.turn] : null;
    if (mine === null) return on.filter(i => balls[i].k !== 8);
    const own = on.filter(i => balls[i].k === mine);
    return own.length ? own : on.filter(i => balls[i].k === 8);
  }
  const t = on.filter(i => balls[i].owner !== game.turn);
  return t.length ? t : on;
}

// ---------- Computer-Gegner ----------
const AI = (() => {
  /** Restgeschwindigkeit nach Strecke d (1D, gleiche Bremse wie die Physik, grob). */
  function speedAfter(v, d) {
    const dt = 1 / 120;
    let s = 0;
    while (s < d && v > PHYS.stop) {
      v -= (PHYS.decel + PHYS.drag * v) * dt;
      s += v * dt;
    }
    return s >= d ? v : 0;
  }
  /** Anfangsgeschwindigkeit, damit nach Strecke d noch vEnd übrig ist. */
  function needSpeed(vEnd, d) {
    let lo = vEnd, hi = PHYS.maxSpeed * 1.5;
    if (speedAfter(hi, d) < vEnd) return hi;
    for (let k = 0; k < 22; k++) {
      const mid = (lo + hi) / 2;
      if (speedAfter(mid, d) >= vEnd) hi = mid; else lo = mid;
    }
    return hi;
  }

  function pathClear(balls, x0, y0, x1, y1, skip) {
    const R = TABLE.r;
    const dx = x1 - x0, dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return true;
    for (let i = 0; i < balls.length; i++) {
      if (skip.includes(i)) continue;
      const b = balls[i];
      if (!b.on) continue;
      let t = ((b.x - x0) * dx + (b.y - y0) * dy) / len2;
      if (t <= 0 || t >= 1) continue;
      const px = x0 + t * dx - b.x, py = y0 + t * dy - b.y;
      if (px * px + py * py < (2 * R) * (2 * R) * 0.98) return false;
    }
    return true;
  }

  /** Mögliche Stöße (Geisterkugel-Verfahren), nach Aussicht sortiert. */
  function candidates(game, cx, cy) {
    const { r: R } = TABLE;
    const balls = game.balls;
    const me = game.turn;
    const list = [];
    const targets = legalTargets(game);
    void me;
    for (const ti of targets) {
      const t = balls[ti];
      for (const pk of POCKETS) {
        let ux = pk.ax - t.x, uy = pk.ay - t.y;
        const d2 = Math.sqrt(ux * ux + uy * uy);
        if (d2 < 0.01) continue;
        ux /= d2; uy /= d2;
        const gx = t.x - ux * 2 * R, gy = t.y - uy * 2 * R;
        let dx = gx - cx, dy = gy - cy;
        const d1 = Math.sqrt(dx * dx + dy * dy);
        if (d1 < 0.01) continue;
        dx /= d1; dy /= d1;
        const cut = dx * ux + dy * uy;
        if (cut < 0.3) continue;
        const clear1 = pathClear(balls, cx, cy, gx, gy, [0, ti]);
        const clear2 = pathClear(balls, t.x, t.y, pk.ax, pk.ay, [0, ti]);
        if (!clear1 || !clear2) continue;
        const vObj = needSpeed(45, d2 + 4);
        const vHit = vObj / (cut * (1 + PHYS.ballE) / 2);
        const v0 = needSpeed(vHit, d1) * 1.05;
        const p = Math.max(0.05, Math.min(1, (v0 - PHYS.minSpeed) / (PHYS.maxSpeed - PHYS.minSpeed)));
        const value = (game.serie || game.eight || t.owner >= 0 ? 1 : 0.7) * cut * cut / (1 + (d1 + d2) / 250);
        list.push({ dx, dy, p, value, target: ti });
      }
    }
    list.sort((a, b) => b.value - a.value);
    return list;
  }

  /** Ergebnis eines Stoßes bewerten (höher = besser). */
  function evaluate(game, rec, balls) {
    if (game.eight) {
      const j = eightJudge(game, rec, balls);
      if (j.lose) return -100;
      if (j.win) return 100;
      if (j.foul) return -30;
      return j.own * 10 - j.opp * 4 + (j.cont ? 2 : 0);
    }
    const me = game.turn;
    const cueIn = !balls[0].on;
    if (cueIn || rec.first < 0) return -30 - rec.potted.length;
    let v = 0;
    for (const i of rec.potted) {
      if (i === 0) continue;
      const o = game.balls[i].owner;
      if (game.serie) v += 10;
      else if (o === me) v -= 14;
      else if (o === -1) v += 6;
      else {
        // fremde Bälle: wer nur noch wenige hat, ist ein gutes Ziel
        const left = game.ballsLeft(o);
        v += 10 + (left <= 1 ? 4 : 0);
      }
    }
    if (!game.serie && rec.first > 0 && game.balls[rec.first].owner === me) v -= 1;
    return v;
  }

  function simulate(game, cx, cy, dx, dy, p) {
    const balls = cloneBalls(game.balls);
    balls[0].x = cx; balls[0].y = cy;
    const v = speedOf(p);
    const rec = runShot(balls, dx * v, dy * v);
    return { score: evaluate(game, rec, balls), balls };
  }

  /** Bester Platz für die Weiße bei freiem Legen. */
  function choosePlacement(game) {
    const zone = game.hand;
    const { h: H, r: R } = TABLE;
    const maxX = zone === 'kitchen' ? TABLE.kitchen : TABLE.w - R;
    let best = null;
    for (let k = 0; k < 40; k++) {
      const x = R + Math.random() * (maxX - R), y = R + Math.random() * (H - 2 * R);
      if (!cueSpotOk(game.balls, x, y, zone)) continue;
      const c = candidates(game, x, y)[0];
      const v = c ? c.value : 0;
      if (!best || v > best.v) best = { x, y, v };
    }
    return best || { x: game.cue.x, y: game.cue.y, v: 0 };
  }

  const gauss = () => {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  // Zielfehler (Bogenmaß) und Kraftfehler je Stärke 1–3
  const NOISE = { 1: [0.022, 0.1], 2: [0.008, 0.05], 3: [0.003, 0.025] };

  /**
   * Stoß planen. Gibt { dx, dy, p, cx, cy } zurück (cx/cy nur bei freiem Legen).
   */
  function plan(game, level = 2) {
    let cx = game.cue.x, cy = game.cue.y;
    let placed = null;
    if (game.hand) {
      placed = choosePlacement(game);
      cx = placed.x; cy = placed.y;
    }
    // Anstoß: kräftig ins Dreieck
    const isBreak = game.hand === 'kitchen' && game.objectsLeft() >= 15;
    let best = null;
    if (isBreak) {
      const dx = TABLE.foot - cx, dy = TABLE.h / 2 - cy, d = Math.sqrt(dx * dx + dy * dy);
      best = { dx: dx / d, dy: dy / d, p: 0.92 };
    } else {
      const list = candidates(game, cx, cy).slice(0, level >= 2 ? 10 : 5);
      let bestScore = -Infinity;
      for (const c of list) {
        for (const pf of [1, 1.25]) {
          const p = Math.min(1, c.p * pf);
          const r = simulate(game, cx, cy, c.dx, c.dy, p);
          const s = r.score + c.value;
          if (s > bestScore) { bestScore = s; best = { dx: c.dx, dy: c.dy, p }; }
        }
      }
      if (!best || bestScore < 1) {
        // Kein guter Stoß: direkt auf einen erlaubten Ball, der die Weiße nicht versenkt
        const targets = legalTargets(game).map(i => game.balls[i]);
        for (const t of targets) {
          const dx = t.x - cx, dy = t.y - cy, d = Math.sqrt(dx * dx + dy * dy);
          if (d < 0.01) continue;
          for (const p of [0.25, 0.45]) {
            const r = simulate(game, cx, cy, dx / d, dy / d, p);
            if (r.score > bestScore) { bestScore = r.score; best = { dx: dx / d, dy: dy / d, p }; }
          }
        }
      }
      if (!best) best = { dx: 1, dy: 0, p: 0.4 };
    }
    const [aErr, pErr] = NOISE[level] || NOISE[2];
    const a = gauss() * aErr;
    const ca = Math.cos(a), sa = Math.sin(a);
    const shot = {
      dx: best.dx * ca - best.dy * sa,
      dy: best.dx * sa + best.dy * ca,
      p: Math.max(0.03, Math.min(1, best.p * (1 + gauss() * pErr))),
    };
    if (placed) { shot.cx = cx; shot.cy = cy; }
    return shot;
  }

  return { plan, candidates };
})();

if (typeof module !== 'undefined') {
  module.exports = { EIGHT, ballHex, eightJudge, legalTargets, TABLE, PHYS, RULES, POCKETS, SEGMENTS, BALL_COLORS, MAX_PLAYERS, Game, AI, stepPhysics, runShot, castAim, cueSpotOk, freeCueSpot, cloneBalls, ballsPerPlayer, speedOf };
}
