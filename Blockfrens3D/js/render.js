// Zeichnen auf Canvas 2D mit eigener Perspektive: Blick von oben in den Schacht.
// Würfel sind teildurchsichtig mit kräftigen Kanten, damit Lage und Drehung gut lesbar sind.
const Render = (() => {
  // Eigene Farben je Stein (passend zum Blockfrens-Lila)
  const PIECE_COLORS = {
    I3: '#7bd389', V: '#f08a4b', I: '#2ec4b6', O: '#f4b942', T: '#a77bf3',
    S: '#e8577e', L: '#4d8ef0', A: '#ff8fd0', B: '#5fd0ff', Y: '#d4e157',
  };
  // Liegende Würfel werden nach Ebene gefärbt (von unten gezählt) – so erkennt man die Höhe.
  const LAYER_COLORS = ['#4d8ef0', '#2ec4b6', '#7bd389', '#d4e157', '#f4b942', '#f08a4b', '#e8577e', '#ff8fd0', '#a77bf3', '#5fd0ff'];
  const layerColor = z => LAYER_COLORS[(DEPTH - 1 - z) % LAYER_COLORS.length];

  const RGB = {};
  const toRgb = hex => RGB[hex] || (RGB[hex] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
  const lighten = (c, t) => c.map(v => v + (255 - v) * t);
  const rgba = (c, a, mul = 1) => `rgba(${Math.round(c[0] * mul)},${Math.round(c[1] * mul)},${Math.round(c[2] * mul)},${a})`;

  // Würfelecken: Index-Bits = x, y, z
  const CORNERS = [...Array(8)].map((_, i) => [i & 1, (i >> 1) & 1, (i >> 2) & 1]);
  const FACES = [
    { n: [-1, 0, 0], v: [0, 2, 6, 4] }, { n: [1, 0, 0], v: [1, 3, 7, 5] },
    { n: [0, -1, 0], v: [0, 1, 5, 4] }, { n: [0, 1, 0], v: [2, 3, 7, 6] },
    { n: [0, 0, -1], v: [0, 1, 3, 2] }, { n: [0, 0, 1], v: [4, 5, 7, 6] },
  ];
  // Helligkeit je Seitenrichtung: Oberseite (zur Kamera) am hellsten
  const shadeOf = n => n[2] < -0.5 ? 1 : n[2] > 0.5 ? 0.45 : Math.abs(n[0]) > 0.5 ? 0.8 : 0.68;

  /** Canvas auf Gerätepixel einstellen; gibt den 2D-Kontext in CSS-Pixeln zurück. */
  function setup(canvas, w, h) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    return ctx;
  }

  /** Drehung um eine Achse um ang (Bogenmaß); bei +90° gleich wie ROT90 in engine.js. */
  function rotFn(axis, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    if (axis === 'x') return ([x, y, z]) => [x, y * c - z * s, y * s + z * c];
    if (axis === 'y') return ([x, y, z]) => [x * c + z * s, y, -x * s + z * c];
    return ([x, y, z]) => [x * c - y * s, x * s + y * c, z];
  }
  const easeOut = t => 1 - Math.pow(1 - Math.min(1, t), 3);

  // ---------- Sichtbarer Zustand des fallenden Steins (weich animiert) ----------
  const ROT_MS = 150;
  const SMOOTH_MS = 40;
  const vis = { id: -1, pos: [0, 0, 0], rot: null };

  function update(dt, game) {
    const a = game && game.active;
    if (!a) return;
    const target = [a.x, a.y, a.z];
    if (a.id !== vis.id) { vis.id = a.id; vis.pos = target; vis.rot = null; return; }
    const k = 1 - Math.exp(-dt / SMOOTH_MS);
    vis.pos = vis.pos.map((v, i) => Math.abs(target[i] - v) < 0.002 ? target[i] : v + (target[i] - v) * k);
    if (vis.rot) {
      vis.rot.t += dt / ROT_MS;
      if (vis.rot.t >= 1) vis.rot = null;
    }
  }

  /** Nach erfolgreichem Drehen aufrufen: Stein dreht sichtbar in die neue Lage. */
  function rotated(axis, dir) { vis.rot = { axis, dir, t: 0 }; }

  // ---------- Flächen sammeln ----------
  /**
   * Außenflächen eines Steins (Zellen relativ zur Drehzelle).
   * place(p) bildet einen Punkt relativ zur Mitte der Drehzelle auf Weltkoordinaten ab.
   */
  function pieceFaces(cells, place, turn, style, out) {
    const keys = new Set(cells.map(c => c.join(',')));
    for (const o of cells) {
      const corners = CORNERS.map(c => place(turn([o[0] + c[0] - 0.5, o[1] + c[1] - 0.5, o[2] + c[2] - 0.5])));
      for (const f of FACES) {
        if (keys.has([o[0] + f.n[0], o[1] + f.n[1], o[2] + f.n[2]].join(','))) continue; // innen
        out.push({ pts: f.v.map(i => corners[i]), n: turn(f.n), style });
      }
    }
  }

  function drawFace(ctx, pts2, fill, stroke, lw) {
    ctx.beginPath();
    ctx.moveTo(pts2[0][0], pts2[0][1]);
    for (let i = 1; i < pts2.length; i++) ctx.lineTo(pts2[i][0], pts2[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }

  /**
   * Flächen sortiert (hinten zuerst) zeichnen.
   * view: { project(p) → [sx, sy], depth(p) → Abstand, facing(center, n) → bool, scale(p) → Größe }
   */
  function drawFaces(ctx, faces, view, unit) {
    for (const f of faces) {
      const c = [0, 1, 2].map(i => (f.pts[0][i] + f.pts[1][i] + f.pts[2][i] + f.pts[3][i]) / 4);
      f.c = c;
      f.front = view.facing(c, f.n);
      f.d = view.depth(c);
    }
    faces.sort((a, b) => b.d - a.d);
    for (const f of faces) {
      const s = f.style;
      if (!f.front && !s.back) continue;
      const k = view.scale(f.c);
      const pts2 = f.pts.map(view.project);
      const shade = shadeOf(f.n);
      const fillA = f.front ? s.fill : s.fill * 0.35;
      const edgeA = f.front ? s.edge : s.edge * 0.4;
      drawFace(ctx, pts2,
        fillA > 0 ? rgba(s.rgb, fillA, shade) : null,
        edgeA > 0 ? rgba(s.edgeRgb, edgeA) : null,
        Math.max(1, unit * s.lw * k));
    }
  }

  const style = (hex, fill, edge, lw, back = false, edgeLight = 0.45) => {
    const rgb = toRgb(hex);
    return { rgb, edgeRgb: lighten(rgb, edgeLight), fill, edge, lw, back };
  };

  // ---------- Schacht ----------
  function perspective(w, h, margin) {
    const unit = (Math.min(w, h) - 2 * margin) / Math.max(COLS, ROWS);
    const cam = DEPTH * 0.85;               // Abstand der Kamera über der Öffnung
    const camPos = [COLS / 2, ROWS / 2, -cam];
    const scale = p => cam / Math.max(0.3, p[2] + cam);
    return {
      unit,
      scale,
      project: p => {
        const k = scale(p);
        return [w / 2 + (p[0] - COLS / 2) * unit * k, h / 2 + (p[1] - ROWS / 2) * unit * k];
      },
      depth: p => (p[0] - camPos[0]) ** 2 + (p[1] - camPos[1]) ** 2 + (p[2] - camPos[2]) ** 2,
      facing: (c, n) => n[0] * (camPos[0] - c[0]) + n[1] * (camPos[1] - c[1]) + n[2] * (camPos[2] - c[2]) > 1e-6,
    };
  }

  function pit(ctx, view, w, h, band, flash) {
    const P = view.project;
    ctx.fillStyle = '#150d26';
    ctx.fillRect(0, 0, w, h);
    const quad = (pts, fill, stroke, lw = 1) => drawFace(ctx, pts.map(P), fill, stroke, lw);
    const walls = (z0, z1, fill) => {
      quad([[0, 0, z0], [COLS, 0, z0], [COLS, 0, z1], [0, 0, z1]], fill);
      quad([[0, ROWS, z0], [COLS, ROWS, z0], [COLS, ROWS, z1], [0, ROWS, z1]], fill);
      quad([[0, 0, z0], [0, ROWS, z0], [0, ROWS, z1], [0, 0, z1]], fill);
      quad([[COLS, 0, z0], [COLS, ROWS, z0], [COLS, ROWS, z1], [COLS, 0, z1]], fill);
    };
    const D = DEPTH;
    // Wände in leicht unterschiedlichen Tönen, Boden dunkel
    quad([[0, 0, 0], [COLS, 0, 0], [COLS, 0, D], [0, 0, D]], '#1e1437');
    quad([[0, ROWS, 0], [COLS, ROWS, 0], [COLS, ROWS, D], [0, ROWS, D]], '#1e1437');
    quad([[0, 0, 0], [0, ROWS, 0], [0, ROWS, D], [0, 0, D]], '#231840');
    quad([[COLS, 0, 0], [COLS, ROWS, 0], [COLS, ROWS, D], [COLS, 0, D]], '#231840');
    quad([[0, 0, D], [COLS, 0, D], [COLS, ROWS, D], [0, ROWS, D]], '#120a20');

    // Tiefe des fallenden Steins als Band an den Wänden
    if (band) walls(band[0], band[1], 'rgba(46,196,182,.13)');
    // Aufleuchten abgeräumter Ebenen
    if (flash && flash.alpha > 0) for (const z of flash.zs) walls(z, z + 1, `rgba(255,255,255,${flash.alpha * 0.55})`);

    // Gitter
    ctx.beginPath();
    const line = (a, b) => { const p = P(a), q = P(b); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
    for (let z = 1; z <= D; z++) {
      line([0, 0, z], [COLS, 0, z]); line([COLS, 0, z], [COLS, ROWS, z]);
      line([COLS, ROWS, z], [0, ROWS, z]); line([0, ROWS, z], [0, 0, z]);
    }
    for (let x = 0; x <= COLS; x++) {
      line([x, 0, 0], [x, 0, D]); line([x, ROWS, 0], [x, ROWS, D]); line([x, 0, D], [x, ROWS, D]);
    }
    for (let y = 0; y <= ROWS; y++) {
      line([0, y, 0], [0, y, D]); line([COLS, y, 0], [COLS, y, D]); line([0, y, D], [COLS, y, D]);
    }
    ctx.strokeStyle = 'rgba(167,123,243,.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (band) {
      for (const z of band) {
        quad([[0, 0, z], [COLS, 0, z], [COLS, ROWS, z], [0, ROWS, z]], null, 'rgba(46,196,182,.55)', 1.5);
      }
    }
    // Rand der Öffnung
    quad([[0, 0, 0], [COLS, 0, 0], [COLS, ROWS, 0], [0, ROWS, 0]], null, '#a77bf3', 3);
  }

  /** Hauptfeld: Schacht, liegende Würfel, Geisterstein, fallender Stein. */
  function board(canvas, game, size, flash = null) {
    const w = size, h = size;
    if (canvas._s !== size) { canvas._ctx = setup(canvas, w, h); canvas._s = size; }
    const ctx = canvas._ctx;
    const view = perspective(w, h, Math.max(4, size * 0.02));
    const playing = game.active && game.status === 'playing';

    let band = null;
    if (playing) {
      const zs = game.active.cells.map(c => c[2]);
      band = [vis.pos[2] + Math.min(...zs), vis.pos[2] + Math.max(...zs) + 1];
    }
    pit(ctx, view, w, h, band, flash);

    const faces = [];
    // Liegende Würfel: nur Außenflächen, nur sichtbare Seiten
    const stackStyles = {};
    for (let z = 0; z < DEPTH; z++) {
      const st = stackStyles[z] || (stackStyles[z] = style(layerColor(z), 0.5, 0.95, 0.045));
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (!game.board[z][y][x]) continue;
          for (const f of FACES) {
            const nx = x + f.n[0], ny = y + f.n[1], nz = z + f.n[2];
            if (nx >= 0 && nx < COLS && ny >= 0 && ny < ROWS && nz >= 0 && nz < DEPTH && game.board[nz][ny][nx]) continue;
            faces.push({ pts: f.v.map(i => [x + CORNERS[i][0], y + CORNERS[i][1], z + CORNERS[i][2]]), n: f.n, style: st });
          }
        }
      }
    }

    if (playing) {
      const a = game.active;
      const color = PIECE_COLORS[a.type];
      // Geisterstein: nur Kanten an der Landeposition
      const gz = game.ghostZ();
      if (gz !== a.z) {
        pieceFaces(a.cells, p => [a.x + 0.5 + p[0], a.y + 0.5 + p[1], gz + 0.5 + p[2]], p => p,
          style(color, 0, 0.45, 0.03), faces);
      }
      // Fallender Stein: auch Rückseiten (schwächer), damit die Form von allen Seiten lesbar ist
      const turn = vis.rot ? rotFn(vis.rot.axis, -(1 - easeOut(vis.rot.t)) * Math.PI / 2 * vis.rot.dir) : p => p;
      const [px, py, pz] = vis.pos;
      pieceFaces(a.cells, p => [px + 0.5 + p[0], py + 0.5 + p[1], pz + 0.5 + p[2]], turn,
        style(color, 0.42, 1, 0.055, true, 0.6), faces);
    }

    drawFaces(ctx, faces, view, view.unit);
  }

  // ---------- Vorschau / Halten (schräg von oben, ohne Perspektive) ----------
  const PREVIEW_TURN = (() => {
    const yaw = rotFn('z', -0.6);
    const pitch = rotFn('x', -0.75);
    return p => pitch(yaw(p));
  })();

  function piece(ctx, type, cx, cy, s, alpha = 1) {
    if (!type) return;
    const cells = SHAPES[type];
    const mid = [0, 1, 2].map(i => (Math.min(...cells.map(c => c[i])) + Math.max(...cells.map(c => c[i]))) / 2);
    const faces = [];
    pieceFaces(cells, p => PREVIEW_TURN([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]]), p => p,
      style(PIECE_COLORS[type], 0.5 * alpha, alpha, 0.07, true, 0.6), faces);
    const view = {
      project: p => [cx + p[0] * s, cy + p[1] * s],
      depth: p => p[2],
      facing: (c, n) => PREVIEW_TURN(n)[2] < -1e-6,
      scale: () => 1,
    };
    // Normalen wurden nicht mitgedreht: facing dreht sie selbst
    drawFaces(ctx, faces, view, s);
  }

  function side(canvas, types, s, dim = false) {
    const box = s * 3.6;
    const w = s * 5, h = box * Math.max(1, types.length);
    if (canvas._key !== `${s}/${types.length}`) {
      canvas._ctx = setup(canvas, w, h);
      canvas._key = `${s}/${types.length}`;
    }
    const ctx = canvas._ctx;
    ctx.clearRect(0, 0, w, h);
    types.forEach((t, i) => piece(ctx, t, w / 2, box * i + box / 2, i === 0 ? s : s * 0.8, dim ? 0.35 : 1));
  }

  // ---------- Tiefenanzeige: Füllstand je Ebene ----------
  function depthMeter(canvas, game, w, segH) {
    const h = DEPTH * segH;
    if (canvas._key !== `${w}/${segH}`) { canvas._ctx = setup(canvas, w, h); canvas._key = `${w}/${segH}`; }
    const ctx = canvas._ctx;
    ctx.clearRect(0, 0, w, h);
    const counts = game.fillCounts();
    for (let z = 0; z < DEPTH; z++) {
      const y = z * segH;
      ctx.fillStyle = '#150d26';
      ctx.fillRect(0, y + 1, w, segH - 2);
      if (counts[z]) {
        ctx.fillStyle = layerColor(z);
        ctx.fillRect(0, y + 1, Math.max(2, w * counts[z] / LAYER_SIZE), segH - 2);
      }
    }
    if (game.active && game.status === 'playing') {
      const zs = game.active.cells.map(c => c[2] + game.active.z);
      const z0 = Math.min(...zs), z1 = Math.max(...zs) + 1;
      ctx.strokeStyle = '#2ec4b6';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, z0 * segH + 1, w - 2, (z1 - z0) * segH - 2);
    }
  }

  return { PIECE_COLORS, board, side, depthMeter, update, rotated };
})();
