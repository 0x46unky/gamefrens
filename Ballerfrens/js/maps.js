// Karten: schwebende Plattformen aus Quadern und Rampen über einem Abgrund.
// Maße in Metern, y zeigt nach oben. Ein Ball hat 0,5 m Radius und springt etwa 1,8 m hoch.
const MAPS = (() => {
  const C = {
    center: '#8f80c4', north: '#5fb3a6', east: '#c48fb8', south: '#d0a865', west: '#7d9fd6',
    tower: '#a9bd6a', ramp: '#a99bd8', stone: '#e08a7a', wall: '#6b5b9e', pad: '#ffd84a', mover: '#ff9e5e',
    sticky: '#8fdc4a', tube: '#6fb6d9', glass: '#cfe6ff',
  };

  /** Flache Plattform: Mitte (cx, cz), Oberkante top, halbe Breite hx/hz. */
  const plat = (cx, top, cz, hx, hz, col, thick = 1.2) =>
    ({ c: [cx, top - thick / 2, cz], h: [hx, thick / 2, hz], yaw: 0, pitch: 0, col });

  /** Quader von Unterkante bis Oberkante (Mauer, Podest). */
  const block = (cx, bottom, top, cz, hx, hz, col) =>
    ({ c: [cx, (top + bottom) / 2, cz], h: [hx, (top - bottom) / 2, hz], yaw: 0, pitch: 0, col });

  /**
   * Rampe: Oberseite läuft von a nach b (je [x, y, z]), Breite w. ea/eb: Überstand hinter a bzw. hinter b (entlang
   * der Schräge). Wo eine Rampe an eine Plattform stößt, setzt fitRamps die Enden genau auf die Kante.
   */
  function ramp(a, b, w, col, thick = 0.6, ea = 0.3, eb = 0.3, roll = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const flat = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, flat);
    const len = Math.hypot(flat, dy);
    // Oberseite durch a–b: Mitte um halbe Dicke entlang der gekippten Normale absenken, um den Überstand verschieben
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    let n = [-sy * sp, cp, -cy * sp];
    const u = [sy * cp, sp, cy * cp];
    // seitliche Neigung: Oberseite dreht um die Linie a–b
    if (roll) { const cr = Math.cos(roll), sr = Math.sin(roll), x = [cy, 0, -sy]; n = n.map((v, k) => -sr * x[k] + cr * v); }
    const t = thick / 2, sh = (eb - ea) / 2;
    return {
      c: [0, 1, 2].map(k => (a[k] + b[k]) / 2 - n[k] * t + u[k] * sh),
      h: [w / 2, t, len / 2 + (ea + eb) / 2], yaw, pitch, roll, col,
      rp: { a: a.slice(), b: b.slice(), w, thick, roll },
    };
  }

  /**
   * Rampenanschlüsse glätten: Stößt ein Rampenende an eine flache Plattform (Höhe ±0,25 m, Kante bis 1,6 m entfernt),
   * wird es genau auf deren Kante und Oberkante gesetzt – ohne Überstand (sonst Lippe über der Plattform, davor
   * eine Stufe). Trifft die Rampe schräg auf die Kante, endet sie dort, wo sie die Kante zuerst berührt, und eine
   * flache Anschlussplatte auf Plattformhöhe füllt den Keil bis zur Kante. Freie Enden behalten 0,3 m Überstand.
   */
  function fitRamps(boxes) {
    const flats = boxes.filter(b => !b.pitch && !b.roll && !b.rp && !b.move && !b.pad && !b.glass);
    const inside = (b, x, z) => {
      const dx = x - b.c[0], dz = z - b.c[2], s = Math.sin(b.yaw || 0), c = Math.cos(b.yaw || 0);
      return Math.abs(c * dx - s * dz) <= b.h[0] + 1e-6 && Math.abs(s * dx + c * dz) <= b.h[2] + 1e-6;
    };
    // Kante entlang e + u·t: kurz dahinter auf der Plattform, kurz davor nicht; nächste an t0 (Suche ±range)
    const edgeT = (f, x, z, ux, uz, t0, range, need) => {
      const at = t => inside(f, x + ux * t, z + uz * t);
      for (let i = 0; i <= range * 100; i++) {
        for (const t of i ? [t0 + i / 100, t0 - i / 100] : [t0]) if (at(t + 0.01) && !at(t - 0.01) && at(t + need)) return t;
      }
      return null;
    };
    const landings = [];
    const attach = (e, o, w) => {
      let ux = e[0] - o[0], uz = e[2] - o[2];
      const l = Math.hypot(ux, uz) || 1;
      ux /= l; uz /= l;
      const rx = uz, rz = -ux;          // quer zur Rampe
      let best = null;
      for (const f of flats) {
        const top = f.c[1] + f.h[1];
        if (Math.abs(top - e[1]) > 0.25) continue;
        const t = edgeT(f, e[0], e[2], ux, uz, 0, 1.6, 0.4);
        if (t == null) continue;
        const score = Math.abs(t) + Math.abs(top - e[1]);
        if (!best || score < best.score) best = { score, f, t, top };
      }
      if (!best) return null;
      // über die Rampenbreite: wo erreicht jede Spur die Kante?
      const ts = [];
      for (let k = 0; k <= 40; k++) {
        const sd = (k / 40 - 0.5) * w;
        const t = edgeT(best.f, e[0] + rx * sd, e[2] + rz * sd, ux, uz, best.t, 1.5, 0.05);
        if (t != null) ts.push(t);
      }
      const tmin = Math.min(best.t, ...ts), tmax = Math.max(best.t, ...ts);
      if (tmax - tmin > 0.02) {
        const len = tmax - tmin + 0.1, mid = tmin + len / 2, th = 0.4;
        landings.push({ c: [e[0] + ux * mid, best.top - th / 2, e[2] + uz * mid], h: [w / 2, th / 2, len / 2],
          yaw: Math.atan2(ux, uz), pitch: 0, col: best.f.col, landing: true });
      }
      return [e[0] + ux * tmin, best.top, e[2] + uz * tmin];
    };
    boxes.forEach((b, i) => {
      if (!b.rp) return;
      const { a, b: z, w, thick, roll } = b.rp;
      const pa = attach(a, z, w), pb = attach(z, a, w);
      const na = pa || a, nb = pb || z;
      const lowA = na[1] < nb[1] - 1e-6, lowB = nb[1] < na[1] - 1e-6;
      // angeschlossen: oben kein Überstand, unten unter der Plattform verschwinden lassen
      const ext = (fit, low) => (fit ? (low ? 0.4 : 0) : 0.3);
      boxes[i] = { ...b, ...ramp(na, nb, w, b.col, thick, ext(pa, lowA), ext(pb, lowB), roll), fitted: [!!pa, !!pb] };
    });
    boxes.push(...landings);
    return boxes;
  }

  /** Sprungfeld: flache Scheibe auf einer Fläche (top), schleudert Bälle nach oben. */
  const pad = (cx, top, cz) => ({ ...block(cx, top - 0.2, top + 0.12, cz, 0.9, 0.9, C.pad), pad: true });

  const park = {
    id: 'park', mode: 'battle',
    name: { de: 'Wolkenpark', en: 'Cloud park' },
    boxes: [
      // Mitte mit Podest und zwei niedrigen Deckungsmauern
      plat(0, 0, 0, 7, 7, C.center, 1.6),
      block(0, 0, 1.1, 0, 2, 2, C.wall),
      block(-4.2, 0, 1.0, -1.5, 0.3, 1.6, C.wall),
      block(4.2, 0, 1.0, 1.5, 0.3, 1.6, C.wall),
      pad(0, 0, 5.4),
      // Osten: Brücke zur Insel, Sprungfeld hinauf zum Turm
      plat(10, 0, 0, 3.2, 1.0, C.ramp, 0.6),
      plat(17, 0, 0, 4, 4, C.east, 1.4),
      pad(17, 0, -2.4),
      plat(17, 6, -10.5, 2.6, 2.6, C.tower, 1.0),
      ramp([15, 6, -12], [4.2, 3, -17.5], 1.5, C.ramp),
      // Westen: Trittsteine, Insel, Treppe aus schwebenden Blöcken nach Nordwest
      plat(-9.2, 0.4, 0.6, 0.75, 0.75, C.stone, 0.8),
      plat(-12.4, 0.8, -0.4, 0.75, 0.75, C.stone, 0.8),
      plat(-18, 1.2, 0, 4, 4, C.west, 1.4),
      plat(-18, 2.3, -6, 1.1, 1.0, C.stone, 0.8),
      plat(-16.8, 3.4, -9.1, 1.1, 1.0, C.stone, 0.8),
      plat(-17, 4.5, -15, 3, 3, C.tower, 1.0),
      ramp([-14.2, 4.5, -15.5], [-4.2, 3, -17], 1.6, C.ramp),
      // Norden: Rampe von der Mitte hinauf, Insel mit Mauer
      ramp([0, 0, -6.8], [0, 3, -14.2], 3, C.ramp),
      plat(0, 3, -18, 4, 4, C.north, 1.4),
      block(0, 3, 4.1, -20.5, 2.2, 0.3, C.wall),
      // Süden: hoch über das Sprungfeld, lange Rampe hinunter zur Ostinsel
      plat(0, 3, 18, 4, 4, C.south, 1.4),
      block(-2, 3, 4.2, 18, 0.3, 1.5, C.wall),
      ramp([4.2, 3, 16.5], [14.2, 0, 3.6], 2, C.ramp),
      // Südwest: kleine Aussichtsplattform, von der Südinsel und der Westinsel erreichbar
      plat(-11, 1.8, 15, 2.2, 2.2, C.stone, 0.8),
      plat(-15.5, 1.5, 8, 1.0, 1.0, C.stone, 0.8),
    ],
    // Startpunkte (Mittelpunkt des Balls)
    spawns: [
      [-4.5, 0.6, -4.5], [4.5, 0.6, 4.5], [4.5, 0.6, -4.5], [-4.5, 0.6, 4.5],
      [17, 0.6, 2], [-18, 1.8, 2], [0, 3.6, -16.5], [0, 3.6, 19.5],
    ],
    killY: -18,
  };

  // ---------- Kampf: Kraterring ----------
  // Acht Plattformen im Kreis (abwechselnd hoch/tief) mit schmalen Brücken, vier Rampen hinab zur Mittelinsel,
  // von dort ein Sprungfeld hinauf zur Aussichtsplattform.
  const crater = (() => {
    const R = 14, boxes = [], spawns = [];
    const pos = (k, r) => [Math.sin(k * Math.PI / 4) * r, Math.cos(k * Math.PI / 4) * r];
    const top = k => (k % 2 ? 1.2 : 0);
    const cols = [C.north, C.east, C.south, C.west];
    for (let k = 0; k < 8; k++) {
      const [x, z] = pos(k, R);
      boxes.push({ ...plat(x, top(k), z, 3.4, 3.4, cols[k % 4]), yaw: k * Math.PI / 4 });
      spawns.push([x, top(k) + 0.6, z]);
      if (k % 2) {
        // kleine Deckung auf den hohen Plattformen
        const [bx, bz] = pos(k, R + 1.8);
        boxes.push({ ...block(bx, top(k), top(k) + 1, bz, 1.4, 0.3, C.wall), yaw: k * Math.PI / 4 });
      }
      // Brücke zur nächsten Plattform
      const k2 = (k + 1) % 8;
      const a = pos(k + 0.32, R), b = pos(k + 0.68, R);
      boxes.push(ramp([a[0], top(k), a[1]], [b[0], top(k2), b[1]], 1.6, C.ramp));
      // Rampen zur Mitte von den tiefen Plattformen
      if (k % 2 === 0) {
        const o = pos(k, R - 3.2), i = pos(k, 3.6);
        boxes.push(ramp([o[0], 0, o[1]], [i[0], -1, i[1]], 2.2, C.ramp));
      }
    }
    boxes.push(plat(0, -1, 0, 4, 4, C.center, 1.6));
    boxes.push(pad(2.3, -1, 2.3));
    boxes.push(plat(-2, 5, -2, 2.5, 2.5, C.tower, 1.0));
    return {
      id: 'crater', mode: 'battle',
      name: { de: 'Kraterring', en: 'Crater ring' },
      boxes, spawns, killY: -18,
    };
  })();

  /** Tor (Checkpoint) über einer Fläche: Mitte des Rings, Blickrichtung (yaw) und Neustartpunkt. */
  const gate = (x, top, z, yaw, r = 2.4) => ({ p: [x, top + 1.7, z], yaw, r, spawn: [x, top + 0.6, z] });

  // ---------- Streckenbaukasten ----------
  // Baut eine Strecke Abschnitt für Abschnitt in Fahrtrichtung. pos ist die Mitte der Vorderkante des zuletzt
  // gebauten Stücks (auf seiner Oberkante y). Richtungen: N = −z, O = +x, S = +z, W = −x.
  const DIRS = { N: [0, -1], O: [1, 0], S: [0, 1], W: [-1, 0] };
  function course(x, y, z, dir, palette = [C.north, C.east, C.south, C.west]) {
    // line: Fahrlinie (Mittelpunkte [x, y, z, hüpfen]) für den Testpiloten der Extrem-Strecken; hop: dort Dauerhüpfen
    // rec: Aufzeichnung der Baukasten-Aufrufe [Name, ...Werte] – daraus macht js/custom.js eine Editor-Strecke
    const c = { boxes: [], gates: [], spawns: [], pos: [x, z], y, dir: DIRS[dir], last: null, n: 0, line: [[x, y, z, 0]], hopOn: 0, rec: [] };
    const right = () => [-c.dir[1], c.dir[0]];
    const yaw = () => Math.atan2(c.dir[0], c.dir[1]);
    const col = () => palette[c.n++ % palette.length];
    const at = (fwd, side = 0) => [c.pos[0] + c.dir[0] * fwd + right()[0] * side, c.pos[1] + c.dir[1] * fwd + right()[1] * side];
    /** Achsparallele Fläche mit Länge (in Fahrtrichtung) und Breite. */
    const slab = (cx, cz, top, len, w, colr, thick = 1.0) => {
      const along = c.dir[0] !== 0;
      return plat(cx, top, cz, along ? len / 2 : w / 2, along ? w / 2 : len / 2, colr, thick);
    };
    const mark = () => c.line.push([c.pos[0], c.y, c.pos[1], c.hopOn]);
    const advance = d => { c.pos = at(d); mark(); };
    /** Fläche mit seitlicher Neigung (Grad, + = rechts tiefer): dreht um die Mittellinie der Oberseite. */
    const tilted = (cx, cz, top, len, w, colr, thick, tilt) => {
      const y = yaw(), r = tilt * Math.PI / 180, cr = Math.cos(r), sr = Math.sin(r);
      const up = [-sr * Math.cos(y), cr, sr * Math.sin(y)];
      return { c: [cx - up[0] * thick / 2, top - up[1] * thick / 2, cz - up[2] * thick / 2], h: [w / 2, thick / 2, len / 2], yaw: y, pitch: 0, roll: r, col: colr };
    };
    /**
     * Rohr aus Segmenten um die Achse (Boden auf Fahrthöhe, Innenradius d/2): n Segmente rundum, gebaut werden die von
     * Winkel k0 bis k1 (0 = Boden); glass(k) = halbdurchsichtig (Dach). Steigung dy über die Länge.
     */
    const pipe = (len, d, dy, n, k0, k1, glass) => {
      const r = d / 2, [ax, az] = at(0), [bx, bz] = at(len);
      const A = [ax, c.y + r, az], B = [bx, c.y + dy + r, bz];
      const y = Math.atan2(bx - ax, bz - az), p = Math.atan2(dy, len);
      const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p);
      const n0 = [-sy * sp, cp, -cy * sp], x = [cy, 0, -sy];
      const wid = 2 * r * Math.tan(Math.PI / n) + 0.12;
      for (let k = k0; k <= k1; k++) {
        const a = k * 2 * Math.PI / n, ca = Math.cos(a), sa = Math.sin(a);
        const nk = n0.map((v, i) => -sa * x[i] + ca * v);           // Innenseite dieses Segments zeigt zur Achse
        const g = glass && glass(k);
        const box = ramp(A.map((v, i) => v - nk[i] * r), B.map((v, i) => v - nk[i] * r), wid, g ? C.glass : C.tube, 0.3, 0, 0, a);
        if (k !== 0) { delete box.rp; box.side = true; }             // nur der Boden schließt an Plattformen an
        box.pipe = true;
        if (g) box.glass = true;
        c.boxes.push(box);
      }
      c.y += dy;
      c.last = { x: (ax + bx) / 2, z: (az + bz) / 2, top: c.y };
      advance(len);
      return c;
    };
    /** Wandsegment von a nach b (Mittellinie der Innenseite), Innenseite zeigt möglichst nach m (zur Achse). */
    const segBox = (a, b, m, wid, thick, col) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), u = d.map(v => v / L);
      const yw = Math.atan2(u[0], u[2]), pt = Math.asin(Math.max(-1, Math.min(1, u[1])));
      const sy = Math.sin(yw), cy = Math.cos(yw), sp = Math.sin(pt), cp = Math.cos(pt);
      const n0 = [-sy * sp, cp, -cy * sp], x0 = [cy, 0, -sy];
      const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
      const rl = Math.atan2(-dot(m, x0), dot(m, n0)), nr = n0.map((v, i) => -Math.sin(rl) * x0[i] + Math.cos(rl) * v);
      return { c: [0, 1, 2].map(i => (a[i] + b[i]) / 2 - nr[i] * thick / 2), h: [wid / 2, thick / 2, L / 2], yaw: yw, pitch: pt, roll: rl, col };
    };
    const TUBE_N = 8, TUBE_GLASS = k => k >= 3 && k <= 5, FUNNEL_LEN = 3.5, FUNNEL_WIDER = 2;
    /** Ring aus 8 Segmenten zwischen zwei Querschnitten (Mitte ca/cb, Radius ra/rb); Innenseite zur Achse. */
    const ring = (ca, cb, ra, rb, n0, x0) => {
      const wid = 2 * Math.max(ra, rb) * Math.tan(Math.PI / TUBE_N) + 0.12;
      for (let k = 0; k < TUBE_N; k++) {
        const an = k * 2 * Math.PI / TUBE_N, m = n0.map((v, i) => -Math.sin(an) * x0[i] + Math.cos(an) * v);
        const pa = ca.map((v, i) => v - m[i] * ra), pb = cb.map((v, i) => v - m[i] * rb);
        const g = TUBE_GLASS(k);
        // Boden als Rampe (schließt per fitRamps an Plattformen an), Wände als freie Segmente
        const box = k === 0 ? ramp(pa, pb, wid, C.tube, 0.3, 0, 0, 0) : { ...segBox(pa, pb, m, wid, 0.3, g ? C.glass : C.tube), side: true };
        if (g) box.glass = true;
        c.boxes.push(box);
      }
    };
    /**
     * Röhre: rundum geschlossen, len lang (entlang der Röhre), Innendurchmesser d, Winkel deg (−85° fast senkrecht hinab bis
     * +30° hinauf) – die ganze Röhre samt Trichter steht in diesem Winkel, ohne Biegung. funnel: davor ein 3,5 m langer
     * Einfahrtstrichter (Öffnung seitlich 2 m weiter, 1 m höher), der versetzte Bälle hineinlenkt. Steiler als −30°: darunter
     * eine Auffangfläche 1,2 m tiefer (der Ball fällt unten aus der Öffnung).
     */
    const tubeBuild = (len, d, deg, funnel, curve = 0) => {
      const from = c.boxes.length;
      try { return tubeBody(len, d, deg, funnel, curve); } finally { for (let i = from; i < c.boxes.length; i++) if (c.boxes[i].col === C.tube || c.boxes[i].glass) c.boxes[i].tube = true; }
    };
    const tubeBody = (len, d, deg, funnel, curve) => {
      const r = d / 2, y = yaw();
      // in Kurven höchstens −60°/+30° (Wendel); curve: ±90°/±180°, + = rechts
      const a = (curve ? Math.max(-60, Math.min(30, deg)) : deg) * Math.PI / 180;
      const mkFrame = (F, yw, pitch) => {
        const sp = Math.sin(pitch), cp = Math.cos(pitch), s1 = Math.sin(yw), c1 = Math.cos(yw);
        const n0 = [-s1 * sp, cp, -c1 * sp];
        return { F, n0, x0: [c1, 0, -s1], t: [s1 * cp, sp, c1 * cp], ax: F.map((v, i) => v + n0[i] * r) };
      };
      const [sx, sz] = at(0), S = mkFrame([sx, c.y, sz], y, a);
      const along = (f, dist) => mkFrame(f.F.map((v, i) => v + f.t[i] * dist), y, a);
      let F0 = S;
      if (funnel) {
        // Öffnung: Rechteck (Breite d + 2·FUNNEL_WIDER, Höhe d + 1) mit ebenem Boden, quer zur Röhrenachse; jedes Segment
        // läuft von seiner Stelle an der Öffnung (Boden Mitte, Ecken, Seitenmitte, Dach) zu seiner Stelle in der Röhre.
        // Die unteren Schrägwände beginnen in den Bodenecken: seitlich versetzte Bälle werden hineingelenkt.
        const Wm = r + FUNNEL_WIDER, H = d + 1, J = along(S, FUNNEL_LEN), lat = S.x0, up = S.n0;
        const side = 2 * r * Math.tan(Math.PI / TUBE_N);
        for (let k = 0; k < TUBE_N; k++) {
          const an = k * 2 * Math.PI / TUBE_N, m = up.map((v, i) => -Math.sin(an) * lat[i] + Math.cos(an) * v);
          const ol = Math.sin(an), ov = -Math.cos(an);                // Lage in der Röhre: seitlich, quer (× r)
          const ml = Math.abs(ol) > 0.01 ? Math.sign(ol) * Wm : 0;
          const mv = ov < -0.01 ? 0 : ov > 0.01 ? H : H / 2;
          const pa = S.F.map((v, i) => v + lat[i] * ml + up[i] * mv);
          const pb = J.F.map((v, i) => v + lat[i] * ol * r + up[i] * (r + ov * r));
          const wid = (k === 0 || k === TUBE_N / 2 ? 2 * Wm : k === TUBE_N / 4 || k === TUBE_N * 3 / 4 ? H : side) + 0.3;
          const g = TUBE_GLASS(k);
          const box = k === 0 ? ramp(pa, pb, wid, C.tube, 0.3, 0, 0, 0) : { ...segBox(pa, pb, m, wid, 0.3, g ? C.glass : C.tube), side: true };
          if (g) box.glass = true;
          c.boxes.push(box);
        }
        F0 = J;
      }
      // gerade im Winkel a oder als Wendel (Kurs dreht gleichmäßig um curve, Steigung bleibt a); len zählt entlang des Bodens
      const frames = [F0];
      if (!curve) frames.push(along(F0, len));
      else {
        const th = Math.abs(curve) * Math.PI / 180, ta = Math.tan(a);
        const Rc = Math.max(len * Math.cos(a) / th, r + 1.5), kk = (curve > 0 ? -1 : 1) / Rc;
        const E0 = F0.F, n = Math.ceil(th / (Math.PI / 12));
        for (let i = 1; i <= n; i++) {
          const sh = Rc * th * i / n, yw = y + kk * sh;
          const F = [E0[0] + (Math.cos(y) - Math.cos(yw)) / kk, E0[1] + sh * ta, E0[2] + (Math.sin(yw) - Math.sin(y)) / kk];
          frames.push(mkFrame(F, yw, a));
        }
      }
      for (let i = 0; i + 1 < frames.length; i++) {
        const fa = frames[i], fb = frames[i + 1];
        for (let k = 0; k < TUBE_N; k++) {
          const an = k * 2 * Math.PI / TUBE_N, ca = Math.cos(an), sa = Math.sin(an);
          const mk = f => f.n0.map((v, j) => -sa * f.x0[j] + ca * v);
          const ma = mk(fa), mb = mk(fb), m = ma.map((v, j) => v + mb[j]);
          const pa = fa.ax.map((v, j) => v - ma[j] * r), pb = fb.ax.map((v, j) => v - mb[j] * r);
          const g = TUBE_GLASS(k), wid = 2 * r * Math.tan(Math.PI / TUBE_N) + 0.12;
          if (Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) < 0.02) continue;
          const box = k === 0 ? ramp(pa, pb, wid, C.tube, 0.3, 0, 0, 0) : { ...segBox(pa, pb, m, wid, 0.3, g ? C.glass : C.tube), side: true };
          if (k === 0 && i > 0 && i + 2 < frames.length) delete box.rp;   // nur Anfang und Ende schließen an
          if (g) box.glass = true;
          c.boxes.push(box);
        }
      }
      const E = frames[frames.length - 1].F;
      const mid = frames.length === 2 ? frames[0].F.map((v, i) => (v + E[i]) / 2) : frames[Math.floor(frames.length / 2)].F;
      c.last = { x: mid[0], z: mid[2], top: mid[1] };
      c.y = E[1];
      // neue Fahrtrichtung nach der Kurve (Vielfache von 90°), weiter am Röhrenende
      for (let q = 0; q < Math.round(Math.abs(curve) / 90); q++) { const rr = right(); c.dir = curve > 0 ? rr : [-rr[0], -rr[1]]; }
      c.pos = [E[0], E[2]]; mark();
      const sa = Math.sin(a);
      if (a < -Math.PI / 6) {
        // Auffangfläche unter der Öffnung (sie zeigt bei steilen Röhren nach unten)
        const open = 2 * r * Math.abs(sa), L = open + 7;
        c.y -= 1.2;
        const [fx, fz] = at(L / 2 - 1);
        // nach einer Kurve kreiselt der Ball oft noch an der Wand und kommt mit Seitentempo heraus: breiter auffangen
        c.boxes.push(slab(fx, fz, c.y, L, d + (curve ? 12 : 4), col(), 1.0));
        c.last = { x: fx, z: fz, top: c.y };
        advance(L - 1);
      }
      return c;
    };
    Object.assign(c, {
      /** Startfläche mit Startaufstellung (8 Plätze in zwei Reihen). */
      start(len = 7, w = 6) {
        const [cx, cz] = at(len / 2);
        c.boxes.push(slab(cx, cz, c.y, len, w, C.center, 1.6));
        for (const f of [1.4, 2.9]) for (const sd of [-1.6, -0.55, 0.55, 1.6]) {
          const [px, pz] = at(f, sd);
          c.spawns.push([px, c.y + 0.6, pz]);
        }
        c.startYaw = yaw();
        c.last = { x: cx, z: cz, top: c.y };
        advance(len);
        return c;
      },
      gap(d) { advance(d); return c; },
      /** Feste Fläche (len lang, w breit), optional dy höher als bisher; tilt: seitliche Neigung in Grad (+ = rechts tiefer). */
      plat(len = 6, w = 4, dy = 0, colr, tilt = 0, extra) {
        c.y += dy;
        const [cx, cz] = at(len / 2);
        c.boxes.push({ ...(tilt ? tilted(cx, cz, c.y, len, w, colr || col(), 1.2, tilt) : slab(cx, cz, c.y, len, w, colr || col(), 1.2)), ...extra });
        c.last = { x: cx, z: cz, top: c.y };
        advance(len);
        return c;
      },
      /** Schmaler Balken. */
      beam(len = 8, w = 1.3, tilt = 0) { return c.plat(len, w, 0, C.stone, tilt); },
      /** Fläche mit niedrigen Mauern quer (drüberhüpfen). */
      hurdles(len = 14, n = 3, w = 4) {
        const start = c.pos.slice();
        c.plat(len, w, 0, C.ramp);
        for (let i = 1; i <= n; i++) {
          const f = len * i / (n + 1);
          const px = start[0] + c.dir[0] * f, pz = start[1] + c.dir[1] * f;
          const along = c.dir[0] !== 0;
          c.boxes.push(block(px, c.y, c.y + 0.7, pz, along ? 0.25 : w / 2, along ? w / 2 : 0.25, C.wall));
        }
        return c;
      },
      /** Rampe um dy hinauf/hinab. */
      ramp(len = 8, dy = 2, w = 3, tilt = 0) {
        const [ax, az] = at(0), [bx, bz] = at(len);
        c.boxes.push(ramp([ax, c.y, az], [bx, c.y + dy, bz], w, C.ramp, 0.6, 0.3, 0.3, tilt * Math.PI / 180));
        c.y += dy;
        advance(len);
        return c;
      },
      /** Trittsteine mit Lücke gap, Höhenschritt dy, seitlich versetzt (zig). */
      stones(n = 3, gap = 1.4, dy = 0, size = 2.4, zig = 1.0) {
        for (let i = 0; i < n; i++) {
          c.pos = at(gap);
          c.y += dy;
          const [cx, cz] = at(size / 2, (i % 2 ? 1 : -1) * zig);
          c.boxes.push(slab(cx, cz, c.y, size, size, C.stone, 0.8));
          c.last = { x: cx, z: cz, top: c.y };
          c.line.push([cx, c.y, cz, c.hopOn]);
          c.pos = at(size);
        }
        return c;
      },
      /** Eckfläche und Abbiegen (side: 'links' | 'rechts'). */
      turn(side, size = 6) {
        const [cx, cz] = at(size / 2);
        c.boxes.push(plat(cx, c.y, cz, size / 2, size / 2, col(), 1.2));
        c.last = { x: cx, z: cz, top: c.y };
        const r = right();
        c.dir = side === 'rechts' ? r : [-r[0], -r[1]];
        c.line.push([cx, c.y, cz, c.hopOn]);
        c.pos = [cx + c.dir[0] * size / 2, cz + c.dir[1] * size / 2];
        mark();
        return c;
      },
      /** Tor über der zuletzt gebauten Fläche. */
      gate(r = 2.4) { c.gates.push(gate(c.last.x, c.last.top, c.last.z, yaw(), r)); return c; },
      /** Sprungfeld am Ende der letzten Fläche, Lücke gap, Landefläche dy höher. */
      pad(gap = 5, dy = 4, landLen = 6, w = 4) {
        const [px, pz] = at(-1.3);
        c.boxes.push(pad(px, c.y, pz));
        advance(gap);
        return c.plat(landLen, w, dy, C.tower);
      },
      /** Fähre: Plattform pendelt über eine Lücke der Länge gap (danach folgt die nächste Fläche). */
      ferry(gap = 12, len = 3, w = 3.5, period = 7, phase = 0) {
        const [cx, cz] = at(gap / 2);
        const amp = (gap - len) / 2 - 0.25;
        c.boxes.push({ ...slab(cx, cz, c.y, len, w, C.mover, 0.6), move: { axis: [c.dir[0] * amp, 0, c.dir[1] * amp], period, phase } });
        advance(gap);
        return c;
      },
      /** Aufzug: Plattform direkt voraus fährt dy hinauf; dahinter geht es oben weiter. */
      lift(dy = 5, size = 3.5, period = 7, phase = 0) {
        advance(0.25);
        const [cx, cz] = at(size / 2);
        c.boxes.push({ ...plat(cx, c.y + dy / 2, cz, size / 2, size / 2, C.mover, 0.6), move: { axis: [0, dy / 2, 0], period, phase } });
        c.y += dy;
        advance(size + 0.25);
        return c;
      },
      /** Schiebeplatte quer zur Fahrt über einer Lücke (gap): erst aufspringen, wenn sie vor einem ist. */
      slider(gap = 6, len = 3, w = 3, side = 2, period = 5, phase = 0) {
        const [cx, cz] = at(gap / 2);
        const r = right();
        c.boxes.push({ ...slab(cx, cz, c.y, len, w, C.mover, 0.6), move: { axis: [r[0] * side, 0, r[1] * side], period, phase } });
        advance(gap);
        return c;
      },
      /** Röhre (siehe tubeBuild); oben halbdurchsichtig. */
      tube(len = 10, d = 3.5, deg = 0, funnel = 0, curve = 0) { return tubeBuild(len, d, deg, funnel, curve); },
      /**
       * Halfpipe: oben offene Rinne (halber 12-Eck-Querschnitt), d = Breite oben. Steigung höchstens 1 : 2 (≈ 27°) – steiler
       * lehnen sich die Wände weit über die Fläche davor.
       */
      halfpipe(len = 12, d = 6, dy = 0) { return pipe(len, d, Math.max(-len / 2, Math.min(len / 2, dy)), 12, -3, 3, null); },
      /** Klebefläche: bremst stark, Landung ohne Rutschen. */
      sticky(len = 6, w = 4, dy = 0) { return c.plat(len, w, dy, C.sticky, 0, { sticky: true }); },
      /** Seitlich versetzen (positiv = rechts): die nächste Fläche beginnt daneben. */
      shift(side) { c.pos = at(0, side); mark(); return c; },
      /** Sprungkette: Inseln (len lang, w breit) hinter den Lücken gaps, je dy höher – Tempo durch Hüpfen aufbauen. */
      hops(gaps, len = 4, w = 3, dy = 0) {
        for (const d of gaps) { advance(d); c.plat(len, w, dy, C.stone); }
        return c;
      },
      /** Schräger Balken: endet side Meter seitlich versetzt (positiv = rechts), Breite w. */
      diag(len, side, w = 1.2) {
        const a = at(0), b = at(len, side);
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        const top = c.y, thick = 0.8;
        // 0,3 m in die Nachbarflächen hinein, damit kein Spalt an den Ecken bleibt
        c.boxes.push({ c: [(a[0] + b[0]) / 2, top - thick / 2, (a[1] + b[1]) / 2], h: [w / 2, thick / 2, l / 2 + 0.3], yaw: Math.atan2(dx, dz), pitch: 0, col: C.stone });
        c.last = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, top };
        c.pos = b; mark();
        return c;
      },
      /** Ab hier Dauerhüpfen (Testpilot) an bzw. aus. */
      hop(on = 1) { c.hopOn = on ? 1 : 0; c.line[c.line.length - 1][3] = c.hopOn; return c; },
      /** Treppe: n Stufen, je len lang und dy höher (dy bis etwa 1,1 m, sonst nur mit Anlauf). */
      steps(n = 4, dy = 0.9, len = 2.5, w = 4) {
        for (let i = 0; i < n; i++) c.plat(len, w, dy, i % 2 ? C.east : C.north);
        return c;
      },
      /** Fläche mit hohen Pfosten abwechselnd links und rechts (Slalom). */
      posts(len = 14, n = 3, w = 5) {
        const start = c.pos.slice();
        c.plat(len, w, 0);
        const along = c.dir[0] !== 0, r = right();
        for (let i = 1; i <= n; i++) {
          const f = len * i / (n + 1), side = (i % 2 ? 1 : -1) * w * 0.2;
          const px = start[0] + c.dir[0] * f + r[0] * side, pz = start[1] + c.dir[1] * f + r[1] * side;
          c.boxes.push(block(px, c.y, c.y + 2.6, pz, along ? 0.35 : w * 0.3, along ? w * 0.3 : 0.35, C.wall));
        }
        return c;
      },
      /** Ziel: letzte Fläche mit goldenem Tor. */
      finish(len = 7, w = 7) {
        c.plat(len, w, 0, C.south);
        c.gates.push(gate(c.last.x, c.last.top, c.last.z, yaw(), 2.8));
        return c;
      },
    });
    // Aufrufe von außen aufzeichnen (innere Aufrufe wie plat() aus steps() nicht)
    let depth = 0;
    for (const k of Object.keys(c)) {
      const f = c[k];
      if (typeof f !== 'function') continue;
      c[k] = (...a) => {
        if (!depth) c.rec.push([k, ...a]);
        depth++;
        try { return f(...a); } finally { depth--; }
      };
    }
    return c;
  }

  // ---------- Rennen: Himmelspfad ----------
  // Lange, gerade Strecke nach Norden: Brücke, Trittsteine, Rampe, Balken, Sprungfeld, Lücken, Zielrampe.
  const skypath = {
    id: 'skypath', mode: 'race', rev: 2,     // Fassung 2: doppelt so lang
    name: { de: 'Himmelspfad', en: 'Sky path' },
    boxes: [
      plat(0, 0, 0, 5, 4, C.center, 1.6),
      plat(0, 0, -9, 2, 5, C.ramp, 0.6),
      plat(0, 0, -18, 4, 4, C.north, 1.4),
      block(-1.8, 0, 1, -16.5, 2.2, 0.3, C.wall),
      block(1.8, 0, 1, -19.5, 2.2, 0.3, C.wall),
      plat(-1.5, 0.6, -25, 1.2, 1.2, C.stone, 0.8),
      plat(0.5, 1.2, -28.7, 1.2, 1.2, C.stone, 0.8),
      plat(-1, 1.8, -32.4, 1.2, 1.2, C.stone, 0.8),
      plat(0, 2.4, -37.5, 4, 3, C.east, 1.4),
      ramp([4, 2.4, -38], [12, 0, -38], 3, C.ramp),
      plat(15, 0, -38, 3, 4, C.south, 1.4),
      plat(15, 0, -48, 0.7, 6, C.stone, 0.6),
      plat(15, 0, -58, 3.5, 4, C.west, 1.4),
      pad(15, 0, -60.5),
      plat(15, 6, -70, 3, 3, C.tower, 1.0),
      ramp([12.2, 6, -70], [2, 3, -70], 2.5, C.ramp),
      plat(-1, 3, -70, 3, 3, C.north, 1.2),
      plat(-1, 3, -77.5, 2, 2, C.stone, 0.8),
      plat(-1, 4, -83.5, 2, 2, C.stone, 0.8),
      ramp([-1, 4, -85.3], [-1, 6, -93.2], 3, C.ramp),
      plat(-1, 6, -97, 4, 4, C.south, 1.4),
    ],
    spawns: [-1.6, -0.55, 0.55, 1.6].flatMap(x => [[x, 0.6, 1], [x, 0.6, 2.5]]),
    startYaw: Math.PI,
    gates: [
      gate(0, 0, -18, Math.PI),
      gate(0, 2.4, -37.5, Math.PI),
      gate(15, 0, -56.5, Math.PI),
      gate(-1, 3, -70, Math.PI),
      gate(-1, 6, -98, Math.PI, 2.8),
    ],
    killY: -14,
  };

  // ---------- Rennen: Turmlauf ----------
  // Vier Runden spiralförmig um einen Turm hinauf, jeder Sprung 0,8 m höher; oben auf dem Turm ist das Ziel.
  const tower = (() => {
    const boxes = [], R = 8, STEP = Math.PI / 6, DY = 0.8, N = 48;     // vier Runden
    const cols = [C.north, C.east, C.south, C.west, C.stone, C.tower];
    const at = i => [Math.sin(i * STEP) * R, Math.cos(i * STEP) * R];
    const tangent = i => Math.atan2(Math.cos(i * STEP), -Math.sin(i * STEP));
    boxes.push(plat(0, 0, 8.5, 3, 2.5, C.center, 1.4));
    const gates = [];
    for (let i = 1; i <= N; i++) {
      const [x, z] = at(i);
      const big = i % 6 === 0;
      boxes.push({ ...plat(x, i * DY, z, big ? 1.9 : 1.3, big ? 1.9 : 1.3, cols[Math.floor(i / 2) % cols.length], 0.8), yaw: i * STEP });
      if (big && i < N) gates.push(gate(x, i * DY, z, tangent(i)));
    }
    const topY = N * DY + 0.8;
    boxes.push(block(0, -8, topY, 0, 3.6, 3.6, C.wall));
    const [lx, lz] = at(N);
    boxes.push(ramp([lx, N * DY, lz - 1.2], [0, topY, 3.2], 2.4, C.ramp));
    gates.push(gate(0, topY, 0, Math.PI, 2.8));
    return {
      id: 'tower', mode: 'race', rev: 2,     // Fassung 2: doppelt so lang
      name: { de: 'Turmlauf', en: 'Tower run' },
      boxes,
      spawns: [-2, -0.7, 0.7, 2].flatMap(x => [[x, 0.6, 7.6], [x, 0.6, 9.6]]),
      gates, killY: -14, startYaw: Math.PI / 2 + 0.35,
      length: Math.round(N * 2 * R * Math.sin(STEP / 2) + 15),     // Weg entlang der Spirale (für die Kartenauswahl)
    };
  })();

  // ---------- Kampf: Säulenwald ----------
  // Vier Felder mit Spalten dazwischen (vier schmale Brücken), Säulen in drei Höhen als Deckung,
  // zwei Sprungfelder hinauf zum Hochsitz über der Mitte.
  const pillars = (() => {
    const boxes = [];
    const cols = [C.north, C.east, C.south, C.west];
    let q = 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        boxes.push(plat(sx * 8.5, 0, sz * 8.5, 7.5, 7.5, cols[q++], 1.6));
        // Säulen: niedrig (überspringbar), mittel, hoch (nur Deckung)
        boxes.push(block(sx * 5, 0, 1.0, sz * 5, 0.8, 0.8, C.stone));
        boxes.push(block(sx * 12, 0, 1.6, sz * 5.5, 1, 1, C.wall));
        boxes.push(block(sx * 6, 0, 3.2, sz * 12, 1.2, 1.2, C.tower));
        boxes.push(block(sx * 12.5, 0, 1.0, sz * 12.5, 0.8, 0.8, C.stone));
        boxes.push(block(sx * 9.5, 0, 0.8, sz * 9, 0.3, 1.6, C.wall));
      }
    }
    // Brücken über die Spalten
    for (const s of [-1, 1]) {
      boxes.push(plat(0, 0, s * 8.5, 1.4, 1.6, C.ramp, 0.6));
      boxes.push(plat(s * 8.5, 0, 0, 1.6, 1.4, C.ramp, 0.6));
    }
    boxes.push(pad(3.6, 0, 3.6), pad(-3.6, 0, -3.6));
    boxes.push(plat(0, 4.5, 0, 2, 2, C.center, 0.8));
    return {
      id: 'pillars', mode: 'battle',
      name: { de: 'Säulenwald', en: 'Pillar forest' },
      boxes,
      spawns: [[8.5, 0.6, 2.5], [-8.5, 0.6, -2.5], [2.5, 0.6, -8.5], [-2.5, 0.6, 8.5],
        [14.5, 0.6, -9], [-14.5, 0.6, 9], [9, 0.6, 14.5], [-9, 0.6, -14.5]],
      killY: -18,
    };
  })();

  // ---------- Kampf: Inselreich ----------
  // Mittelinsel und ein Ring aus sechs Inseln, nur über Trittsteine verbunden – jeder Weg ist ein Sprung.
  const islands = (() => {
    const boxes = [], spawns = [];
    const cols = [C.north, C.east, C.south, C.west, C.tower, C.stone];
    const R = 12;
    const at = (k, r) => [Math.sin(k * Math.PI / 3) * r, Math.cos(k * Math.PI / 3) * r];
    const top = k => (k % 2 ? 0.8 : 0);
    boxes.push(plat(0, 0, 0, 4, 4, C.center, 1.6));
    boxes.push(block(0, 0, 1.2, 0, 1.2, 1.2, C.wall));
    for (let k = 0; k < 6; k++) {
      const [x, z] = at(k, R);
      boxes.push({ ...plat(x, top(k), z, 2.6, 2.6, cols[k], 1.2), yaw: k * Math.PI / 3 });
      spawns.push([x, top(k) + 0.6, z]);
      // Stein zwischen Mitte und Insel
      const [sx, sz] = at(k, 6.8);
      boxes.push(plat(sx, top(k) / 2, sz, 0.9, 0.9, C.ramp, 0.8));
      // zwei Steine zur Nachbarinsel
      const [x2, z2] = at(k + 1, R);
      for (const f of [1 / 3, 2 / 3]) {
        boxes.push(plat(x + (x2 - x) * f, top(k) + (top(k + 1) - top(k)) * f, z + (z2 - z) * f, 0.9, 0.9, C.stone, 0.8));
      }
    }
    boxes.push(pad(-2.8, 0, 2.8));
    boxes.push(plat(-3.5, 5, -3.5, 1.8, 1.8, C.tower, 0.8));
    spawns.push([2.5, 0.6, 2.5], [-2.5, 0.6, -2.5]);
    return {
      id: 'islands', mode: 'battle',
      name: { de: 'Inselreich', en: 'Island realm' },
      boxes, spawns, killY: -18,
    };
  })();

  // ---------- Rennen: Zickzack ----------
  // Zwei Rampen im Zickzack hinauf, Brücke mit drei Mauerhürden (drüberhüpfen), Abstieg über Steine,
  // Sprungfeld über die große Lücke, Treppe hinauf ins Ziel.
  const zigzag = {
    id: 'zigzag', mode: 'race', rev: 2,     // Fassung 2: doppelt so lang
    name: { de: 'Zickzack', en: 'Zigzag' },
    boxes: [
      plat(0, 0, 0, 4, 3, C.center, 1.6),
      ramp([2, 0, -2.6], [8, 2, -10.5], 3, C.ramp),
      plat(9, 2, -12, 2.5, 2.5, C.east, 1.2),
      ramp([7.5, 2, -13.5], [-3, 4, -20], 3, C.ramp),
      plat(-5, 4, -21, 2.5, 2.5, C.north, 1.2),
      plat(-5, 4, -32, 2.1, 8.5, C.ramp, 0.6),
      block(-5, 4, 4.7, -27, 2.1, 0.25, C.wall),
      block(-5, 4, 4.7, -32, 2.1, 0.25, C.wall),
      block(-5, 4, 4.7, -37, 2.1, 0.25, C.wall),
      plat(-5, 4, -44, 3, 3, C.west, 1.2),
      plat(0, 3, -46, 1.2, 1.2, C.stone, 0.8),
      plat(3.5, 2, -48, 1.2, 1.2, C.stone, 0.8),
      plat(7, 1, -50, 1.2, 1.2, C.stone, 0.8),
      plat(12, 0, -52, 3, 3, C.south, 1.4),
      pad(12, 0, -54),
      plat(12, 4, -63, 3, 3, C.tower, 1.0),
      plat(7.5, 5, -68, 1.5, 1.5, C.stone, 0.8),
      plat(4.5, 6, -70, 1.5, 1.5, C.stone, 0.8),
      plat(1.5, 7, -72.5, 1.5, 1.5, C.stone, 0.8),
      plat(-2.5, 7, -76, 3, 3, C.south, 1.2),
    ],
    spawns: [-1.6, -0.55, 0.55, 1.6].flatMap(x => [[x, 0.6, 0.6], [x, 0.6, 2]]),
    startYaw: Math.PI * 0.85,
    gates: [
      gate(-5, 4, -21, Math.PI),
      gate(-5, 4, -44, Math.PI),
      gate(12, 4, -63, Math.PI),
      gate(-2.5, 7, -77, Math.PI, 2.8),
    ],
    killY: -14,
  };

  // ---------- Rennen: Wellenbahn ----------
  // Achterbahn aus Rampen auf und ab, Lücken an Kuppen und Tälern – wer Schwung mitnimmt, ist schneller.
  const waves = {
    id: 'waves', mode: 'race', rev: 2,     // Fassung 2: doppelt so lang
    name: { de: 'Wellenbahn', en: 'Wave track' },
    boxes: [
      plat(0, 0, 0, 3, 3, C.center, 1.6),
      ramp([0, 0, -2.8], [0, 2.5, -11.2], 4, C.ramp),
      plat(0, 2.5, -13, 2, 2, C.north, 1.0),
      ramp([0, 2.5, -14.8], [0, 0, -23.2], 4, C.ramp),
      plat(0, 0, -25, 2, 2, C.east, 1.0),
      plat(0, 0, -31, 2, 2, C.stone, 1.0),
      ramp([0, 0, -32.8], [0, 3, -41.2], 4, C.ramp),
      plat(0, 3, -43, 2, 2, C.tower, 1.0),
      plat(0, 1.5, -49, 2, 2, C.stone, 1.0),
      ramp([0, 1.5, -50.8], [0, 0, -57.2], 4, C.ramp),
      plat(0, 0, -60, 3, 3, C.south, 1.4),
      ramp([2.8, 0, -60], [11.2, 2.5, -60], 4, C.ramp),
      plat(13, 2.5, -60, 2, 2, C.north, 1.0),
      ramp([14.8, 2.5, -60], [23.2, 0, -60], 4, C.ramp),
      plat(26, 0, -60, 3, 3, C.west, 1.4),
      plat(26, 0, -68, 2, 4, C.stone, 1.0),
      plat(26, 0, -77.5, 2, 3, C.stone, 1.0),
      plat(26, 0, -85, 2, 2.5, C.stone, 1.0),
      ramp([26, 0, -87.3], [26, 4, -96.8], 4, C.ramp),
      plat(26, 4, -100.5, 3.5, 3.5, C.south, 1.4),
    ],
    spawns: [-1.6, -0.55, 0.55, 1.6].flatMap(x => [[x, 0.6, 0.6], [x, 0.6, 2]]),
    startYaw: Math.PI,
    gates: [
      gate(0, 3, -43, Math.PI),
      gate(26, 0, -60, Math.PI / 2),
      gate(26, 0, -85, Math.PI),
      gate(26, 4, -101.5, Math.PI, 2.8),
    ],
    killY: -14,
  };

  /** Strecke mit dem Baukasten verlängern: altes Ziel wird ein normales Tor, das neue Ziel kommt vom Baukasten. */
  function extend(def, c) {
    const last = def.gates[def.gates.length - 1];
    last.r = 2.4;
    def.boxes.push(...c.boxes);
    def.gates.push(...c.gates);
    return def;
  }

  // Zweite Hälfte Himmelspfad: Balken, Fähre, Kurve, Steine, Aufzug, Hürden, Schiebeplatte, Zielrampe
  extend(skypath, course(-1, 6, -101, 'N')
    .gap(2).beam(10).gap(1.5).plat(6, 5).gate()
    .ferry(12).plat(6).gate()
    .turn('rechts', 7)
    .stones(4, 1.4, 0.3)
    .gap(1.4).plat(5).ramp(8, -3).plat(5).lift(5).plat(6).gate()
    .hurdles(14, 3).slider(6).plat(5).gate()
    .ramp(8, 2).finish());

  // Zweite Hälfte Zickzack: Abstieg, Fähre, Hürden, Aufstieg über Steine, Schiebeplatte
  extend(zigzag, course(-2.5, 7, -79, 'N')
    .ramp(7, -3).plat(6).gate()
    .turn('links', 6)
    .ramp(8, 2).plat(5).ferry(11).plat(6).gate()
    .turn('rechts', 6)
    .hurdles(14, 3).stones(3, 1.5, 0.6).gap(1.4).plat(5).gate()
    .slider(6).plat(6).ramp(7, -2).finish());

  // Zweite Hälfte Wellenbahn: noch mehr Wellen, Kurve, Fähre, Lückenstrecke, Zielrampe
  extend(waves, course(26, 4, -104, 'N')
    .ramp(8, -3.5, 4).plat(4).gap(2.2).plat(4).ramp(8, 3, 4).plat(4).gate()
    .gap(2.2).plat(4, 4, -1.5).ramp(6, -1.5, 4).turn('links', 7)
    .ramp(8, 2.5, 4).plat(4).ramp(8, -2.5, 4).plat(5).gate()
    .ferry(12).plat(5).gap(2.4).plat(4).gap(2.4).plat(4).gate()
    .ramp(9, 4, 4).finish());

  // ---------- Rennen: Uhrwerk ----------
  // Alles in Bewegung: Fähren über Lücken, Schiebeplatten quer zur Fahrt, Aufzüge hinauf und hinab.
  // Zwischen zwei beweglichen Plattformen liegt immer eine feste Fläche zum Warten.
  const clockwork = (() => {
    const c = course(0, 0, 0, 'N', [C.tower, C.west, C.east, C.north])
      .start()
      .plat(5).ferry(12, 3, 3.5, 6).plat(5)
      .slider(6, 3, 3, 2, 4.5).plat(5).gate()
      .lift(4, 3.5, 6).plat(5)
      .turn('rechts', 6)
      .ferry(14, 3, 3, 7, 0.25).plat(4)
      .stones(3, 1.4, 0.4).gap(1.4).plat(5).gate()
      .slider(6, 3, 3, 2.5, 4, 0.5).plat(5)
      .lift(5, 3.5, 7, 0.5).plat(5).gate()
      .turn('links', 6)
      .hurdles(12, 2)
      .ferry(12, 3, 3.5, 5).plat(5)
      .pad(5, 4).gate()
      .ramp(8, -4).plat(4)
      .lift(-4, 3.5, 6, 0.3).plat(5).gate()
      .slider(7, 3, 3, 2, 4).plat(5)
      .ferry(16, 3, 3.5, 8)
      .finish();
    return {
      id: 'clockwork', mode: 'race',
      name: { de: 'Uhrwerk', en: 'Clockwork' },
      boxes: c.boxes, spawns: c.spawns, gates: c.gates, startYaw: c.startYaw, killY: -14, rec: c.rec,
    };
  })();

  /** Rennstrecke aus einem fertigen Baukasten; Absturzhöhe 14 m unter der tiefsten Fläche. */
  function track(id, name, c) {
    const low = Math.min(...c.boxes.map(b => b.c[1] + b.h[1]));
    return { id, mode: 'race', name, boxes: c.boxes, spawns: c.spawns, gates: c.gates, startYaw: c.startYaw, killY: Math.min(-14, low - 14), rec: c.rec };
  }

  // ---------- Rennen: Gipfelsturm ----------
  // Immer bergauf: Treppen, Rampen, Aufzüge und ein Sprungfeld bis zum Gipfel.
  const summit = track('summit', { de: 'Gipfelsturm', en: 'Summit Rush' },
    course(0, 0, 0, 'N', [C.tower, C.north, C.east, C.west])
      .start()
      .plat(5).steps(4, 0.9, 2.5).plat(5).gate()
      .ramp(8, 3).plat(4).stones(3, 1.4, 0.5).gap(1.4).plat(5).gate()
      .turn('rechts', 6)
      .lift(5, 3.5, 6).plat(5).steps(3, 1, 2.5).plat(4).gate()
      .pad(5, 4).plat(4)
      .turn('links', 6)
      .ramp(8, 3).hurdles(12, 2).gap(2.2).plat(5, 4, 1).gate()
      .lift(5, 3.5, 7, 0.5).plat(5)
      .turn('rechts', 6)
      .stones(4, 1.4, 0.4).gap(1.4).plat(5).steps(3, 1, 2.5).plat(4).gate()
      .gap(1.5).beam(8).gap(1.5).plat(5).lift(4, 3.5, 6, 0.25).plat(5)
      .turn('links', 6)
      .ramp(8, 3).plat(4).gap(2.2).plat(4, 4, 0.8).gap(2.2).plat(5, 4, 0.8).gate()
      .ramp(8, 3).finish());

  // ---------- Rennen: Talfahrt ----------
  // Steil bergab: lange Rampen, Absätze zum Hinunterrollen, Hürden und eine Fähre – hier wird es schnell.
  const downhill = track('downhill', { de: 'Talfahrt', en: 'Downhill' },
    course(0, 40, 0, 'N', [C.west, C.north, C.south, C.east])
      .start()
      .ramp(10, -4, 4).plat(4).stones(3, 1.4, 0, 2.6).gap(1.4).plat(5).gap(2.5).plat(5, 4, -2.5).gate()
      .ramp(10, -4, 4).plat(5).gap(2.5).plat(5, 4, -2.5).gate()
      .ramp(10, -4, 4).plat(4).hurdles(14, 3).gap(2).plat(5, 4, -3).gate()
      .turn('links', 7)
      .ramp(10, -4, 4).plat(5).ferry(12).plat(5).gate()
      .ramp(9, -3.5, 4).plat(4)
      .turn('rechts', 7)
      .gap(2.5).plat(5, 4, -2.5).gap(2.5).plat(5, 4, -2.5).gate()
      .slider(6).plat(5).ramp(10, -4, 4).plat(4).gate()
      .hurdles(12, 2).ramp(10, -3, 4).finish());

  // ---------- Rennen: Seiltanz ----------
  // Schmale Balken, versetzte Stege, kleine Steine und schmale bewegliche Platten.
  const tightrope = track('tightrope', { de: 'Seiltanz', en: 'Tightrope' },
    course(0, 4, 0, 'N', [C.east, C.north, C.west, C.south])
      .start()
      .plat(4).beam(10, 1.5).plat(4).gate()
      .gap(1.5).beam(6, 1.5).gap(1.2).shift(1.6).beam(6, 1.5).gap(1.2).shift(-1.6).beam(6, 1.5).gap(1.5).plat(4).gate()
      .stones(4, 1.4, 0, 2, 1.2).gap(1.4).plat(5).gate()
      .turn('rechts', 5)
      .beam(8, 1.5).slider(6, 2.5, 2.5, 2).plat(4).gate()
      .ferry(12, 2.5, 2.5).plat(4).beam(8, 1.4).plat(4).gate()
      .turn('links', 5)
      .hurdles(10, 2, 2.4).gap(1.5).beam(6, 1.4).gap(1.2).shift(1.6).beam(6, 1.4).gap(1.5).plat(5).gate()
      .stones(3, 1.4, 0.4, 2, 1.2).gap(1.4).plat(4).gate()
      .turn('rechts', 5)
      .beam(10, 1.4).ferry(11, 2.5, 2.5, 6, 0.4).plat(4).gap(1.5).beam(6, 1.4).gap(1.2).shift(-1.6).beam(6, 1.4).gap(1.5).beam(8, 1.5).finish());

  // ---------- Rennen: Federweg ----------
  // Von Sprungfeld zu Sprungfeld: hoch hinaus, weit hinüber, dazwischen Rampen hinab.
  const springs = track('springs', { de: 'Federweg', en: 'Springway' },
    course(0, 0, 0, 'N', [C.north, C.south, C.east, C.west])
      .start()
      .plat(5).pad(5, 4).gate()
      .gap(3).plat(5, 4, -2).pad(6, 3).ramp(8, -3).plat(5).gate()
      .turn('rechts', 6)
      .pad(5, 4, 5).pad(5, 3, 5).plat(4).gate()
      .ramp(10, -4, 4).plat(4).hurdles(12, 2).pad(6, 2).gate()
      .turn('links', 6)
      .ferry(12).plat(5).pad(5, 4).gap(2.2).plat(5, 4, -1).gate()
      .ramp(8, -3).plat(4).pad(5, 3).ramp(8, -3).finish());

  // ---------- Rennen: Schlangenpfad ----------
  // Kurve um Kurve in Schlangenlinien, mit Pfosten-Slalom, Hürden, Fähre, Schiebeplatte und Aufzug.
  const serpent = track('serpent', { de: 'Schlangenpfad', en: 'Serpentine' },
    course(0, 2, 0, 'N', [C.south, C.west, C.north, C.east])
      .start()
      .posts(14, 3).gate()
      .turn('rechts', 6).ramp(8, 2).plat(4).ferry(12).plat(5).gate()
      .turn('rechts', 6)
      .hurdles(12, 2).posts(12, 2).gate()
      .turn('links', 6)
      .stones(3, 1.4, 0.3).gap(1.4).plat(5).slider(6).plat(5).gate()
      .turn('links', 6)
      .ramp(8, -2).posts(14, 3).lift(4).plat(5).gate()
      .turn('rechts', 6)
      .gap(2.2).plat(4).gap(2.2).plat(4).ramp(8, 2).plat(4).gate()
      .turn('rechts', 6)
      .hurdles(12, 2).ferry(12, 3, 3.5, 6, 0.3).plat(5)
      .turn('links', 6)
      .posts(12, 2).ramp(8, -2).finish());

  // ========== Einsteiger-Strecken (v32): breit, wenige Hindernisse, keine Lücken zum Abstürzen ==========
  /** Strecke mit Schwierigkeitsangabe für die Kartenwahl ('easy' | 'hard'). */
  const leveled = (level, t) => ({ ...t, level });

  // ---------- Rennen: Sonnenwiese ----------
  // Breit und flach, zwei sanfte Rampen, eine Reihe niedriger Hürden.
  const meadow = leveled('easy', track('meadow', { de: 'Sonnenwiese', en: 'Sunny Meadow' },
    course(0, 0, 0, 'N', [C.north, C.tower, C.east, C.west])
      .start(7, 8)
      .plat(12, 8).gate(3)
      .ramp(10, 1.5, 8).plat(10, 8).gate(3)
      .turn('rechts', 9)
      .plat(10, 8).hurdles(12, 2, 8).plat(6, 8).gate(3)
      .turn('links', 9)
      .ramp(10, -1.5, 8).plat(12, 8).gate(3)
      .turn('links', 9)
      .plat(14, 8).finish(8, 9)));

  // ---------- Rennen: Wolkenallee ----------
  // Lange, breite Allee mit leichtem Auf und Ab und einem Sprungfeld auf eine große Terrasse.
  const avenue = leveled('easy', track('avenue', { de: 'Wolkenallee', en: 'Cloud Avenue' },
    course(0, 0, 0, 'N', [C.west, C.north, C.tower, C.east])
      .start(7, 8)
      .plat(14, 8).ramp(8, 1, 8).plat(10, 8).gate(3)
      .ramp(8, -1, 8).plat(12, 8).gate(3)
      .turn('rechts', 9)
      .plat(8, 8).pad(4, 3, 10, 8).gate(3)
      .ramp(12, -3, 8).plat(10, 8).gate(3)
      .turn('links', 9)
      .plat(10, 8).ramp(8, 1, 8).plat(8, 8).finish(8, 9)));

  // ---------- Rennen: Brückenbogen ----------
  // Große Inseln, verbunden durch breite Brücken; einmal geht es über eine Brücke hinauf und wieder hinab.
  const arches = leveled('easy', track('arches', { de: 'Brückenbogen', en: 'Bridge Arches' },
    course(0, 2, 0, 'N', [C.east, C.south, C.north, C.west])
      .start(7, 8)
      .plat(6, 8).beam(10, 5).plat(10, 10).gate(3)
      .ramp(8, 2, 5).plat(4, 5).ramp(8, -2, 5).plat(10, 10).gate(3)
      .turn('links', 10)
      .beam(12, 5).plat(10, 10).gate(3)
      .turn('rechts', 10)
      .beam(8, 5).plat(6, 9).posts(12, 2, 9).gate(3)
      .beam(10, 5).finish(8, 10)));

  // ---------- Rennen: Hügelland ----------
  // Breite Wellen: sanfte Rampen hinauf und hinab, oben kurze Kuppen.
  const hills = leveled('easy', track('hills', { de: 'Hügelland', en: 'Rolling Hills' },
    course(0, 0, 0, 'N', [C.tower, C.north, C.south, C.east])
      .start(7, 8)
      .plat(6, 8).ramp(8, 2, 8).plat(5, 8).ramp(8, -2, 8).plat(6, 8).gate(3)
      .ramp(8, 2.5, 8).plat(5, 8).ramp(8, -2.5, 8).plat(6, 8).gate(3)
      .turn('rechts', 9)
      .ramp(10, 3, 8).plat(6, 8).steps(2, 0.6, 4, 8).plat(6, 8).gate(3)
      .ramp(12, -4, 8).plat(6, 8)
      .turn('rechts', 9)
      .ramp(8, 1.5, 8).plat(5, 8).ramp(8, -1.5, 8).plat(6, 8).gate(3)
      .turn('links', 9)
      .plat(8, 8).finish(8, 9)));

  // ---------- Rennen: Rundkurs ----------
  // Weite Kurven, eine breite Brücke, eine Hürde, sonst viel Platz.
  const loop = leveled('easy', track('loop', { de: 'Rundkurs', en: 'Easy Loop' },
    course(0, 0, 0, 'N', [C.south, C.east, C.north, C.west])
      .start(7, 8)
      .plat(14, 8).gate(3)
      .turn('rechts', 10)
      .plat(10, 8).beam(10, 5).plat(8, 8).gate(3)
      .turn('rechts', 10)
      .plat(8, 8).hurdles(10, 1, 8).plat(6, 8).gate(3)
      .turn('rechts', 10)
      .plat(6, 8).ramp(8, 1.5, 8).plat(8, 8).gate(3)
      .turn('links', 10)
      .ramp(8, -1.5, 8).plat(6, 8).finish(8, 9)));

  // ========== Sehr schwere Strecken (v32): schmal, weit, beweglich ==========

  // ---------- Rennen: Nadelöhr ----------
  // Lange, schmale Balken mit Versatz, winzige Steine und Pfosten auf schmalen Stegen.
  const needle = leveled('hard', track('needle', { de: 'Nadelöhr', en: 'Needle\u2019s Eye' },
    course(0, 6, 0, 'N', [C.stone, C.west, C.east, C.north])
      .start()
      .beam(12, 1.2).plat(4, 3).gate(2)
      .gap(1.4).beam(6, 1.2).gap(1.2).shift(1.6).beam(6, 1.2).gap(1.2).shift(-1.6).beam(6, 1.2).gap(1.4).plat(4, 3).gate(2)
      .stones(5, 1.6, 0, 1.8, 1.2).gap(1.6).plat(4, 3).gate(2)
      .turn('links', 4)
      .posts(14, 3, 4).beam(10, 1.2).plat(4, 3).gate(2)
      .turn('rechts', 4)
      .stones(4, 1.6, 0.4, 1.8, 1.2).gap(1.6).beam(8, 1.2).gap(1.4).shift(1.6).beam(8, 1.2).gap(1.4).finish(5, 5)));

  // ---------- Rennen: Zahnrad ----------
  // Fast nur bewegliche Teile: schnelle Fähren, kleine Schiebeplatten, Aufzüge mit kurzem Takt.
  const gears = leveled('hard', track('gears', { de: 'Zahnrad', en: 'Gearworks' },
    course(0, 4, 0, 'N', [C.west, C.east, C.north, C.south])
      .start()
      .plat(4, 3).ferry(12, 2.6, 2.6, 5).plat(4, 3).gate(2)
      .slider(6, 2.8, 2.8, 1.8, 4.6).plat(4, 3).slider(6, 2.8, 2.8, 1.8, 4.6, 0.5).plat(4, 3).gate(2)
      .lift(5, 3, 5).plat(4, 3)
      .turn('rechts', 4)
      .ferry(14, 2.6, 2.6, 5.5, 0.3).plat(4, 3).gate(2)
      .lift(-4, 3, 5, 0.5).plat(4, 3).slider(6, 2.4, 2.4, 2, 3.6).plat(4, 3).gate(2)
      .turn('links', 4)
      .ferry(12, 2.4, 2.4, 4.5).plat(4, 3).ferry(12, 2.4, 2.4, 4.5, 0.5).finish(5, 5)));

  // ---------- Rennen: Himmelsleiter ----------
  // Steil hinauf: hohe, kurze Stufen, steigende Mini-Steine, Sprungfelder auf kleine Absätze.
  const ladder = leveled('hard', track('ladder', { de: 'Himmelsleiter', en: 'Sky Ladder' },
    course(0, 0, 0, 'N', [C.tower, C.stone, C.north, C.east])
      .start()
      .plat(4, 3).steps(5, 1.0, 2.2, 2.6).plat(4, 3).gate(2)
      .stones(5, 1.4, 0.5, 1.8, 1.1).gap(1.4).plat(4, 3).gate(2)
      .turn('rechts', 4)
      .pad(5, 4, 4, 3).pad(5, 4, 4, 3).gate(2)
      .gap(1.4).beam(8, 1.2).steps(4, 1.0, 2.2, 2.2).plat(4, 3).gate(2)
      .turn('links', 4)
      .lift(5, 3, 5).plat(4, 3).stones(4, 1.5, 0.6, 1.8, 1.2).gap(1.5).finish(5, 5)));

  // ---------- Rennen: Abgrund ----------
  // Weite Lücken, nur mit Schwung zu schaffen: Rampe hinab, abspringen, kleine Landeflächen.
  const chasm = leveled('hard', track('chasm', { de: 'Abgrund', en: 'Chasm' },
    course(0, 20, 0, 'N', [C.south, C.west, C.north, C.east])
      .start()
      .plat(6, 3).gap(2.6).plat(3, 3).gap(2.6).plat(4, 3).gate(2)
      .ramp(8, -3, 2.5).gap(3).plat(3, 2.5, -1).gap(2.8).plat(4, 3).gate(2)
      .turn('rechts', 3.5)
      .beam(6, 1.2).gap(2.6).beam(6, 1.2).gap(2.6).plat(3, 3).gate(2)
      .ramp(8, -3, 2.5).gap(3.2).plat(3, 2.5, -1.5).hurdles(8, 2, 2.5).gap(2.6).plat(4, 3).gate(2)
      .turn('links', 3.5)
      .stones(4, 2.4, -0.4, 1.8, 1.2).gap(2.4).plat(3, 3).ramp(8, -3, 2.5).gap(3).finish(5, 5)));

  // ---------- Rennen: Feuerprobe ----------
  // Alles auf einmal: Balken mit Pfosten, Fähre auf Balken, Sprungfeld auf Mini-Fläche, weite Lücken, Schiebeplatten.
  const gauntlet = leveled('hard', track('gauntlet', { de: 'Feuerprobe', en: 'Gauntlet' },
    course(0, 8, 0, 'N', [C.stone, C.east, C.west, C.south])
      .start()
      .beam(10, 1.2).gap(1.4).posts(12, 3, 4).gap(2.2).plat(4, 3).gate(2)
      .ferry(12, 2.4, 2.4, 4.8).beam(8, 1.2).gap(1.2).shift(1.6).beam(6, 1.2).plat(4, 3).gate(2)
      .turn('rechts', 4)
      .stones(4, 1.4, 0.4, 1.8, 1.1).gap(1.4).plat(4, 3).pad(5, 4, 4, 3).gate(2)
      .slider(6, 2.8, 2.8, 1.8, 4.4).plat(4, 3).beam(6, 1.2).gap(2).plat(4, 3).gate(2)
      .turn('links', 4)
      .hurdles(8, 2, 2.6).ramp(8, -3, 2.4).gap(2.8).plat(4, 3, -1).lift(4, 3, 4.5).plat(4, 3).gate(2)
      .ferry(12, 2.4, 2.4, 4.5, 0.4).beam(8, 1.1).gap(1.4).shift(-1.6).beam(6, 1.1).gap(1.6).finish(5, 5)));

  // ========== Extrem-Strecken (nur solo, ohne Computer-Bälle) ==========
  // Schmale Balken und Sprünge, die nur mit Anlauf (voller Schwung ≈ 14 m/s) oder mit Tempo aus Dauerhüpfen
  // (in der Luft beschleunigt der Ball weiter, 20 m/s und mehr) zu schaffen sind. Richtwerte auf gleicher Höhe:
  // ohne Schwung ≈ 10 m Lücke, voller Schwung ≈ 14 m, gehüpft 16–20 m. Kein Wegenetz (keine Computer-Bälle).
  // line: Fahrlinie für den Testpiloten (test/extreme.test.js).
  const extreme = (id, name, c) => ({ ...track(id, name, c), level: 'extreme', extreme: true, noNav: true, line: c.line });

  // ---------- Extrem: Schanzenflug ----------
  // Steile Abfahrten, weite Flüge auf tiefer liegende Landeflächen, dazwischen schmale Balken.
  const skijump = extreme('skijump', { de: 'Schanzenflug', en: 'Ski jump' },
    course(0, 90, 0, 'N', [C.west, C.north, C.east, C.south])
      .start()
      .plat(3).ramp(24, -10, 3).plat(3, 3).gap(17).plat(14, 5, -3).gate()
      .ramp(24, -10, 3).plat(3, 3).gap(19).plat(14, 5, -4).gate()
      .beam(14, 1.2).ramp(20, -8, 1.2).plat(3, 1.2).gap(18).plat(14, 5, -3).gate()
      .turn('links', 6)
      .ramp(24, -10, 2.5).plat(3, 2.5).gap(19).plat(14, 5, -4).gate()
      .beam(8, 1).diag(8, 2, 1).diag(8, -2, 1).plat(3, 3)
      .ramp(24, -10, 2).plat(3, 2).gap(19).plat(14, 5, -4).gate()
      .turn('rechts', 6)
      .ramp(20, -8, 1.4).plat(3, 1.4).gap(17).plat(14, 5, -3).gate()
      .stones(3, 2.5, -0.5, 2, 0.8).gap(2).plat(4, 3)
      .ramp(24, -10, 3).plat(3, 3).gap(21).plat(6, 7, -5).finish());

  // ---------- Extrem: Gratwanderung ----------
  // Fast nur schmale Teile: Balken unter 1 m, schräge Stege, winzige Steine, enge Rampen und Hürden.
  const ridge = extreme('ridge', { de: 'Gratwanderung', en: 'Ridge Walk' },
    course(0, 10, 0, 'N', [C.east, C.west, C.north, C.south])
      .start()
      .plat(4).beam(14, 1).gap(2).beam(8, 0.9).plat(4, 3).gate()
      .diag(10, 3, 1).diag(10, -3, 1).plat(4, 3).gate()
      .stones(5, 1.6, 0, 1.4, 0.8).gap(1.6).plat(4, 3).ramp(10, 3, 1.2).plat(3, 3).gate()
      .beam(10, 0.8).gap(3).beam(10, 0.8).gap(3).plat(4, 3)
      .turn('rechts', 4)
      .hurdles(12, 3, 1.4).ramp(10, -4, 1.2).plat(3, 3).gap(12).plat(6, 3, -1).gate()
      .diag(8, -2.5, 0.9).diag(8, 2.5, 0.9).diag(8, -2.5, 0.9).plat(3, 3)
      .stones(4, 2, 0.5, 1.4, 0.9).gap(2).finish());

  // ---------- Extrem: Hasensprung ----------
  // Tempo nur durch Hüpfen: lange Anlaufbahnen, dann Lücken, die mit vollem Schwung allein nicht reichen.
  const bunny = extreme('bunny', { de: 'Hasensprung', en: 'Bunny hop' },
    course(0, 5, 0, 'N', [C.north, C.south, C.west, C.east])
      .start()
      .hop().plat(45, 5).gap(16).hop(0).plat(16, 5).gate()
      .hop().plat(40, 4).gap(17).hop(0).plat(16, 4).gate()
      .turn('rechts', 6)
      .hop().plat(45, 3).gap(17).hop(0).plat(16, 3).gate()
      .beam(10, 1.2).hop().plat(40, 4).gap(14).hop(0).plat(16, 4, 1.2).gate()
      .turn('links', 6)
      .hop().plat(45, 3).gap(18).hop(0).plat(20, 4).gate()
      .beam(12, 1.2).plat(4, 4)
      .hop().plat(45, 4).gap(19).hop(0).plat(26, 5).gate()
      .turn('rechts', 6)
      .hop().plat(50, 4).gap(17).hop(0).finish(16, 7));

  // ---------- Extrem: Sturzflug ----------
  // Steil bergab auf schmalen Rampen, unten Lücken, die nur mit dem Schwung der Abfahrt reichen.
  const nosedive = extreme('nosedive', { de: 'Sturzflug', en: 'Nosedive' },
    course(0, 80, 0, 'N', [C.south, C.east, C.north, C.west])
      .start()
      .ramp(20, -9, 1.8).plat(3, 1.8).gap(15).plat(10, 4, -2).gate()
      .ramp(20, -9, 1.5).beam(4, 1.2).gap(15).plat(10, 4, -2).gate()
      .turn('rechts', 5)
      .ramp(22, -10, 1.4).plat(2, 1.4).gap(17).plat(10, 4, -3).gate()
      .beam(10, 1.2).ramp(14, -6, 1.2).beam(6, 1).gap(11).plat(8, 4, 1).gate()
      .turn('links', 5)
      .ramp(24, -10, 1.6).plat(3, 1.6).gap(18).plat(14, 5, -3).gate()
      .beam(12, 1).diag(8, 2.5, 1).diag(8, -2.5, 1).plat(4, 3)
      .turn('rechts', 5)
      .ramp(20, -9, 1.2).beam(4, 1).gap(15).plat(12, 4, -2).gate()
      .ramp(26, -11, 1.4).plat(3, 1.4).gap(19).plat(6, 7, -3).finish());

  // ---------- Extrem: Wolkenstiege ----------
  // Bergauf: Sprünge auf höhere Plattformen, nur mit Anlauf; dazwischen schmale Balken in der Höhe.
  const stairs = extreme('stairs', { de: 'Wolkenstiege', en: 'Cloud Stairs' },
    course(0, 0, 0, 'N', [C.tower, C.north, C.east, C.west])
      .start()
      .plat(28, 4).gap(10.5).plat(8, 4, 1.2).gate()
      .beam(10, 1).plat(28, 3).gap(10.5).plat(8, 3, 1.2).gate()
      .turn('rechts', 5)
      .plat(30, 3).gap(10.5).plat(5, 3, 1.2).gap(8.5).plat(8, 3, 1.2).gate()
      .diag(8, 2, 1).diag(8, -2, 1).plat(28, 3).gap(10.5).plat(6, 3, 1.2).gate()
      .turn('links', 5)
      .hop().plat(40, 4).gap(14).hop(0).plat(16, 4, 1.2).gate()
      .beam(10, 0.9).plat(28, 3).gap(10.5).plat(8, 4, 1.2).gate()
      .turn('rechts', 5)
      .hop().plat(40, 3).gap(13.5).hop(0).plat(18, 4, 1.2).gate()
      .diag(8, -2, 1).diag(8, 2, 1).plat(28, 3).gap(10.5).plat(5, 4, 1.2).finish());

  // ========== Strecken mit den Editor-Bausteinen (v48): Röhre, Halfpipe, Klebefläche, Neigung ==========

  // ---------- Einsteiger: Rutschpartie ----------
  // Breit und ohne Lücken: eine weite Halfpipe, eine breite Röhre mit Einfahrtstrichter, leicht geneigte Flächen und eine
  // Klebefläche, die nach der Abfahrt bremst.
  const slide = leveled('easy', track('slide', { de: 'Rutschpartie', en: 'Slip Slide' },
    course(0, 0, 0, 'N', [C.east, C.tower, C.north, C.west])
      .start(7, 8)
      .plat(10, 8).halfpipe(16, 10).plat(8, 8).gate(3)
      .tube(12, 6, 0, 1).plat(8, 8).gate(3)
      .turn('rechts', 9)
      .plat(8, 8, 0, undefined, 10).plat(4, 8).plat(8, 8, 0, undefined, -10).plat(6, 8).gate(3)
      .ramp(12, -3, 8).sticky(8, 8).plat(6, 8).gate(3)
      .turn('links', 9)
      .halfpipe(14, 10, 1.5).plat(8, 8).finish(8, 9)));

  // ---------- Rennen: Kanalfahrt ----------
  // Durch Kanäle und Rohre: Halfpipes hinauf und hinab, eine Röhre mit Kurve, schräge Stege, Klebeflächen nach Sprüngen.
  const canal = track('canal', { de: 'Kanalfahrt', en: 'Canal Run' },
    course(0, 6, 0, 'N', [C.west, C.north, C.east, C.south])
      .start()
      .plat(5).halfpipe(14, 7, 2).plat(5).gate()
      .tube(10, 4, 0, 1, 90).plat(5).gate()
      .beam(8, 2.2, 15).plat(4).beam(8, 2.2, -15).plat(5).gate()
      .pad(5, 3).sticky(5, 4).plat(4).gate()
      .halfpipe(14, 7, -3).plat(5).ferry(12).plat(5).gate()
      .tube(10, 4, 0, 1, -90).plat(4).gap(2.2).sticky(5, 4, -1).plat(4).gate()
      .ramp(8, 2).finish());

  // ---------- Rennen: Bergwerk ----------
  // Durch Stollen bergauf und bergab: Treppen und Aufzüge, Röhren als Tunnel (eine mit Kurve), Schienenbalken mit
  // Schiebeplatte, Pfosten-Slalom, Lore (Fähre), Klebefläche nach der Abfahrt und eine Halfpipe zum Schluss.
  const mine = track('mine', { de: 'Bergwerk', en: 'Mine Run' },
    course(0, 4, 0, 'N', [C.tower, C.stone, C.west, C.east])
      .start()
      .plat(5).steps(3, 0.9, 2.5).plat(5).gate()
      .tube(12, 4, 10, 1).plat(5).gate()
      .lift(4, 3.5, 6).plat(5)
      .turn('links', 6)
      .beam(10, 1.6).slider(6).plat(5).gate()
      .tube(10, 4, -10, 1, 90).plat(5).gate()
      .posts(14, 3).ferry(12, 3, 3.5, 6).plat(5).gate()
      .ramp(8, -2).sticky(5, 4).plat(4).hurdles(12, 2).gate()
      .turn('links', 6)
      .halfpipe(12, 6, 2).plat(4).lift(-3, 3.5, 6, 0.5).plat(5)
      .ramp(8, 2).finish());

  // ---------- Sehr schwer: Korkenzieher ----------
  // Wendelröhren hinab, schmale steile Schrägbalken, Klebeflächen als winzige Landeplätze und eine steile Halfpipe.
  const corkscrew = leveled('hard', track('corkscrew', { de: 'Korkenzieher', en: 'Corkscrew' },
    course(0, 24, 0, 'N', [C.stone, C.east, C.west, C.north])
      .start()
      .plat(4, 3).tube(12, 3.5, -25, 1, 180).plat(6, 5).gate(2)
      .beam(10, 2, 15).gap(1.4).beam(8, 2, -15).plat(4, 3).gate(2)
      .gap(2.2).sticky(2.4, 2.4).gap(2.2).sticky(2.4, 2.4).gap(2.2).plat(4, 3).gate(2)
      .turn('rechts', 4)
      .halfpipe(14, 5, 3).plat(4, 3).slider(6, 2.6, 2.6, 1.8, 4.4).plat(4, 3).gate(2)
      .tube(14, 3.5, -30, 1, -180).plat(6, 5).gate(2)
      .beam(8, 1.8, -15).gap(1.6).beam(8, 1.8, 15).gap(2).sticky(2.4, 2.4, -1).gap(2.2).finish(5, 5)));

  // ---------- Extrem: Fallschacht ----------
  // Senkrechte Röhren in die Tiefe, unten nur mit dem Schwung des Falls über weite Lücken; Klebeflächen nehmen das Tempo,
  // danach braucht es Anlauf bzw. Hüpfen für die nächste Lücke.
  const shaft = extreme('shaft', { de: 'Fallschacht', en: 'Drop Shaft' },
    course(0, 90, 0, 'N', [C.tube, C.west, C.east, C.north])
      .start()
      .plat(4).tube(10, 3.5, -60).plat(28, 4).gap(11).sticky(6, 4).gate()
      .plat(30, 3).gap(10.5).plat(8, 3, 1.2).gate()
      .tube(10, 3, -60).ramp(16, -6, 1.4).plat(2, 1.4).gap(16).sticky(8, 5, -3).gate()
      .turn('rechts', 5)
      .beam(10, 1.2, 15).hop().plat(40, 3).gap(15).hop(0).sticky(10, 4).gate()
      .plat(28, 3).gap(10.5).plat(6, 3, 1.2).tube(10, 3.5, -60).plat(30, 3).gap(11).plat(8, 4).gate()
      .ramp(20, -9, 1.4).plat(2, 1.4).gap(17).plat(6, 7, -3).finish());

  // ---------- Testgelände ----------
  // Zum Ausprobieren der Steuerung: eine 120 × 120 m große Fläche mit viel Platz und vereinzelten Blöcken zum
  // Draufspringen (verschiedene Höhen), Treppe, Rampe, Balken, Hürden, Sprungfeld. Vier Tore als Runde für Zeiten.
  // Kein Wegenetz (wäre auf der großen Fläche zu teuer): Computer-Bälle rollen direkt auf das nächste Tor zu.
  // Nicht in der Online-Bestenliste.
  const testground = (() => {
    const boxes = [plat(0, 0, 0, 60, 60, C.center, 2)];
    // einzelne Blöcke: Höhe 0,5–1,7 m (1,7 m nur mit genauem Sprung), verschiedene Größen
    boxes.push(
      block(-14, 0, 0.5, -8, 2, 2, C.north), block(-6, 0, 1.0, -18, 1.5, 1.5, C.east), block(9, 0, 1.4, -12, 2, 2, C.south),
      block(18, 0, 1.7, -4, 1.2, 1.2, C.west), block(-20, 0, 1.2, 22, 3, 3, C.tower), block(12, 0, 0.8, 26, 4, 2, C.north),
      block(40, 0, 1.0, -30, 2.5, 2.5, C.east), block(-42, 0, 1.4, -38, 2, 2, C.south));
    // Treppe aus vier Stufen (je 0,9 m)
    for (let i = 0; i < 4; i++) boxes.push(block(-34, 0, 0.9 * (i + 1), 4 - i * 3, 2.5, 1.5, i % 2 ? C.east : C.north));
    // Sprung-Kette: Säulen je 1 m höher, 4 m auseinander
    for (let i = 0; i < 3; i++) boxes.push(block(28 + i * 4, 0, 1.2 + i, 14, 1.3, 1.3, C.stone));
    // Rampe auf 3 m mit Plateau, daneben eine Lücke zum zweiten Plateau
    boxes.push(ramp([-18, 0, 44], [-18, 3, 34], 4, C.ramp), block(-18, 0, 3, 31, 3, 3, C.tower), block(-10, 0, 3, 31, 2, 3, C.tower));
    // Balken und Hürden
    boxes.push(block(-48, 0, 0.8, 10, 0.65, 8, C.stone));
    for (let i = 0; i < 3; i++) boxes.push(block(30 + i * 4, 0, 0.7, -10, 0.25, 3, C.wall));
    // Sprungfeld vor einem hohen Turm
    boxes.push(pad(20, 0, 40), block(20, 0, 4.5, 33, 2.5, 2.5, C.tower));
    const spawns = [];
    for (const z of [48, 50]) for (const x of [-3, -1, 1, 3]) spawns.push([x, 0.6, z]);
    const gates = [gate(0, 0, 8, Math.PI), gate(46, 0, -46, Math.PI / 2), gate(-46, 0, -46, -Math.PI / 2), gate(-30, 0, 46, 0, 2.8)];
    return {
      id: 'testground', mode: 'race', test: true, noNav: true,
      name: { de: 'Testgelände', en: 'Test ground' },
      boxes, spawns, gates, startYaw: Math.PI, killY: -14,
    };
  })();

  const list = [park, crater, pillars, islands, meadow, avenue, arches, hills, loop, slide, skypath, tower, zigzag, waves, clockwork,
    summit, downhill, tightrope, springs, serpent, canal, mine, needle, gears, ladder, chasm, gauntlet, corkscrew, skijump, ridge, bunny, nosedive, stairs, shaft, testground];
  for (const m of list) fitRamps(m.boxes);
  return { list, course, fit: fitRamps, byId: id => list.find(m => m.id === id) || park, // solo = false: ohne Extrem-Strecken (die gibt es nur allein)
    // eingebaute Karten einer Spielart; eigene Strecken (js/custom.js) stehen im Streckenpool (Spielart „Eigenbau“)
    forMode: (mode, solo = true) => list.filter(m => m.mode === mode && !m.custom && (solo || !m.extreme)),
    pool: () => list.filter(m => m.custom && !m.guest) };
})();

if (typeof module !== 'undefined') module.exports = MAPS;
