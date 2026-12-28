// Spiellogik ohne DOM. Läuft solo im Browser des Spielers und im Mehrspieler nur beim Gastgeber.
// Die anderen bekommen die neuen Punkte paketweise (takeOutbox → applyState). Mitspieler rechnen alle Linien von
// dort bis zur eigenen, vorauslaufenden Zeit weiter (predict.js); Zuschauer spielen die Pakete gleichmäßig ab.
const CURVE_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];
const MAX_PLAYERS = 8;
const STEP_MS = 20;        // ein Rechenschritt (50 je Sekunde)
const BATCH_STEPS = 5;     // so viele Schritte gehen in einem Paket an die Mitspieler (10 Pakete/s)

// Feldgröße (Einheiten) je Spielerzahl. Linienbreite 4, Wenderadius 20.
const FIELD_SIZES = [null, [400, 400], [480, 360], [540, 400], [600, 440], [640, 480], [680, 500], [720, 530], [760, 560]];
const fieldSize = n => FIELD_SIZES[Math.max(1, Math.min(MAX_PLAYERS, n | 0))];

const RULES = {
  speed: 56,               // Einheiten je Sekunde
  turn: 2.8,               // Bogenmaß je Sekunde → Wenderadius speed / turn = 20
  line: 4,                 // Linienbreite
  gapEvery: [1.6, 3.4],    // Sekunden zwischen zwei Lücken (zufällig)
  gapLength: 18,           // Länge einer Lücke in Einheiten
  speedUp: 0.05,           // +5 % Tempo …
  speedEveryMs: { solo: 15000, multi: 20000 }, // … in diesem Abstand
  maxSpeed: 1.6,           // höchstens 160 %
  margin: 0.15,            // Startpunkte nicht näher als 15 % am Rand
  minStartDist: 70,        // Abstand der Startpunkte untereinander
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
const isSteer = v => v === -1 || v === 0 || v === 1;

class Game {
  /**
   * @param {{players: {id: string, name?: string}[], seed: number, onEvent?: Function, remote?: boolean, me?: string}} opts
   * remote: Mitspieler/Zuschauer – rechnet nicht selbst, sondern bekommt die Pakete des Gastgebers.
   * me: eigene ID beim Mitspieler; schaltet die Vorausberechnung ein (ohne: Zuschauer).
   */
  constructor({ players, seed = 1, onEvent = null, remote = false, me = null }) {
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
    // Gastgeber: Schritte, die noch an die Mitspieler gehen
    this.outbox = [];
    this.seq = 0;
    // Mitspieler: empfangene, noch nicht abgespielte Schritte
    this.queue = [];
    this.lastSeq = 0;
    this.buffering = true;
    this.pendingPlaces = null;

    this.snakes = [];
    this.players.forEach((p, i) => this.snakes.push(this.spawn(p, i)));
    // Mitspieler: vorausberechnete Linien (s.pred) bis zum Schritt ptick
    this.me = remote ? this.snake(me) || null : null;
    this.predicting = !!this.me;
    this.ptick = 0;
    if (this.predicting) {
      this.clock = new LeadClock();
      this.log = new InputLog();
      this.rebuild();
    }
    if (!remote || this.predicting) {
      // Belegung des Feldes je Einheit: Schritt, in dem sie gemalt wurde, und von wem
      this.stamp = new Int32Array(this.w * this.h);
      this.owner = new Uint8Array(this.w * this.h);
    }
  }

  spawn(p, i) {
    const { w, h } = this;
    const m = RULES.margin;
    let x = w / 2, y = h / 2;
    for (let tries = 0; tries < 60; tries++) {
      x = w * (m + this.rng() * (1 - 2 * m));
      y = h * (m + this.rng() * (1 - 2 * m));
      if (this.snakes.every(o => Math.hypot(o.x - x, o.y - y) >= RULES.minStartDist)) break;
    }
    // grob Richtung Mitte (±60°), damit niemand direkt in die Wand startet
    const a = Math.atan2(h / 2 - y, w / 2 - x) + (this.rng() - 0.5) * (Math.PI * 2 / 3);
    return {
      id: p.id, name: p.name || '', color: i,
      x, y, a, steer: 0, alive: true, diedTick: null, dist: 0,
      gap: 0, nextGap: this.gapDelay(),
      px: [x], py: [y], pg: [1],   // Spur: Punkte und ob die Strecke zum Punkt eine Lücke ist
      slot: new InputSlot(), pred: null,
    };
  }

  gapDelay() {
    const [a, b] = RULES.gapEvery;
    return Math.round((a + this.rng() * (b - a)) * 1000 / STEP_MS);
  }

  emit(e) { this.events.push(e); }
  flush() {
    const list = this.events;
    this.events = [];
    for (const e of list) this.onEvent(e);
  }

  /** Gespielte Zeit in ms. */
  get time() { return this.tick * STEP_MS; }
  /** Zeit für die Anzeige (beim Mitspieler die vorausberechnete). */
  get shownTime() { return (this.predicting ? Math.max(this.tick, this.ptick) : this.tick) * STEP_MS; }

  /** Tempo-Faktor (1 … maxSpeed), steigt mit der Zeit. */
  get speedFactor() { return this.factorAt(this.tick); }
  factorAt(tick) {
    const every = this.solo ? RULES.speedEveryMs.solo : RULES.speedEveryMs.multi;
    return Math.min(RULES.maxSpeed, 1 + RULES.speedUp * Math.floor(tick * STEP_MS / every));
  }

  snake(id) { return this.snakes.find(s => s.id === id); }

  /** Lenken: -1 links, 0 geradeaus, 1 rechts (gilt, bis sich etwas ändert). */
  setSteer(id, v) {
    const s = this.snake(id);
    if (s) s.steer = v < 0 ? -1 : v > 0 ? 1 : 0;
  }

  /** Gastgeber: Nachricht eines Mitspielers (Eingaben mit Schritt; ältere Fassungen schicken nur v). */
  receive(id, msg) {
    const s = this.snake(id);
    if (!s || this.remote) return;
    if (Array.isArray(msg.i)) s.slot.receive(msg, this.tick, this.time + this.acc, isSteer);
    else if (isSteer(msg.v)) this.setSteer(id, msg.v);
  }

  /** Mitspieler: selbst lenken – wirkt sofort in der Vorhersage und beim Gastgeber im selben Schritt. */
  steerMe(v) {
    if (this.predicting && this.me.alive) this.log.add(this.ptick + 1, v);
  }
  /** Mitspieler: fällige Nachricht an den Gastgeber oder null. */
  takeInput() {
    return this.predicting && this.me.alive && this.status === 'playing' ? this.log.take(this.clock) : null;
  }

  /** Spieler entfernen (z. B. Verbindung weg). Nur Gastgeber. */
  kill(id) {
    const s = this.snake(id);
    if (!s || !s.alive || this.status !== 'playing' || this.remote) return;
    const rec = this.snakes.map(o => (o === s ? `${q10(s.x)}:${q10(s.y)}:gd` : ''));
    s.px.push(s.x); s.py.push(s.y); s.pg.push(1);
    this.die(s);
    this.outbox.push(rec.join(','));
    this.checkEnd();
    this.emit({ type: 'step' });
    if (this.status === 'over') this.emit({ type: 'over' });
    this.flush();
  }

  die(s) {
    s.alive = false;
    s.steer = 0;
    s.diedTick = this.tick;
    this.emit({ type: 'die', id: s.id });
  }

  update(dt) {
    if (this.status !== 'playing') return;
    if (this.predicting) { this.predict(dt); return; }
    if (this.remote) { this.playback(dt); return; }
    this.acc += dt;
    if (this.acc > STEP_MS * 15) this.acc = STEP_MS; // nach Hängern nicht alles nachholen
    while (this.status === 'playing' && this.acc >= STEP_MS) {
      this.acc -= STEP_MS;
      this.step();
    }
  }

  advanceTick() {
    const before = this.speedFactor;
    this.tick++;
    const after = this.speedFactor;
    if (after > before) this.emit({ type: 'speed', factor: after });
  }

  /** Weg je Schritt. */
  stepLength(tick) { return RULES.speed * this.factorAt(tick) * STEP_MS / 1000; }

  /** Eine Linie einen Schritt bewegen, Lücken weiterzählen (Gastgeber und Vorhersage). */
  move(s, tick, gapDelay) {
    const d = this.stepLength(tick);
    s.a += s.steer * RULES.turn * this.factorAt(tick) * STEP_MS / 1000;
    s.x += Math.cos(s.a) * d;
    s.y += Math.sin(s.a) * d;
    if (s.gap > 0) s.gap--;
    else if (--s.nextGap <= 0) {
      s.gap = Math.ceil(RULES.gapLength / d);
      s.nextGap = gapDelay();
    }
  }

  step() {
    this.advanceTick();
    const d = this.stepLength(this.tick);
    const r = RULES.line / 2;
    const alive = this.snakes.filter(s => s.alive);

    // 1. Fällige Eingaben der Mitspieler, dann bewegen
    for (const s of alive) {
      for (let e; (e = s.slot.next(this.tick));) s.steer = e.v;
      this.move(s, this.tick, () => this.gapDelay());
      s.dist += d;
    }

    // 2. Zusammenstöße gegen alles, was bis zum letzten Schritt gemalt wurde.
    const dead = new Set(alive.filter(s => this.hits(s, r, this.tick)));

    // 3. Spuren eintragen und für die Mitspieler festhalten
    const rec = this.snakes.map(() => '');
    for (const s of alive) {
      const gap = s.gap > 0;
      if (!gap && !dead.has(s)) this.paint(s, r);
      s.px.push(s.x); s.py.push(s.y); s.pg.push(gap ? 1 : 0);
      const flags = (gap ? 'g' : '') + (dead.has(s) ? 'd' : '');
      rec[s.color] = `${q10(s.x)}:${q10(s.y)}` + (flags ? ':' + flags : '');
    }
    for (const s of dead) this.die(s);
    this.outbox.push(rec.join(','));

    this.checkEnd();
    this.emit({ type: 'step' });
    if (this.status === 'over') this.emit({ type: 'over' });
    this.flush();
  }

  /**
   * Stößt der Kopf an (Wand oder Spur)? Geprüft werden drei Punkte am vorderen Kopfrand.
   * Die eigene Spur der letzten Schritte zählt nicht (darauf sitzt der Kopf gerade).
   */
  hits(s, r, tick) {
    const ignore = Math.ceil((RULES.line * 2.5) / this.stepLength(tick)) + 1;
    for (const da of [0, -0.7, 0.7]) {
      const x = s.x + Math.cos(s.a + da) * r;
      const y = s.y + Math.sin(s.a + da) * r;
      if (x < 0 || y < 0 || x >= this.w || y >= this.h) return true;
      const k = (y | 0) * this.w + (x | 0);
      const st = this.stamp[k];
      if (!st) continue;
      if (this.owner[k] === s.color && st > tick - ignore) continue;
      return true;
    }
    return false;
  }

  /** Kreis um den Kopf in die Belegung eintragen. */
  paint(s, r) {
    const { w, h } = this;
    const x0 = Math.max(0, Math.floor(s.x - r)), x1 = Math.min(w - 1, Math.floor(s.x + r));
    const y0 = Math.max(0, Math.floor(s.y - r)), y1 = Math.min(h - 1, Math.floor(s.y + r));
    const rr = r * r;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - s.x, dy = y + 0.5 - s.y;
        if (dx * dx + dy * dy > rr) continue;
        const k = y * w + x;
        this.stamp[k] = this.tick;
        this.owner[k] = s.color;
      }
    }
  }

  checkEnd() {
    if (this.status !== 'playing') return;
    const alive = this.snakes.filter(s => s.alive).length;
    if (alive > (this.solo ? 0 : 1)) return;
    this.status = 'over';
    // Platz: Überlebende vorn, dann wer später ausschied, dann wer weiter gefahren ist
    const order = [...this.snakes].sort((a, b) =>
      (Number(b.alive) - Number(a.alive))
      || ((b.diedTick ?? Infinity) - (a.diedTick ?? Infinity))
      || (b.dist - a.dist));
    this.places = {};
    order.forEach((s, i) => { this.places[s.id] = i + 1; });
  }

  // ---------- Übertragung (Mehrspieler) ----------
  /**
   * Gastgeber: alle seit dem letzten Paket gerechneten Schritte.
   * s = Schritte durch ";" getrennt, darin je Spieler "x:y[:Flags]" (Zehntel-Einheiten), leer = nichts.
   * Flags: g = Lücke, d = ausgeschieden.
   * h = je Spieler "Winkel:Lücke:nächste Lücke:Lenkwert:angewendete Eingabe:Vorlauf" für die Vorausberechnung.
   */
  takeOutbox() {
    const msg = {
      q: ++this.seq, t: this.tick, s: this.outbox.join(';'),
      h: this.snakes.map(s => (s.alive
        ? `${Math.round(s.a * 1e4)}:${s.gap}:${s.nextGap}:${s.steer}:${s.slot.ack}:${s.slot.takeAhead()}` : '')).join(','),
    };
    this.outbox = [];
    if (this.status === 'over') msg.p = this.snakes.map(s => this.places[s.id]);
    return msg;
  }

  /** Mitspieler: Paket vom Gastgeber übernehmen (wird in playback() abgespielt). */
  applyState(st) {
    if (!st || typeof st.s !== 'string' || this.status !== 'playing') return;
    const q = Number(st.q) || 0;
    if (q <= this.lastSeq) return; // doppelt oder veraltet
    this.lastSeq = q;
    if (st.s) this.queue.push(...st.s.split(';').slice(0, 500));
    if (Array.isArray(st.p)) this.pendingPlaces = st.p;
    if (!this.predicting) return;
    if (typeof st.h === 'string') this.confirm(st);
    else { // Gastgeber mit älterer Fassung: nur abspielen
      this.predicting = false;
      for (const s of this.snakes) s.pred = null;
    }
  }

  // ---------- Vorausberechnung (Mitspieler) ----------
  /** Neuer Stand: bestätigte Punkte übernehmen und von dort neu bis ptick rechnen. */
  confirm(st) {
    while (this.queue.length) this.consume(this.queue.shift());
    this.tick = Math.max(0, parseInt(st.t, 10) || 0);
    const parts = st.h.split(',');
    let ahead = null;
    this.snakes.forEach((s, i) => {
      if (!parts[i] || !s.alive) return;
      const [a, gap, nextGap, steer, ack, ah] = parts[i].split(':');
      s.a = (parseInt(a, 10) || 0) / 1e4;
      s.gap = parseInt(gap, 10) || 0;
      s.nextGap = parseInt(nextGap, 10) || 1;
      s.steer = Math.sign(parseInt(steer, 10) || 0);
      if (s !== this.me) return;
      this.log.ack(parseInt(ack, 10) || 0);
      if (ah) ahead = parseInt(ah, 10) || 0;
    });
    this.clock.packet(this.time, ahead);
    this.clock.spectate = !this.me.alive;
    this.rebuild();
    if (this.pendingPlaces) this.finish(this.pendingPlaces);
    this.flush();
  }

  /** Alle Linien ab dem bestätigten Stand bis ptick rechnen; der Unterschied zur bisherigen Anzeige klingt ab. */
  rebuild() {
    this.ptick = Math.max(this.ptick, this.tick);
    for (const s of this.snakes) {
      const old = s.pred;
      s.pred = null;
      if (!s.alive) continue;
      const p = {
        color: s.color, x: s.x, y: s.y, a: s.a, gap: s.gap, nextGap: s.nextGap, steer: s.steer,
        stuck: false, px: [], py: [], pg: [], ox: 0, oy: 0,
      };
      for (let k = this.tick + 1; k <= this.ptick; k++) this.predictStep(s, p, k);
      if (old) {
        const ox = old.x + old.ox - p.x, oy = old.y + old.oy - p.y;
        if (Math.hypot(ox, oy) < 60) { p.ox = ox; p.oy = oy; }
      }
      s.pred = p;
    }
  }

  predictStep(s, p, tick) {
    if (s === this.me) for (const e of this.log.pending) if (e.t <= tick) p.steer = e.v;
    if (p.stuck) return;
    const { x, y } = p;
    this.move(p, tick, () => Infinity);
    // Vor Wänden und bekannten Spuren anhalten; ob die Linie ausscheidet, entscheidet der Gastgeber
    if (this.stamp && this.hits(p, RULES.line / 2, tick)) { p.stuck = true; p.x = x; p.y = y; return; }
    p.px.push(p.x); p.py.push(p.y); p.pg.push(p.gap > 0 ? 1 : 0);
  }

  predict(dt) {
    const target = Math.floor(this.clock.advance(dt) / STEP_MS);
    while (this.ptick < target) {
      this.ptick++;
      for (const s of this.snakes) if (s.pred) this.predictStep(s, s.pred, this.ptick);
    }
    const keep = Math.exp(-dt / 80);
    for (const s of this.snakes) if (s.pred) { s.pred.ox *= keep; s.pred.oy *= keep; }
  }

  playback(dt) {
    if (this.buffering) {
      // erst etwas sammeln, damit das Abspielen trotz schwankender Laufzeit gleichmäßig bleibt
      if (this.queue.length < BATCH_STEPS && !this.pendingPlaces) return;
      this.buffering = false;
    }
    this.acc += dt;
    let n = Math.floor(this.acc / STEP_MS);
    this.acc -= n * STEP_MS;
    if (this.queue.length - n > BATCH_STEPS * 3) n = this.queue.length - BATCH_STEPS; // aufholen
    while (n-- > 0 && this.queue.length) this.consume(this.queue.shift());
    if (!this.queue.length) {
      this.acc = Math.min(this.acc, STEP_MS);
      if (this.pendingPlaces) this.finish(this.pendingPlaces);
    }
    this.flush();
  }

  consume(rec) {
    this.advanceTick();
    const parts = rec.split(',');
    const maxX = this.w * 10, maxY = this.h * 10;
    const int = (v, hi) => Math.max(0, Math.min(hi, parseInt(v, 10) || 0));
    this.snakes.forEach((s, i) => {
      const str = parts[i];
      if (!str || !s.alive) return;
      const [xs, ys, fl = ''] = str.split(':');
      const x = int(xs, maxX) / 10, y = int(ys, maxY) / 10;
      if (x !== s.x || y !== s.y) s.a = Math.atan2(y - s.y, x - s.x);
      s.dist += Math.hypot(x - s.x, y - s.y);
      s.x = x; s.y = y;
      s.px.push(x); s.py.push(y); s.pg.push(fl.includes('g') ? 1 : 0);
      if (this.stamp && !fl) this.paint(s, RULES.line / 2);
      if (fl.includes('d')) this.die(s);
    });
  }

  finish(places) {
    this.status = 'over';
    for (const s of this.snakes) s.pred = null;
    this.places = {};
    const n = this.snakes.length;
    this.snakes.forEach((s, i) => { this.places[s.id] = Math.max(1, Math.min(n, parseInt(places[i], 10) || n)); });
    this.emit({ type: 'over' });
  }
}
