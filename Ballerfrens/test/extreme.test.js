// Node-Test der Extrem-Strecken: node test/extreme.test.js
// Ein Testpilot fährt jede Strecke wie ein geübter Mensch: folgt der Fahrlinie (def.line aus dem Baukasten), springt an
// Kanten, misst Lücken und Landeflächen aus und wählt das Tempo passend, bremst vor Kurven und Knicken auf schmalen
// Balken, steuert im Flug auf die Landestelle und hüpft in den markierten Abschnitten (Hüpfer so eingeteilt, dass der
// letzte Absprung vor der Lücke passt). Geprüft wird:
//   1. mit Anlauf und Hüpfen kommt er ins Ziel (höchstens ein Sturz – nach dem Neustart am Tor muss es klappen),
//   2. ohne Anlauf (nie schneller als 9 m/s, normales Rolltempo ohne Schwung) scheitert er,
//   3. auf Hasensprung und Wolkenstiege scheitert er auch ohne Hüpfen (nur voller Schwung reicht dort nicht).
const MAPS = require('../js/maps.js'); global.MAPS = MAPS;
const Engine = require('../js/engine.js'); Engine._setMaps(MAPS);
function fly(map, b, dir, vh) {
  // Landepunkt eines Sprungs jetzt (Absprung 9 m/s, in der Luft +11 m/s² Schub); Flugzeit nach Höhe der Landung
  let dy = 0, res = null;
  for (let it = 0; it < 3; it++) {
    const disc = 81 - 44 * dy;
    if (disc < 0) return null;
    const T = (9 + Math.sqrt(disc)) / 22, d = vh * T + 0.5 * 11 * T * T;
    const g1 = Engine.groundAt(map, b.p[0] + dir[0] * (d - 1.0), b.p[1] + 2.5, b.p[2] + dir[1] * (d - 1.0), 8);
    const g2 = Engine.groundAt(map, b.p[0] + dir[0] * (d + 1.5), b.p[1] + 2.5, b.p[2] + dir[1] * (d + 1.5), 8);
    if (!g1 || !g2 || Math.abs(g1.y - g2.y) > 1.5) return null;
    const ndy = g1.y - (b.p[1] - 0.5);
    if (Math.abs(ndy - dy) < 0.1) return g1;
    dy = ndy; res = g1;
  }
  return res;
}
function drive(id, opts = {}) {
  const def = MAPS.byId(id);
  const g = Engine.create({ mapId: id, players: [{ id: 'me', name: 'x' }], seed: 1 });
  const map = g.map, line = def.line;
  g.phase = 'play';
  const b = g.balls[0];
  let seg = 0, falls = 0, maxV = 0, wasOut = false, log = [];
  const T = opts.time || 240;
  for (let i = 0; i < T * 120; i++) {
    if (b.out > 0) { if (!wasOut) { falls++; log.push(`Sturz bei Tor ${b.gate} (${b.p.map(v => v.toFixed(0)).join(',')})`); } wasOut = true; Engine.tick(g, {}); continue; }
    if (wasOut) { wasOut = false; // Neustart am Tor: Linienabschnitt neu suchen
      let bd = 1e9; line.forEach((q, k) => { const d = Math.hypot(q[0] - b.p[0], q[2] - b.p[2]) + Math.abs(q[1] - b.p[1]); if (d < bd) { bd = d; seg = Math.max(0, k - 1); } }); }
    // Abschnitt weiterschalten
    while (seg < line.length - 2) {
      const a = line[seg], c = line[seg + 1];
      const ux = c[0] - a[0], uz = c[2] - a[2], L = Math.hypot(ux, uz) || 1e-6;
      if (((b.p[0] - a[0]) * ux + (b.p[2] - a[2]) * uz) / L >= L - 0.05) seg++; else break;
    }
    const a = line[seg], c = line[seg + 1];
    let ux = c[0] - a[0], uz = c[2] - a[2]; const L = Math.hypot(ux, uz) || 1e-6; ux /= L; uz /= L;
    const t = (b.p[0] - a[0]) * ux + (b.p[2] - a[2]) * uz;
    const side = (b.p[0] - a[0]) * uz - (b.p[2] - a[2]) * ux;     // >0 rechts? egal: Vorzeichen konsistent
    const vh = Math.hypot(b.v[0], b.v[2]); maxV = Math.max(maxV, vh);
    // Lookahead entlang der Linie
    let la = 1.5 + vh * 0.12, k = seg, px = a[0] + ux * t, pz = a[2] + uz * t;
    while (la > 0) {
      const q = line[k + 1]; if (!q) break;
      const dd = Math.hypot(q[0] - px, q[2] - pz);
      if (dd >= la || k >= line.length - 2) { const f = Math.min(1, la / (dd || 1)); px += (q[0] - px) * f; pz += (q[2] - pz) * f; break; }
      la -= dd; px = q[0]; pz = q[2]; k++;
    }
    let mx = px - b.p[0], mz = pz - b.p[2];
    // Querabweichung dämpfen: seitliche Geschwindigkeit herausnehmen
    const vs = b.v[0] * uz - b.v[2] * ux;
    mx -= uz * vs * 0.12; mz += ux * vs * 0.12;
    const m = Math.hypot(mx, mz) || 1; mx /= m; mz /= m;
    let jump = false;
    // Lücke voraus: Landefläche ausmessen und das passende Tempo ansteuern (nicht über kleine Inseln hinwegfliegen)
    let vt = Infinity, aim = null;
    const hopHere0 = opts.hop === undefined ? a[3] : opts.hop;
    if (b.ground && !hopHere0) {
      const pts = [];
      let kk = seg, qx = a[0] + ux * t, qz = a[2] + uz * t;
      for (let s = 0; s < 26 && kk < line.length - 1; s += 0.3) {
        const q = line[kk + 1]; let dx = q[0] - qx, dz = q[2] - qz; const dd = Math.hypot(dx, dz);
        if (dd < 0.3) { kk++; qx = q[0]; qz = q[2]; continue; }
        qx += dx / dd * 0.3; qz += dz / dd * 0.3;
        const gq = Engine.groundAt(map, qx, b.p[1] + 1.8, qz, 7);
        pts.push({ s, x: qx, z: qz, ok: !!gq && gq.y > b.p[1] - 6.5, y: gq ? gq.y : -99 });
      }
      const i0 = pts.findIndex(q => !q.ok);
      if (i0 > 0) {
        const i1 = pts.findIndex((q, i) => i > i0 && q.ok);
        if (i1 > 0) {
          let i2 = i1; while (i2 + 1 < pts.length && pts[i2 + 1].ok && Math.abs(pts[i2 + 1].y - pts[i1].y) < 0.6) i2++;
          const s0 = pts[i0].s, s1 = pts[i1].s, s2 = pts[i2].s, dyl = pts[i1].y - (b.p[1] - 0.5);
          const want = Math.min(s1 + 1.2 + Math.max(0, dyl) * 1.5, (s1 + Math.min(s2, s1 + 5)) / 2) - s0 + 0.4;
          // Flugweite ≈ v·T + 3,7 (T je nach Höhenunterschied der Landung)
          const T = (9 + Math.sqrt(Math.max(1, 81 - 44 * Math.max(-20, dyl)))) / 22;
          vt = Math.max(4, (want - 0.5 * 11 * T * T * 0.6) / T);
          const dist = s0;
          const sa = s0 + want - 0.4; const pa = pts.reduce((m, q) => Math.abs(q.s - sa) < Math.abs(m.s - sa) ? q : m, pts[i1]);
          aim = [pa.x, pa.y, pa.z];
          if (vh > vt + 0.8 && dist < 2 + vh * 0.4) { mx = -b.v[0] / vh; mz = -b.v[2] / vh; }
        }
      }
    }
    // Kurve voraus: vorher abbremsen
    if (b.ground && vh > 10) {
      const reach = 2 + vh * vh / 120;
      let acc = 0, kk = seg, turn = false;
      while (kk < line.length - 2 && acc < reach) {
        const p0 = line[kk], p1 = line[kk + 1], p2 = line[kk + 2];
        acc += Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
        const d1 = Math.atan2(p1[0] - p0[0], p1[2] - p0[2]), d2 = Math.atan2(p2[0] - p1[0], p2[2] - p1[2]);
        let dd = Math.abs(d2 - d1) % (2 * Math.PI); if (dd > Math.PI) dd = 2 * Math.PI - dd;
        if (dd > 0.9 && Math.hypot(p2[0] - p1[0], p2[2] - p1[2]) > 1) { turn = true; break; }
        kk++;
      }
      if (turn) { mx = -b.v[0] / vh; mz = -b.v[2] / vh; }
    }
    // schmal voraus? dann Tempo herausnehmen (wie ein Mensch, der vor einem Balken bremst)
    if (b.ground && vh > 9) {
      let narrow = false, veryNarrow = false;
      for (let s = 1; s <= 3 + vh * 0.35 && !narrow; s += 1) {
        const qx = b.p[0] + ux * s, qz = b.p[2] + uz * s;
        const mid = Engine.groundAt(map, qx, b.p[1] + 0.5, qz, 1.5);
        if (!mid) continue;
        const l = Engine.groundAt(map, qx + uz * 0.7, b.p[1] + 0.5, qz - ux * 0.7, 1.5), r = Engine.groundAt(map, qx - uz * 0.7, b.p[1] + 0.5, qz + ux * 0.7, 1.5);
        if (!l || !r) narrow = true;
        const l2 = Engine.groundAt(map, qx + uz * 0.55, b.p[1] + 0.5, qz - ux * 0.55, 1.5), r2 = Engine.groundAt(map, qx - uz * 0.55, b.p[1] + 0.5, qz + ux * 0.55, 1.5);
        if (!l2 || !r2) veryNarrow = true;
      }
      // Knick im Linienverlauf auf den nächsten Metern?
      let bend = 0, acc2 = 0, k2 = seg;
      while (k2 < line.length - 2 && acc2 < 4 + vh * 0.4) {
        const p0 = line[k2], p1 = line[k2 + 1], p2 = line[k2 + 2];
        acc2 += Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
        if (Math.hypot(p2[0] - p1[0], p2[2] - p1[2]) > 0.5) {
          let dd = Math.abs(Math.atan2(p2[0] - p1[0], p2[2] - p1[2]) - Math.atan2(p1[0] - p0[0], p1[2] - p0[2])) % (2 * Math.PI);
          if (dd > Math.PI) dd = 2 * Math.PI - dd;
          bend = Math.max(bend, dd);
        }
        k2++;
      }
      if (narrow && (vh > (opts.cap || 14) || veryNarrow && bend > 0.2 && vh > 9)) { mx = -b.v[0] / vh; mz = -b.v[2] / vh; }
    }
    if (b.ground) {
      const dir = vh > 1 && (b.v[0] * ux + b.v[2] * uz) / vh > 0.9 ? [b.v[0] / vh, b.v[2] / vh] : [ux, uz];
      const ahead = 0.35 + vh * 0.025;
      const gAhead = Engine.groundAt(map, b.p[0] + dir[0] * ahead, b.p[1] + 0.3, b.p[2] + dir[1] * ahead, 2.2);
      const gSteer = Engine.groundAt(map, b.p[0] + mx * ahead, b.p[1] + 0.3, b.p[2] + mz * ahead, 2.2);
      if (!gAhead && !gSteer) jump = true;              // Kante (in Fahrt- und in Lenkrichtung kein Boden)
      const hopHere = opts.hop === undefined ? a[3] : opts.hop;
      b.airTarget = null;
      if (hopHere && vh > 3) {
        // Abstand zur nächsten Kante voraus
        let De = 40;
        for (let s = 0.4; s < 40; s += 0.4) if (!Engine.groundAt(map, b.p[0] + dir[0] * s, b.p[1] + 0.3, b.p[2] + dir[1] * s, 2.2)) { De = s; break; }
        const T = 0.82, lo = vh * T - 3.7, hi = vh * T + 3.7;
        const f = De < 40 && fly(map, b, dir, vh);
        if (f && f.y > b.p[1] - 6 && De < hi + 1) jump = true;           // Sprung über die Lücke
        else if (De >= 40) jump = true;
        else {
          // Hüpfer so einteilen, dass der letzte Absprung in dem Bereich liegt, aus dem der Flug die Lücke schafft;
          // nur den jetzigen Hüpfer kürzen, spätere voll (Tempo wächst je vollem Hüpfer um ≈ 4,5 m/s)
          let Dl = null;
          for (let s = De; s < De + 40; s += 0.4) if (Engine.groundAt(map, b.p[0] + dir[0] * s, b.p[1] + 2.5, b.p[2] + dir[1] * s, 8)) { Dl = s; break; }
          let pick = null;
          // n + 1 Hüpfer bis zum letzten Absprung; Bereich der möglichen Absprungstellen [short, full] gegen den
          // Bereich, aus dem der Flug die Lücke schafft [from, to]
          const plan = (De, Dl, v) => {
            for (let n = 0; n <= 6; n++) {
              let full = 0, short = 0, v2 = v, h0 = 0;
              for (let k = 0; k <= n; k++) { const h = v2 * T + 3.7; if (!k) h0 = h; full += h; short += Math.max(1, v2 * T - 3.7); v2 += 4.5; }
              const from = Dl + 1.5 - (v2 * T + 2.7), to = De - 0.3, P = Math.min(full, to);
              if (P >= Math.max(short, from)) return { P, full, h0 };
            }
            return null;
          };
          if (Dl != null) {
            const h0 = hi, nv = vh + 4.5;
            // voller Hüpfer, wenn danach noch ein Plan aufgeht (Tempo zuerst aufbauen)
            const after = De - h0 > 0.5 && plan(De - h0, Dl - h0, nv);
            const direct = De - h0 <= 0.3 && h0 >= Dl + 1.5;
            if (after || direct) pick = h0;
            else { const p = plan(De, Dl, vh); if (p) pick = Math.max(lo, p.h0 * p.P / p.full); }
          }
          if (Dl == null) pick = null;                 // keine Landefläche voraus: nicht weiterhüpfen
          else if (pick == null) pick = hi;
          if (pick != null) jump = true, aim = [a[0] + ux * (t + pick), b.p[1] - 0.5, a[2] + uz * (t + pick)];
        }
      }
      // Mauer voraus
      const w = Engine.raycast(map, [b.p[0], b.p[1] - 0.2, b.p[2]], [dir[0], 0, dir[1]], 0.9 + vh * 0.06);
      if (w && Math.abs(w.box.up[1]) > 0.9) jump = true;
    }
    // in der Luft: nicht über das Ziel (kurz vor der Kante) hinausfliegen – Stick loslassen
    if (!b.ground && b.airTarget != null) {
      const vy = b.v[1], h = b.p[1] - b.airY, gr = 22;
      const tr = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * gr * h))) / gr;
      const done = (b.p[0] - b.air0[0]) * b.airDir[0] + (b.p[2] - b.air0[2]) * b.airDir[1];
      const vf = b.v[0] * b.airDir[0] + b.v[2] * b.airDir[1];
      if (done + vf * tr + 0.5 * 11 * tr * tr > b.airTarget) { mx *= 0; mz *= 0; }
    }
    if (b.ground && jump) b.aim = aim;
    if (!b.ground && b.aim) {
      // Flugbahn zum Zielpunkt steuern: benötigte Horizontalgeschwindigkeit bis zur Landung
      const vy = b.v[1], h = b.p[1] - 0.5 - b.aim[1];
      const tr = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * 22 * h))) / 22;
      if (tr > 0.05) {
        const nx = (b.aim[0] - b.p[0]) / tr, nz = (b.aim[2] - b.p[2]) / tr;
        let ax = (nx - b.v[0]) / (11 * tr * 0.5), az = (nz - b.v[2]) / (11 * tr * 0.5);
        const am = Math.hypot(ax, az); if (am > 1) { ax /= am; az /= am; }
        mx = ax; mz = az;
        if (Math.hypot(mx, mz) < 0.12) { const f = 0.12 / (Math.hypot(mx, mz) || 1); mx = (mx || ux) * f; mz = (mz || uz) * f; }
      }
    }
    if (opts.vmax && vh > opts.vmax) { const f = 0.15 / (Math.hypot(mx, mz) || 1); mx *= f; mz *= f; }
    Engine.tick(g, { me: { mx, mz, jump } });
    if (b.finish != null) return { ok: true, time: b.finish, falls, maxV, log };
  }
  return { ok: false, gate: b.gate, falls, maxV, log };
}
const assert = (c, msg) => { if (!c) { console.error('FEHLER:', msg); process.exitCode = 1; } };
const extremes = MAPS.list.filter(m => m.extreme);
assert(extremes.length === 6, 'sechs Extrem-Strecken');
for (const d of extremes) {
  assert(d.noNav && d.line && d.line.length > 10, d.id + ': ohne Wegenetz, mit Fahrlinie');
  assert(!MAPS.forMode('race', false).includes(d), d.id + ': nicht im Mehrspieler');
  const best = drive(d.id, {});
  const slow = drive(d.id, { hop: 0, vmax: 9, time: 120 });
  const noHop = drive(d.id, { hop: 0, time: 150 });
  console.log(d.id.padEnd(9), 'mit Hüpfen', best.ok ? best.time.toFixed(1) + ' s, ' + best.falls + ' Sturz/Stürze, bis ' + best.maxV.toFixed(0) + ' m/s' : 'NICHT im Ziel (Tor ' + best.gate + ')',
    '| ohne Hüpfen', noHop.ok ? noHop.time.toFixed(1) + ' s' : 'Tor ' + noHop.gate, '| ohne Anlauf', slow.ok ? slow.time.toFixed(1) + ' s' : 'Tor ' + slow.gate);
  assert(best.ok && best.falls <= 1, d.id + ': mit Anlauf und Hüpfen schaffbar');
  assert(!slow.ok, d.id + ': ohne Anlauf darf es nicht reichen');
  if (d.id === 'bunny' || d.id === 'stairs') assert(!noHop.ok, d.id + ': ohne Hüpfen darf es nicht reichen');
}
