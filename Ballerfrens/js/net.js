// Mehrspieler-Abgleich ohne DOM: wandelt Spielereignisse in Nachrichten und Nachrichten in Spielzustand.
// Jeder rechnet seinen eigenen Ball und sendet 12×/s seinen Stand ("ball"). Der Gastgeber rechnet zusätzlich die
// Computer-Bälle ("bots"), entscheidet über Treffer ("hit") und führt die Punkte. Schüsse ("shot") und Abstürze
// ("fall") meldet, wer den Ball rechnet. Fremde Bälle werden vorausberechnet und geglättet.
// Vorausberechnung: Jeder Stand enthält die Joystick-Richtung und den Schwung. Der Empfänger rechnet damit den
// Ball mit derselben Physik weiter (Engine.simBall), und zwar so weit, wie die Nachricht unterwegs war. Die
// Laufzeit ergibt sich aus Zeitstempeln: Jedes Paket trägt die Sendezeit ("t") und gibt die zuletzt empfangenen
// Zeitstempel der anderen mit Haltedauer zurück ("e") – so kennt jeder die Hin-und-zurück-Zeit, ohne zusätzliche
// Nachrichten. Sprünge zwischen Vorhersage und neuem Stand werden als Versatz weich abgebaut (kein Nachlauf).
// Bewegliche Plattformen: Der Gastgeber schickt seine Plattform-Uhr mit ("k"); die Mitspieler rechnen die Laufzeit
// dazu und lassen ihre Uhr etwas schneller oder langsamer laufen, bis sie übereinstimmt.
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
  const MAX_LEAD = 0.4;         // weiter als 0,4 s wird nicht vorausgerechnet
  const OFF_DECAY = 10;        // Versatz zwischen Anzeige und Vorhersage baut sich mit 10/s ab

  function create(g, { meId, hostId, isHost, send, later = (fn, ms) => setTimeout(fn, ms), clock = () => performance.now() }) {
    let acc = 0, packets = 0;
    // je Absender: zuletzt empfangener Zeitstempel (für das Echo) und geschätzte Laufzeit
    const peers = {};
    const peer = id => peers[id] || (peers[id] = { ts: null, at: 0, minD: null, rtt: null });
    const byId = id => g.balls.find(b => b.id === id);
    const bots = () => g.balls.filter(b => b.bot);
    const mine = b => b && b.ctrl !== 'remote';
    let final = false;
    let hostOff = null;          // Plattform-Uhr des Gastgebers minus eigene Uhrzeit (s)
    let localAt = null;          // eigene Uhrzeit (ms) zum Stand von plat()
    const plat = () => g.clock + (g.acc || 0);
    /** Eigene Plattform-Uhr zu einem Zeitpunkt (ms). */
    const platAt = t => plat() + (localAt != null ? (t - localAt) / 1000 : 0);

    /** Mitspieler: Plattform-Uhr an den Gastgeber angleichen (vor jedem Bild; dt = Dauer des Bildes). */
    function syncClock(dt, now) {
      if (hostOff == null || isHost) return;
      const diff = now / 1000 + hostOff - (plat() + dt);
      if (Math.abs(diff) > 3) { Engine.setClock(g, Math.max(0, g.clock + diff)); g.clockRate = 0; return; }
      // im Spiel kaum merklich, im Countdown und bei großem Rückstand zügig
      const max = g.phase === 'count' ? 0.5 : Math.min(0.5, 0.08 + Math.max(0, Math.abs(diff) - 0.08) * 1.5);
      g.clockRate = Math.max(-max, Math.min(max, diff * 3));
    }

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
          const res = () => send('bots', stamp({ ...ownStates(), s: scores(), fin: 1 }));
          res();
          later(res, 500);
          later(res, 1500);
        }
      }
    }

    const scores = () => g.balls.map(b => [b.score, b.kos, b.falls]);
    const stateOf = b => [R2(b.p[0]), R2(b.p[1]), R2(b.p[2]), R2(b.v[0]), R2(b.v[1]), R2(b.v[2]),
      R2(b.face), b.out > 0 ? 1 : 0, b.prot > 0 ? 1 : 0, b.wumms, b.gate, b.finish != null ? Math.round(b.finish * 1000) : -1,
      R2(b.inp ? b.inp[0] : 0), R2(b.inp ? b.inp[1] : 0), R2(b.charge || 0)];

    /** Zeitstempel und Echo an ein Paket hängen. */
    function stamp(msg) {
      const now = clock();
      msg.t = Math.round(now);
      if (isHost) msg.k = Math.round(plat() * 1000);
      const e = {};
      let any = false;
      for (const id in peers) {
        const pr = peers[id];
        if (pr.ts != null && now - pr.at < 2000) { e[id] = [pr.ts, Math.round(now - pr.at)]; any = true; }
      }
      if (any) msg.e = e;
      return msg;
    }
    /** Zeitstempel eines empfangenen Pakets auswerten; liefert die Sendezeit in eigener Uhrzeit (oder null). */
    function heard(from, d, now) {
      if (!Number.isFinite(d.t)) return null;
      const pr = peer(from);
      pr.ts = d.t; pr.at = now;
      // Echo unseres Zeitstempels: Hin-und-zurück-Zeit (kleinste gesehene, langsam nachgeführt)
      const echo = d.e && d.e[meId];
      if (Array.isArray(echo)) {
        const rtt = now - num(echo[0]) - num(echo[1]);
        if (rtt >= 0 && rtt < 3000) pr.rtt = pr.rtt == null || rtt < pr.rtt ? rtt : pr.rtt + (rtt - pr.rtt) * 0.02;
      }
      // Uhrenabstand plus kürzeste Laufzeit: kleinste gesehene Differenz (langsam nachgeführt, falls Uhren driften)
      const dd = now - d.t;
      pr.minD = pr.minD == null || dd < pr.minD ? dd : pr.minD + (dd - pr.minD) * 0.02;
      const oneWay = pr.rtt != null ? pr.rtt / 2 : 60;
      return d.t + pr.minD - oneWay;          // Sendezeitpunkt in eigener Uhr
    }

    function ownStates() {
      const me = byId(meId);
      const msg = { c: bots().map(stateOf) };
      if (me && !me.gone) msg.h = stateOf(me);
      return msg;
    }
    function sendNow() {
      const me = byId(meId);
      if (isHost) send('bots', stamp(ownStates()));
      else if (me && !me.gone) send('ball', stamp({ s: stateOf(me) }));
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
        send('bots', stamp(msg));
      } else if (me && !me.gone) {
        send('ball', stamp({ s: stateOf(me) }));
      }
    }

    function setRemote(b, a, now, sentAt) {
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
      const f = num(a[6]);
      // Vorausberechnung ab dem empfangenen Stand, so weit wie die Nachricht unterwegs war
      const lead = Math.min(MAX_LEAD, Math.max(0, sentAt != null ? (now - sentAt) / 1000 : 0));
      const sim = { p: p.slice(), v: v.slice(), face: f, spin: [0, 0, 0], bot: b.bot, stun: 0, jumpBuf: 0,
        charge: a.length >= 15 ? Math.min(1, Math.max(0, num(a[14]))) : 0, ground: false, gn: [0, 1, 0], groundBox: null, coyote: 0 };
      const inp = a.length >= 15 ? { mx: num(a[12]), mz: num(a[13]) } : null;
      // c: Plattform-Uhr zum Stand – gerechnet wird mit den Plattformen, wie sie zu diesem Zeitpunkt standen
      b.net = { p, v, f, at: now, sim, inp, t: 0, acc: 0, c: platAt(now) - lead, off: b.net ? b.net.off : [0, 0, 0] };
      withMovers(place => {
        if (place) place(b.net.c, 0);
        const gr = Engine.groundAt(g.map, p[0], p[1] + 0.2, p[2], 0.85);
        const rise = gr && gr.box && gr.box.move ? 3 : 0;      // auf einem Aufzug steigt der Ball mit
        if (gr && p[1] - gr.y - Engine.RULES.radius < 0.1 && v[1] < 1 + rise) {
          sim.ground = true; sim.coyote = Engine.RULES.coyote; sim.groundBox = gr.box ? gr.box.i : null;
        }
        advance(b.net, lead, place);
      });
      if (first || wasOut || Math.hypot(sim.p[0] - b.p[0], sim.p[1] - b.p[1], sim.p[2] - b.p[2]) > 4) {
        b.p = sim.p.slice(); b.face = sim.face; b.net.off = [0, 0, 0];
      } else {
        // Anzeige bleibt, wo sie war; der Unterschied zur neuen Vorhersage wird abgebaut
        b.net.off = [b.p[0] - sim.p[0], b.p[1] - sim.p[1], b.p[2] - sim.p[2]];
      }
      b.v = sim.v.slice();
    }

    /** fn(place) mit frei stellbaren Plattformen; ohne bewegliche Plattformen place = null. */
    const withMovers = fn => (g.map.movers.length ? Engine.atOtherTimes(g, fn) : fn(null));

    /** Vorhersage um t Sekunden weiterrechnen (feste Schritte, höchstens MAX_LEAD nach dem Stand). */
    function advance(n, t, place) {
      const dt = Engine.RULES.dt;
      n.acc += Math.min(t, MAX_LEAD - n.t);
      while (n.acc >= dt) {
        n.acc -= dt; n.t += dt; n.c += dt;
        if (place) place(n.c, dt);
        if (n.inp) Engine.simBall(g, n.sim, n.inp, dt);
        else {
          // alte Gegenstelle ohne Joystick-Richtung: geradeaus weiter
          const s = n.sim;
          s.v[1] -= Engine.RULES.gravity * dt;
          for (let i = 0; i < 3; i++) s.p[i] += s.v[i] * dt;
          const gr = Engine.groundAt(g.map, s.p[0], s.p[1] + 1, s.p[2], 1.6);
          if (gr && s.p[1] < gr.y + Engine.RULES.radius) { s.p[1] = gr.y + Engine.RULES.radius; s.v[1] = Math.max(0, s.v[1]); }
        }
      }
    }

    /** Nachricht empfangen; now in Millisekunden (performance.now). */
    function receive(event, d, now) {
      if (!d) return;
      const from = d.id;
      const sentAt = heard(from, d, now);
      if (event === 'ball') {
        const b = byId(from);
        if (b && b.ctrl === 'remote') setRemote(b, d.s, now, sentAt);
      } else if (event === 'bots') {
        if (from !== hostId || isHost) return;
        if (Number.isFinite(d.k) && sentAt != null) {
          const off = (d.k - sentAt) / 1000;
          hostOff = hostOff == null || Math.abs(off - hostOff) > 0.5 ? off : hostOff + (off - hostOff) * 0.2;
        }
        if (Array.isArray(d.c)) bots().forEach((b, i) => setRemote(b, d.c[i], now, sentAt));
        const hb = byId(hostId);
        if (d.h && hb && hb.ctrl === 'remote') setRemote(hb, d.h, now, sentAt);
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

    /** Fremde Bälle jedes Bild: Vorhersage weiterrechnen, Versatz abbauen. */
    function smooth(dt, now = clock()) {
      syncClock(dt, now);
      localAt = now;               // nach diesem Bild steht die Plattform-Uhr auf now
      const k = Math.exp(-OFF_DECAY * dt);
      const remote = g.balls.filter(b => b.ctrl === 'remote' && b.net && !b.gone);
      if (remote.length) withMovers(place => {
        for (const b of remote) {
          if (place) place(b.net.c, 0);   // Ausgangsstellung, damit der erste Versatz stimmt
          advance(b.net, dt, place);
        }
      });
      for (const b of remote) {
        const n = b.net;
        for (let i = 0; i < 3; i++) { n.off[i] *= k; b.p[i] = n.sim.p[i] + n.off[i]; }
        b.v = n.sim.v.slice();
        let df = (n.sim.face - b.face) % (Math.PI * 2);
        if (df > Math.PI) df -= Math.PI * 2;
        if (df < -Math.PI) df += Math.PI * 2;
        b.face += df * (1 - k);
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
