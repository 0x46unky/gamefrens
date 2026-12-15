// Mehrspieler-Abgleich ohne DOM: wandelt Spielereignisse in Nachrichten und Nachrichten in Spielzustand.
// Jeder rechnet seinen eigenen Ball und sendet 12×/s seinen Stand ("ball"). Der Gastgeber rechnet zusätzlich die
// Computer-Bälle ("bots"), entscheidet über Treffer ("hit") und führt die Punkte. Schüsse ("shot") und Abstürze
// ("fall") meldet, wer den Ball rechnet. Fremde Bälle werden vorausberechnet und geglättet.
const Net = (() => {
  const SEND_HZ = 12;
  const SCORE_EVERY = 4;       // Punkte mit jedem 4. "bots"-Paket (3×/s)
  const R2 = v => Math.round(v * 100) / 100;
  const R1 = v => Math.round(v * 10) / 10;
  const num = v => (Number.isFinite(+v) ? +v : 0);
  const vec = a => (Array.isArray(a) && a.length === 3 ? a.map(num) : null);

  /**
   * g: Spiel (Engine.create mit authority = isHost), opts: { meId, hostId, isHost, send(event, payload) }
   */
  function create(g, { meId, hostId, isHost, send, later = (fn, ms) => setTimeout(fn, ms) }) {
    let acc = 0, packets = 0;
    const byId = id => g.balls.find(b => b.id === id);
    const bots = () => g.balls.filter(b => b.bot);
    const mine = b => b && b.ctrl !== 'remote';
    let final = false;

    /** Nach jedem Bild: Ereignisse der eigenen Bälle weitergeben. */
    function afterStep(events) {
      for (const e of events) {
        const b = e.id != null ? byId(e.id) : null;
        if (e.t === 'shot' && mine(b)) {
          send('shot', { k: e.key, o: e.id, p: e.p.map(R2), v: e.v.map(R2) });
        } else if (e.t === 'hit' && isHost && !e.net) {
          send('hit', { v: e.id, b: e.by, d: e.dir.map(R1), w: e.w, k: e.key, p: e.p.map(R2) });
        } else if (e.t === 'fall' && mine(b)) {
          send('fall', { v: e.id, b: e.by });
        } else if (e.t === 'finish' && mine(b)) {
          sendNow();                       // Zielzeit sofort an alle
        } else if (e.t === 'over' && !isHost) {
          sendNow();
        } else if (e.t === 'over' && isHost) {
          // Endstand dreimal (mit letztem Stand aller eigenen Bälle); späte Abstürze der Mitspieler zählen noch mit
          final = true;
          const res = () => send('bots', { ...ownStates(), s: scores(), fin: 1 });
          res();
          later(res, 500);
          later(res, 1500);
        }
      }
    }

    const scores = () => g.balls.map(b => [b.score, b.kos, b.falls]);
    const stateOf = b => [R2(b.p[0]), R2(b.p[1]), R2(b.p[2]), R1(b.v[0]), R1(b.v[1]), R1(b.v[2]),
      R2(b.face), b.out > 0 ? 1 : 0, b.prot > 0 ? 1 : 0, b.wumms, b.gate, b.finish != null ? Math.round(b.finish * 1000) : -1];

    function ownStates() {
      const me = byId(meId);
      const msg = { c: bots().map(stateOf) };
      if (me && !me.gone) msg.h = stateOf(me);
      return msg;
    }
    function sendNow() {
      const me = byId(meId);
      if (isHost) send('bots', ownStates());
      else if (me && !me.gone) send('ball', { s: stateOf(me) });
    }

    /** Regelmäßig senden (dt in Sekunden). */
    function update(dt) {
      if (final) return;
      acc += dt;
      if (acc < 1 / SEND_HZ) return;
      acc %= 1 / SEND_HZ;
      packets++;
      const me = byId(meId);
      if (isHost) {
        // Gastgeber: eigener Ball, Computer-Bälle und (3×/s) Punkte in einem Paket
        const msg = ownStates();
        if (packets % SCORE_EVERY === 0) msg.s = scores();
        send('bots', msg);
      } else if (me && !me.gone) {
        send('ball', { s: stateOf(me) });
      }
    }

    function setRemote(b, a, now) {
      if (!Array.isArray(a) || a.length < 10) return;
      const p = [num(a[0]), num(a[1]), num(a[2])], v = [num(a[3]), num(a[4]), num(a[5])];
      const wasOut = b.out > 0;
      b.out = a[7] ? 1 : 0;
      b.prot = a[8] ? 0.5 : 0;
      if (!isHost) b.wumms = num(a[9]);
      // Rennen: Tor und Zielzeit rechnet der Besitzer
      if (a.length >= 12) {
        b.gate = num(a[10]);
        const fin = num(a[11]);
        if (fin >= 0 && b.finish == null) {
          b.finish = fin / 1000;
          g.events.push({ t: 'finish', id: b.id, time: b.finish, net: true });
        }
        if (b.finish != null) b.prot = 1e9;
      }
      const first = !b.net;
      b.net = { p, v, f: num(a[6]), at: now };
      b.v = v.slice();
      if (first || wasOut || Math.hypot(p[0] - b.p[0], p[1] - b.p[1], p[2] - b.p[2]) > 4) { b.p = p.slice(); b.face = b.net.f; }
    }

    /** Nachricht empfangen; now in Millisekunden (performance.now). */
    function receive(event, d, now) {
      if (!d) return;
      const from = d.id;
      if (event === 'ball') {
        const b = byId(from);
        if (b && b.ctrl === 'remote') setRemote(b, d.s, now);
      } else if (event === 'bots') {
        if (from !== hostId || isHost) return;
        if (Array.isArray(d.c)) bots().forEach((b, i) => setRemote(b, d.c[i], now));
        const hb = byId(hostId);
        if (d.h && hb && hb.ctrl === 'remote') setRemote(hb, d.h, now);
        if (Array.isArray(d.s)) {
          d.s.forEach((s, i) => {
            const b = g.balls[i];
            if (b && Array.isArray(s)) { b.score = num(s[0]); b.kos = num(s[1]); b.falls = num(s[2]); }
          });
        }
        if (d.fin) final = true;
        return d.fin ? 'final' : null;
      } else if (event === 'shot') {
        const o = byId(d.o);
        // nur Schüsse von Bällen, die der Absender rechnet
        if (!o || o.ctrl !== 'remote' || (o.bot ? from !== hostId : from !== d.o)) return;
        const p = vec(d.p), v = vec(d.v);
        if (p && v && typeof d.k === 'string') Engine.addShot(g, { key: d.k, owner: d.o, p, v, age: 0.06 });
      } else if (event === 'hit') {
        if (from !== hostId || isHost) return;
        const dir = vec(d.d);
        if (!dir) return;
        Engine.applyHit(g, { victim: d.v, by: d.b, dir, w: num(d.w), key: d.k, p: vec(d.p) });
      } else if (event === 'fall') {
        const b = byId(d.v);
        if (!b || b.ctrl !== 'remote' || (b.bot ? from !== hostId : from !== d.v)) return;
        if (isHost) Engine.scoreFall(g, d.v, d.b || null);
        g.events.push({ t: 'fall', id: d.v, by: d.b || null, p: b.p.slice(), net: true });
      }
      return null;
    }

    /** Fremde Bälle jedes Bild: Stand vorausrechnen und weich nachziehen. */
    function smooth(dt, now) {
      const k = 1 - Math.exp(-14 * dt);
      for (const b of g.balls) {
        if (b.ctrl !== 'remote' || !b.net || b.gone) continue;
        const age = Math.min(0.25, Math.max(0, (now - b.net.at) / 1000));
        const tp = [b.net.p[0] + b.net.v[0] * age, b.net.p[1] + b.net.v[1] * age - 0.5 * Engine.RULES.gravity * age * age * (b.net.v[1] !== 0 ? 1 : 0), b.net.p[2] + b.net.v[2] * age];
        // nicht unter den Boden vorausrechnen
        const gr = Engine.groundAt(g.map, tp[0], tp[1] + 1, tp[2], 1.6);
        if (gr && tp[1] < gr.y + Engine.RULES.radius) tp[1] = gr.y + Engine.RULES.radius;
        for (let i = 0; i < 3; i++) b.p[i] += (tp[i] - b.p[i]) * k;
        let df = (b.net.f - b.face) % (Math.PI * 2);
        if (df > Math.PI) df -= Math.PI * 2;
        if (df < -Math.PI) df += Math.PI * 2;
        b.face += df * k;
      }
    }

    /** Mitspieler hat den Raum verlassen: Ball verschwindet. */
    function gone(id) {
      const b = byId(id);
      if (b) { b.gone = true; b.out = 1e9; b.ctrl = 'remote'; }
    }

    return { afterStep, update, receive, smooth, gone, get final() { return final; } };
  }

  return { create, SEND_HZ };
})();

if (typeof module !== 'undefined') module.exports = Net;
