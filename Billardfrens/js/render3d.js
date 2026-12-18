// 3D-Ansicht per WebGL (ohne Bibliothek). Tisch-Koordinaten (x, y) in cm werden zu GL (x, Höhe, y).
// Kamera: hinter der Weißen in Stoßrichtung ("cue") oder schräg von oben ("top"); während die Kugeln
// rollen immer von oben. Hilfslinien, Schatten und Funken kommen aus einem Puffer, der je Bild neu gefüllt wird.
const Render3D = (() => {
  const { M4 } = GL;
  let gl = null;
  let P = {};
  let world = null, sphere = null, cube = null, floor = null, dyn = null;
  let W = 1, H = 1, DPR = 1;
  let viewProj = M4.identity(), invViewProj = M4.identity();
  let eye = [127, 200, 180], at = [127, 0, 63.5];
  let camKind = 'top', blending = false;
  const particles = [];
  const LIGHT = (() => { const l = [0.25, 1, 0.45]; const n = Math.hypot(...l); return l.map(v => v / n); })();
  const BG = [0.075, 0.045, 0.13];

  const hex = c => GL.hexRgb(c);
  const FELT = [0.12, 0.075, 0.22], RAIL = hex('#2a1c45'), RAIL_TOP = [0.2, 0.135, 0.33], CUSHION = hex('#3a2861');
  const APRON = [0.1, 0.06, 0.17], HOLE = [0.02, 0.01, 0.04], LINE = [0.65, 0.48, 0.95];

  // ---------- Shader ----------
  const WORLD_VS = `
    attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec4 a_col;
    uniform mat4 u_vp;
    varying vec3 v_wp; varying vec3 v_n; varying vec4 v_col;
    void main() { v_wp = a_pos; v_n = a_nrm; v_col = a_col; gl_Position = u_vp * vec4(a_pos, 1.0); }`;
  const WORLD_FS = `
    precision mediump float;
    varying vec3 v_wp; varying vec3 v_n; varying vec4 v_col;
    uniform vec3 u_light;
    void main() {
      vec3 n = normalize(v_n);
      float diff = max(dot(n, u_light), 0.0);
      vec3 c = v_col.rgb * (0.45 + 0.6 * diff);
      if (v_col.a > 0.5) {
        // Tuch: dezentes Rautenmuster wie in 2D, zur Mitte etwas heller (Lampe über dem Tisch)
        vec2 q = vec2(v_wp.x + v_wp.z, v_wp.x - v_wp.z) / 16.0;
        vec2 g = abs(fract(q) - 0.5);
        float line = 1.0 - smoothstep(0.47, 0.5, max(g.x, g.y));
        c += vec3(0.65, 0.48, 0.95) * line * 0.03;
        float d = length((v_wp.xz - vec2(127.0, 63.5)) / vec2(170.0, 110.0));
        c *= 1.25 - 0.45 * d;
      }
      gl_FragColor = vec4(c, 1.0);
    }`;
  const BALL_VS = `
    attribute vec3 a_pos; attribute vec3 a_nrm;
    uniform mat4 u_vp; uniform mat4 u_model;
    varying vec3 v_wp; varying vec3 v_n;
    void main() {
      vec4 wp = u_model * vec4(a_pos, 1.0);
      v_wp = wp.xyz; v_n = mat3(u_model) * a_nrm;
      gl_Position = u_vp * wp;
    }`;
  const BALL_FS = `
    precision mediump float;
    varying vec3 v_wp; varying vec3 v_n;
    uniform vec3 u_col; uniform vec3 u_light; uniform vec3 u_cam;
    uniform float u_alpha; uniform float u_emis; uniform float u_spec;
    void main() {
      vec3 n = normalize(v_n);
      vec3 v = normalize(u_cam - v_wp);
      float diff = max(dot(n, u_light), 0.0);
      vec3 h = normalize(u_light + v);
      float spec = pow(max(dot(n, h), 0.0), 50.0) * u_spec;
      float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5) * 0.3;
      vec3 c = u_col * (0.4 + 0.65 * diff) + vec3(spec) + u_col * rim + u_col * u_emis;
      gl_FragColor = vec4(c, u_alpha);
    }`;
  const FLAT_VS = `
    attribute vec3 a_pos; attribute vec4 a_col;
    uniform mat4 u_vp; varying vec4 v_col;
    void main() { v_col = a_col; gl_Position = u_vp * vec4(a_pos, 1.0); }`;
  const FLAT_FS = `
    precision mediump float;
    varying vec4 v_col;
    void main() { gl_FragColor = v_col; }`;
  const FLOOR_VS = `
    attribute vec2 a_xy; uniform mat4 u_vp; uniform float u_y; varying vec2 v_xz;
    void main() { v_xz = a_xy; gl_Position = u_vp * vec4(a_xy.x, u_y, a_xy.y, 1.0); }`;
  const FLOOR_FS = `
    precision mediump float;
    varying vec2 v_xz; uniform vec3 u_bg;
    void main() {
      vec2 g = abs(fract(v_xz / 50.0 - 0.5) - 0.5) * 50.0;
      float line = 1.0 - smoothstep(0.0, 1.2, min(g.x, g.y));
      float fade = 1.0 - smoothstep(150.0, 700.0, length(v_xz - vec2(127.0, 63.5)));
      vec3 c = mix(u_bg, vec3(0.45, 0.3, 0.75), line * 0.16 * fade);
      gl_FragColor = vec4(c, 1.0);
    }`;

  // ---------- Geometrie ----------
  function buildWorld() {
    const { w: Wt, h: Ht, rail, r: R } = TABLE;
    const data = [], idx = [];
    const vert = (p, n, c, flag) => data.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], flag);
    const quad = (a, b, c, d, n, col, flag = 0) => {
      const i = data.length / 10;
      vert(a, n, col, flag); vert(b, n, col, flag); vert(c, n, col, flag); vert(d, n, col, flag);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    // Quader (x0..x1, y0..y1 Höhe, z0..z1); topCol für die Oberseite
    const box = (x0, y0, z0, x1, y1, z1, col, topCol = col, flag = 0) => {
      quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], topCol, flag);
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col);
      quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col);
    };
    const disc = (cx, y, cz, r, col, seg = 28) => {
      const i0 = data.length / 10;
      vert([cx, y, cz], [0, 1, 0], col, 0);
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2;
        vert([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], [0, 1, 0], col, 0);
      }
      for (let s = 0; s < seg; s++) idx.push(i0, i0 + 2 + s, i0 + 1 + s);
    };
    const RT = 4.6, CU = 2.6, CH = 3.9; // Rahmenhöhe, Bandenbreite, Bandenhöhe
    // Tuch
    box(-CU - 0.4, -2, -CU - 0.4, Wt + CU + 0.4, 0, Ht + CU + 0.4, FELT, FELT, 1);
    // Rahmen
    box(-rail, -2, -rail, Wt + rail, RT, -CU, RAIL, RAIL_TOP);
    box(-rail, -2, Ht + CU, Wt + rail, RT, Ht + rail, RAIL, RAIL_TOP);
    box(-rail, -2, -CU, -CU, RT, Ht + CU, RAIL, RAIL_TOP);
    box(Wt + CU, -2, -CU, Wt + rail, RT, Ht + CU, RAIL, RAIL_TOP);
    // Zarge unter dem Tisch
    box(-rail + 3, -16, -rail + 3, Wt + rail - 3, -2, Ht + rail - 3, APRON);
    // Banden
    for (let i = 0; i < 6; i++) {
      const s = SEGMENTS[i];
      const x0 = Math.min(s.ax, s.ax + s.dx), x1 = Math.max(s.ax, s.ax + s.dx);
      const z0 = Math.min(s.ay, s.ay + s.dy), z1 = Math.max(s.ay, s.ay + s.dy);
      if (s.dy === 0) {
        if (s.ay === 0) box(x0, 0, -CU, x1, CH, 0, CUSHION);
        else box(x0, 0, Ht, x1, CH, Ht + CU, CUSHION);
      } else if (s.ax === 0) box(-CU, 0, z0, 0, CH, z1, CUSHION);
      else box(Wt, 0, z0, Wt + CU, CH, z1, CUSHION);
    }
    // Löcher (dunkle Scheiben auf Tuch- und Rahmenhöhe)
    for (const p of POCKETS) {
      disc(p.x, 0.03, p.y, p.r, HOLE);
      disc(p.x, CH + 0.02, p.y, p.r, HOLE);
      disc(p.x, RT + 0.02, p.y, p.r, HOLE);
    }
    // Rauten auf dem Rahmen
    for (let i = 1; i < 8; i++) {
      if (i === 4) continue;
      const x = Wt / 8 * i;
      disc(x, RT + 0.02, -rail / 2 - 1, 0.9, LINE, 10);
      disc(x, RT + 0.02, Ht + rail / 2 + 1, 0.9, LINE, 10);
    }
    for (let i = 1; i < 4; i++) {
      const z = Ht / 4 * i;
      disc(-rail / 2 - 1, RT + 0.02, z, 0.9, LINE, 10);
      disc(Wt + rail / 2 + 1, RT + 0.02, z, 0.9, LINE, 10);
    }
    // Fußpunkt
    disc(TABLE.foot, 0.02, Ht / 2, 0.7, [0.3, 0.22, 0.45], 12);
    void R;
    return GL.mesh(gl, data, [['a_pos', 3], ['a_nrm', 3], ['a_col', 4]], idx);
  }

  function buildSphere(seg = 24, rings = 16) {
    const data = [], idx = [];
    for (let r = 0; r <= rings; r++) {
      const th = r / rings * Math.PI;
      for (let s = 0; s <= seg; s++) {
        const ph = s / seg * Math.PI * 2;
        const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        data.push(x, y, z, x, y, z);
      }
    }
    for (let r = 0; r < rings; r++) {
      for (let s = 0; s < seg; s++) {
        const a = r * (seg + 1) + s, b = a + seg + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return GL.mesh(gl, data, [['a_pos', 3], ['a_nrm', 3]], idx);
  }

  function buildCube() {
    const data = [], idx = [];
    const faces = [
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    ];
    for (const [n, u, v] of faces) {
      const i = data.length / 6;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        data.push(0.5 * (n[0] + a * u[0] + b * v[0]), 0.5 * (n[1] + a * u[1] + b * v[1]), 0.5 * (n[2] + a * u[2] + b * v[2]), ...n);
      }
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    return GL.mesh(gl, data, [['a_pos', 3], ['a_nrm', 3]], idx);
  }

  function init(canvas) {
    try {
      gl = canvas.getContext('webgl', { antialias: true, alpha: false }) || canvas.getContext('experimental-webgl');
      if (!gl) return false;
      P.world = GL.program(gl, WORLD_VS, WORLD_FS);
      P.ball = GL.program(gl, BALL_VS, BALL_FS);
      P.flat = GL.program(gl, FLAT_VS, FLAT_FS);
      P.floor = GL.program(gl, FLOOR_VS, FLOOR_FS);
      world = buildWorld();
      sphere = buildSphere();
      cube = buildCube();
      const F = 3000;
      floor = GL.mesh(gl, [-F, -F, F, -F, F, F, -F, -F, F, F, -F, F], [['a_xy', 2]]);
      dyn = { vbo: gl.createBuffer(), layout: [['a_pos', 3], ['a_col', 4]], stride: 7, count: 0 };
      return true;
    } catch (err) {
      console.warn('Billardfrens: WebGL not available', err);
      gl = null;
      return false;
    }
  }

  function resize(w, h, dpr) {
    W = w; H = h; DPR = dpr;
    const c = gl.canvas;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    c.style.width = w + 'px';
    c.style.height = h + 'px';
  }

  // ---------- Kamera ----------
  const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  function topCam() {
    const { w: Wt, h: Ht } = TABLE;
    if (W / H >= 1.1) return { eye: [Wt / 2, 215 * Math.max(1, 1.75 / (W / H)), Ht / 2 + 118 * Math.max(1, 1.75 / (W / H))], at: [Wt / 2, 0, Ht / 2 + 6] };
    // hochkant: vom Kopfende über den Tisch
    const k = Math.max(1, 0.62 / (W / H));
    return { eye: [-95 * k, 250 * k, Ht / 2], at: [Wt / 2 + 12, 0, Ht / 2] };
  }

  function cueCam(cue, d, h) {
    const back = 34 + 70 * h, up = 7 + 75 * h, ahead = 20 + 45 * h;
    return {
      eye: [cue.x - d[0] * back, up, cue.y - d[1] * back],
      at: [cue.x + d[0] * ahead, 0, cue.y + d[1] * ahead],
    };
  }

  function updateCamera(target, kind, dt, freeze) {
    if (freeze) return;
    if (kind !== camKind) { camKind = kind; blending = true; }
    const rate = blending ? 3.2 : 16;
    const k = 1 - Math.exp(-rate * dt);
    eye = lerp(eye, target.eye, k);
    at = lerp(at, target.at, k);
    if (blending && dist3(eye, target.eye) < 1.5 && dist3(at, target.at) < 1.5) blending = false;
  }

  function applyCamera() {
    const aspect = W / H;
    const fovy = aspect < 1 ? 1.05 : 0.85;
    const proj = M4.perspective(fovy, aspect, 1, 4000);
    viewProj = M4.multiply(proj, M4.lookAt(eye, at, [0, 1, 0]));
    invViewProj = M4.invert(viewProj);
  }

  /** Bildpunkt (CSS-Pixel) -> Punkt auf der Ebene der Ballmitten (Tisch-Koordinaten) oder null. */
  function pick(px, py) {
    const nx = px / W * 2 - 1, ny = 1 - py / H * 2;
    const un = (x, y, z) => {
      const m = invViewProj;
      const X = m[0] * x + m[4] * y + m[8] * z + m[12];
      const Y = m[1] * x + m[5] * y + m[9] * z + m[13];
      const Z = m[2] * x + m[6] * y + m[10] * z + m[14];
      const Wv = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [X / Wv, Y / Wv, Z / Wv];
    };
    const a = un(nx, ny, -1), b = un(nx, ny, 1);
    const R = TABLE.r;
    const dy = b[1] - a[1];
    if (Math.abs(dy) < 1e-6) return null;
    const t = (R - a[1]) / dy;
    if (t < 0) return null;
    return { x: a[0] + (b[0] - a[0]) * t, y: a[2] + (b[2] - a[2]) * t };
  }

  // ---------- Zeichnen ----------
  let flatData = [];
  const pushV = (x, y, z, c, a) => flatData.push(x, y, z, c[0], c[1], c[2], a);
  /** Flacher Strich auf dem Tuch (Höhe y) von (x0,z0) nach (x1,z1), Breite w. */
  function seg(x0, z0, x1, z1, w, c, a, y = 0.06) {
    let dx = x1 - x0, dz = z1 - z0;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    const nx = -dz / l * w / 2, nz = dx / l * w / 2;
    pushV(x0 + nx, y, z0 + nz, c, a); pushV(x0 - nx, y, z0 - nz, c, a); pushV(x1 - nx, y, z1 - nz, c, a);
    pushV(x0 + nx, y, z0 + nz, c, a); pushV(x1 - nx, y, z1 - nz, c, a); pushV(x1 + nx, y, z1 + nz, c, a);
  }
  function dashed(x0, z0, x1, z1, w, c, a, on = 1.6, off = 1.6) {
    const l = Math.hypot(x1 - x0, z1 - z0);
    if (l < 1e-6) return;
    const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    for (let s = 0; s < l; s += on + off) {
      const e = Math.min(l, s + on);
      seg(x0 + ux * s, z0 + uz * s, x0 + ux * e, z0 + uz * e, w, c, a);
    }
  }
  function ring(cx, cz, r, w, c, a, dashes = 18) {
    for (let i = 0; i < dashes; i++) {
      const a0 = i / dashes * Math.PI * 2, a1 = (i + 0.5) / dashes * Math.PI * 2;
      seg(cx + Math.cos(a0) * r, cz + Math.sin(a0) * r, cx + Math.cos(a1) * r, cz + Math.sin(a1) * r, w, c, a);
    }
  }
  /** Weicher Schatten: Fächer mit Alpha zur Mitte. */
  function shadow(cx, cz, r, a) {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      pushV(cx, 0.04, cz, [0, 0, 0], a);
      pushV(cx + Math.cos(a0) * r, 0.04, cz + Math.sin(a0) * r, [0, 0, 0], 0);
      pushV(cx + Math.cos(a1) * r, 0.04, cz + Math.sin(a1) * r, [0, 0, 0], 0);
    }
  }
  function rect(x0, z0, x1, z1, c, a, y = 0.05) {
    pushV(x0, y, z0, c, a); pushV(x1, y, z0, c, a); pushV(x1, y, z1, c, a);
    pushV(x0, y, z0, c, a); pushV(x1, y, z1, c, a); pushV(x0, y, z1, c, a);
  }

  function flushFlat() {
    if (!flatData.length) return;
    gl.useProgram(P.flat.p);
    gl.uniformMatrix4fv(P.flat.u.u_vp, false, viewProj);
    gl.bindBuffer(gl.ARRAY_BUFFER, dyn.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(flatData), gl.DYNAMIC_DRAW);
    dyn.count = flatData.length / 7;
    GL.bind(gl, P.flat, dyn);
    gl.drawArrays(gl.TRIANGLES, 0, dyn.count);
    flatData = [];
  }

  function useBall() {
    gl.useProgram(P.ball.p);
    gl.uniformMatrix4fv(P.ball.u.u_vp, false, viewProj);
    gl.uniform3fv(P.ball.u.u_cam, eye);
    gl.uniform3fv(P.ball.u.u_light, LIGHT);
    GL.bind(gl, P.ball, sphere);
  }
  function solid(model, col, opts = {}) {
    gl.uniformMatrix4fv(P.ball.u.u_model, false, model);
    gl.uniform3fv(P.ball.u.u_col, col);
    gl.uniform1f(P.ball.u.u_alpha, opts.alpha != null ? opts.alpha : 1);
    gl.uniform1f(P.ball.u.u_emis, opts.emis || 0);
    gl.uniform1f(P.ball.u.u_spec, opts.spec != null ? opts.spec : 0.6);
  }

  const nrm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const EYE_DIR = [-1, 1].map(s => nrm([s * 0.42, 0.42, 0.8]));
  const PUPIL_DIR = EYE_DIR.map(d => nrm([d[0] * 0.55, d[1] * 0.55, d[2] * 0.55 + 0.45]));
  const WHITE = [1, 1, 1], PUPIL = [0.07, 0.04, 0.12];
  const colorOf = b => hex(b.owner === -2 ? CUE_COLOR : b.c < 0 ? NEUTRAL_COLOR : BALL_COLORS[b.c % BALL_COLORS.length]);

  function drawBall(game, b, i, now) {
    const R = TABLE.r;
    const p = [b.x, R, b.y];
    solid(M4.scaleAt(p, R, R, R), colorOf(b), { spec: 0.7 });
    GL.draw(gl, sphere);
    if (i === 0) return;
    // Blick: Laufrichtung, sonst zur Weißen
    const cue = game.balls[0];
    let lx = b.vx, ly = b.vy;
    if (lx === 0 && ly === 0) { lx = cue.x - b.x; ly = cue.y - b.y; }
    const ll = Math.hypot(lx, ly) || 1;
    const Z = [lx / ll, 0, ly / ll], Y = [0, 1, 0], X = [Z[2], 0, -Z[0]];
    const toW = d => [X[0] * d[0] + Y[0] * d[1] + Z[0] * d[2], X[1] * d[0] + Y[1] * d[1] + Z[1] * d[2], X[2] * d[0] + Y[2] * d[1] + Z[2] * d[2]];
    const neutral = b.c < 0;
    const blink = neutral || ((now / 1000 + i * 0.77) % 4.3) < 0.12;
    const er = R * 0.28;
    for (let s = 0; s < 2; s++) {
      const d = toW(EYE_DIR[s]);
      const e = [p[0] + d[0] * R * 0.82, p[1] + d[1] * R * 0.82, p[2] + d[2] * R * 0.82];
      const sy = blink ? 0.18 : 1;
      solid(M4.basis(e, X.map(v => v * er), Y.map(v => v * er * sy), Z.map(v => v * er)), blink ? PUPIL : WHITE, { spec: 0.8 });
      GL.draw(gl, sphere);
      if (!blink) {
        const pd = toW(PUPIL_DIR[s]);
        const k = er * 0.62, pr = er * 0.5;
        solid(M4.scaleAt([e[0] + pd[0] * k, e[1] + pd[1] * k, e[2] + pd[2] * k], pr, pr, pr), PUPIL, { spec: 1 });
        GL.draw(gl, sphere);
      }
    }
  }

  function drawCue(game, aim) {
    const cue = game.balls[0];
    const R = TABLE.r;
    const dx = aim.dx, dz = aim.dy;
    const back = R + 1.5 + (aim.p || 0) * 18;
    const L = 140, tilt = 0.09;
    const b = nrm([-dx, tilt, -dz]);                 // von der Spitze zum Griff
    const side = nrm([b[2], 0, -b[0]]);
    const up = [side[1] * b[2] - side[2] * b[1], side[2] * b[0] - side[0] * b[2], side[0] * b[1] - side[1] * b[0]];
    const tip = [cue.x - dx * back, R, cue.y - dz * back];
    GL.bind(gl, P.ball, cube);
    const part = (from, len, thick, col, spec = 0.4) => {
      const c = [tip[0] + b[0] * (from + len / 2), tip[1] + b[1] * (from + len / 2), tip[2] + b[2] * (from + len / 2)];
      solid(M4.basis(c, b.map(v => v * len), up.map(v => v * thick), side.map(v => v * thick)), col, { spec });
      GL.draw(gl, cube);
    };
    part(0, 0.8, 1.15, hex('#2ec4b6'));
    part(0.8, 4, 1.2, hex('#e6dcf7'));
    part(4.8, 95, 1.3, hex('#a99bc4'));
    part(99.8, L - 99.8, 1.7, hex('#574384'));
    GL.bind(gl, P.ball, sphere);
  }

  function aimLines(game, aim, mine) {
    const cue = game.balls[0];
    const R = TABLE.r;
    const { dx, dy } = aim;
    const hit = castAim(game.balls, cue.x, cue.y, dx, dy);
    const white = [0.95, 0.92, 0.98];
    dashed(cue.x + dx * R, cue.y + dy * R, hit.gx, hit.gy, 0.45, white, mine ? 0.6 : 0.35);
    ring(hit.gx, hit.gy, R, 0.35, white, mine ? 0.7 : 0.4);
    if (hit.hit > 0) {
      const t = game.balls[hit.hit];
      let nx = t.x - hit.gx, ny = t.y - hit.gy;
      const nl = Math.hypot(nx, ny) || 1;
      nx /= nl; ny /= nl;
      const cut = dx * nx + dy * ny;
      seg(t.x, t.y, t.x + nx * 28 * cut, t.y + ny * 28 * cut, 0.55, hex('#2ec4b6'), 0.85);
      const tx = dx - cut * nx, ty = dy - cut * ny;
      seg(hit.gx, hit.gy, hit.gx + tx * 16, hit.gy + ty * 16, 0.4, white, 0.3);
    }
    return hit;
  }

  function burst(x, y, color, n = 14, speed = 40) {
    const c = hex(color);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y: 2 + Math.random() * 3, z: y, vx: Math.cos(a) * v, vy: 20 + Math.random() * 30, vz: Math.sin(a) * v, life: 1, c });
    }
  }

  /**
   * opts: { aim, mine, hand, now, dt (s), cam: 'cue'|'top', camH (0–1), freeze }
   */
  function frame(game, o = {}) {
    if (!gl) return;
    const dt = Math.min(0.1, o.dt || 0.016);
    const now = o.now || performance.now();
    // Kamera
    let kind = 'top', target = topCam();
    if (game && game.phase === 'aim' && o.cam === 'cue' && o.aim && game.balls[0].on) {
      kind = 'cue';
      target = cueCam(game.balls[0], [o.aim.dx, o.aim.dy], o.camH != null ? o.camH : 0.35);
    }
    updateCamera(target, kind, dt, o.freeze);
    applyCamera();

    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(BG[0], BG[1], BG[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    // Boden
    gl.disable(gl.CULL_FACE);
    gl.useProgram(P.floor.p);
    gl.uniformMatrix4fv(P.floor.u.u_vp, false, viewProj);
    gl.uniform1f(P.floor.u.u_y, -80);
    gl.uniform3fv(P.floor.u.u_bg, BG);
    GL.bind(gl, P.floor, floor);
    GL.draw(gl, floor);
    gl.disable(gl.CULL_FACE);

    // Tisch
    gl.useProgram(P.world.p);
    gl.uniformMatrix4fv(P.world.u.u_vp, false, viewProj);
    gl.uniform3fv(P.world.u.u_light, LIGHT);
    GL.bind(gl, P.world, world);
    GL.draw(gl, world);

    // Flaches auf dem Tuch: Kopflinie, Bereich für die Weiße, Schatten, Hilfslinien
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    dashed(TABLE.kitchen, 0, TABLE.kitchen, TABLE.h, 0.35, LINE, 0.25, 2, 2);
    let hit = null;
    if (game) {
      const cue = game.balls[0];
      if (o.hand && game.phase === 'aim') {
        if (game.hand === 'kitchen') rect(0, 0, TABLE.kitchen, TABLE.h, hex('#7bd389'), 0.07, 0.03);
        ring(cue.x, cue.y, TABLE.r * 1.9 * (1 + 0.15 * Math.sin(now / 200)), 0.4, hex('#7bd389'), 0.85);
      }
      for (const b of game.balls) if (b.on) shadow(b.x + 0.8, b.y + 0.6, TABLE.r * 1.25, 0.45);
      if (o.aim && game.phase === 'aim' && cue.on) hit = aimLines(game, o.aim, o.mine);
    }
    flushFlat();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    if (game) {
      useBall();
      game.balls.forEach((b, i) => { if (b.on) drawBall(game, b, i, now); });
      if (o.aim && game.phase === 'aim' && game.balls[0].on) drawCue(game, o.aim);
      // Funken
      for (let i = particles.length - 1; i >= 0; i--) {
        const q = particles[i];
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy -= 120 * dt; q.vx *= 0.95; q.vz *= 0.95;
        q.life -= dt * 1.5;
        if (q.life <= 0 || q.y < 0) { particles.splice(i, 1); continue; }
        const s = 0.6 * q.life;
        solid(M4.scaleAt([q.x, q.y, q.z], s, s, s), q.c, { emis: 0.6, spec: 0 });
        GL.draw(gl, sphere);
      }
      // Geisterkugel (durchscheinend)
      if (hit && o.mine) {
        gl.enable(gl.BLEND);
        gl.depthMask(false);
        solid(M4.scaleAt([hit.gx, TABLE.r, hit.gy], TABLE.r, TABLE.r, TABLE.r), [0.95, 0.92, 0.98], { alpha: 0.18, spec: 0.3 });
        GL.draw(gl, sphere);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    }
  }

  return {
    init, resize, frame, pick, burst,
    get ok() { return !!gl; },
  };
})();
