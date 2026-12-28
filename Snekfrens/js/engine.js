// Spiellogik ohne DOM. Läuft beim Solo-Spiel im Browser des Spielers und im Mehrspieler
// nur beim Gastgeber; die anderen bekommen den Stand per encode()/applyState(). Mitspieler rechnen ihre eigene
// Schlange von dort bis zur eigenen, vorauslaufenden Zeit weiter (predict.js).
const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const OPPOSITE = { U: 'D', D: 'U', L: 'R', R: 'L' };
const SNAKE_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
const MAX_SNAKES = 8;

// Feldgröße je Spielerzahl (Breite × Höhe). Etwa 330 Felder je Spieler bei zweien,
// gut 210 bei acht – mehr Gedränge mit mehr Spielern, aber genug Platz zum Ausweichen.
const FIELD_SIZES = [null, [20, 20], [30, 22], [34, 24], [38, 27], [42, 30], [44, 32], [46, 34], [48, 36]];
const fieldSize = n => FIELD_SIZES[Math.max(1, Math.min(MAX_SNAKES, n | 0))];

// Die Ränder sind offen: wer hinausfährt, kommt auf der anderen Seite wieder herein.
const wrap = (v, n) => ((v % n) + n) % n;
/** Kürzester Abstand auf dem „Donut“-Feld in einer Achse. */
const wrapDist = (a, b, n) => { const d = Math.abs(a - b); return Math.min(d, n - d); };
/** Schritt zwischen zwei benachbarten Zellen (-1, 0, 1), auch über den Rand hinweg. */
const wrapStep = (d, n) => (d > 1 ? d - n : d < -1 ? d + n : d);

