// Vorausberechnung beim Mitspieler (gleiche Datei in Curvefrens, Snekfrens und Spacefrens).
// Der Mitspieler läuft dem Gastgeber um die Laufzeit voraus und schickt jede Eingabe mit dem Schritt, ab dem sie
// gilt. Der Gastgeber wendet sie genau in diesem Schritt an – so stimmt die eigene Vorhersage mit ihm überein.
// Kommt eine Eingabe zu spät, gilt sie ab dem nächsten Schritt, und der Mitspieler läuft künftig weiter voraus.

/** Uhr des Mitspielers in Spielzeit (ms): geschätzte Gastgeber-Zeit + Vorlauf, ohne Sprünge nachgeführt. */
class LeadClock {
  constructor(lead = LeadClock.START_LEAD) {
    this.now = 0;          // eigene Uhr seit Rundenbeginn
    this.time = 0;         // vorauslaufende Spielzeit
    this.lead = lead;
    this.est = null;       // Gastgeber-Zeit minus eigene Uhr (aus den Paketen, die am schnellsten ankamen)
    this.last = 0;         // Spielzeit des neuesten Pakets
    this.spectate = false; // ausgeschieden: kein Vorlauf mehr nötig
  }

  /** Paket vom Gastgeber: seine Spielzeit und wie weit unsere letzte Eingabe ihm voraus war (null = unbekannt). */
  packet(hostMs, ahead = null) {
    this.last = Math.max(this.last, hostMs);
    const d = hostMs - this.now;
    this.est = this.est === null ? d : this.est + (d - this.est) * (d > this.est ? 0.5 : 0.1);
    if (ahead === null) return;
    const miss = LeadClock.MARGIN - ahead;
    this.lead += miss * (ahead < 15 ? 1 : 0.15);
    this.lead = Math.max(0, Math.min(LeadClock.MAX_LEAD, this.lead));
  }

  advance(dt) {
    this.now += dt;
    let rate = 1;
    if (this.est !== null) {
      const diff = this.now + this.est + (this.spectate ? 0 : this.lead) - (this.time + dt);
      if (diff > 400) this.time += diff;
      else rate += Math.max(diff < -400 ? -0.8 : -0.15, Math.min(0.15, diff / 300));
    }
    // ohne neue Pakete nicht beliebig weit vorauslaufen
    this.time = Math.max(this.last, Math.min(this.last + LeadClock.MAX_AHEAD, this.time + dt * rate));
    return this.time;
  }
}
LeadClock.START_LEAD = 150;  // Vorlauf, bis der Gastgeber die erste Rückmeldung gibt
LeadClock.MARGIN = 50;       // so viel früher als nötig sollen Eingaben ankommen
LeadClock.MAX_LEAD = 700;
LeadClock.MAX_AHEAD = 1000;

/** Eigene Eingaben, die der Gastgeber noch nicht angewendet hat. Jede Nachricht enthält alle offenen. */
class InputLog {
  constructor() {
    this.n = 0;
    this.pending = [];     // { n, t: Schritt, v: Wert }
    this.dirty = false;
    this.sentAt = 0;
    this.measured = false;
  }
  add(t, v) {
    this.pending.push({ n: ++this.n, t, v });
    this.dirty = true;
  }
  ack(n) { this.pending = this.pending.filter(o => o.n > n); }

  /** Nachricht an den Gastgeber, wenn etwas zu senden ist: neu, unbestätigt oder zum Messen des Vorlaufs. */
  take(clock) {
    const since = clock.now - this.sentAt;
    const measure = clock.now > 100 && !this.measured;
    if (!this.dirty && !measure && !(this.pending.length && since > 500) && since < 5000) return null;
    if (clock.now > 0) this.measured = true;
    this.dirty = false;
    this.sentAt = clock.now;
    const msg = { i: this.pending.slice(-12).map(o => [o.n, o.t, o.v]) };
    if (clock.now > 0) msg.c = Math.round(clock.time);
    return msg;
  }
}

/** Gastgeber: Eingaben eines Mitspielers, nach Schritt vorgemerkt. */
class InputSlot {
  constructor() {
    this.n = 0;            // höchste empfangene Nummer
    this.ack = 0;          // höchste angewendete Nummer
    this.q = [];
    this.ahead = null;     // Vorlauf der letzten Nachricht (ms), geht mit dem nächsten Paket zurück
  }
  receive(msg, tick, hostMs, valid) {
    for (const e of msg.i.slice(0, 12)) {
      if (!Array.isArray(e)) continue;
      const [n, t, v] = e;
      if (!Number.isInteger(n) || !Number.isInteger(t) || n <= this.n || !valid(v) || this.q.length >= 40) continue;
      this.n = n;
      this.q.push({ n, t: Math.max(tick + 1, Math.min(tick + 50, t)), v });
    }
    if (tick > 0 && Number.isFinite(msg.c)) this.ahead = Math.max(-2000, Math.min(2000, Math.round(msg.c - hostMs)));
  }
  /** Nächste Eingabe, die in diesem Schritt fällig ist, sonst null. */
  next(tick) {
    if (!this.q.length || this.q[0].t > tick) return null;
    const e = this.q.shift();
    this.ack = e.n;
    return e;
  }
  takeAhead() {
    const a = this.ahead;
    this.ahead = null;
    return a === null ? '' : a;
  }
}
