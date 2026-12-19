// Spiellogik: Mountainbike als starrer Körper (zwei Räder, Tretlager, Kopf) auf der Bodenlinie der Strecke.
// Fester Takt (120 Schritte/s), damit die Fahrt auf allen Geräten gleich abläuft.
// Eingabe je Schritt: { pedal, brake, lean (+1 zurück = Nase hoch, −1 vor), hop }
const Engine = (() => {
  const T = typeof TRACKS !== 'undefined' ? TRACKS : require('./tracks.js');

  const P = {
    dt: 1 / 120,
    g: 18,
    r: 0.36,            // Radradius
    half: 0.55,         // halber Radstand
    inertia: 0.75,      // Trägheitsmoment (Masse 1; Fahrer mit eingerechnet)
    rest: 0.04,         // Rückprall
    pedalAcc: 9,        // Treten: Beschleunigung bis pedalMax
    pedalMax: 12.5,     // ~45 km/h
    brake: 13,
    roll: 0.3,          // Rollwiderstand
    drag: 0.0105,       // Luftwiderstand (Höchsttempo bergab)
    airRot: 15,         // Drehen in der Luft
    airMaxW: 6.5,
    groundLean: 5,      // Gewicht verlagern am Boden
    hop: 5.4,           // Hüpfer
    hopBuffer: 0.16,    // so lange wirkt ein zu früh gedrückter Hüpfer nach
    hopCd: 0.35,
    crashTime: 2.2,
    headR: 0.22,
    edgeNx: -0.72,      // Kante: Stoß kommt fast waagerecht von vorn …
    edgeV: 3.2,         // … mit mindestens dieser Geschwindigkeit (m/s)
    susp: 0.45,         // Federung (Anteil der Drehung bei Stößen an den Rädern)
  };
  // Punkte am Rad (x längs, y hoch, Mitte zwischen den Naben); Kopf ist kein Stoßkörper, berührt er den Boden: Sturz
  const COL = [
    { lx: -P.half, ly: 0, r: P.r, wheel: 0 },
    { lx: P.half, ly: 0, r: P.r, wheel: 1 },
    { lx: 0.02, ly: -0.06, r: 0.12, wheel: -1 },
  ];
  const HEAD = [-0.08, 1.38];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /**
   * Nächster Punkt der Bodenlinie: { d (negativ = im Boden), nx, ny (vom Boden weg) } oder null, wenn nichts
   * innerhalb von R in x-Richtung liegt.
   */
  function probe(track, px, py, R) {
    let best = Infinity, cx = 0, cy = 0, side = 1, interior = false, snx = 0, sny = 1, vp = null, vk = 0;
    for (const p of track.pieces) {
      if (px + R < p.x0 || px - R > p.x1) continue;
      const xs = p.xs, ys = p.ys, n = xs.length;
      for (let i = Math.max(0, T.lower(xs, px - R) - 1); i < n - 1; i++) {
        const ax = xs[i], ay = ys[i];
        if (ax > px + R) break;
        const dx = xs[i + 1] - ax, dy = ys[i + 1] - ay, L2 = dx * dx + dy * dy;
        if (L2 === 0) continue;
        let t = ((px - ax) * dx + (py - ay) * dy) / L2;
        const inner = t > 0 && t < 1;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + dx * t, qy = ay + dy * t, d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
        if (d2 < best - 1e-9 || (d2 < best + 1e-9 && inner && !interior)) {
          best = d2; cx = qx; cy = qy; interior = inner;
          side = dx * (py - ay) - dy * (px - ax);
          const L = Math.sqrt(L2); snx = -dy / L; sny = dx / L;
          vp = inner ? null : p; vk = t === 0 ? i : i + 1;
        }
      }
    }
    if (best === Infinity) return null;
    if (vp) {
      // Eckpunkt: innen/außen über die gemittelte Normale der beiden angrenzenden Stücke (sonst falsch an Kanten)
      let mx = 0, my = 0;
      const xs = vp.xs, ys = vp.ys;
      for (const [i, j] of [[vk - 1, vk], [vk, vk + 1]]) {
        if (i < 0 || j >= xs.length) continue;
        const dx = xs[j] - xs[i], dy = ys[j] - ys[i], L = Math.hypot(dx, dy);
        if (L > 0) { mx += -dy / L; my += dx / L; }
      }
      side = (px - cx) * mx + (py - cy) * my;
      const L = Math.hypot(mx, my);
      if (L > 0) { snx = mx / L; sny = my / L; }
    }
    const d = Math.sqrt(best), inside = side < 0;
    let nx = snx, ny = sny;
    if (d > 1e-6) { nx = (px - cx) / d; ny = (py - cy) / d; if (inside) { nx = -nx; ny = -ny; } }
    return { d: inside ? -d : d, nx, ny };
  }

  function newBike(track, cp) {
    const x = cp.x, gy = T.groundAt(track, x) || cp.y, a = Math.atan(T.slopeAt(track, x));
    const b = {
      x, y: gy + P.r / Math.cos(a) + 0.02, a, vx: 0, vy: 0, w: 0,
      px: 0, py: 0, pa: 0, cR: false, cF: false, air: 0, hopQ: 0, hopT: 0,
      crash: 0, spin: 0, pspin: 0, crank: 0, lean: 0, pedal: false, brake: false,
    };
    b.px = b.x; b.py = b.y; b.pa = b.a;
    return b;
  }

  function create(opts) {
    const track = T.get(opts.trackId);
    const g = {
      track, trackId: track.def.id, phase: opts.demo ? 'play' : 'count', count: opts.demo ? 0 : 3,
      time: 0, cp: 0, crashes: 0, finish: null, events: [], acc: 0, demo: !!opts.demo,
      bike: newBike(track, track.cps[0]), splits: [],
    };
    return g;
  }

  function respawn(g) {
    const cp = g.track.cps[g.cp];
    g.bike = newBike(g.track, cp);
    const b = g.bike;
    b.vx = Math.cos(b.a) * 3; b.vy = Math.sin(b.a) * 3;
    g.events.push({ type: 'respawn' });
  }

  function crash(g, kind) {
    const b = g.bike;
    if (b.crash > 0 || g.phase !== 'play') return;
    b.crash = P.crashTime;
    g.crashes++;
    g.events.push({ type: 'crash', kind, x: b.x, y: b.y, a: b.a, vx: b.vx, vy: b.vy, w: b.w, spin: b.spin, crank: b.crank });
  }

  function step(g, inp) {
    const b = g.bike, dt = P.dt, tr = g.track;
    b.px = b.x; b.py = b.y; b.pa = b.a; b.pspin = b.spin;
    // Sturz: Fahrer und Rad fliegen als Einzelteile (nur in der Darstellung), danach geht es am Fähnchen weiter
    if (b.crash > 0) {
      b.crash -= dt;
      if (b.crash <= 0) respawn(g);
      return;
    }
    const live = b.crash <= 0 && g.phase === 'play';
    if (inp.hop) b.hopQ = P.hopBuffer;
    let c = Math.cos(b.a), s = Math.sin(b.a);
    const onG = b.cR || b.cF;
    const vt = b.vx * c + b.vy * s;
    b.pedal = live && !!inp.pedal; b.brake = live && (!!inp.brake || (onG && inp.lean > 0));
    b.lean += ((live ? inp.lean || 0 : 0) - b.lean) * Math.min(1, dt * 10);
    if (live) {
      if (onG) {
        if (inp.pedal && b.cR && vt < P.pedalMax) {
          const k = Math.min(P.pedalAcc * dt, P.pedalMax - vt);
          b.vx += c * k; b.vy += s * k;
        }
        if (b.brake) {
          const k = Math.min(Math.abs(vt), P.brake * dt) * Math.sign(vt);
          b.vx -= c * k; b.vy -= s * k;
        }
        b.w += (inp.lean || 0) * P.groundLean * dt;
        if (b.hopQ > 0 && b.hopT <= 0) {
          b.vx += -s * P.hop; b.vy += c * P.hop; b.w += 0.6;
          b.hopT = P.hopCd; b.hopQ = 0;
          g.events.push({ type: 'hop' });
        }
      } else {
        b.w = clamp(b.w + (inp.lean || 0) * P.airRot * dt, -P.airMaxW, P.airMaxW);
      }
    }
    b.hopQ -= dt; b.hopT -= dt;
    if (onG) {
      const k = Math.min(Math.abs(vt), P.roll * dt) * Math.sign(vt);
      b.vx -= c * k; b.vy -= s * k;
      b.w *= 1 - 3 * dt;
    } else b.w *= 1 - 0.4 * dt;
    b.vy -= P.g * dt;
    const sp = Math.hypot(b.vx, b.vy), kd = 1 / (1 + P.drag * sp * dt);
    b.vx *= kd; b.vy *= kd;
    if (g.phase === 'count') { b.vx = 0; b.vy = Math.min(0, b.vy); b.w = 0; }
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;

    // Stöße gegen den Boden
    let cR = false, cF = false, impact = 0, edge = false;
    for (let it = 0; it < 3; it++) {
      for (const col of COL) {
        c = Math.cos(b.a); s = Math.sin(b.a);
        const rx = c * col.lx - s * col.ly, ry = s * col.lx + c * col.ly;
        const wx = b.x + rx, wy = b.y + ry;
        const pr = probe(tr, wx, wy, col.r + 0.8);
        if (!pr) continue;
        if (pr.d < col.r + 0.03) { if (col.wheel === 0) cR = true; else if (col.wheel === 1) cF = true; }
        if (pr.d >= col.r) continue;
        const nx = pr.nx, ny = pr.ny, pen = col.r - pr.d;
        // Federung: Stöße an den Rädern drehen den Rahmen nur zum Teil (sonst wirft jeder Stamm das Rad hoch)
        const rn = (rx * ny - ry * nx) * (col.wheel >= 0 ? P.susp : 1), inv = 1 + rn * rn / P.inertia;
        const J = pen * 0.8 / inv;
        b.x += nx * J; b.y += ny * J; b.a += rn * J / P.inertia;
        const vcx = b.vx - b.w * ry, vcy = b.vy + b.w * rx, vn = vcx * nx + vcy * ny;
        // gegen eine Kante geprallt (Stamm, Felsblock, Stufe, Wand nach zu kurzem Sprung): Sturz
        if (it === 0 && col.wheel >= 0 && nx < P.edgeNx && vn < -P.edgeV) edge = true;
        if (vn < 0) {
          const j = -(1 + P.rest) * vn / inv;
          b.vx += nx * j; b.vy += ny * j; b.w += rn * j / P.inertia;
          if (it === 0) impact = Math.max(impact, -vn);
        }
      }
    }
    const wasAir = !(b.cR || b.cF);
    b.cR = cR; b.cF = cF;
    if (cR || cF) {
      if (wasAir && b.air > 0.2) g.events.push({ type: 'land', v: impact, air: b.air });
      b.air = 0;
    } else b.air += dt;
    c = Math.cos(b.a); s = Math.sin(b.a);
    const vt2 = b.vx * c + b.vy * s;
    if (cR || cF || b.crash > 0) b.spin -= vt2 / P.r * dt;
    else b.spin -= 0.6 * vt2 / P.r * dt;   // in der Luft drehen die Räder langsam aus
    if (b.pedal) b.crank -= 9 * dt;

    if (g.phase !== 'play') return;
    if (edge) { crash(g, 'edge'); return; }
    // Sturz: Kopf am Boden, in einen Abgrund gefallen oder aus der Welt
    const hx = b.x + c * HEAD[0] - s * HEAD[1], hy = b.y + s * HEAD[0] + c * HEAD[1];
    const ph = probe(tr, hx, hy, 0.8);
    if (ph && ph.d < P.headR) { crash(g, 'head'); return; }
    if (Math.cos(b.a) < -0.2 && (cR || cF)) { crash(g, 'flip'); return; }
    for (const gp of tr.gaps) {
      if (b.x > gp.x0 - 0.5 && b.x < gp.x1 + 0.5 && b.y < Math.min(gp.y0, gp.y1) - 2.2) { crash(g, 'fall'); return; }
    }
    if (b.y < tr.minY - 20) { crash(g, 'fall'); return; }
    // Kontrollpunkte und Ziel
    const next = tr.cps[g.cp + 1];
    if (next && b.x >= next.x) {
      g.cp++;
      g.splits.push(g.time);
      g.events.push({ type: 'cp', n: g.cp, time: g.time });
    }
    if (b.x >= tr.finishX && g.finish == null) {
      g.finish = g.time;
      g.phase = 'done';
      g.events.push({ type: 'finish', time: g.time });
    }
  }

  /** Echtzeit vorrücken (feste Schritte); inp.hop zählt einmal. */
  function update(g, inp, dt) {
    g.acc = Math.min(g.acc + dt, P.dt * 12);
    let first = true;
    while (g.acc >= P.dt) {
      g.acc -= P.dt;
      if (g.phase === 'count') {
        const before = Math.ceil(g.count);
        g.count -= P.dt;
        if (Math.ceil(g.count) !== before) g.events.push({ type: 'count', n: Math.ceil(g.count) });
        if (g.count <= 0) { g.phase = 'play'; g.count = 0; g.events.push({ type: 'go' }); }
      } else if (g.phase === 'play') g.time += P.dt;
      step(g, first ? inp : { ...inp, hop: false });
      first = false;
    }
  }

  /** Lage für die Anzeige zwischen zwei Schritten. */
  function view(g) {
    const b = g.bike, k = g.acc / P.dt;
    const lerp = (a, c) => a + (c - a) * k;
    let da = b.a - b.pa;
    if (Math.abs(da) > 1) da = 0;   // nach dem Neustart nicht überblenden
    const jump = Math.hypot(b.x - b.px, b.y - b.py) > 2;
    return {
      x: jump ? b.x : lerp(b.px, b.x), y: jump ? b.y : lerp(b.py, b.y), a: b.pa + da * k,
      spin: lerp(b.pspin, b.spin), crank: b.crank, lean: b.lean, crash: b.crash > 0,
      vx: b.vx, vy: b.vy, pedal: b.pedal, brake: b.brake, ground: b.cR || b.cF,
    };
  }

  /** Computerfahrer für die Demo im Menü und den Test: tritt, hüpft an Kanten und Stufen, landet passend zum Hang. */
  function autopilot(g) {
    const b = g.bike, tr = g.track, inp = { pedal: true, brake: false, lean: 0, hop: false };
    const onG = b.cR || b.cF;
    if (onG) {
      const lip = tr.lips.find(l => l.x > b.x && l.x < b.x + 1.2);
      if (lip && b.x > lip.x - 0.75) inp.hop = true;
      // vor Stamm, Felsblock und Stufe so hüpfen, dass beide Räder drüber sind
      const fx = b.x + P.half, v = Math.max(4, b.vx), lead = Math.max(0.9, 0.22 * v);
      const hp = tr.hops.find(o => o.x > fx && o.x < fx + lead + 0.4);
      if (hp && hp.x - fx < lead) inp.hop = true;
      // Nase nicht zu weit hoch / runter gegenüber dem Hang
      const err = Math.atan(T.slopeAt(tr, b.x, 1)) - b.a;
      inp.lean = clamp(err * 2, -1, 1) * 0.5;
      if (inp.lean > 0) inp.lean = 0;   // zurücklehnen bremst am Boden
    } else {
      // Landepunkt vorausrechnen und das Rad passend zum Hang dort ausrichten
      let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
      for (let k = 0; k < 150; k++) {
        vy -= P.g * 0.02; x += vx * 0.02; y += vy * 0.02;
        const gy = T.groundAt(tr, x);
        if (gy != null && y - P.r < gy + 0.3) break;
      }
      const ta = Math.atan(T.slopeAt(tr, x, 1)) + 0.08;
      inp.lean = clamp((ta - b.a) * 4 - b.w * 0.7, -1, 1);
    }
    return inp;
  }

  return { P, create, update, view, autopilot, probe, respawn, HEAD };
})();
if (typeof module !== 'undefined') module.exports = Engine;