const RULES = {
  solo: { startMs: 175, minMs: 70, msPerLevel: 7, grow: 1 },
  multi: { startMs: 150, minMs: 85, msPerStep: 4, speedEveryMs: 20000, grow: 2 },
  miceEveryMs: 15000,   // Mehrspieler: alle 15 s eine Maus mehr gleichzeitig (bis Spielerzahl)
  spawnDistance: 3,     // neue Maus mindestens so weit von jedem Kopf entfernt
  startLength: 3,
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

class Game {
  /**
   * @param {{players: {id: string, name?: string}[], seed: number, onEvent?: Function, me?: string}} opts
   * me: eigene ID beim Mitspieler; schaltet die Vorausberechnung der eigenen Schlange ein.
   */
  constructor({ players, seed = 1, onEvent = null, me = null }) {
    this.players = players.slice(0, MAX_SNAKES);
    this.solo = this.players.length === 1;
    [this.w, this.h] = fieldSize(this.players.length);
    this.rng = mulberry32(seed);
    this.onEvent = onEvent || (() => {});
    this.status = 'playing';   // playing | over
    this.tick = 0;
    this.acc = 0;
    this.time = 0;             // echte Spielzeit (ms)
    this.simTime = 0;          // Summe der Schrittdauern (ms)
    this.score = 0;            // nur Solo
    this.level = 1;            // nur Solo
    this.mice = [];            // [{ x, y, f: 'L'|'R' }]
    this.miceTarget = 1;
    this.places = null;        // { id: Platz } am Ende
    this.events = [];
    this.snakes = this.players.map((p, i) => this.spawnSnake(p, i));
    this.fillMice();
    this.events = [];
    // Mitspieler: eigene Schlange bis zum Schritt ptick vorausberechnet (this.me.view)
    this.me = (me && this.snake(me)) || null;
    this.predicting = !!this.me;
    this.ptick = 0;
    this.simAt = [0];          // Spielzeit (ms) am Ende jedes Schritts
    this.eatenAhead = 0;       // schon gemeldete, noch nicht bestätigte Mäuse
    if (this.predicting) {
      this.clock = new LeadClock();
      this.log = new InputLog();
      this.rebuild();
    }
  }

  spawnSnake(p, i) {
    const n = this.players.length;
    let x, y, dir;
    if (n === 1) {
      x = Math.floor(this.w / 2); y = Math.floor(this.h / 2); dir = 'R';
    } else {
      // Auf einer Ellipse verteilt, alle im Uhrzeigersinn unterwegs – niemand fährt frontal auf jemanden zu
      const a = -Math.PI / 2 + Math.PI / n + (i * 2 * Math.PI) / n;
      const cx = (this.w - 1) / 2, cy = (this.h - 1) / 2;
      x = Math.round(cx + cx * 0.6 * Math.cos(a));
      y = Math.round(cy + cy * 0.6 * Math.sin(a));
      const tx = -Math.sin(a), ty = Math.cos(a);
      dir = Math.abs(tx) >= Math.abs(ty) ? (tx > 0 ? 'R' : 'L') : (ty > 0 ? 'D' : 'U');
    }
    const [dx, dy] = DIRS[dir];
    const body = [];
    for (let k = 0; k < RULES.startLength; k++) body.push([x - dx * k, y - dy * k]);
    return {
      id: p.id, name: p.name || '', color: i, body, dir, queue: [], grow: 0,
      alive: true, eaten: 0, diedTick: null,
      slot: new InputSlot(), view: null,
    };
  }

  emit(e) { this.events.push(e); }
  flush() {
    const list = this.events;
    this.events = [];
    for (const e of list) this.onEvent(e);
  }

  /** Aktuelle Schrittdauer in ms. */
  get interval() { return this.intervalAt(this.simTime); }
  intervalAt(simTime) {
    if (this.solo) {
      const r = RULES.solo;
      return Math.max(r.minMs, r.startMs - (this.level - 1) * r.msPerLevel);
    }
    const r = RULES.multi;
    return Math.max(r.minMs, r.startMs - Math.floor(simTime / r.speedEveryMs) * r.msPerStep);
  }

  snake(id) { return this.snakes.find(s => s.id === id); }

  /** Richtungswunsch merken (höchstens 3 im Voraus). */
  turn(id, d) {
    const s = this.snake(id);
    if (!s || !s.alive || !DIRS[d] || s.queue.length >= 3) return false;
    const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
    if (d === last || d === OPPOSITE[last]) return false;
    s.queue.push(d);
    return true;
  }

  /** Gastgeber: Nachricht eines Mitspielers (Richtungen mit Schritt; ältere Fassungen schicken nur d). */
  receive(id, msg) {
    const s = this.snake(id);
    if (!s || this.predicting) return;
    if (Array.isArray(msg.i)) s.slot.receive(msg, this.tick, this.simTime + this.acc, d => typeof d === 'string' && /^[UDLR]$/.test(d));
    else if (typeof msg.d === 'string') this.turn(id, msg.d);
  }

  // ---------- Vorausberechnung (Mitspieler) ----------
  /** Mitspieler: selbst abbiegen – wirkt im nächsten eigenen Schritt und beim Gastgeber im selben. */
  turnMe(d) {
    if (!this.predicting || !this.me.alive || !DIRS[d]) return false;
    const open = this.log.pending.filter(e => e.t > this.ptick);
    const last = open.length ? open[open.length - 1].v : this.me.view.dir;
    if (open.length >= 3 || d === last || d === OPPOSITE[last]) return false;
    this.log.add(this.ptick + 1 + open.length, d);
    return true;
  }
  /** Mitspieler: fällige Nachricht an den Gastgeber oder null. */
  takeInput() {
    return this.predicting && this.me.alive && this.status === 'playing' ? this.log.take(this.clock) : null;
  }

  /** Spielzeit am Ende eines Schritts. */
  stepTime(tick) {
    const list = this.simAt;
    while (list.length <= tick) list.push(list[list.length - 1] + this.intervalAt(list[list.length - 1]));
    return list[tick];
  }

  /** Eigene Schlange vom bestätigten Stand bis ptick rechnen. */
  rebuild() {
    const s = this.me;
    this.ptick = Math.max(this.ptick, this.tick);
    s.view = null;
    if (!s.alive) return;
    s.view = { body: s.body.slice(), dir: s.dir, grow: s.grow, stuck: false, n: 0, eaten: new Set() };
    for (let k = this.tick + 1; k <= this.ptick; k++) this.predictStep(k);
    this.eatenAhead = Math.min(this.eatenAhead, s.view.eaten.size);
  }

  predictStep(tick) {
    const v = this.me.view, { w, h } = this;
    if (!v || v.stuck) return;
    // je Schritt gilt eine Richtung, genau wie beim Gastgeber
    for (const e of this.log.pending) {
      if (e.t > tick) break;
      if (e.n <= v.n) continue;
      v.n = e.n;
      if (e.v !== v.dir && e.v !== OPPOSITE[v.dir]) { v.dir = e.v; break; }
    }
    const [dx, dy] = DIRS[v.dir];
    const x = wrap(v.body[0][0] + dx, w), y = wrap(v.body[0][1] + dy, h);
    const body = v.grow > 0 ? v.body : v.body.slice(0, -1);
    const at = c => c[0] === x && c[1] === y;
    // Vor Hindernissen anhalten; ob man ausscheidet, entscheidet der Gastgeber. Die Schwanzenden der anderen
    // sind bis dahin weitergerückt.
    if (body.some(at) || this.snakes.some(s => s !== this.me && s.alive
      && s.body.slice(0, Math.max(1, s.body.length - (tick - this.tick))).some(at))) { v.stuck = true; return; }
    if (v.grow > 0) v.grow--;
    v.body = [[x, y], ...body];
    const key = x + ',' + y;
    if (!v.eaten.has(key) && this.mice.some(m => m.x === x && m.y === y)) {
      v.eaten.add(key);
      v.grow += RULES.multi.grow;
      if (v.eaten.size > this.eatenAhead) { this.eatenAhead++; this.emit({ type: 'eat', id: this.me.id }); }
    }
  }

  predict(dt) {
    const time = this.clock.advance(dt);
    while (this.stepTime(this.ptick + 1) <= time) {
      this.ptick++;
      this.predictStep(this.ptick);
    }
    this.flush();
  }

  /** Mäuse für die Anzeige: ohne die, die man selbst gerade gefressen hat. */
  get shownMice() {
    const v = this.me && this.me.view;
    return v && v.eaten.size ? this.mice.filter(m => !v.eaten.has(m.x + ',' + m.y)) : this.mice;
  }

  /** Spieler entfernen (z. B. Verbindung weg). */
  kill(id) {
    const s = this.snake(id);
    if (!s || !s.alive || this.status !== 'playing') return;
    this.die(s);
    this.checkEnd();
    if (this.status === 'over') { this.emit({ type: 'step' }); this.emit({ type: 'over' }); }
    this.flush();
  }

  die(s) {
    s.alive = false;
    s.diedTick = this.tick;
    s.queue = [];
    this.emit({ type: 'die', id: s.id, body: s.body.map(c => c.slice()), color: s.color });
  }

  update(dt) {
    if (this.status !== 'playing') return;
    if (this.predicting) { this.predict(dt); return; }
    this.time += dt;
    this.acc += dt;
    if (this.acc > this.interval * 3) this.acc = this.interval; // nach Hängern nicht nachholen
    while (this.status === 'playing' && this.acc >= this.interval) {
      this.acc -= this.interval;
      this.step();
    }
  }

  step() {
    const { w, h } = this;
    this.simTime += this.interval;
    this.tick++;
    const alive = this.snakes.filter(s => s.alive);

    // 1. Richtung übernehmen
    for (const s of alive) {
      for (let e; (e = s.slot.next(this.tick));) {
        if (e.v !== s.dir && e.v !== OPPOSITE[s.dir]) { s.dir = e.v; break; }
      }
      while (s.queue.length) {
        const d = s.queue.shift();
        if (d !== s.dir && d !== OPPOSITE[s.dir]) { s.dir = d; break; }
      }
    }

    // 2. Neue Köpfe; Schwänze rücken nach (außer beim Wachsen)
    const moves = alive.map(s => {
      const [dx, dy] = DIRS[s.dir];
      return { s, x: wrap(s.body[0][0] + dx, w), y: wrap(s.body[0][1] + dy, h) };
    });
    for (const m of moves) {
      if (m.s.grow > 0) m.s.grow--;
      else m.s.body.pop();
    }

    // 3. Zusammenstöße: Körper (eigener und fremder), Kopf an Kopf – Wände gibt es nicht
    const occ = new Uint8Array(w * h);
    for (const s of alive) for (const [x, y] of s.body) occ[y * w + x] = 1;
    const heads = new Map();
    for (const m of moves) {
      heads.set(m.y * w + m.x, (heads.get(m.y * w + m.x) || 0) + 1);
    }
    const dead = moves.filter(m => occ[m.y * w + m.x] || heads.get(m.y * w + m.x) > 1);
    for (const m of dead) this.die(m.s);
    for (const m of moves) if (m.s.alive) m.s.body.unshift([m.x, m.y]);

    // 4. Fressen
    for (const m of moves) {
      if (!m.s.alive) continue;
      const i = this.mice.findIndex(o => o.x === m.x && o.y === m.y);
      if (i < 0) continue;
      this.mice.splice(i, 1);
      const s = m.s;
      if (this.solo) {
        this.score += 10 * this.level;
        s.eaten++;
        this.level = 1 + Math.floor(s.eaten / 5);
      } else {
        s.eaten++;
      }
      s.grow += this.solo ? RULES.solo.grow : RULES.multi.grow;
      this.emit({ type: 'eat', id: s.id, x: m.x, y: m.y });
    }

    // 5. Neue Mäuse erscheinen (Mäuse bleiben an ihrem Platz)
    this.fillMice();

    this.checkEnd();
    this.emit({ type: 'step' });
    if (this.status === 'over') this.emit({ type: 'over' });
    this.flush();
  }

  blockedGrid() {
    const g = new Uint8Array(this.w * this.h);
    for (const s of this.snakes) if (s.alive) for (const [x, y] of s.body) g[y * this.w + x] = 1;
    for (const m of this.mice) g[m.y * this.w + m.x] = 1;
    return g;
  }

  fillMice() {
    const target = this.solo ? 1
      : Math.min(this.players.length, 1 + Math.floor(this.simTime / RULES.miceEveryMs));
    if (target > this.miceTarget) this.emit({ type: 'mice', count: target });
    this.miceTarget = target;
    if (this.mice.length >= target) return;
    const g = this.blockedGrid();
    const heads = this.snakes.filter(s => s.alive).map(s => s.body[0]);
    const farEnough = (x, y) => heads.every(([hx, hy]) =>
      wrapDist(hx, x, this.w) + wrapDist(hy, y, this.h) >= RULES.spawnDistance);
    while (this.mice.length < target) {
      let spot = null;
      for (let tries = 0; tries < 200 && !spot; tries++) {
        const x = Math.floor(this.rng() * this.w), y = Math.floor(this.rng() * this.h);
        if (!g[y * this.w + x] && farEnough(x, y)) spot = [x, y];
      }
      if (!spot) { // Feld sehr voll: erstes freies Feld nehmen
        const free = g.indexOf(0);
        if (free < 0) return;
        spot = [free % this.w, Math.floor(free / this.w)];
      }
      g[spot[1] * this.w + spot[0]] = 1;
      this.mice.push({ x: spot[0], y: spot[1], f: this.rng() < 0.5 ? 'L' : 'R' });
    }
  }

  checkEnd() {
    if (this.status !== 'playing') return;
    const alive = this.snakes.filter(s => s.alive).length;
    if (alive > (this.solo ? 0 : 1)) return;
    this.status = 'over';
    // Platz: Überlebende vorn, dann wer später ausschied, dann wer länger war
    const order = [...this.snakes].sort((a, b) =>
      (Number(b.alive) - Number(a.alive))
      || ((b.diedTick ?? Infinity) - (a.diedTick ?? Infinity))
      || (b.body.length - a.body.length)
      || (b.eaten - a.eaten));
    this.places = {};
    order.forEach((s, i) => { this.places[s.id] = i + 1; });
  }

  // ---------- Übertragung (Mehrspieler) ----------
  /**
   * Kompakter Stand: je Schlange "x,y,Kette,Mäuse,lebt,Richtung,Wachsen,angewendete Eingabe,Vorlauf";
   * Kette = Richtungen vom Kopf zum Schwanz. Die letzten drei braucht die Vorausberechnung.
   */
  encode() {
    const snakes = this.snakes.map(s => {
      let chain = '';
      for (let i = 1; i < s.body.length; i++) {
        const dx = wrapStep(s.body[i][0] - s.body[i - 1][0], this.w);
        const dy = wrapStep(s.body[i][1] - s.body[i - 1][1], this.h);
        chain += dx > 0 ? 'R' : dx < 0 ? 'L' : dy > 0 ? 'D' : 'U';
      }
      return `${s.body[0][0]},${s.body[0][1]},${chain},${s.eaten},${s.alive ? 1 : 0},${s.dir},${s.grow},${s.slot.ack},${s.slot.takeAhead()}`;
    });
    const state = {
      t: this.tick,
      s: snakes,
      k: this.mice.map(m => `${m.x},${m.y},${m.f}`).join(';'),
      c: this.miceTarget,
    };
    if (this.status === 'over') state.p = this.snakes.map(s => this.places[s.id]);
    return state;
  }

  /** Stand vom Gastgeber übernehmen; löst dieselben Ereignisse aus wie beim Rechnen. */
  applyState(st) {
    if (!st || !Array.isArray(st.s) || this.status !== 'playing') return;
    const { w, h } = this;
    const int = (v, lo, hi) => Math.max(lo, Math.min(hi, parseInt(v, 10) || 0));
    this.tick = int(st.t, 0, 1e9);
    let own = null;
    st.s.slice(0, this.snakes.length).forEach((str, i) => {
      const s = this.snakes[i];
      if (typeof str !== 'string') return;
      const [xs, ys, chain = '', eaten, alive, dir, grow, ack, ahead] = str.split(',');
      if (s === this.me) own = { ack, ahead };
      s.grow = int(grow, 0, 1000);
      const nowAlive = alive === '1';
      if (nowAlive) {
        const body = [[int(xs, 0, w - 1), int(ys, 0, h - 1)]];
        for (const c of chain.slice(0, w * h)) {
          const d = DIRS[c];
          if (!d) break;
          const [px, py] = body[body.length - 1];
          body.push([wrap(px + d[0], w), wrap(py + d[1], h)]);
        }
        s.body = body;
        if (DIRS[dir]) s.dir = dir;
      }
      const n = int(eaten, 0, 10000);
      if (n > s.eaten) {
        if (s === this.me && this.eatenAhead > 0) this.eatenAhead--; // schon bei der Vorhersage gemeldet
        else this.emit({ type: 'eat', id: s.id });
      }
      s.eaten = n;
      if (s.alive && !nowAlive) this.die(s);
    });
    this.mice = String(st.k || '').split(';').filter(Boolean).slice(0, 64).map(part => {
      const [x, y, f] = part.split(',');
      return { x: int(x, 0, w - 1), y: int(y, 0, h - 1), f: f === 'R' ? 'R' : 'L' };
    });
    const target = int(st.c, 1, MAX_SNAKES);
    if (target > this.miceTarget) this.emit({ type: 'mice', count: target });
    this.miceTarget = target;
    if (this.predicting && own) {
      if (own.ack === undefined) { // Gastgeber mit älterer Fassung: nur anzeigen
        this.predicting = false;
        this.me.view = null;
      } else {
        this.log.ack(int(own.ack, 0, 1e9));
        this.clock.packet(this.stepTime(this.tick), own.ahead ? int(own.ahead, -5000, 5000) : null);
        this.rebuild();
      }
    }
    if (Array.isArray(st.p)) {
      if (this.me) this.me.view = null;
      this.status = 'over';
      this.places = {};
      this.snakes.forEach((s, i) => { this.places[s.id] = int(st.p[i], 1, this.snakes.length); });
      this.emit({ type: 'over' });
    }
    this.flush();
  }
}
