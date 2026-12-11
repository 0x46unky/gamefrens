// Spiellogik. Deterministisch: fester Takt, eigener Zufall, nur Grundrechenarten (kein Math.exp/sin),
// damit derselbe Seed mit denselben Eingaben in jedem Browser denselben Lauf ergibt (Tageslauf, Geister).
const RULES = {
  TPS: 120,                 // Schritte je Sekunde
  H: 270,                   // Höhe der Welt (Breite hängt vom Bildschirm ab, beeinflusst das Spiel nicht)
  SIZE: 20,                 // Spielfigur (Quadrat)
  GRAVITY: 1500,
  HOLD_GRAVITY: 620,        // solange gehalten und steigend: höher springen
  HOLD_TICKS: 24,           // höchstens so lange (0,2 s)
  JUMP: 470,
  DJUMP: 420,               // Doppelsprung in der Luft
  MAX_FALL: 760,
  SPEED0: 180,              // Einheiten/s am Start
  SPEED_MAX: 300,
  SPEED_GAIN: 0.004,        // + je Einheit Strecke (Höchsttempo nach 3000 m)
  COYOTE: 10,               // Schritte, in denen man nach der Kante noch normal springen kann
  BUFFER: 14,               // Sprung kurz vor der Landung wird gemerkt
  UNIT_PER_M: 10,
  COIN_POINTS: 10,
  LOOKAHEAD: 1100,
  STEP: 4,                  // so kleine Stufen nimmt man im Laufen mit          // so weit voraus wird die Strecke erzeugt
};

const speedAt = x => Math.min(RULES.SPEED_MAX, RULES.SPEED0 + Math.max(0, x) * RULES.SPEED_GAIN);

