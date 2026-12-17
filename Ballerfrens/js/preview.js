// Vorschaubilder der Karten für die Kartenauswahl: Schrägansicht von oben auf Canvas 2D (ohne WebGL).
// Quader mit hellen Kanten, Tore als Ringe (golden = Ziel), Sprungfelder gelb, bewegliche Plattformen mit ihrem Weg.
const Preview = (() => {
  const SKY_TOP = '#1d1233', SKY_BOTTOM = '#3a2760';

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
  const mul = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const rgb = (c, k = 1, add = 0) => `rgb(${c.map(v => Math.round(Math.min(255, v * k + add))).join(',')})`;

  /** Kamera (orthografisch): Blick schräg von oben. */
  function camera(yaw, elev) {
    const ce = Math.cos(elev), se = Math.sin(elev);
    const f = [Math.sin(yaw) * ce, -se, Math.cos(yaw) * ce];      // in die Szene
    const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    return { f, r, u: u.map(x => -x) };
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const FACES = [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]];

  /** Ecken eines Quaders (mit Versatz für bewegliche Plattformen). */
  function corners(b, off) {
    const R = rotation(b.yaw || 0, b.pitch || 0, b.roll || 0);
    const out = {};
    for (const [ax, sg] of FACES) {
      const n = [0, 0, 0]; n[ax] = sg;
      const ua = (ax + 1) % 3, va = (ax + 2) % 3;
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
        const l = [0, 0, 0];
        l[ax] = sg * b.h[ax]; l[ua] = u * b.h[ua]; l[va] = v * b.h[va];
        const w = mul(R, l);
        return [b.c[0] + w[0] + off[0], b.c[1] + w[1] + off[1], b.c[2] + w[2] + off[2]];
      });
      out[ax * 2 + (sg > 0 ? 0 : 1)] = { n: mul(R, n), pts };
    }
    return out;
  }

  /** Stellung einer beweglichen Plattform zur Zeit t (wie in der Spiellogik). */
  const moverS = (m, t) => Math.max(-1, Math.min(1, 1.35 * Math.sin(2 * Math.PI * (t / m.period + (m.phase || 0)))));

  /**
   * Karte auf ein Canvas zeichnen (w, h in CSS-Pixeln); t = Zeit für bewegliche Plattformen.
   * opts.hi = [von, bis): diese Quader hervorheben (Strecken-Editor).
   */
  function draw(canvas, def, t = 0, opts = {}) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || 320, h = canvas.clientHeight || 180;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Blickrichtung: Rennstrecken in Fahrtrichtung, Arenen schräg
    const yaw = def.previewYaw != null ? def.previewYaw : def.mode === 'race' ? (def.startYaw || 0) + Math.PI * 0.25 : Math.PI * 0.25;
    const cam = camera(yaw, def.mode === 'race' ? 0.95 : 0.8);
    const proj = p => [dot(p, cam.r), -dot(p, cam.u)];

    // Ausschnitt an die Karte anpassen (Grundstellung, alle Ecken)
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const b of def.boxes) {
      for (const s of b.move ? [-1, 1] : [0]) {
        const off = b.move ? b.move.axis.map(x => x * s) : [0, 0, 0];
        for (const f of Object.values(corners(b, off))) for (const p of f.pts) {
          const [x, y] = proj(p);
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
    }
    // opts.frame: Ausschnitt festhalten (Editor beim Ziehen der Regler) – wird nur größer, nie kleiner
    const fr = opts.frame;
    if (fr) {
      if (fr.w === w && fr.h === h && fr.minX != null) {
        minX = Math.min(minX, fr.minX); maxX = Math.max(maxX, fr.maxX); minY = Math.min(minY, fr.minY); maxY = Math.max(maxY, fr.maxY);
      }
      Object.assign(fr, { w, h, minX, maxX, minY, maxY });
    }
    const pad = 12;
    const k = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
    const ox = (w - (maxX - minX) * k) / 2 - minX * k, oy = (h - (maxY - minY) * k) / 2 - minY * k;
    const S = p => { const [x, y] = proj(p); return [x * k + ox, y * k + oy]; };

    // Hintergrund
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, SKY_TOP); g.addColorStop(1, SKY_BOTTOM);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Flächen sammeln und von hinten nach vorn zeichnen
    const light = [0.45, 0.85, 0.3];
    const polys = [];
    const hi = opts.hi;
    def.boxes.forEach((b, bi) => {
      const off = b.move ? b.move.axis.map(x => x * moverS(b.move, t)) : [0, 0, 0];
      const col = hex(b.col), lit = hi && bi >= hi[0] && bi < hi[1];
      for (const f of Object.values(corners(b, off))) {
        if (dot(f.n, cam.f) >= -0.01) continue;      // abgewandt
        const depth = f.pts.reduce((s, p) => s + dot(p, cam.f), 0) / 4;
        const shade = 0.5 + 0.5 * Math.max(0, dot(f.n, light)) + 0.08 * f.n[1];
        const fill = rgb(col, shade, (b.pad ? 40 : 0) + (lit ? 55 : 0));
        polys.push({ depth, pts: f.pts.map(S), fill: b.glass ? fill.replace('rgb(', 'rgba(').replace(')', ',0.22)') : fill,
          edge: lit ? '#ffd56b' : b.glass ? 'rgba(220,235,255,0.35)' : rgb(col, 0.55, 115), lit });
      }
      if (b.move) {
        // Weg der beweglichen Plattform
        const a = S(b.c.map((v, i) => v + b.move.axis[i] * -1 + (i === 1 ? b.h[1] : 0)));
        const z = S(b.c.map((v, i) => v + b.move.axis[i] + (i === 1 ? b.h[1] : 0)));
        polys.push({ depth: dot(b.c, cam.f) + 50, line: [a, z] });
      }
    });
    polys.sort((a, b) => b.depth - a.depth);
    ctx.lineJoin = 'round';
    for (const p of polys) {
      if (p.line) continue;
      ctx.beginPath();
      p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = p.fill;
      ctx.fill();
      ctx.strokeStyle = p.edge;
      ctx.lineWidth = p.lit ? Math.max(1.6, k * 0.16) : Math.max(0.6, k * 0.08);
      ctx.stroke();
    }
    // Wege beweglicher Plattformen (gestrichelt, obenauf)
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(255, 190, 120, .85)';
    ctx.lineWidth = 1.2;
    for (const p of polys) if (p.line) { ctx.beginPath(); ctx.moveTo(...p.line[0]); ctx.lineTo(...p.line[1]); ctx.stroke(); }
    ctx.setLineDash([]);

    // Tore
    (def.gates || []).forEach((gt, i, arr) => {
      const last = i === arr.length - 1;
      const fx = Math.sin(gt.yaw), fz = Math.cos(gt.yaw);
      ctx.beginPath();
      for (let j = 0; j <= 24; j++) {
        const a = j / 24 * Math.PI * 2, r = gt.r * 0.85;
        const p = [gt.p[0] + fz * Math.cos(a) * r, gt.p[1] + Math.sin(a) * r, gt.p[2] - fx * Math.cos(a) * r];
        const [x, y] = S(p);
        j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = last ? '#ffd56b' : 'rgba(116, 255, 191, .9)';
      ctx.lineWidth = Math.max(1.2, k * 0.25);
      ctx.stroke();
    });
    // Start (Rennen): kleine Fahne
    if (def.mode === 'race' && def.spawns.length) {
      const [x, y] = S(def.spawns[0]);
      ctx.fillStyle = '#f1ecfa';
      ctx.fillRect(x - 0.5, y - 12, 1.5, 12);
      ctx.fillStyle = '#7bd389';
      ctx.beginPath(); ctx.moveTo(x + 1, y - 12); ctx.lineTo(x + 9, y - 9); ctx.lineTo(x + 1, y - 6); ctx.fill();
    }
  }

  /** Merkmale einer Karte für die Kartenauswahl. */
  function features(def) {
    const f = { pads: 0, movers: 0, lifts: 0, ferries: 0, gates: (def.gates || []).length, length: 0, spawns: def.spawns.length };
    for (const b of def.boxes) {
      if (b.pad) f.pads++;
      if (b.move) { f.movers++; if (Math.abs(b.move.axis[1]) > 0.5) f.lifts++; else f.ferries++; }
    }
    if (def.length) f.length = def.length;
    else if (def.gates) {
      let prev = def.spawns[0];
      for (const g of def.gates) { f.length += Math.hypot(g.p[0] - prev[0], g.p[2] - prev[2]); prev = g.p; }
    }
    return f;
  }

  return { draw, features };
})();
