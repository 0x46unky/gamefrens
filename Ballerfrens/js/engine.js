// Spiellogik ohne DOM: Kugelphysik auf gedrehten Quadern, Schüsse, Wumms, Absturz, Wertung, Computer-Bälle.
// Läuft im Browser und in Node (Tests). Feste Schrittweite, Zufall nur über den Seed.
const Engine = (() => {
  const RULES = {
    dt: 1 / 120,
    radius: 0.5,
    gravity: 22,
    // direkt (v24): gleiches Höchsttempo wie anfangs (48 / 5,5 ≈ 8,7 m/s), aber viel schneller beim Anfahren, Wenden, Anhalten
    accelGround: 48, accelAir: 11,
    dragGround: 5.5, dragGroundIdle: 9, dragAir: 0.25,
    // Computer-Bälle fahren mit der weicheren Abstimmung bis v22 (gleiches Höchsttempo), auf die ihre Sprung- und
    // Bremslogik ausgelegt ist
    // Anfahrschub: aus dem Stand zusätzlicher Antrieb (×(1 + startBoost)), läuft bis startBoostSpeed aus
    startBoost: 0.8, startBoostSpeed: 5,
    bot: { accelGround: 26, accelAir: 9, dragGround: 3, dragGroundIdle: 5, startBoost: 0, startBoostSpeed: 5 },
    jumpSpeed: 9, padSpeed: 18,
    stickyDrag: 16,               // Klebefläche (Strecken-Editor): Antrieb 48 / 16 ≈ 3 m/s
    coyote: 0.12, jumpBuffer: 0.14,
    turnRate: 12,                 // Blickrichtung rad/s
    fireCooldown: 0.32, shotSpeed: 30, shotGravity: 6, shotLife: 1.4, shotRadius: 0.16,
    aimCone: 0.35, aimRange: 30,   // Zielhilfe: ±20° und 30 m
    wummsPerHit: 11, knockBase: 4, knockPerWumms: 0.1, knockUp: 2, stun: 0.25,
    creditTime: 6,                // so lange zählt der letzte Treffer für einen Absturz
    respawnDelay: 1.5, protect: 2,
    duration: 180,
    raceDuration: 300, raceGrace: 30,
    // Schwung und Gegensteuern (Tempo am Boden ≈ 8,7 m/s, mit vollem Schwung ≈ 14,5 m/s)
    chargeTime: 2.5, chargeDrag: 0.4, chargeLoss: 1.2, chargeLossTurn: 3, counterGrip: 1.4,
    countdown: 3,
  };
  const BOT_SKILL = {
    easy: { aimErr: 0.2, fireExtra: 1.0, speed: 0.75, react: 0.8 },
    normal: { aimErr: 0.07, fireExtra: 0.3, speed: 0.9, react: 0.35 },
    hard: { aimErr: 0.03, fireExtra: 0.05, speed: 1, react: 0.15 },
  };
  const COLORS = ['#ff5d73', '#4dd0ff', '#7bd389', '#ffb347', '#c77dff', '#ffe066', '#ff8fd0', '#2ec4b6'];

  // ---------- Kleine Vektorhilfen ----------
  const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- Karte ----------
  /** Drehmatrix (zeilenweise) aus Gieren um y und Kippen um die lokale x-Achse (+z-Ende nach oben). */
  /** Drehung eines Quaders: Gieren (yaw), Nicken (pitch), dann Rollen um die eigene Längsachse (roll, seitliche Neigung). */
  function rotation(yaw, pitch, roll = 0) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const R = [cy, -sy * sp, sy * cp, 0, cp, sp, -sy, -cy * sp, cy * cp];
    if (!roll) return R;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    for (let k = 0; k < 3; k++) {
      const x = R[k * 3], y = R[k * 3 + 1];
      R[k * 3] = cr * x + sr * y; R[k * 3 + 1] = -sr * x + cr * y;
    }
    return R;
  }
  const mul = (R, x, y, z) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z];
  const mulT = (R, x, y, z) => [R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z];

  function buildMap(def) {
    const boxes = def.boxes.map((b, i) => {
      const R = rotation(b.yaw || 0, b.pitch || 0, b.roll || 0);
      const ext = [0, 1, 2].map(k => Math.abs(R[k * 3]) * b.h[0] + Math.abs(R[k * 3 + 1]) * b.h[1] + Math.abs(R[k * 3 + 2]) * b.h[2]);
      return {
        i, c: b.c.slice(), c0: b.c.slice(), h: b.h, R, col: b.col, pad: !!b.pad, ext,
        sticky: !!b.sticky, glass: !!b.glass,      // Klebefläche; Röhrendach (halbdurchsichtig gezeichnet)
        min: b.c.map((v, k) => v - ext[k]), max: b.c.map((v, k) => v + ext[k]),
        up: mul(R, 0, 1, 0),
        // bewegliche Plattform: pendelt um c0 ± axis, Periode in s, Phase 0–1
        move: b.move ? { axis: b.move.axis, period: b.move.period, phase: b.move.phase || 0 } : null,
        s: 0, delta: [0, 0, 0], vel: [0, 0, 0],
      };
    });
    const map = { def, boxes, movers: boxes.filter(b => b.move), spawns: def.spawns, killY: def.killY };
    map.nav = def.noNav ? { nodes: [], moving: [] } : buildNav(map);   // noNav nur für Tests ohne Computer-Bälle
    setMovers(map, 0, 0);
    return map;
  }

  /** Stellung einer beweglichen Plattform: −1 … 1, an den Enden kurzer Halt. */
  const moverS = (m, t) => clamp(1.35 * Math.sin(2 * Math.PI * (t / m.period + m.phase)), -1, 1);

  /** Quader an Stellung s setzen (für Wegenetz und Lauf). */
  function placeBox(b, s) {
    for (let k = 0; k < 3; k++) {
      const v = b.c0[k] + b.move.axis[k] * s;
      b.c[k] = v; b.min[k] = v - b.ext[k]; b.max[k] = v + b.ext[k];
    }
    b.s = s;
  }

  /** Alle beweglichen Plattformen auf Zeit t stellen; dt > 0 berechnet Versatz und Tempo (zum Mitnehmen). */
  function setMovers(map, t, dt) {
    for (const b of map.movers) {
      const old = b.c.slice();
      placeBox(b, moverS(b.move, t));
      for (let k = 0; k < 3; k++) { b.delta[k] = b.c[k] - old[k]; b.vel[k] = dt > 0 ? b.delta[k] / dt : 0; }
    }
    // Wegpunkte auf beweglichen Plattformen wandern mit
    if (map.nav) for (const n of map.nav.moving) { const b = map.boxes[n.mv]; for (let k = 0; k < 3; k++) n.p[k] = n.base[k] + b.c[k] - b.c0[k]; }
  }

  /**
   * Mehrspieler: fn(stelle) rechnet mit beweglichen Plattformen zu anderen Zeitpunkten (stelle(t, dt)); danach stehen
   * sie wieder wie vorher. Für die Vorausberechnung fremder Bälle, deren Stand etwas älter ist.
   */
  function atOtherTimes(g, fn) {
    const movers = g.map.movers;
    const saved = movers.map(b => [b.delta.slice(), b.vel.slice(), b.s]);
    fn((t, dt) => {
      for (const b of movers) {
        const old = b.c.slice();
        placeBox(b, moverS(b.move, t));
        for (let k = 0; k < 3; k++) { b.delta[k] = b.c[k] - old[k]; b.vel[k] = dt > 0 ? b.delta[k] / dt : 0; }
      }
    });
    movers.forEach((b, i) => { placeBox(b, saved[i][2]); b.delta = saved[i][0]; b.vel = saved[i][1]; });
  }

  /** Plattform-Uhr sofort umstellen (nur bei großem Rückstand); eigene Fahrgäste kommen mit. */
  function setClock(g, t) {
    g.clock = t;
    setMovers(g.map, t, 0);
    for (const b of g.balls) {
      const box = b.ctrl !== 'remote' && b.groundBox != null ? g.map.boxes[b.groundBox] : null;
      if (box && box.move) for (let k = 0; k < 3; k++) b.p[k] += box.delta[k];
    }
  }

  /** Kugel gegen Quader: { n: Normale vom Quader zur Kugel, d: Eindringtiefe } oder null. */
  function sphereBox(px, py, pz, r, b) {
    if (px + r < b.min[0] || px - r > b.max[0] || py + r < b.min[1] || py - r > b.max[1] || pz + r < b.min[2] || pz - r > b.max[2]) return null;
    const l = mulT(b.R, px - b.c[0], py - b.c[1], pz - b.c[2]);
    const q = [clamp(l[0], -b.h[0], b.h[0]), clamp(l[1], -b.h[1], b.h[1]), clamp(l[2], -b.h[2], b.h[2])];
    const dx = l[0] - q[0], dy = l[1] - q[1], dz = l[2] - q[2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > r * r) return null;
    if (d2 > 1e-10) {
      const d = Math.sqrt(d2);
      const n = mul(b.R, dx / d, dy / d, dz / d);
      return { n, d: r - d };
    }
    // Mittelpunkt im Quader: kürzester Weg hinaus
    let best = 0, bestPen = Infinity;
    for (let k = 0; k < 3; k++) {
      const pen = b.h[k] - Math.abs(l[k]);
      if (pen < bestPen) { bestPen = pen; best = k; }
    }
    const a = [0, 0, 0];
    a[best] = l[best] >= 0 ? 1 : -1;
    return { n: mul(b.R, a[0], a[1], a[2]), d: bestPen + r };
  }

  /** Strahl gegen Quader (Slab-Verfahren im Quader-Raum); gibt t oder Infinity. */
  function rayBox(o, d, b, maxT) {
    const lo = mulT(b.R, o[0] - b.c[0], o[1] - b.c[1], o[2] - b.c[2]);
    const ld = mulT(b.R, d[0], d[1], d[2]);
    let t0 = 0, t1 = maxT;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(ld[k]) < 1e-9) {
        if (lo[k] < -b.h[k] || lo[k] > b.h[k]) return Infinity;
      } else {
        let a = (-b.h[k] - lo[k]) / ld[k], c = (b.h[k] - lo[k]) / ld[k];
        if (a > c) { const s = a; a = c; c = s; }
        if (a > t0) t0 = a;
        if (c < t1) t1 = c;
        if (t0 > t1) return Infinity;
      }
    }
    return t0;
  }

  /** Erster Treffer eines Strahls (d normiert) bis maxT: { t, box } oder null. */
  function raycast(map, o, d, maxT) {
    let best = null;
    for (const b of map.boxes) {
      const t = rayBox(o, d, b, maxT);
      if (t < maxT && (!best || t < best.t)) best = { t, box: b };
    }
    return best;
  }
  const DOWN = [0, -1, 0];
  /** Höhe des Bodens unter (x, z), gesucht ab Höhe y nach unten (bis depth). */
  function groundAt(map, x, y, z, depth = 30) {
    const hit = raycast(map, [x, y, z], DOWN, depth);
    return hit ? { y: y - hit.t, box: hit.box } : null;
  }
  function lineClear(map, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = len(dx, dy, dz);
    if (l < 1e-6) return true;
    return !raycast(map, a, [dx / l, dy / l, dz / l], l);
  }

  // ---------- Wegenetz für Computer-Bälle ----------
  function buildNav(map) {
    const r = RULES.radius;
    const nodes = [];
    // Bewegliche Plattformen: Punkte in der Mitte ihres Wegs anlegen; Kanten zu festen Flächen gibt es nur an den
    // Wegenden (Stellung −1 bzw. +1) – dort warten die Computer-Bälle, bis die Plattform da ist.
    const away = () => { for (const m of map.movers) { for (let k = 0; k < 3; k++) { m.c[k] = m.c0[k]; } m.c[1] = -1e4; m.min[1] = -1e4 - m.ext[1]; m.max[1] = -1e4 + m.ext[1]; } };
    for (const m of map.movers) placeBox(m, 0);
    for (const b of map.boxes) {
      if (b.up[1] < 0.8) continue;                       // zu steil
      const nx = Math.max(1, Math.round((b.h[0] * 2 - 1) / 2));
      const nz = Math.max(1, Math.round((b.h[2] * 2 - 1) / 2));
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const lx = nx === 1 ? 0 : -b.h[0] + 0.6 + (b.h[0] * 2 - 1.2) * i / (nx - 1);
          const lz = nz === 1 ? 0 : -b.h[2] + 0.6 + (b.h[2] * 2 - 1.2) * j / (nz - 1);
          const w = mul(b.R, lx, b.h[1], lz);
          const p = [b.c[0] + w[0] + b.up[0] * r, b.c[1] + w[1] + b.up[1] * r + 0.02, b.c[2] + w[2] + b.up[2] * r];
          // nicht in einem anderen Quader (z. B. Podest auf der Mitte); bewegliche zählen dabei nicht
          if (map.boxes.some(o => o !== b && !o.move && sphereBox(p[0], p[1], p[2], r * 0.9, o))) continue;
          const node = { i: nodes.length, p, box: b.i, pad: b.pad, edges: [] };
          if (b.move) { node.mv = b.i; node.base = p.slice(); }
          nodes.push(node);
        }
      }
    }
    const walkable = (a, b) => {
      const dx = b.p[0] - a.p[0], dz = b.p[2] - a.p[2];
      const steps = Math.max(2, Math.ceil(Math.hypot(dx, dz) / 0.35));
      let prev = a.p[1] - r;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const x = a.p[0] + dx * t, z = a.p[2] + dz * t;
        const top = Math.max(a.p[1], b.p[1]) + 0.6;
        const g = groundAt(map, x, top, z, 4);
        if (!g || Math.abs(g.y - prev) > 0.42) return false;
        prev = g.y;
      }
      if (Math.abs(prev - (b.p[1] - r)) >= 0.3) return false;
      // nichts Hohes dazwischen (z. B. Pfosten)
      return lineClear(map, [a.p[0], a.p[1] + 0.3, a.p[2]], [b.p[0], b.p[1] + 0.3, b.p[2]]);
    };
    const add = (a, b, type, cost) => a.edges.push({ to: b.i, type, cost, when: cur.when, mv: cur.mv });
    let cur = { when: null, mv: null };
    // Kanten zwischen zwei Punkten bei der aktuellen Stellung (Positionen schon gesetzt)
    const link = (a, b) => {
        if (a === b) return;
        const d = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
        const dy = b.p[1] - a.p[1];
        if (a.pad) {
          if (b.box !== a.box && dy > 1 && dy < 6.6 && d < 9.5) add(a, b, 'pad', d + 4);
          return;
        }
        if (d <= 3.7 && walkable(a, b)) { add(a, b, 'walk', Math.hypot(d, dy)); return; }
        // gleiche Fläche: nur kurze Sprünge über ein Hindernis (z. B. niedrige Mauer)
        if ((a.box === b.box && d > 4.6) || d < 1.2) return;
        // weiter springen geht nur nach unten; lange Sprünge sind teuer (lieber auf den nahen Rand zielen)
        const maxD = dy > 0 ? 5.2 - dy * 1.1 : 5.2 + Math.min(1.3, -dy * 0.8);
        if (dy > 1.35 || d > maxD || dy < -7) return;
        const up = Math.max(a.p[1], b.p[1]) + 1.3;
        if (!lineClear(map, [a.p[0], up, a.p[2]], [b.p[0], up, b.p[2]])) return;
        add(a, b, 'jump', d + 2.5 + Math.max(0, dy) + Math.max(0, d - 3.5) * 3);
    };
    const fixed = nodes.filter(n => n.mv == null);
    // 1) feste Flächen untereinander (bewegliche Plattformen aus dem Weg)
    away();
    for (const a of fixed) for (const b of fixed) if (a !== b) link(a, b);
    // 2) je bewegliche Plattform: untereinander in der Mitte, zu festen Flächen an beiden Wegenden
    for (const m of map.movers) {
      const own = nodes.filter(n => n.mv === m.i);
      away();
      placeBox(m, 0);
      for (const n of own) n.p = n.base.slice();
      cur = { when: null, mv: null };
      for (const a of own) for (const b of own) if (a !== b) link(a, b);
      for (const when of [-1, 1]) {
        placeBox(m, when);
        for (const n of own) n.p = n.base.map((v, k) => v + m.move.axis[k] * when);
        cur = { when, mv: m.i };
        for (const a of own) for (const b of fixed) { link(a, b); link(b, a); }
      }
      for (const n of own) n.p = n.base.slice();
      placeBox(m, 0);
    }
    cur = { when: null, mv: null };
    for (const m of map.movers) placeBox(m, 0);
    // Warten kostet: Kanten mit Stellung etwas teurer
    for (const n of nodes) for (const e of n.edges) if (e.when != null) e.cost += 3;
    return { nodes, moving: nodes.filter(n => n.mv != null) };
  }

  function nearestNode(nav, p, maxDy = 2.5) {
    let best = null, bestD = Infinity;
    for (const n of nav.nodes) {
      const dy = p[1] - n.p[1];
      if (dy < -0.8 || dy > maxDy + 6) continue;
      const d = Math.hypot(n.p[0] - p[0], n.p[2] - p[2]) + Math.max(0, dy) * 0.5 + Math.max(0, -dy) * 3;
      if (d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  /** Dijkstra (das Netz ist klein); gibt Liste von { node, type } ab dem ersten Schritt. */
  function findPath(nav, from, to) {
    if (!from || !to) return null;
    const n = nav.nodes.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const prevType = new Array(n), prevEdge = new Array(n);
    const done = new Uint8Array(n);
    dist[from.i] = 0;
    for (;;) {
      let u = -1, best = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0) return null;
      if (u === to.i) break;
      done[u] = 1;
      for (const e of nav.nodes[u].edges) {
        const nd = best + e.cost;
        if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; prevType[e.to] = e.type; prevEdge[e.to] = e; }
      }
    }
    const path = [];
    for (let v = to.i; v !== from.i; v = prev[v]) path.unshift({ node: nav.nodes[v], type: prevType[v], when: prevEdge[v].when, mv: prevEdge[v].mv });
    return path;
  }

  // ---------- Spiel ----------
  /**
   * players: [{ id, name, color?, bot?: 'easy'|'normal'|'hard' }]
   */
  /**
   * players: [{ id, name, color?, bot?: 'easy'|'normal'|'hard', remote?: true }]
   * remote: Ball wird anderswo gerechnet (Mehrspieler) und nur über das Netz gesetzt.
   * authority: dieses Spiel entscheidet Treffer und Punkte (solo und beim Gastgeber).
   */
  function create({ mapId = 'park', players, seed = 1, duration = RULES.duration, authority = true }) {
    const map = buildMap(MAPS_REF.byId(mapId));
    const random = rng(seed);
    const mode = map.def.mode === 'race' ? 'race' : 'battle';
    const g = {
      map, random, time: 0, phase: 'count', countdown: RULES.countdown, duration, mode,
      gates: map.def.gates || [], firstFinish: null,
      balls: [], shots: [], events: [], nextShot: 1, step: 0, authority, clock: 0, clockRate: 0,
    };
    const order = map.spawns.map((_, i) => i);
    // Kampf: Startpunkte jede Runde neu verteilen (eigener Zufall aus dem Seed, damit alle im Mehrspieler dieselbe
    // Verteilung haben – unabhängig davon, wer Computer-Bälle rechnet). Rennen: feste Startaufstellung.
    if (mode !== 'race') {
      const r = rng((seed ^ 0x5bd1e995) >>> 0);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    players.forEach((pl, i) => {
      const sp = map.spawns[order[i % order.length]];
      g.balls.push({
        id: pl.id, name: pl.name, color: pl.color || COLORS[i % COLORS.length], bot: pl.bot || null,
        ctrl: pl.remote ? 'remote' : pl.bot ? 'bot' : 'local',
        p: sp.slice(), v: [0, 0, 0],
        // Blick zur Mitte (Kampf) bzw. zum ersten Tor (Rennen)
        face: mode === 'race' ? (map.def.startYaw != null ? map.def.startYaw : Math.atan2(map.def.gates[0].p[0] - sp[0], map.def.gates[0].p[2] - sp[2])) : Math.atan2(-sp[0], -sp[2]),
        wumms: 0, ground: false, gn: [0, 1, 0], coyote: 0, jumpBuf: 0, fireCd: 0, stun: 0,
        out: 0, prot: RULES.protect, score: 0, kos: 0, falls: 0, hits: 0,
        lastHitBy: null, lastHitT: -99, spin: [0, 0, 0],
        home: sp.slice(), gate: 0, finish: null, charge: 0, lastSpawn: order[i % order.length],
        ai: pl.bot && !pl.remote ? { path: null, repath: 0, target: null, stuck: 0, lastP: sp.slice(), fireWait: 1 + random(), strafe: random() < 0.5 ? 1 : -1, jumpHold: 0, backup: 0 } : null,
      });
    });
    return g;
  }

  const emit = (g, e) => g.events.push(e);

  /** Neustart im Kampf: zufällig unter den freien Punkten (≥ 5 m zu anderen Bällen), nicht zweimal derselbe. */
  function respawnPoint(g, ball) {
    const sp = g.map.spawns;
    const dist = sp.map(p => {
      let d = Infinity;
      for (const o of g.balls) if (o !== ball && !(o.out > 0)) d = Math.min(d, len(o.p[0] - p[0], o.p[1] - p[1], o.p[2] - p[2]));
      return d;
    });
    let free = sp.map((_, i) => i).filter(i => dist[i] >= 5 && i !== ball.lastSpawn);
    if (!free.length) free = sp.map((_, i) => i).filter(i => i !== ball.lastSpawn);
    // falls alles belegt ist: der freieste Punkt
    let pick = free.length ? free[Math.floor(g.random() * free.length)] : 0;
    if (dist[pick] < 2.5) pick = dist.indexOf(Math.max(...dist));
    ball.lastSpawn = pick;
    return sp[pick];
  }

  /** Richtung des Schusses: Blickrichtung oder (Zielhilfe) auf einen Gegner im Kegel, mit Vorhalt. */
  function aimDir(g, b, origin) {
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    let target = null, bestScore = Infinity;
    for (const o of g.balls) {
      if (o === b || o.out || o.prot > 0) continue;
      const dx = o.p[0] - b.p[0], dy = o.p[1] - b.p[1], dz = o.p[2] - b.p[2];
      const dh = Math.hypot(dx, dz);
      const dist = len(dx, dy, dz);
      if (dist > RULES.aimRange || dh < 0.01) continue;
      const cos = (dx * fx + dz * fz) / dh;
      const ang = Math.acos(clamp(cos, -1, 1));
      if (ang > RULES.aimCone) continue;
      if (Math.abs(dy) > dh * 1.2 + 1) continue;
      if (!lineClear(g.map, origin, o.p)) continue;
      const score = ang * 12 + dist;
      if (score < bestScore) { bestScore = score; target = o; }
    }
    let dx, dy, dz;
    if (target) {
      const dist = len(target.p[0] - origin[0], target.p[1] - origin[1], target.p[2] - origin[2]);
      const t = dist / RULES.shotSpeed;
      const lead = b.bot ? 0.6 + g.random() * 0.4 : 0.85;
      dx = target.p[0] + target.v[0] * t * lead - origin[0];
      dz = target.p[2] + target.v[2] * t * lead - origin[2];
      dy = target.p[1] + Math.max(-4, target.v[1]) * t * 0.5 - origin[1] + 0.5 * RULES.shotGravity * t * t;
    } else {
      dx = fx; dz = fz; dy = 0.05;
    }
    if (b.bot) {
      const err = BOT_SKILL[b.bot].aimErr;
      const a = Math.atan2(dx, dz) + (g.random() * 2 - 1) * err;
      const h = Math.hypot(dx, dz);
      dx = Math.sin(a) * h; dz = Math.cos(a) * h;
      dy += (g.random() * 2 - 1) * err * h * 0.5;
    }
    const l = len(dx, dy, dz);
    return [dx / l, dy / l, dz / l];
  }

  function fire(g, b) {
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    const origin = [b.p[0] + fx * 0.55, b.p[1] + 0.15, b.p[2] + fz * 0.55];
    // nicht durch eine Wand direkt vor dem Ball schießen
    if (!lineClear(g.map, b.p, origin)) origin.splice(0, 3, b.p[0], b.p[1] + 0.15, b.p[2]);
    const d = aimDir(g, b, origin);
    const shot = { key: b.id + '#' + g.nextShot++, owner: b.id, color: b.color, p: origin, v: d.map(x => x * RULES.shotSpeed), life: RULES.shotLife };
    g.shots.push(shot);
    b.fireCd = RULES.fireCooldown + (b.bot ? BOT_SKILL[b.bot].fireExtra * (0.5 + g.random()) : 0);
    emit(g, { t: 'shot', id: b.id, key: shot.key, p: origin.slice(), v: shot.v.slice() });
  }

  function hitBall(g, target, by, dir, power = 1) {
    const h = Math.hypot(dir[0], dir[2]) || 1;
    const k = (RULES.knockBase + RULES.knockPerWumms * target.wumms) * power;
    target.v[0] += dir[0] / h * k;
    target.v[2] += dir[2] / h * k;
    target.v[1] = Math.max(target.v[1], 0) + (RULES.knockUp + 0.03 * target.wumms) * power;
    target.wumms += Math.round(RULES.wummsPerHit * power);
    target.stun = RULES.stun;
    target.charge = 0;
    target.lastHitBy = by ? by.id : null;
    target.lastHitT = g.time;
    if (by) by.hits++;
  }

  function knockOut(g, b) {
    if (g.mode === 'race') {
      b.out = 0.8 + g.random() * 0.6; b.falls++;
      emit(g, { t: 'fall', id: b.id, by: null, p: b.p.slice() });
      return;
    }
    b.out = RULES.respawnDelay;
    const by = b.lastHitBy != null && g.time - b.lastHitT < RULES.creditTime ? g.balls.find(o => o.id === b.lastHitBy) : null;
    if (g.authority) scoreFall(g, b.id, by ? by.id : null);
    emit(g, { t: 'fall', id: b.id, by: by && by !== b ? by.id : null, p: b.p.slice() });
  }

  /** Punkte für einen Absturz (nur wer entscheidet: solo/Gastgeber). */
  function scoreFall(g, id, byId) {
    const b = g.balls.find(o => o.id === id);
    if (!b) return;
    const by = byId != null && byId !== id ? g.balls.find(o => o.id === byId) : null;
    b.falls++; b.score--;
    if (by) { by.score++; by.kos++; }
    if (b.ctrl === 'remote') b.wumms = 0;
  }

  /** Schuss aus dem Netz übernehmen (Mitspieler oder Computer-Ball des Gastgebers). */
  function addShot(g, { key, owner, p, v, age = 0 }) {
    if (g.shots.some(s => s.key === key)) return;
    const o = g.balls.find(b => b.id === owner);
    const s = { key, owner, color: o ? o.color : '#ffffff', p: p.slice(), v: v.slice(), life: RULES.shotLife };
    g.shots.push(s);
    // Laufzeit im Netz nachholen (höchstens 0,15 s), damit der Schuss nicht hinterherhinkt
    if (age > 0) for (let t = 0; t < Math.min(age, 0.15); t += RULES.dt) {
      s.v[1] -= RULES.shotGravity * RULES.dt;
      s.p[0] += s.v[0] * RULES.dt; s.p[1] += s.v[1] * RULES.dt; s.p[2] += s.v[2] * RULES.dt;
    }
  }
  const removeShot = (g, key) => { g.shots = g.shots.filter(s => s.key !== key); };

  /** Treffer, den der Gastgeber gemeldet hat: beim Besitzer des Balls wirkt der Stoß, sonst nur die Anzeige. */
  function applyHit(g, { victim, by, dir, w, key, p }) {
    const b = g.balls.find(o => o.id === victim);
    if (key) removeShot(g, key);
    if (!b) return;
    if (b.ctrl !== 'remote' && b.out <= 0) {
      b.wumms = Math.max(0, w - RULES.wummsPerHit);
      hitBall(g, b, g.balls.find(o => o.id === by) || null, dir);
    } else {
      b.wumms = w;
    }
    emit(g, { t: 'hit', id: victim, by, p: p || b.p.slice(), w, net: true });
  }

  function respawn(g, b) {
    if (g.mode === 'race') {
      // Rennen: am zuletzt durchfahrenen Tor (oder am Start) weiter, Blick zum nächsten Tor
      const last = g.gates[b.gate - 1];
      let sp = last ? last.spawn : b.home;
      // Platz frei? Sonst leicht versetzt (zwei Bälle am selben Punkt schubsen sich weg)
      for (const [ox, oz] of [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]]) {
        const q = [sp[0] + ox, sp[1], sp[2] + oz];
        if (!g.balls.some(o => o !== b && o.out <= 0 && len(o.p[0] - q[0], o.p[1] - q[1], o.p[2] - q[2]) < 1.1) &&
          groundAt(g.map, q[0], q[1], q[2], 1)) { sp = q; break; }
      }
      const nx = g.gates[Math.min(b.gate, g.gates.length - 1)];
      b.p = sp.slice(); b.v = [0, 0, 0];
      // Blick in Fahrtrichtung des letzten Tors (am Start: Startrichtung der Strecke)
      b.face = last ? last.yaw : g.map.def.startYaw != null ? g.map.def.startYaw : Math.atan2(nx.p[0] - sp[0], nx.p[2] - sp[2]);
      b.wumms = 0; b.stun = 0; b.prot = b.finish != null ? 1e9 : 1; b.lastHitBy = null; b.charge = 0;
      if (b.ai) { b.ai.path = null; b.ai.repath = 0; }
      emit(g, { t: 'spawn', id: b.id });
      return;
    }
    const sp = respawnPoint(g, b);
    b.p = sp.slice(); b.v = [0, 0, 0];
    b.face = Math.atan2(-sp[0], -sp[2]);
    b.wumms = 0; b.stun = 0; b.prot = RULES.protect; b.lastHitBy = null; b.charge = 0;
    if (b.ai) { b.ai.path = null; b.ai.repath = 0; }
    emit(g, { t: 'spawn', id: b.id });
  }

  /** Ein Ball, ein Schritt. inp: { mx, mz (Welt, Länge ≤ 1), jump (gedrückt seit letztem Schritt), fire (gehalten), aim? (Blickwinkel) } */
  function stepBall(g, b, inp, dt) {
    const R = RULES;
    if (b.out > 0) {
      b.out -= dt;
      if (b.out <= 0 && g.phase === 'play') respawn(g, b);
      return;
    }
    b.prot = Math.max(0, b.prot - dt);
    b.stun = Math.max(0, b.stun - dt);
    b.fireCd -= dt;
    const playing = g.phase === 'play';
    b.inp = playing ? [inp.mx || 0, inp.mz || 0] : [0, 0];
    moveBall(g, b, inp, dt, e => emit(g, e));

    if (playing && inp.fire && b.fireCd <= 0) fire(g, b);
    if (playing && g.mode === 'race' && b.finish == null) checkGate(g, b);
    if (b.p[1] < g.map.killY) {
      if (playing) knockOut(g, b);
      else { b.out = 1e9; b.v = [0, 0, 0]; }   // nach Spielende zählt nichts mehr
    }
  }

  /**
   * Reine Bewegung eines Balls: Lenken, Schwung, Hüpfen, Kollision mit der Karte. say(e) meldet Ereignisse
   * (null = still). Wird auch für die Vorausberechnung fremder Bälle im Mehrspieler benutzt.
   */
  function moveBall(g, b, inp, dt, say) {
    const R = RULES;
    const playing = g.phase === 'play';
    let mx = playing ? inp.mx || 0 : 0, mz = playing ? inp.mz || 0 : 0;
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    const ctrl = (b.stun > 0 ? 0.3 : 1) * (b.bot ? BOT_SKILL[b.bot].speed : 1);
    const mm = Math.min(1, m);
    const sp = Math.hypot(b.v[0], b.v[2]);
    // Lenkrichtung zur Fahrtrichtung: 1 = gleich, −1 = entgegen
    const along = sp > 0.5 && mm > 0.05 ? (b.v[0] * mx + b.v[2] * mz) / (sp * mm) : 1;
    // Schwung: länger voller Ausschlag in Fahrtrichtung lädt auf → weniger Rollwiderstand, höheres Tempo
    if (b.ground && mm > 0.92 && along > 0.85) b.charge = Math.min(1, b.charge + dt / R.chargeTime);
    else if (b.ground || mm < 0.5) b.charge = Math.max(0, b.charge - dt * (along < 0.5 ? R.chargeLossTurn : R.chargeLoss));
    // Gegensteuern: entgegen der Fahrt greift der Ball deutlich stärker (Bremsen/Wenden bei hohem Tempo)
    const counter = sp > 1.5 ? 1 + R.counterGrip * clamp((0.6 - along) / 1.6, 0, 1) * Math.min(1, sp / 6) : 1;
    const P = b.bot ? R.bot : R;
    // auf einer Klebefläche: kaum Tempo (≈ 3 m/s), kein Anfahrschub, kein Schwung
    const gb0 = b.ground && b.groundBox != null ? g.map.boxes[b.groundBox] : null;
    const sticky = !!(gb0 && gb0.sticky);
    if (sticky) b.charge = 0;
    const boost = b.ground && !sticky ? 1 + P.startBoost * Math.max(0, 1 - sp / P.startBoostSpeed) : 1;
    const acc = (b.ground ? P.accelGround * boost : P.accelAir) * ctrl * counter;
    b.v[0] += mx * acc * dt;
    b.v[2] += mz * acc * dt;
    const drag = sticky ? R.stickyDrag : b.ground ? (m > 0.1 ? P.dragGround * (1 - R.chargeDrag * b.charge) : P.dragGroundIdle) : R.dragAir;
    const f = Math.exp(-drag * dt);
    b.v[0] *= f; b.v[2] *= f;
    b.v[1] -= R.gravity * dt;

    // Blickrichtung: Zielwinkel (Computer) oder Bewegungsrichtung
    const want = inp.aim != null ? inp.aim : m > 0.2 ? Math.atan2(mx, mz) : null;
    if (want != null) {
      const d = angDiff(b.face, want);
      b.face += clamp(d, -R.turnRate * dt, R.turnRate * dt);
    }

    // Hüpfen mit kurzem Puffer und Kanten-Nachsicht
    if (playing && inp.jump) b.jumpBuf = R.jumpBuffer;
    else b.jumpBuf -= dt;
    if (b.jumpBuf > 0 && b.coyote > 0) {
      b.v[1] = Math.max(b.v[1], 0) + R.jumpSpeed;
      // Absprung von einer beweglichen Plattform: deren Tempo mitnehmen
      const jb = b.groundBox != null ? g.map.boxes[b.groundBox] : null;
      if (jb && jb.move) { b.v[0] += jb.vel[0]; b.v[1] += Math.max(0, jb.vel[1]); b.v[2] += jb.vel[2]; }
      b.jumpBuf = 0; b.coyote = 0; b.ground = false;
      if (say) say({ t: 'jump', id: b.id });
    }

    // auf einer beweglichen Plattform: mitfahren
    const gb = b.groundBox != null ? g.map.boxes[b.groundBox] : null;
    if (gb && gb.move) { b.p[0] += gb.delta[0]; b.p[1] += gb.delta[1]; b.p[2] += gb.delta[2]; }
    b.p[0] += b.v[0] * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt;

    // Kollision mit der Karte (zwei Durchgänge, damit Ecken sauber werden)
    const wasGround = b.ground;
    b.ground = false;
    b.groundBox = null;
    for (let it = 0; it < 2; it++) {
      for (const box of g.map.boxes) {
        const hit = sphereBox(b.p[0], b.p[1], b.p[2], R.radius, box);
        if (!hit) continue;
        const n = hit.n;
        b.p[0] += n[0] * hit.d; b.p[1] += n[1] * hit.d; b.p[2] += n[2] * hit.d;
        const vn = b.v[0] * n[0] + b.v[1] * n[1] + b.v[2] * n[2];
        if (box.pad && n[1] > 0.7) {
          b.v[1] = R.padSpeed;
          if (say) say({ t: 'pad', id: b.id, p: b.p.slice() });
          continue;
        }
        if (vn < 0) {
          const bounce = vn < -11 && !box.sticky ? 0.3 : 0;      // nur harte Aufpraller federn (Klebefläche nie)
          b.v[0] -= n[0] * vn * (1 + bounce); b.v[1] -= n[1] * vn * (1 + bounce); b.v[2] -= n[2] * vn * (1 + bounce);
          if (say && !wasGround && n[1] > 0.55 && vn < -4) say( { t: 'land', id: b.id, s: -vn });
          if (say && n[1] < 0.55 && vn < -5) say( { t: 'bump', id: b.id, s: -vn });
        }
        if (n[1] > 0.55) {
          // Landung auf einer Klebefläche: bleibt sofort stehen
          if (box.sticky && !wasGround) { b.v[0] *= 0.1; b.v[2] *= 0.1; }
          b.ground = true; b.gn = n; b.groundBox = box.i;
        }
      }
    }
    if (b.ground) b.coyote = R.coyote; else b.coyote -= dt;

    // Drehung des Balls (nur für die Darstellung): Rollen ohne Rutschen
    b.spin[0] += b.v[2] * dt / R.radius;
    b.spin[2] -= b.v[0] * dt / R.radius;
  }

  /** Vorausberechnung: Ball-Kopie s einen Schritt bewegen, ohne Ereignisse, Schüsse oder Tore. */
  function simBall(g, s, inp, dt) {
    s.stun = Math.max(0, (s.stun || 0) - dt);
    moveBall(g, s, inp, dt, null);
  }

  /** Rennen: nächstes Tor durchfahren? Das letzte Tor ist das Ziel. */
  function checkGate(g, b) {
    const gt = g.gates[b.gate];
    if (!gt || len(b.p[0] - gt.p[0], b.p[1] - gt.p[1], b.p[2] - gt.p[2]) > gt.r) return;
    b.gate++;
    if (b.gate >= g.gates.length) {
      b.finish = g.time;
      b.prot = 1e9;           // im Ziel: nicht mehr treffbar
      emit(g, { t: 'finish', id: b.id, time: b.finish });
    } else {
      emit(g, { t: 'gate', id: b.id, n: b.gate, p: gt.p.slice() });
    }
  }

  /** Rennen vorbei? Alle Menschen im Ziel, 30 s nach dem ersten Menschen im Ziel oder Zeitlimit. */
  function raceOver(g) {
    const humans = g.balls.filter(b => !b.bot && !b.gone);
    const done = humans.filter(b => b.finish != null);
    if (done.length && g.firstFinish == null) g.firstFinish = g.time;
    if (humans.length && done.length === humans.length) return true;
    return g.firstFinish != null && g.time - g.firstFinish > RULES.raceGrace;
  }

  function collideBalls(g) {
    const r2 = RULES.radius * 2;
    for (let i = 0; i < g.balls.length; i++) {
      const a = g.balls[i];
      if (a.out > 0) continue;
      for (let j = i + 1; j < g.balls.length; j++) {
        const b = g.balls[j];
        if (b.out > 0) continue;
        const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], dz = b.p[2] - a.p[2];
        const d = len(dx, dy, dz);
        if (d >= r2 || d < 1e-6) continue;
        const nx = dx / d, ny = dy / d, nz = dz / d;
        // Fremd gerechnete Bälle (Mitspieler) bewegt nur ihr Besitzer; jeder schiebt seinen eigenen.
        const ma = a.ctrl !== 'remote', mb = b.ctrl !== 'remote';
        if (!ma && !mb) continue;
        const push = (r2 - d) / 2;
        if (ma) { a.p[0] -= nx * push; a.p[1] -= ny * push; a.p[2] -= nz * push; }
        if (mb) { b.p[0] += nx * push; b.p[1] += ny * push; b.p[2] += nz * push; }
        const rv = (b.v[0] - a.v[0]) * nx + (b.v[1] - a.v[1]) * ny + (b.v[2] - a.v[2]) * nz;
        if (rv >= 0) continue;
        const j2 = -rv * 0.85;            // elastisch mit etwas Verlust
        if (ma) { a.v[0] -= nx * j2; a.v[1] -= ny * j2; a.v[2] -= nz * j2; }
        if (mb) { b.v[0] += nx * j2; b.v[1] += ny * j2; b.v[2] += nz * j2; }
        if (-rv > 5) {
          // kräftiger Rempler zählt als Treffer für den Schnelleren
          const va = a.v[0] * nx + a.v[2] * nz, vb = -(b.v[0] * nx + b.v[2] * nz);
          const [hitter, victim] = va < vb ? [a, b] : [b, a];
          victim.lastHitBy = hitter.id; victim.lastHitT = g.time;
          emit(g, { t: 'bump', id: victim.id, s: -rv, p: [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2, (a.p[2] + b.p[2]) / 2] });
        }
      }
    }
  }

  function stepShots(g, dt) {
    const R = RULES;
    const keep = [];
    for (const s of g.shots) {
      s.life -= dt;
      s.v[1] -= R.shotGravity * dt;
      const sl = len(s.v[0], s.v[1], s.v[2]);
      const dir = [s.v[0] / sl, s.v[1] / sl, s.v[2] / sl];
      const travel = sl * dt;
      const wall = raycast(g.map, s.p, dir, travel + R.shotRadius);
      const maxT = wall ? Math.max(0, wall.t - R.shotRadius) : travel;
      // Treffer auf Bälle entlang des Wegs
      let hitBall_ = null, hitT = maxT;
      for (const b of g.balls) {
        if (b.id === s.owner || b.out > 0) continue;
        const ox = b.p[0] - s.p[0], oy = b.p[1] - s.p[1], oz = b.p[2] - s.p[2];
        const t = clamp(ox * dir[0] + oy * dir[1] + oz * dir[2], 0, maxT);
        const cx = s.p[0] + dir[0] * t - b.p[0], cy = s.p[1] + dir[1] * t - b.p[1], cz = s.p[2] + dir[2] * t - b.p[2];
        if (cx * cx + cy * cy + cz * cz <= (R.radius + R.shotRadius) ** 2 && t <= hitT) { hitT = t; hitBall_ = b; }
      }
      s.p = [s.p[0] + dir[0] * hitT, s.p[1] + dir[1] * hitT, s.p[2] + dir[2] * hitT];
      if (hitBall_) {
        if (hitBall_.prot > 0) {
          emit(g, { t: 'shield', id: hitBall_.id, p: s.p.slice() });
        } else if (g.authority) {
          const by = g.balls.find(o => o.id === s.owner);
          hitBall(g, hitBall_, by, s.v);
          emit(g, { t: 'hit', id: hitBall_.id, by: s.owner, p: s.p.slice(), w: hitBall_.wumms, key: s.key, dir: s.v.slice() });
        } else {
          // Mitspieler: Treffer entscheidet der Gastgeber; hier verschwindet die Kugel nur
          emit(g, { t: 'poof', p: s.p.slice(), color: s.color });
        }
        continue;
      }
      if (wall) { emit(g, { t: 'poof', p: s.p.slice(), color: s.color }); continue; }
      if (s.life <= 0 || s.p[1] < g.map.killY) continue;
      keep.push(s);
    }
    g.shots = keep;
  }

  // ---------- Computer-Bälle ----------
  function probeGround(g, x, y, z) {
    const gr = groundAt(g.map, x, y + 0.6, z, 3.5);
    return gr && gr.y > y - 3 ? gr : null;
  }

  /** Flugzeit eines Sprungs bis zur Höhe dy über dem Absprung. */
  function airTime(dy) {
    const v = RULES.jumpSpeed, gr = RULES.gravity;
    const disc = v * v - 2 * gr * Math.min(dy, v * v / (2 * gr) - 0.05);
    return (v + Math.sqrt(Math.max(0, disc))) / gr;
  }
  /** Zeit, bis ein Ball mit Steiggeschwindigkeit vy um drop Meter tiefer ist (drop < 0: höher). */
  function fallTime(drop, vy) {
    const gr = RULES.gravity;
    const disc = vy * vy + 2 * gr * drop;
    return disc < 0 ? vy / gr : (vy + Math.sqrt(disc)) / gr;
  }

  function botInput(g, b, dt) {
    const ai = b.ai;
    const inp = { mx: 0, mz: 0, jump: false, fire: false, aim: null };
    if (b.out > 0 || g.phase !== 'play') return inp;
    const nav = g.map.nav;
    const skill = BOT_SKILL[b.bot];

    // Ziel: nächster sichtbarer oder naher Gegner
    ai.repath -= dt;
    if (ai.repath <= 0 || !ai.path) {
      ai.repath = 0.5 + g.random() * 0.3;
      let tgt = null, best = Infinity;
      for (const o of g.balls) {
        if (o === b || o.out > 0) continue;
        const d = len(o.p[0] - b.p[0], (o.p[1] - b.p[1]) * 2, o.p[2] - b.p[2]) + (o.prot > 0 ? 10 : 0);
        if (d < best) { best = d; tgt = o; }
      }
      ai.target = tgt ? tgt.id : null;
      const from = nearestNode(nav, b.p);
      let goal = null;
      if (g.mode === 'race') {
        const gt = g.gates[b.gate];
        if (gt) goal = nearestNode(nav, gt.spawn, 1);
      } else if (tgt && tgt.ground) goal = nearestNode(nav, tgt.p);
      if (!goal && ai.wander) goal = ai.wander;
      if (!goal || (ai.stuck > 1.5)) {
        ai.wander = nav.nodes[Math.floor(g.random() * nav.nodes.length)];
        goal = ai.wander; ai.stuck = 0;
      }
      // in der Luft nur neu planen, wenn der Weg zu Ende ist (z. B. vom Sprungfeld unter einem Tor abgehoben)
      ai.path = from && (b.ground || !ai.path || !ai.path.length) ? findPath(nav, from, goal) : ai.path;
      if (ai.path && ai.path.length === 0 && goal === ai.wander) ai.wander = null;
    }
    const tgt = ai.target != null ? g.balls.find(o => o.id === ai.target) : null;

    // Fortschritt prüfen (steckt fest?)
    const moved = Math.hypot(b.p[0] - ai.lastP[0], b.p[2] - ai.lastP[2]);
    ai.stuck = moved < 1.2 * dt ? ai.stuck + dt : Math.max(0, ai.stuck - dt * 0.5);
    ai.lastP = b.p.slice();

    let dirX = 0, dirZ = 0, edgeType = 'walk', next = null;
    // Wegpunkt erreicht?
    while (ai.path && ai.path.length) {
      next = ai.path[0];
      const dx = next.node.p[0] - b.p[0], dz = next.node.p[2] - b.p[2];
      // erst als erreicht zählen, wenn der Ball dort aufliegt (sonst fliegt er beim Springen weiter)
      if (b.ground && Math.hypot(dx, dz) < 0.9 && Math.abs(next.node.p[1] - b.p[1]) < 1.0) { ai.path.shift(); next = null; continue; }
      // vom Sprungfeld abgehoben: weiter zum Ziel des Sprungfelds
      if (next.node.pad && !b.ground && b.v[1] > 12 && b.p[1] > next.node.p[1] + 0.3) { ai.path.shift(); next = null; if (!ai.path.length) ai.repath = 0; continue; }
      break;
    }
    const fight = g.mode !== 'race' && tgt && tgt.prot <= 0 && len(tgt.p[0] - b.p[0], tgt.p[1] - b.p[1], tgt.p[2] - b.p[2]) < 14 &&
      Math.abs(tgt.p[1] - b.p[1]) < 2.5 && lineClear(g.map, b.p, tgt.p);
    if (next) {
      const dx = next.node.p[0] - b.p[0], dz = next.node.p[2] - b.p[2];
      const d = Math.hypot(dx, dz) || 1;
      dirX = dx / d; dirZ = dz / d; edgeType = next.type;
    } else if (g.mode === 'race' && g.gates[b.gate]) {
      // Weg zu Ende: direkt durchs Tor
      const gt = g.gates[b.gate];
      const dx = gt.spawn[0] - b.p[0], dz = gt.spawn[2] - b.p[2];
      const d = Math.hypot(dx, dz);
      if (d > 0.3) { dirX = dx / d; dirZ = dz / d; }
    }
    if (fight && b.ground && (!next || next.type === 'walk')) {
      // Im Kampf: seitlich umkreisen und Abstand halten
      const dx = tgt.p[0] - b.p[0], dz = tgt.p[2] - b.p[2];
      const d = Math.hypot(dx, dz) || 1;
      const toward = d > 9 ? 0.8 : d < 5 ? -0.6 : 0;
      dirX = dx / d * toward + (-dz / d) * ai.strafe * 0.8;
      dirZ = dz / d * toward + (dx / d) * ai.strafe * 0.8;
      if (g.random() < dt * 0.4) ai.strafe *= -1;
    }
    let mag = Math.hypot(dirX, dirZ);
    if (mag > 0) { dirX /= mag; dirZ /= mag; }

    // Sicherheit: nicht über die Kante rollen, außer beim Springen/Sprungfeld
    if (b.ground && mag > 0) {
      const ahead = probeGround(g, b.p[0] + dirX * 1.1, b.p[1], b.p[2] + dirZ * 1.1);
      if (!ahead && edgeType === 'walk') {
        // andere Richtung suchen
        let found = false;
        for (const rot of [0.6, -0.6, 1.2, -1.2, 2, -2, Math.PI]) {
          const c = Math.cos(rot), s = Math.sin(rot);
          const x = dirX * c - dirZ * s, z = dirX * s + dirZ * c;
          if (probeGround(g, b.p[0] + x * 1.3, b.p[1], b.p[2] + z * 1.3)) { dirX = x; dirZ = z; found = true; break; }
        }
        if (!found) { dirX = -b.v[0]; dirZ = -b.v[2]; }
        if (fight) ai.strafe *= -1;
      } else if (!ahead && edgeType === 'jump') {
        // an der Kante: nur mit genug Anlauf springen, sonst erst zurück
        const dh = Math.hypot(next.node.p[0] - b.p[0], next.node.p[2] - b.p[2]);
        const along = b.v[0] * dirX + b.v[2] * dirZ;
        const roomBehind = probeGround(g, b.p[0] - dirX * 1.6, b.p[1], b.p[2] - dirZ * 1.6);
        const dyN = next.node.p[1] - b.p[1];
        // abwärts reicht oft Abrollen über die Kante; nur springen, wenn das nicht bis zum Ziel trägt
        if (dyN < -0.5 && along * fallTime(-dyN, 0) + 0.6 >= dh) { /* einfach weiterrollen */ }
        else if (along * airTime(dyN) + 1.2 >= dh || !roomBehind) inp.jump = true;
        else ai.backup = 0.3;
      }
      // Bremsen, wenn der Schwung zur Kante trägt
      const sp = Math.hypot(b.v[0], b.v[2]);
      if (sp > 3 && edgeType === 'walk') {
        const vx = b.v[0] / sp, vz = b.v[2] / sp;
        if (!probeGround(g, b.p[0] + vx * (0.8 + sp * 0.25), b.p[1], b.p[2] + vz * (0.8 + sp * 0.25))) { dirX = -vx; dirZ = -vz; }
      }
      // Absprung, sobald die Flugzeit bei jetzigem Tempo genau bis zum Ziel reicht
      if (next && edgeType === 'jump') {
        const dh = Math.hypot(next.node.p[0] - b.p[0], next.node.p[2] - b.p[2]);
        const along = b.v[0] * dirX + b.v[2] * dirZ;
        if (next.node.p[1] - b.p[1] > -0.5 && along > 2.2 && dh <= along * airTime(next.node.p[1] - b.p[1]) + 0.2) inp.jump = true;
      }
      if (ai.stuck > 0.6 && mag > 0) inp.jump = true;
    }
    // Abgrund unter sich (z. B. nach Treffer): zur nächsten Fläche lenken
    if (!b.ground && b.v[1] < 0 && !probeGround(g, b.p[0], b.p[1] - 1, b.p[2])) {
      const n = nearestNode(nav, b.p, 1);
      if (n) {
        const dx = n.p[0] - b.p[0], dz = n.p[2] - b.p[2];
        const d = Math.hypot(dx, dz) || 1;
        dirX = dx / d; dirZ = dz / d;
      }
    }
    inp.mx = dirX; inp.mz = dirZ;
    // Bewegliche Plattform: warten, bis sie an der richtigen Stelle steht (auf ihr: mitfahren und stillhalten)
    const mvBox = next && next.when != null ? g.map.boxes[next.mv] : null;
    if (mvBox && b.ground && Math.abs(mvBox.s - next.when) > 0.12) {
      // Stelle halten, ohne über die Kante zu rollen (Geschwindigkeit ist relativ zur Unterlage)
      inp.mx = clamp(-b.v[0] * 0.6, -1, 1); inp.mz = clamp(-b.v[2] * 0.6, -1, 1);
      inp.jump = false;
      ai.stuck = 0;
    } else if (ai.backup > 0 && b.ground && next) {
      // Anlauf holen: kurz vom Rand weg
      ai.backup -= dt;
      inp.mx = -dirX; inp.mz = -dirZ;
    } else if (next && b.ground && edgeType === 'jump') {
      // Anlauf: nur so schnell, wie der Sprung braucht
      const dh = Math.hypot(next.node.p[0] - b.p[0], next.node.p[2] - b.p[2]);
      const dyN = next.node.p[1] - b.p[1];
      const want = clamp(dh / (dyN < -0.5 ? fallTime(-dyN, 0) + 0.25 : airTime(dyN)), 3, 8.5);
      const ex = dirX * want - b.v[0], ez = dirZ * want - b.v[2];
      const l = Math.hypot(ex, ez);
      const k = l > 1 ? 1 / l : 1;
      inp.mx = ex * k; inp.mz = ez * k;
    } else if (next && !b.ground && (edgeType !== 'walk' || b.v[1] < -1)) {
      // In der Luft: so lenken, dass der Ball genau am Wegpunkt landet
      const t = Math.max(0.15, fallTime(b.p[1] - next.node.p[1], b.v[1]));
      const ex = (next.node.p[0] - b.p[0]) / t - b.v[0], ez = (next.node.p[2] - b.p[2]) / t - b.v[2];
      const l = Math.hypot(ex, ez);
      const k = l > 1.5 ? 1 / l : 1 / 1.5;
      inp.mx = ex * k; inp.mz = ez * k;
    }

    // Schießen (im Rennen nur auf Gegner grob in Fahrtrichtung, ohne sich umzudrehen)
    if (b.finish != null) { inp.mx = 0; inp.mz = 0; return inp; }
    if (tgt && tgt.prot <= 0) {
      const dx = tgt.p[0] - b.p[0], dz = tgt.p[2] - b.p[2];
      const d = Math.hypot(dx, dz);
      const ahead = g.mode !== 'race' || (d < 14 && Math.abs(angDiff(Math.atan2(dirX, dirZ), Math.atan2(dx, dz))) < 0.9);
      if (ahead && d < 22 && lineClear(g.map, b.p, tgt.p)) {
        inp.aim = Math.atan2(dx, dz);
        ai.fireWait -= dt;
        if (ai.fireWait <= 0 && Math.abs(angDiff(b.face, inp.aim)) < 0.25) inp.fire = true;
      } else {
        ai.fireWait = Math.max(ai.fireWait, skill.react);
      }
    }
    return inp;
  }

  // ---------- Schritt ----------
  /** inputs: Map/Objekt id → Eingabe. Rechnet so viele feste Schritte, wie in dt passen (Rest bleibt in g.acc). */
  function update(g, inputs, dt) {
    g.acc = (g.acc || 0) + Math.min(dt, 0.1);
    while (g.acc >= RULES.dt) {
      g.acc -= RULES.dt;
      // Stand vor dem Schritt merken: die Anzeige blendet zwischen den festen Schritten über (siehe blend)
      for (const b of g.balls) b.pp = b.p.slice();
      for (const m of g.map.movers) m.cp = m.c.slice();
      tick(g, inputs);
      // „jump“ gilt nur für den ersten Schritt nach dem Drücken
      for (const k in inputs) if (inputs[k]) inputs[k].jump = false;
    }
  }

  /**
   * Nur für die Anzeige: Bälle und bewegliche Plattformen zwischen vorletztem und letztem Schritt überblenden
   * (Anteil g.acc / dt). Ohne das bewegt sich der Ball je Bild mal einen, mal zwei Schritte weit (z. B. bei 90 Hz:
   * 1-1-2), was ruckelt. blend(g, true) vor dem Zeichnen, blend(g, false) danach stellt den echten Stand wieder her.
   */
  function blend(g, on) {
    const a = Math.min(1, (g.acc || 0) / RULES.dt);
    for (const b of g.balls) {
      if (on) {
        b.pReal = b.p;
        if (b.pp && Math.abs(b.p[0] - b.pp[0]) + Math.abs(b.p[1] - b.pp[1]) + Math.abs(b.p[2] - b.pp[2]) < 3)
          b.p = b.pp.map((v, k) => v + (b.pReal[k] - v) * a);
      } else if (b.pReal) { b.p = b.pReal; b.pReal = null; }
    }
    for (const m of g.map.movers) {
      if (on) { m.cReal = m.c; if (m.cp) m.c = m.cp.map((v, k) => v + (m.cReal[k] - v) * a); }
      else if (m.cReal) { m.c = m.cReal; m.cReal = null; }
    }
  }

  function tick(g, inputs) {
    const dt = RULES.dt;
    g.step++;
    // Plattform-Uhr; clockRate: Mitspieler gleichen sich dem Gastgeber an (siehe net.js), sonst 0
    const clockDt = dt * (1 + g.clockRate);
    g.clock += clockDt;
    if (g.map.movers.length) setMovers(g.map, g.clock, dt);
    if (g.phase === 'count') {
      g.countdown -= clockDt;      // so starten auch alle gleichzeitig
      if (g.countdown <= 0) { g.phase = 'play'; emit(g, { t: 'go' }); }
    } else if (g.phase === 'play') {
      g.time += dt;
      if (g.time >= g.duration || (g.mode === 'race' && raceOver(g))) { g.phase = 'over'; emit(g, { t: 'over' }); }
    }
    for (const b of g.balls) {
      if (b.ctrl === 'remote') continue;
      const inp = b.ai ? botInput(g, b, dt) : (inputs[b.id] || {});
      stepBall(g, b, inp, dt);
    }
    collideBalls(g);
    stepShots(g, dt);
  }

  /** Abstand bis zum nächsten Tor (für die Rangliste im Rennen). */
  function toGo(g, b) {
    const gt = g.gates[Math.min(b.gate, g.gates.length - 1)];
    return gt ? len(b.p[0] - gt.p[0], b.p[1] - gt.p[1], b.p[2] - gt.p[2]) : 0;
  }
  /** Rangliste. Kampf: Punkte, dann Abschüsse, dann weniger Abstürze. Rennen: Zielzeit, dann Fortschritt. */
  const ranking = g => g.balls.slice().sort(g.mode === 'race'
    ? (a, b) => (a.finish == null) - (b.finish == null) || (a.finish != null ? a.finish - b.finish : 0) ||
      b.gate - a.gate || toGo(g, a) - toGo(g, b)
    : (a, b) => b.score - a.score || b.kos - a.kos || a.falls - b.falls);

  let MAPS_REF = typeof MAPS !== 'undefined' ? MAPS : null;
  return {
    RULES, BOT_SKILL, COLORS, create, update, tick, blend, simBall, ranking, toGo, addShot, removeShot, applyHit, scoreFall, atOtherTimes, setClock,
    buildMap, raycast, groundAt, lineClear, findPath, nearestNode, sphereBox,
    _setMaps(m) { MAPS_REF = m; },
  };
})();

if (typeof module !== 'undefined') module.exports = Engine;