/** Zufall (mulberry32), ganzzahlig und damit überall gleich. Zustand in obj.rs. */
function nextRandom(obj) {
  obj.rs = (obj.rs + 0x6D2B79F5) >>> 0;
  let t = obj.rs;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Seed aus Text (FNV-1a), z. B. für den Tageslauf. */
function seedFrom(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * Flugbahn eines voll gehaltenen Sprungs bei Tempo v (für den Streckenbau).
 * Liefert die Gipfelhöhe und, wie weit man waagerecht kommt, bis man wieder auf Höhe `rise` ist.
 */
const jumpCache = new Map();
function jumpProfile(speed, double) {
  const v = speed | 0;                    // ganzzahlig: der Zwischenspeicher darf das Ergebnis nicht ändern
  const key = v + (double ? 'd' : 's');
  if (jumpCache.has(key)) return jumpCache.get(key);
  const dt = 1 / RULES.TPS;
  const pts = [];
  let h = 0, vy = RULES.JUMP, hold = RULES.HOLD_TICKS, x = 0, used = !double;
  for (let i = 0; i < 400; i++) {
    if (!used && vy <= 0) { vy = RULES.DJUMP; hold = RULES.HOLD_TICKS; used = true; }
    const g = hold > 0 && vy > 0 ? RULES.HOLD_GRAVITY : RULES.GRAVITY;
    if (hold > 0) hold--;
    vy = Math.max(-RULES.MAX_FALL, vy - g * dt);
    h += vy * dt;
    x += v * dt;
    pts.push([x, h, vy]);
    if (h < -300) break;
  }
  const maxH = pts.reduce((m, p) => Math.max(m, p[1]), 0);
  const prof = {
    maxH,
    /** waagerechte Strecke, bis die Füße im Fallen unter `rise` sinken */
    reach(rise) {
      for (const [px, ph, pv] of pts) if (pv < 0 && ph < rise) return px;
      return pts[pts.length - 1][0];
    },
  };
  jumpCache.set(key, prof);
  return prof;
}

class Run {
  /**
   * @param {number} seed
   * @param {number[]|null} replay  Eingaben eines Geistes (Schritte, an denen die Taste wechselt)
   */
  constructor(seed, replay = null) {
    this.seed = seed >>> 0;
    this.rs = this.seed;
    this.replay = replay;
    this.ri = 0;
    this.status = 'ready';      // ready | playing | dead
    this.tick = 0;
    this.x = 0;                 // linke Kante der Figur in der Welt
    this.speed = RULES.SPEED0;
    this.coins = 0;
    this.cause = '';
    this.inputs = [];
    this.held = false;
    this.pressed = false;
    this.buffer = 0;
    this.events = [];           // für Töne/Effekte, wird vom Aufrufer geleert
    this.p = { y: 200, vy: 0, ground: true, coyote: RULES.COYOTE, air: 1, hold: 0 };
    this.solids = [];           // { x0, x1, top } – Säulen bis zum Boden
    this.floats = [];           // { x0, x1, y } – nur von oben betretbar
    this.spikes = [];           // { x0, x1, y }
    this.coinList = [];         // { x, y, got }
    this.genX = 640;
    this.lastTop = 200;
    this.lastLen = 1000;
    this.solids.push({ x0: -400, x1: 640, top: 200 });
    this.generate();
  }

  get distance() { return Math.floor(this.x / RULES.UNIT_PER_M); }
  get score() { return this.distance + this.coins * RULES.COIN_POINTS; }
  get timeMs() { return Math.round(this.tick * 1000 / RULES.TPS); }

  start() { if (this.status === 'ready') this.status = 'playing'; }

  press() {
    if (this.held || this.status !== 'playing') return;
    this.held = true;
    this.pressed = true;
    this.inputs.push(this.tick);
  }

  release() {
    if (!this.held || this.status !== 'playing') return;
    this.held = false;
    this.inputs.push(this.tick);
  }

  // ---------- Streckenbau ----------
  generate() {
    while (this.genX < this.x + RULES.LOOKAHEAD) this.segment();
  }

  segment() {
    const r = () => nextRandom(this);
    const d = Math.min(1, this.genX / 30000);       // Schwierigkeit 0 → 1 bis 3000 m
    const v = speedAt(this.genX);
    // manche Lücken nur mit Doppelsprung – aber nur nach genug Anlauf
    const dbl = r() < 0.12 + 0.28 * d && this.lastLen >= 0.8 * v;
    const prof = jumpProfile(v, dbl);
    const single = jumpProfile(v, false);

    // Höhe der nächsten Plattform
    let top = this.lastTop;
    const kind = r();
    if (kind < 0.35) top -= Math.floor(r() * single.maxH * 0.6);
    else if (kind < 0.7) top += Math.floor(r() * 80);
    top = Math.max(110, Math.min(240, top));
    if (Math.abs(top - this.lastTop) < 14) top = this.lastTop;   // keine Mini-Stufen
    const rise = this.lastTop - top;

    // Lücke
    let gap = 0;
    if (r() < 0.55 + 0.35 * d) {
      const maxGap = Math.max(40, (prof.reach(rise + 6) + RULES.SIZE) * (dbl ? 0.62 : 0.72) - 10);
      gap = Math.floor(40 + (maxGap - 40) * r() * (0.35 + 0.65 * d));
    } else if (rise > 0) {
      gap = 0;                                      // Stufe nach oben ohne Lücke
    }

    const x0 = this.genX + gap;
    const len = Math.floor(130 + r() * (300 + 0.4 * v) * (1 - 0.4 * d));
    const x1 = x0 + len;
    this.solids.push({ x0, x1, top });

    // Münzen im Bogen über der Lücke
    if (gap >= 60 && r() < 0.5) {
      const mid = this.genX + gap / 2;
      const hy = Math.min(this.lastTop, top) - Math.min(70, single.maxH * 0.55);
      for (let i = -1; i <= 1; i++) this.coinList.push({ x: mid + i * 22, y: hy + Math.abs(i) * 12, got: false });
    }

    // Stacheln und schwebende Plattformen auf der neuen Plattform
    // Abstand zu den Enden: nach einer weiten Landung und vor dem nächsten Absprung
    // muss ein kurzer Hüpfer (≈ 0,63 s) Platz haben.
    const runway = Math.floor(0.75 * v) + 20;
    let cursor = x0 + Math.floor(0.6 * v);
    let hasSpikes = false;
    while (cursor < x1 - runway - 16 && r() < 0.32 + 0.45 * d) {
      const n = 1 + Math.floor(r() * (1.5 + 1.6 * d));   // 1–3 Stacheln
      const w = n * 16;
      const sx = cursor + Math.floor(r() * Math.max(1, Math.min(120, x1 - runway - w - cursor)));
      if (sx + w > x1 - runway) break;
      this.spikes.push({ x0: sx, x1: sx + w, y: top });
      if (r() < 0.6) this.coinList.push({ x: sx + w / 2, y: top - 58, got: false });
      hasSpikes = true;
      cursor = sx + w + 110 + Math.floor(r() * 60);
    }

    if (len >= 220 && r() < 0.22 + 0.12 * d) {
      const fy = top - 62 - Math.floor(r() * 24);
      const flen = 70 + Math.floor(r() * 70);
      const fx = x0 + 40 + Math.floor(r() * (len - flen - 60));
      this.floats.push({ x0: fx, x1: fx + flen, y: fy });
      for (let cx = fx + 14; cx < fx + flen - 8; cx += 22) this.coinList.push({ x: cx, y: fy - 14, got: false });
    } else if (!hasSpikes && r() < 0.4) {
      const n = 3 + Math.floor(r() * 3);
      const cx = x0 + 50 + Math.floor(r() * Math.max(1, len - 60 - n * 22));
      for (let i = 0; i < n; i++) this.coinList.push({ x: cx + i * 22, y: top - 14, got: false });
    }

    this.genX = x1;
    this.lastTop = top;
    this.lastLen = len;
  }

  prune() {
    const left = this.x - 400;
    const keep = o => (o.x1 ?? o.x + 10) > left;
    if (this.solids.length > 40) this.solids = this.solids.filter(keep);
    if (this.floats.length > 20) this.floats = this.floats.filter(keep);
    if (this.spikes.length > 40) this.spikes = this.spikes.filter(keep);
    if (this.coinList.length > 80) this.coinList = this.coinList.filter(keep);
  }

  die(cause) {
    this.status = 'dead';
    this.cause = cause;
    if (this.held) { this.held = false; }
    this.events.push({ type: 'die', cause });
  }

  // ---------- Ein Schritt ----------
  step() {
    if (this.status !== 'playing') return;
    const R = RULES;
    const dt = 1 / R.TPS;
    const p = this.p;

    if (this.replay) {
      while (this.ri < this.replay.length && this.replay[this.ri] === this.tick) {
        this.held = !this.held;
        if (this.held) this.pressed = true;
        this.ri++;
      }
    }

    // Springen
    if (this.pressed) { this.buffer = R.BUFFER; this.pressed = false; }
    if (this.buffer > 0) {
      if (p.ground || p.coyote > 0) {
        p.vy = -R.JUMP; p.ground = false; p.coyote = 0; p.air = 1; p.hold = R.HOLD_TICKS;
        this.buffer = 0;
        this.events.push({ type: 'jump' });
      } else if (p.air > 0) {
        p.vy = -R.DJUMP; p.air = 0; p.hold = R.HOLD_TICKS;
        this.buffer = 0;
        this.events.push({ type: 'djump' });
      } else {
        this.buffer--;
      }
    }
    if (!this.held) p.hold = 0;
    const g = p.hold > 0 && p.vy < 0 ? R.HOLD_GRAVITY : R.GRAVITY;
    if (p.hold > 0) p.hold--;
    p.vy = Math.min(R.MAX_FALL, p.vy + g * dt);

    // waagerecht: gegen eine Wand laufen beendet den Lauf
    this.speed = speedAt(this.x);
    this.x += this.speed * dt;
    const bx0 = this.x, bx1 = this.x + R.SIZE;
    for (const s of this.solids) {
      if (bx1 > s.x0 && bx0 < s.x1 && p.y > s.top + R.STEP) { this.die('wall'); return this.finishStep(); }
    }

    // senkrecht: landen
    const prevY = p.y;
    p.y += p.vy * dt;
    const wasGround = p.ground;
    p.ground = false;
    if (p.vy >= 0) {
      for (const s of this.solids) {
        if (bx1 > s.x0 && bx0 < s.x1 && prevY <= s.top + R.STEP && p.y >= s.top) {
          p.y = s.top; p.vy = 0; p.ground = true;
        }
      }
      for (const f of this.floats) {
        if (bx1 > f.x0 && bx0 < f.x1 && prevY <= f.y + 0.001 && p.y >= f.y) {
          p.y = f.y; p.vy = 0; p.ground = true;
        }
      }
    }
    if (p.ground) {
      p.air = 1;
      p.coyote = R.COYOTE;
      if (!wasGround) this.events.push({ type: 'land' });
    } else if (p.coyote > 0) {
      p.coyote--;
    }

    // Stacheln (etwas gnädiger als die Grafik)
    const hx0 = bx0 + 3, hx1 = bx1 - 3, hy0 = p.y - R.SIZE + 3, hy1 = p.y;
    for (const s of this.spikes) {
      if (hx1 > s.x0 + 3 && hx0 < s.x1 - 3 && hy1 > s.y - 10 && hy0 < s.y) { this.die('spike'); return this.finishStep(); }
    }

    // Münzen
    const cx = bx0 + R.SIZE / 2, cy = p.y - R.SIZE / 2;
    for (const c of this.coinList) {
      if (c.got) continue;
      const dx = c.x - cx, dy = c.y - cy;
      if (dx * dx + dy * dy < 256) {
        c.got = true;
        this.coins++;
        this.events.push({ type: 'coin' });
      }
    }

    if (p.y > R.H + 60) { this.die('fall'); return this.finishStep(); }
    return this.finishStep();
  }

  /** Tiefe Kopie (für Tests und Vorausschau). Geister-Eingaben werden geteilt. */
  clone() {
    const c = Object.assign(Object.create(Run.prototype), this);
    c.p = { ...this.p };
    c.inputs = this.inputs.slice();
    c.events = [];
    c.solids = this.solids.slice();
    c.floats = this.floats.slice();
    c.spikes = this.spikes.slice();
    c.coinList = this.coinList.map(o => ({ ...o }));
    return c;
  }

  finishStep() {
    this.tick++;
    this.generate();
    if ((this.tick & 127) === 0) this.prune();
  }
}

if (typeof module !== 'undefined') module.exports = { RULES, Run, speedAt, seedFrom, jumpProfile };
