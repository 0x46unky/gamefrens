// Spiellogik ohne DOM. Läuft solo im Browser des Spielers und im Mehrspieler nur beim Gastgeber.
// Die anderen bekommen alle 5 Schritte einen Stand (takeOutbox → applyState) und spielen ihn mit etwa
// einem Paket Abstand gleichmäßig ab: Schiffe werden zwischen zwei Ständen verschoben, Brocken und
// Geschosse fliegen geradeaus und werden aus Ort und Geschwindigkeit berechnet.
const SHIP_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
const MAX_PLAYERS = 8;
const STEP_MS = 20;        // ein Rechenschritt (50 je Sekunde)
const STEP_S = STEP_MS / 1000;
const BATCH_STEPS = 5;     // so oft geht ein Stand an die Mitspieler (10 Pakete/s)

// Feldgröße (Einheiten) je Spielerzahl. Die Ränder sind offen.
const FIELD_SIZES = [null, [480, 360], [560, 400], [620, 440], [680, 480], [720, 520], [760, 540], [800, 570], [840, 600]];
const fieldSize = n => FIELD_SIZES[Math.max(1, Math.min(MAX_PLAYERS, n | 0))];

const RULES = {
  shipR: 8,                // Größe eines Schiffs
  turn: 4.2,               // Drehen: Bogenmaß je Sekunde
  thrust: 230,             // Schub: Einheiten/s²
  drag: 0.55,              // Abbremsen (Anteil je Sekunde, exponentiell)
  maxSpeed: 260,
  fireEvery: 12,           // Dauerfeuer: ein Schuss alle 12 Schritte (240 ms) …
  maxBullets: 4,           // … höchstens 4 gleichzeitig je Schiff
  bulletSpeed: 380,
  bulletLife: 44,          // Schritte (0,88 s)
  rockR: [8, 15, 28],      // Brocken: klein, mittel, groß
  rockSpeed: [[70, 110], [45, 80], [25, 50]],
  rockPoints: [100, 50, 20],
  lives: 3,
  maxLives: 5,
  extraLifeEvery: 10000,   // Punkte für ein Extraleben
  respawnSteps: 75,        // 1,5 s nach einem Zusammenstoß
  shieldSteps: 125,        // danach 2,5 s unverwundbar
  waveDelaySteps: 100,     // 2 s Pause zwischen zwei Wellen
  waveSpeedUp: 0.06,       // Brocken je Welle 6 % schneller …
  maxRockSpeed: 1.8,       // … höchstens 180 %
  safeDist: 110,           // neue Brocken nicht näher an einem Schiff
  matchMs: 180000,         // Mehrspieler: Runde dauert höchstens 3 Minuten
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
const wrap = (v, m) => ((v % m) + m) % m;
/** Kürzester Abstand auf einem Ring der Länge m. */
const dwrap = (d, m) => d - m * Math.round(d / m);
const normAngle = a => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const EVENT_TYPES = new Set(['boom', 'crash', 'wave', 'life', 'out']);

class Game {
  /**
   * @param {{players: {id: string, name?: string}[], seed: number, onEvent?: Function, remote?: boolean}} opts
   * remote: Mitspieler/Zuschauer – rechnet nicht selbst, sondern spielt die Stände des Gastgebers ab.
   */
  constructor({ players, seed = 1, onEvent = null, remote = false }) {
    this.players = players.slice(0, MAX_PLAYERS);
    this.solo = this.players.length === 1;
    this.remote = remote;
    [this.w, this.h] = fieldSize(this.players.length);
    this.rng = mulberry32(seed);
    this.onEvent = onEvent || (() => {});
    this.status = 'playing';   // playing | over (Vorschau: idle)
    this.tick = 0;
    this.acc = 0;
    this.places = null;        // { id: Platz } am Ende
    this.events = [];
    this.wave = 0;
    this.waveAt = 0;           // Schritt, an dem die nächste Welle kommt (0 = keine geplant)
    this.nextId = 1;
    this.rocks = [];           // { id, x, y, vx, vy, size, r, born }
    this.bullets = [];         // { id, x, y, vx, vy, c (Farbe des Schützen), ttl, born }
    // Gastgeber: was seit dem letzten Stand passiert ist
    this.log = [];             // Ereignisse "Schritt:Art:x:y:Wert"
    this.gone = [];            // entfernte Brocken/Geschosse [id, Schritt]
    this.seq = 0;
    this.sentTick = 0;
    // Mitspieler: empfangene Stände, Abspielzeit (in Schritten, mit Bruchteil)
    this.snaps = [];
    this.rt = 0;
    this.buffering = true;
    this.goneAt = new Map();

    this.ships = this.players.map((p, i) => this.spawnShip(p, i));
    // Die erste Welle entsteht bei allen gleich (gleicher Seed) – so sieht man sie schon im Countdown.
    this.startWave();
  }

  spawnShip(p, i) {
    const n = this.players.length;
    let x = this.w / 2, y = this.h / 2, a = -Math.PI / 2;
    if (n > 1) {
      // auf einem Kreis um die Mitte, Spitze nach außen
      a = normAngle(-Math.PI / 2 + i * Math.PI * 2 / n);
      x += Math.cos(a) * this.w * 0.2;
      y += Math.sin(a) * this.h * 0.2;
    }
    return {
      id: p.id, name: p.name || '', color: i,
      x, y, a, vx: 0, vy: 0, input: 1, rot: 0, thrust: false,
      lives: RULES.lives, score: 0, nextLife: RULES.extraLifeEvery,
      dead: false, out: false, outTick: null, respawnAt: 0,
      shieldUntil: RULES.shieldSteps, fireCd: RULES.fireEvery,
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
  /** Tempo der Brocken in dieser Welle. */
  get rockFactor() { return Math.min(RULES.maxRockSpeed, 1 + RULES.waveSpeedUp * Math.max(0, this.wave - 1)); }

  ship(id) { return this.ships.find(s => s.id === id); }
  dist2(ax, ay, bx, by) {
    const dx = dwrap(bx - ax, this.w), dy = dwrap(by - ay, this.h);
    return dx * dx + dy * dy;
  }

  /**
   * Eingabe als eine Zahl 0–5: (Drehen + 1) + 3 × Schub.
   * Drehen −1 links, 0 nicht, 1 rechts; gilt, bis sich etwas ändert.
   */
  setInput(id, code) {
    const s = this.ship(id);
    if (!s || !Number.isInteger(code) || code < 0 || code > 5) return;
    s.input = code;
    s.rot = (code % 3) - 1;
    s.thrust = code >= 3;
  }

  /** Spieler entfernen (z. B. Verbindung weg). Nur Gastgeber. */
  kill(id) {
    const s = this.ship(id);
    if (!s || s.out || this.status !== 'playing' || this.remote) return;
    s.lives = 0;
    s.dead = true;
    s.out = true;
    s.outTick = this.tick;
    this.fx('out', s.x, s.y, s.color);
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
  waveRocks() {
    const n = this.players.length;
    return this.solo ? Math.min(11, 3 + this.wave) : Math.min(14, 2 + this.wave + Math.ceil(n / 2));
  }

  startWave() {
    this.wave++;
    const count = this.waveRocks();
    const safe = RULES.safeDist * RULES.safeDist;
    for (let i = 0; i < count; i++) {
      let x = 0, y = 0;
      for (let tries = 0; tries < 40; tries++) {
        x = this.rng() * this.w;
        y = this.rng() * this.h;
        if (this.ships.every(s => s.out || s.dead || this.dist2(s.x, s.y, x, y) >= safe)) break;
      }
      this.addRock(2, x, y, this.rng() * Math.PI * 2);
    }
    if (!this.remote) this.fx('wave', this.w / 2, this.h / 2, this.wave);
  }

  addRock(size, x, y, dir) {
    const [lo, hi] = RULES.rockSpeed[size];
    const v = (lo + this.rng() * (hi - lo)) * this.rockFactor;
    this.rocks.push({
      id: this.nextId++, x, y, vx: Math.cos(dir) * v, vy: Math.sin(dir) * v,
      size, r: RULES.rockR[size], born: this.tick,
    });
  }

  fire(s) {
    const c = Math.cos(s.a), sn = Math.sin(s.a);
    this.bullets.push({
      id: this.nextId++,
      x: wrap(s.x + c * RULES.shipR * 1.4, this.w), y: wrap(s.y + sn * RULES.shipR * 1.4, this.h),
      vx: s.vx + c * RULES.bulletSpeed, vy: s.vy + sn * RULES.bulletSpeed,
      c: s.color, ttl: RULES.bulletLife, born: this.tick,
    });
  }

  step() {
    this.tick++;
    const { w, h } = this;
    const dt = STEP_S;
    const drag = Math.exp(-RULES.drag * dt);

    // 1. Schiffe bewegen, Dauerfeuer
    for (const s of this.ships) {
      if (s.out) continue;
      if (s.dead) {
        if (this.tick < s.respawnAt) continue;
        this.respawn(s);
      }
      s.a = normAngle(s.a + s.rot * RULES.turn * dt);
      if (s.thrust) {
        s.vx += Math.cos(s.a) * RULES.thrust * dt;
        s.vy += Math.sin(s.a) * RULES.thrust * dt;
      }
      s.vx *= drag;
      s.vy *= drag;
      const sp = Math.hypot(s.vx, s.vy);
      if (sp > RULES.maxSpeed) { s.vx *= RULES.maxSpeed / sp; s.vy *= RULES.maxSpeed / sp; }
      s.x = wrap(s.x + s.vx * dt, w);
      s.y = wrap(s.y + s.vy * dt, h);
      if (s.fireCd > 0) s.fireCd--;
      else if (this.bullets.filter(b => b.c === s.color).length < RULES.maxBullets) {
        this.fire(s);
        s.fireCd = RULES.fireEvery;
      }
    }

    // 2. Geschosse und Brocken fliegen geradeaus
    for (const b of this.bullets) {
      b.x = wrap(b.x + b.vx * dt, w);
      b.y = wrap(b.y + b.vy * dt, h);
      b.ttl--;
    }
    for (const r of this.rocks) {
      r.x = wrap(r.x + r.vx * dt, w);
      r.y = wrap(r.y + r.vy * dt, h);
    }
    this.bullets = this.bullets.filter(b => {
      if (b.ttl > 0) return true;
      this.gone.push([b.id, this.tick]);
      return false;
    });

    // 3. Treffer: Geschoss gegen Brocken
    const hitRocks = new Set();
    this.bullets = this.bullets.filter(b => {
      for (const r of this.rocks) {
        if (hitRocks.has(r)) continue;
        const rr = r.r + 2;
        if (this.dist2(b.x, b.y, r.x, r.y) < rr * rr) {
          hitRocks.add(r);
          this.gone.push([b.id, this.tick]);
          this.credit(this.ships[b.c], RULES.rockPoints[r.size]);
          return false;
        }
      }
      return true;
    });

    // 4. Zusammenstoß: Schiff gegen Brocken (nicht während des Schutzschilds)
    for (const s of this.ships) {
      if (s.out || s.dead || this.tick < s.shieldUntil) continue;
      for (const r of this.rocks) {
        const rr = r.r + RULES.shipR * 0.7;
        if (this.dist2(s.x, s.y, r.x, r.y) < rr * rr) {
          hitRocks.add(r);
          this.crash(s);
          break;
        }
      }
    }
    for (const r of hitRocks) this.breakRock(r);

    // 5. Nächste Welle, wenn alle Brocken weg sind
    if (!this.rocks.length) {
      if (!this.waveAt) this.waveAt = this.tick + RULES.waveDelaySteps;
      else if (this.tick >= this.waveAt) { this.waveAt = 0; this.startWave(); }
    }

    this.checkEnd();
    this.emit({ type: 'step' });
    if (this.status === 'over') this.emit({ type: 'over' });
    this.flush();
  }

  /** Punkte gutschreiben, alle 10 000 Punkte ein Extraleben. */
  credit(s, points) {
    if (!s) return;
    s.score += points;
    while (s.score >= s.nextLife) {
      s.nextLife += RULES.extraLifeEvery;
      if (s.lives < RULES.maxLives && !s.out) {
        s.lives++;
        this.fx('life', s.x, s.y, s.color);
      }
    }
  }

  /** Brocken zerfällt in zwei kleinere (die kleinsten verschwinden). */
  breakRock(r) {
    this.rocks = this.rocks.filter(o => o !== r);
    this.gone.push([r.id, this.tick]);
    this.fx('boom', r.x, r.y, r.size);
    if (r.size === 0) return;
    const dir = Math.atan2(r.vy, r.vx);
    for (const side of [-1, 1]) {
      this.addRock(r.size - 1, r.x, r.y, dir + side * (0.3 + this.rng() * 0.9));
    }
  }

  crash(s) {
    s.lives--;
    s.dead = true;
    s.vx = 0;
    s.vy = 0;
    this.fx('crash', s.x, s.y, s.color);
    if (s.lives <= 0) {
      s.lives = 0;
      s.out = true;
      s.outTick = this.tick;
      this.fx('out', s.x, s.y, s.color);
    } else {
      s.respawnAt = this.tick + RULES.respawnSteps;
    }
  }

  /** Wieder auftauchen, wo gerade am wenigsten Brocken sind. */
  respawn(s) {
    const spots = [[this.w / 2, this.h / 2]];
    for (let i = 0; i < 15; i++) spots.push([this.w * (0.15 + 0.7 * this.rng()), this.h * (0.15 + 0.7 * this.rng())]);
    let best = spots[0], bestD = -1;
    for (const [x, y] of spots) {
      let d = Infinity;
      for (const r of this.rocks) d = Math.min(d, Math.sqrt(this.dist2(x, y, r.x, r.y)) - r.r);
      if (d > bestD + 40 || (bestD < 0)) { best = [x, y]; bestD = d; }
    }
    [s.x, s.y] = best;
    s.a = -Math.PI / 2;
    s.vx = 0;
    s.vy = 0;
    s.dead = false;
    s.shieldUntil = this.tick + RULES.shieldSteps;
    s.fireCd = 0;
  }

  checkEnd() {
    if (this.status !== 'playing') return;
    const active = this.ships.filter(s => !s.out).length;
    const timeUp = !this.solo && this.time >= RULES.matchMs;
    if (active > 0 && !timeUp) return;
    this.status = 'over';
    // Platz: Punkte, dann wer länger dabei war, dann übrige Leben
    const order = [...this.ships].sort((a, b) =>
      (b.score - a.score)
      || ((b.outTick ?? Infinity) - (a.outTick ?? Infinity))
      || (b.lives - a.lives));
    this.places = {};
    order.forEach((s, i) => { this.places[s.id] = i + 1; });
  }

  // ---------- Übertragung (Mehrspieler) ----------
  /**
   * Gastgeber: aktueller Stand.
   * s Schiffe (je Spieler "x:y:Winkel:Punkte:Leben[:Flags]", Flags d getroffen, o raus, i Schild, f Schub),
   * r Brocken / b Geschosse ("id:x:y:vx:vy:Größe|Farbe[:geboren]"), x entfernt ("id:Schritt"),
   * e Ereignisse ("Schritt:Art:x:y:Wert"), w Welle; im letzten Stand p die Plätze.
   * Orte in Zehntel-Einheiten, Winkel in Hundertstel, Geschwindigkeit in Einheiten/s, ids zur Basis 36.
   */
  takeOutbox() {
    const t = this.tick;
    const since = this.sentTick;
    const ship = s => {
      const fl = (s.out ? 'o' : '') + (s.dead ? 'd' : '') + (t < s.shieldUntil ? 'i' : '') + (s.thrust && !s.dead ? 'f' : '');
      return `${q10(s.x)}:${q10(s.y)}:${Math.round(s.a * 100)}:${s.score}:${s.lives}` + (fl ? ':' + fl : '');
    };
    const body = (o, k) => `${o.id.toString(36)}:${q10(o.x)}:${q10(o.y)}:${Math.round(o.vx)}:${Math.round(o.vy)}:${k}`
      + (o.born > since ? ':' + o.born : '');
    const msg = {
      q: ++this.seq, t, w: this.wave,
      s: this.ships.map(ship).join(','),
      r: this.rocks.map(o => body(o, o.size)).join(','),
      b: this.bullets.map(o => body(o, o.c)).join(','),
      x: this.gone.map(([id, tk]) => id.toString(36) + ':' + tk).join(','),
      e: this.log.join(','),
    };
    this.log = [];
    this.gone = [];
    this.sentTick = t;
    if (this.status === 'over') msg.p = this.ships.map(s => this.places[s.id]);
    return msg;
  }

  /** Mitspieler: Stand vom Gastgeber übernehmen (wird in playback() abgespielt). */
  applyState(st) {
    if (!st || typeof st.s !== 'string' || this.status !== 'playing') return;
    const snap = this.parse(st);
    if (!this.buffering && snap.t <= this.rt) return; // zu spät, schon abgespielt
    // nach Schritt einsortieren (falls ein Paket ein anderes überholt hat); doppelte verwerfen
    const snaps = this.snaps;
    let i = snaps.length;
    while (i > 0 && snaps[i - 1].t > snap.t) i--;
    if (i > 0 && snaps[i - 1].t === snap.t) return;
    snaps.splice(i, 0, snap);
    for (const [id, tk] of snap.gone) this.goneAt.set(id, tk);
    if (this.goneAt.size > 4000) this.goneAt.clear();
  }

  parse(st) {
    const int = (v, lo, hi) => Math.max(lo, Math.min(hi, parseInt(v, 10) || 0));
    const W = this.w * 10, H = this.h * 10;
    const list = (str, max) => (typeof str === 'string' && str ? str.split(',').slice(0, max) : []);
    const ships = this.ships.map((_, i) => {
      const [x, y, a, sc, li, fl = ''] = (list(st.s, MAX_PLAYERS)[i] || '').split(':');
      return {
        x: int(x, 0, W) / 10, y: int(y, 0, H) / 10, a: int(a, -700, 700) / 100,
        score: int(sc, 0, 1e8), lives: int(li, 0, 9),
        dead: fl.includes('d'), out: fl.includes('o'), shield: fl.includes('i'), thrust: fl.includes('f'),
      };
    });
    const bodies = (str, maxK) => {
      const m = new Map();
      for (const e of list(str, 400)) {
        const [id, x, y, vx, vy, k, born] = e.split(':');
        const n = parseInt(id, 36);
        if (!n) continue;
        m.set(n, {
          id: n, x: int(x, 0, W) / 10, y: int(y, 0, H) / 10, vx: int(vx, -2000, 2000), vy: int(vy, -2000, 2000),
          k: int(k, 0, maxK), born: born === undefined ? null : int(born, 0, 1e7),
        });
      }
      return m;
    };
    const events = [];
    for (const e of list(st.e, 300)) {
      const [tk, type, x, y, arg] = e.split(':');
      if (!EVENT_TYPES.has(type)) continue;
      events.push({ tick: int(tk, 0, 1e7), type, x: int(x, 0, this.w), y: int(y, 0, this.h), arg: int(arg, 0, 1e6) });
    }
    return {
      t: int(st.t, 0, 1e7), wave: int(st.w, 0, 1e5), ships,
      rocks: bodies(st.r, 2), bullets: bodies(st.b, MAX_PLAYERS - 1),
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

    // Ereignisse auslösen, sobald die Abspielzeit sie erreicht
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
    this.wave = Math.max(this.wave, a.wave);
    this.view(a, b, rt);

    if (!b && a.places) this.finish(a.places);
    this.flush();
  }

  /** Was zur Abspielzeit rt zu sehen ist (zwischen den Ständen a und b). */
  view(a, b, rt) {
    const f = b ? (rt - a.t) / (b.t - a.t) : 0;
    this.ships.forEach((s, i) => {
      const sa = a.ships[i];
      const sb = b ? b.ships[i] : sa;
      const cur = f < 0.5 ? sa : sb;
      if (sa.dead || sb.dead) {
        const src = sa.dead ? sb : sa;
        s.x = src.x; s.y = src.y; s.a = src.a;
      } else {
        const dx = dwrap(sb.x - sa.x, this.w), dy = dwrap(sb.y - sa.y, this.h);
        s.x = wrap(sa.x + dx * f, this.w);
        s.y = wrap(sa.y + dy * f, this.h);
        s.a = sa.a + normAngle(sb.a - sa.a) * f;
      }
      s.score = cur.score;
      s.lives = cur.lives;
      s.dead = cur.dead;
      s.thrust = cur.thrust && !cur.dead;
      s.shieldUntil = cur.shield ? this.tick + 1 : 0;
      if (cur.out && !s.out) { s.out = true; s.outTick = this.tick; }
    });

    const at = (o, ticks) => ({
      id: o.id, k: o.k,
      x: wrap(o.x + o.vx * ticks * STEP_S, this.w), y: wrap(o.y + o.vy * ticks * STEP_S, this.h),
    });
    const bodies = key => {
      const out = [];
      const ma = a[key];
      if (!b) {
        for (const o of ma.values()) out.push(at(o, rt - a.t));
        return out;
      }
      const mb = b[key];
      for (const o of mb.values()) {
        const born = o.born ?? (ma.has(o.id) ? -1 : a.t);
        if (born <= rt) out.push(at(o, rt - b.t)); // aus dem nächsten Stand zurückgerechnet
      }
      for (const o of ma.values()) {
        if (mb.has(o.id)) continue;
        const g = this.goneAt.get(o.id);
        if (g !== undefined && g > rt) out.push(at(o, rt - a.t));
      }
      return out;
    };
    this.rocks = bodies('rocks').map(o => ({ id: o.id, x: o.x, y: o.y, size: o.k, r: RULES.rockR[o.k] }));
    this.bullets = bodies('bullets').map(o => ({ id: o.id, x: o.x, y: o.y, c: o.k }));
  }

  finish(places) {
    this.status = 'over';
    this.places = {};
    const n = this.ships.length;
    this.ships.forEach((s, i) => { this.places[s.id] = Math.max(1, Math.min(n, parseInt(places[i], 10) || n)); });
    this.emit({ type: 'over' });
  }
}
