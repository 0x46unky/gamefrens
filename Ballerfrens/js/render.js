// Zeichnen per WebGL: Karte aus Quadern mit hellen Kanten, Himmel, Abgrund mit Raster,
// Bälle mit Augen, Schatten, Schüsse, Wölkchen. Namen und Wumms auf einer 2D-Ebene darüber.
const Render = (() => {
  const { M4 } = GL;
  let gl = null, hud = null, hctx = null;
  let W = 1, H = 1, DPR = 1;
  let P = {};                 // Programme
  let world = null, glass = null, movers = [], sphere = null, torus = null, quad = null, floor = null, skyQuad = null;
  let map = null;
  let viewProj = M4.identity(), camEye = [0, 0, 0];
  const particles = [];
  const vis = new Map();      // je Ball: Quetschen, Blinzeln, Trefferblitz

  const SKY_TOP = [0.09, 0.05, 0.16], HORIZON = [0.24, 0.16, 0.38], DEEP = [0.05, 0.03, 0.1];
  const LIGHT = (() => { const l = [0.45, 0.85, 0.3]; const n = Math.hypot(...l); return l.map(v => v / n); })();

  // ---------- Shader ----------
  const FOG = `
    uniform vec3 u_cam; uniform vec3 u_fog; uniform vec2 u_fogRange;
    vec3 fogMix(vec3 c, vec3 wp) {
      float d = distance(wp, u_cam);
      return mix(c, u_fog, smoothstep(u_fogRange.x, u_fogRange.y, d));
    }`;
  const WORLD_VS = `
    attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec4 a_col; attribute vec4 a_edge;
    uniform mat4 u_vp; uniform vec3 u_off;
    varying vec3 v_wp; varying vec3 v_lp; varying vec3 v_n; varying vec4 v_col; varying vec4 v_edge;
    void main() {
      v_lp = a_pos; v_wp = a_pos + u_off; v_n = a_nrm; v_col = a_col; v_edge = a_edge;
      gl_Position = u_vp * vec4(v_wp, 1.0);
    }`;
  const WORLD_FS = `
    precision mediump float;
    varying vec3 v_wp; varying vec3 v_lp; varying vec3 v_n; varying vec4 v_col; varying vec4 v_edge;
    uniform vec3 u_light; uniform float u_time; uniform float u_alpha;
    ${FOG}
    void main() {
      vec3 n = normalize(v_n);
      float diff = max(dot(n, u_light), 0.0);
      float shade = 0.5 + 0.5 * diff + 0.08 * n.y;
      vec3 c = v_col.rgb;
      // leichtes Schachbrett (1 m) auf Oberseiten, damit Tempo und Abstand lesbar sind
      if (n.y > 0.75) {
        float k = mod(floor(v_lp.x) + floor(v_lp.z), 2.0);   // Muster fährt mit der Plattform mit
        c *= 0.96 + 0.05 * k;
      }
      // helle Kanten
      float d = min(min(v_edge.x, v_edge.z - v_edge.x), min(v_edge.y, v_edge.w - v_edge.y));
      float e = 1.0 - smoothstep(0.05, 0.11, d);
      c = c * shade;
      c = mix(c, v_col.rgb * 0.55 + vec3(0.5), e * 0.75);
      // Sprungfelder pulsieren
      c += v_col.a * (0.25 + 0.2 * sin(u_time * 6.0)) * vec3(1.0, 0.9, 0.5);
      gl_FragColor = vec4(fogMix(c, v_wp), u_alpha);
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
    uniform vec3 u_col; uniform vec3 u_light; uniform float u_alpha; uniform float u_emis; uniform float u_spec;
    ${FOG}
    void main() {
      vec3 n = normalize(v_n);
      vec3 v = normalize(u_cam - v_wp);
      float diff = max(dot(n, u_light), 0.0);
      vec3 h = normalize(u_light + v);
      float spec = pow(max(dot(n, h), 0.0), 40.0) * u_spec;
      float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5) * 0.35;
      vec3 c = u_col * (0.42 + 0.62 * diff) + vec3(spec) + u_col * rim + u_col * u_emis;
      gl_FragColor = vec4(fogMix(c, v_wp), u_alpha);
    }`;
  const SHADOW_VS = `
    attribute vec2 a_xy;
    uniform mat4 u_vp; uniform mat4 u_model;
    varying vec2 v_xy;
    void main() { v_xy = a_xy; gl_Position = u_vp * u_model * vec4(a_xy.x, 0.0, a_xy.y, 1.0); }`;
  const SHADOW_FS = `
    precision mediump float;
    varying vec2 v_xy; uniform float u_alpha; uniform vec3 u_col;
    void main() {
      float r = length(v_xy);
      if (r > 1.0) discard;
      gl_FragColor = vec4(u_col, u_alpha * (1.0 - smoothstep(0.55, 1.0, r)));
    }`;
  const FLOOR_VS = `
    attribute vec2 a_xy;
    uniform mat4 u_vp; uniform float u_y;
    varying vec3 v_wp;
    void main() { v_wp = vec3(a_xy.x, u_y, a_xy.y); gl_Position = u_vp * vec4(v_wp, 1.0); }`;
  const FLOOR_FS = `
    precision mediump float;
    varying vec3 v_wp;
    ${FOG}
    void main() {
      vec2 g = abs(fract(v_wp.xz / 4.0 - 0.5) - 0.5) * 4.0;
      float line = 1.0 - smoothstep(0.0, 0.12, min(g.x, g.y));
      vec3 c = mix(vec3(0.07, 0.04, 0.13), vec3(0.45, 0.3, 0.75), line * 0.5);
      gl_FragColor = vec4(fogMix(c, v_wp), 1.0);
    }`;
  const SKY_VS = `
    attribute vec2 a_xy; uniform mat4 u_inv; varying vec3 v_dir;
    void main() {
      vec4 far = u_inv * vec4(a_xy, 1.0, 1.0);
      vec4 near = u_inv * vec4(a_xy, -1.0, 1.0);
      v_dir = far.xyz / far.w - near.xyz / near.w;
      gl_Position = vec4(a_xy, 0.9999, 1.0);
    }`;
  const SKY_FS = `
    precision mediump float;
    varying vec3 v_dir; uniform vec3 u_top; uniform vec3 u_hor; uniform vec3 u_deep;
    void main() {
      float y = normalize(v_dir).y;
      vec3 c = y > 0.0 ? mix(u_hor, u_top, smoothstep(0.0, 0.55, y)) : mix(u_hor, u_deep, smoothstep(0.0, 0.35, -y));
      gl_FragColor = vec4(c, 1.0);
    }`;

  // ---------- Geometrie ----------
  function buildWorld(list) {
    const data = [];
    const faces = [
      // Achse, Vorzeichen, Achsen für u und v
      [0, 1, 2, 1], [0, -1, 2, 1], [1, 1, 0, 2], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 0, 1],
    ];
    for (const b of list) {
      const bc = b.c0 || b.c;     // bewegliche Plattformen in Grundstellung, verschoben wird beim Zeichnen
      const col = GL.hexRgb(b.col);
      const emis = b.pad ? 1 : 0;
      for (const [ax, sg, ua, va] of faces) {
        const nl = [0, 0, 0]; nl[ax] = sg;
        const n = mulR(b.R, nl);
        const su = b.h[ua] * 2, sv = b.h[va] * 2;
        const corner = (u, v) => {
          const l = [0, 0, 0];
          l[ax] = sg * b.h[ax]; l[ua] = (u - 0.5) * su; l[va] = (v - 0.5) * sv;
          const w = mulR(b.R, l);
          return [bc[0] + w[0], bc[1] + w[1], bc[2] + w[2], n[0], n[1], n[2], col[0], col[1], col[2], emis, u * su, v * sv, su, sv];
        };
        const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
        for (const i of [0, 1, 2, 0, 2, 3]) data.push(...q[i]);
      }
    }
    return GL.mesh(gl, data, [['a_pos', 3], ['a_nrm', 3], ['a_col', 4], ['a_edge', 4]]);
  }
  const mulR = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];

  /** Ring (Torus) in der xy-Ebene, Radius 1, Rohr 0.09. */
  function buildTorus(seg = 40, tube = 10, r = 0.09) {
    const data = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j <= tube; j++) {
        const b = j / tube * Math.PI * 2, cb = Math.cos(b), sb = Math.sin(b);
        data.push(ca * (1 + r * cb), sa * (1 + r * cb), r * sb, ca * cb, sa * cb, sb);
      }
    }
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < tube; j++) {
        const a = i * (tube + 1) + j, b = a + tube + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return GL.mesh(gl, data, [['a_pos', 3], ['a_nrm', 3]], idx);
  }

  function buildSphere(seg = 28, rings = 18) {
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

  function init(glCanvas, hudCanvas) {
    gl = glCanvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }) ||
      glCanvas.getContext('experimental-webgl');
    if (!gl) return false;
    hud = hudCanvas;
    hctx = hud.getContext('2d');
    P.world = GL.program(gl, WORLD_VS, WORLD_FS);
    P.ball = GL.program(gl, BALL_VS, BALL_FS);
    P.shadow = GL.program(gl, SHADOW_VS, SHADOW_FS);
    P.floor = GL.program(gl, FLOOR_VS, FLOOR_FS);
    P.sky = GL.program(gl, SKY_VS, SKY_FS);
    sphere = buildSphere();
    torus = buildTorus();
    quad = GL.mesh(gl, [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], [['a_xy', 2]]);
    skyQuad = quad;
    const F = 400;
    floor = GL.mesh(gl, [-F, -F, F, -F, F, F, -F, -F, F, F, -F, F], [['a_xy', 2]]);
    gl.enable(gl.DEPTH_TEST);
    return true;
  }

  function setMap(m) {
    map = m;
    world = buildWorld(m.boxes.filter(b => !b.move && !b.glass));
    // Röhrendächer: halbdurchsichtig, zuletzt gezeichnet (die Kamera schaut von oben hinein)
    const gl2 = m.boxes.filter(b => !b.move && b.glass);
    glass = gl2.length ? buildWorld(gl2) : null;
    movers = m.boxes.filter(b => b.move).map(b => ({ box: b, mesh: buildWorld([b]) }));
  }

  function resize(w, h, dpr) {
    W = w; H = h; DPR = Math.min(dpr || 1, 2);
    for (const c of [gl.canvas, hud]) {
      c.width = Math.round(w * DPR); c.height = Math.round(h * DPR);
      c.style.width = w + 'px'; c.style.height = h + 'px';
    }
  }

  // ---------- Effekte ----------
  function visOf(id) {
    let v = vis.get(id);
    if (!v) { v = { squash: 0, sqv: 0, pvy: 0, flash: 0, blink: 2 + Math.random() * 3, blinkT: 0, q: null, w: [0, 0, 0] }; vis.set(id, v); }
    return v;
  }

  // ---------- Wabbeln: gedämpfte Feder (squash > 0 platt, < 0 gestreckt) ----------
  // v15 stärker: ~3 Schwingungen/s, klingt in ~1,5 s ab (vorher Dämpfung 0.17 ≈ 1 s); Stöße × WOBBLE_KICK
  const WOBBLE_W = 2 * Math.PI * 3.2, WOBBLE_DAMP = 0.11, WOBBLE_KICK = 1.45;
  const SQUASH_Y = 0.36, SQUASH_XZ = 0.2;   // Verformung je Einheit (vorher 0.22 / 0.12)
  /** Stoß in die Feder: positiv drückt platt (Landung), negativ streckt (Absprung). */
  const wobble = (id, kick) => { const v = visOf(id); v.sqv += kick * WOBBLE_KICK; };
  function updateWobble(b, v, dt) {
    // Fremde Bälle melden kein Landen/Springen: an der Fallgeschwindigkeit erkennen
    if (b.ctrl === 'remote') {
      if (v.pvy < -4 && Math.abs(b.v[1]) < 1.5) v.sqv += Math.min(14, -v.pvy * 1.1) * WOBBLE_KICK;
      else if (v.pvy < 2 && b.v[1] > 6) v.sqv -= 9 * WOBBLE_KICK;
      v.pvy = b.v[1];
    }
    const n = dt > 0.02 ? 2 : 1, h = dt / n;
    for (let i = 0; i < n; i++) {
      v.sqv += (-WOBBLE_W * WOBBLE_W * v.squash - 2 * WOBBLE_DAMP * WOBBLE_W * v.sqv) * h;
      v.squash += v.sqv * h;
    }
    if (v.squash > 0.9) { v.squash = 0.9; v.sqv = Math.min(0, v.sqv); }
    if (v.squash < -0.9) { v.squash = -0.9; v.sqv = Math.max(0, v.sqv); }
  }

  // ---------- Drehlage der Bälle (nur Darstellung): Quaternionen [x, y, z, w] ----------
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const qAxis = (ax, ay, az, ang) => { const s = Math.sin(ang / 2); return [ax * s, ay * s, az * s, Math.cos(ang / 2)]; };
  const qNorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return q.map(x => x / l); };
  /** Vektor v mit q drehen. */
  function qRot(q, v) {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
  }
  /** Aufrecht, Gesicht (lokal +z) in Blickrichtung. */
  const qUpright = face => qAxis(0, 1, 0, face);

  /**
   * Rollen ohne Rutschen: Winkelgeschwindigkeit = (oben × v) / r. In der Luft dreht der Ball mit der letzten
   * Drehung weiter. Langsam und im Stand richtet er sich auf (Augen sichtbar, Blick = Schussrichtung).
   */
  function updateSpin(b, v, dt) {
    if (!v.q) v.q = qUpright(b.face);
    const R = Engine.RULES.radius;
    const grounded = b.ctrl === 'remote' ? Math.abs(b.v[1]) < 1.5 : b.ground;
    if (grounded) v.w = [b.v[2] / R, 0, -b.v[0] / R];
    else v.w = v.w.map(x => x * Math.exp(-0.5 * dt));
    const wl = Math.hypot(v.w[0], v.w[1], v.w[2]);
    if (wl > 1e-4) v.q = qNorm(qMul(qAxis(v.w[0] / wl, v.w[1] / wl, v.w[2] / wl, wl * dt), v.q));
    const sp = Math.hypot(b.v[0], b.v[2]);
    const k = 1 - Math.exp(-dt * 5 * Math.max(0, 1 - sp / 2.5));
    if (k > 0) {
      let t = qUpright(b.face);
      if (t[0] * v.q[0] + t[1] * v.q[1] + t[2] * v.q[2] + t[3] * v.q[3] < 0) t = t.map(x => -x);
      v.q = qNorm(v.q.map((x, i) => x + (t[i] - x) * k));
    }
  }
  function puff(p, color, n, speed, size = 0.12, life = 0.5) {
    const c = typeof color === 'string' ? GL.hexRgb(color) : color;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = speed * (0.4 + Math.random() * 0.6);
      const r = Math.sqrt(1 - u * u);
      particles.push({ p: p.slice(), v: [Math.cos(a) * r * s, u * s + speed * 0.3, Math.sin(a) * r * s], c, size: size * (0.6 + Math.random() * 0.8), life, max: life });
    }
  }

  function onEvents(g, events) {
    for (const e of events) {
      const b = e.id != null ? g.balls.find(o => o.id === e.id) : null;
      if (e.t === 'hit' && b) { visOf(b.id).flash = 1; puff(e.p, '#ffffff', 8, 4, 0.1, 0.35); puff(e.p, b.color, 6, 3, 0.12, 0.5); }
      else if (e.t === 'land' && b) wobble(b.id, Math.min(14, e.s * 1.1));
      else if (e.t === 'jump' && b) wobble(b.id, -9);
      else if (e.t === 'poof') puff(e.p, e.color, 5, 2, 0.08, 0.3);
      else if (e.t === 'shield') puff(e.p, [0.7, 0.9, 1], 6, 3, 0.08, 0.3);
      else if (e.t === 'pad' && b) { wobble(b.id, -14); puff([b.p[0], b.p[1] - 0.4, b.p[2]], '#ffd84a', 10, 3, 0.1, 0.5); }
      else if (e.t === 'spawn' && b) { puff(b.p, b.color, 14, 3, 0.12, 0.6); const v = visOf(b.id); v.q = null; v.w = [0, 0, 0]; }
      else if (e.t === 'bump' && e.p) puff(e.p, '#ffffff', 4, 2, 0.08, 0.25);
    }
  }

  // ---------- Bild ----------
  let fovy = 1.0;
  function setCamera(eye, at, w, h) {
    camEye = eye;
    const aspect = w / h;
    // im schmalen Hochformat etwas weiter
    fovy = aspect < 1 ? 1.25 : 1.0;
    const proj = M4.perspective(fovy, aspect, 0.1, 260);
    viewProj = M4.multiply(proj, M4.lookAt(eye, at, [0, 1, 0]));
  }

  function project(p) {
    const m = viewProj;
    const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 0.05) return null;
    return [(x / w * 0.5 + 0.5) * W, (1 - (y / w * 0.5 + 0.5)) * H, w];
  }

  function common(prog, time) {
    gl.useProgram(prog.p);
    if (prog.u.u_vp) gl.uniformMatrix4fv(prog.u.u_vp, false, viewProj);
    if (prog.u.u_cam) gl.uniform3fv(prog.u.u_cam, camEye);
    if (prog.u.u_fog) gl.uniform3fv(prog.u.u_fog, HORIZON);
    if (prog.u.u_fogRange) gl.uniform2f(prog.u.u_fogRange, 30, 120);
    if (prog.u.u_light) gl.uniform3fv(prog.u.u_light, LIGHT);
    if (prog.u.u_time) gl.uniform1f(prog.u.u_time, time);
  }

  function drawSphere(prog, p, sx, sy, sz, col, opts = {}) {
    gl.uniformMatrix4fv(prog.u.u_model, false, M4.scaleAt(p, sx, sy, sz));
    gl.uniform3fv(prog.u.u_col, col);
    gl.uniform1f(prog.u.u_alpha, opts.alpha != null ? opts.alpha : 1);
    gl.uniform1f(prog.u.u_emis, opts.emis || 0);
    gl.uniform1f(prog.u.u_spec, opts.spec != null ? opts.spec : 0.5);
    GL.draw(gl, sphere);
  }

  const WHITE = [1, 1, 1], PUPIL = [0.07, 0.04, 0.12];

  function drawBall(prog, b, v, time, alpha) {
    const R = Engine.RULES.radius;
    const col = GL.hexRgb(b.color);
    // Quetschen: >0 platt (Landung), <0 lang (Sprung)
    const sq = v.squash;
    const sy = 1 - sq * SQUASH_Y, sxz = 1 + sq * SQUASH_XZ;
    const c = col.map(x => x + (1 - x) * v.flash * 0.8);
    const p = [b.p[0], b.p[1] - (1 - sy) * R, b.p[2]];
    drawSphere(prog, p, R * sxz, R * sy, R * sxz, c, { alpha, spec: 0.6 });
    // Augen: sitzen fest auf der Kugel und rollen mit (Drehlage v.q, lokal +z = vorn)
    const q = v.q || qUpright(b.face);
    const X = qRot(q, [1, 0, 0]), Y = qRot(q, [0, 1, 0]), Z = qRot(q, [0, 0, 1]);
    const blink = v.blinkT > 0 ? 0.15 : 1;
    const er = R * 0.27;
    for (const s of [-1, 1]) {
      const d = qRot(q, EYE_DIR[s < 0 ? 0 : 1]);
      const e = [p[0] + d[0] * R * sxz * 0.8, p[1] + d[1] * R * sy * 0.8, p[2] + d[2] * R * sxz * 0.8];
      gl.uniformMatrix4fv(prog.u.u_model, false, M4.basis(e, X.map(x => x * er), Y.map(x => x * er * blink), Z.map(x => x * er)));
      gl.uniform3fv(prog.u.u_col, WHITE);
      gl.uniform1f(prog.u.u_alpha, alpha);
      gl.uniform1f(prog.u.u_emis, 0);
      gl.uniform1f(prog.u.u_spec, 0.8);
      GL.draw(gl, sphere);
      if (blink === 1) {
        const pd = qRot(q, PUPIL_DIR[s < 0 ? 0 : 1]);
        const k = er * 0.62;
        drawSphere(prog, [e[0] + pd[0] * k, e[1] + pd[1] * k, e[2] + pd[2] * k], er * 0.5, er * 0.5, er * 0.5, PUPIL, { alpha, spec: 1 });
      }
    }
  }
  // Richtung der Augen und Pupillen im Ball (lokal: +z vorn, +y oben)
  const nrm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
  const EYE_DIR = [-1, 1].map(s => nrm([s * 0.42, 0.34, 0.8]));
  const PUPIL_DIR = EYE_DIR.map(d => nrm([d[0] * 0.55, d[1] * 0.55, d[2] * 0.55 + 0.45]));

  function frame(g, opts) {
    const { dt, time, meId } = opts;
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clearColor(HORIZON[0], HORIZON[1], HORIZON[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Himmel
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(P.sky.p);
    gl.uniformMatrix4fv(P.sky.u.u_inv, false, M4.invert(viewProj));
    gl.uniform3fv(P.sky.u.u_top, SKY_TOP); gl.uniform3fv(P.sky.u.u_hor, HORIZON); gl.uniform3fv(P.sky.u.u_deep, DEEP);
    GL.bind(gl, P.sky, skyQuad); GL.draw(gl, skyQuad);
    gl.enable(gl.DEPTH_TEST);

    // Abgrund-Raster
    common(P.floor, time);
    gl.uniform1f(P.floor.u.u_y, (map ? map.killY : -18) + 2);
    gl.uniform2f(P.floor.u.u_fogRange, 20, 110);
    GL.bind(gl, P.floor, floor); GL.draw(gl, floor);

    // Karte
    common(P.world, time);
    gl.uniform3f(P.world.u.u_off, 0, 0, 0);
    gl.uniform1f(P.world.u.u_alpha, 1);
    GL.bind(gl, P.world, world); GL.draw(gl, world);
    for (const mv of movers) {
      const b = mv.box;
      gl.uniform3f(P.world.u.u_off, b.c[0] - b.c0[0], b.c[1] - b.c0[1], b.c[2] - b.c0[2]);
      GL.bind(gl, P.world, mv.mesh); GL.draw(gl, mv.mesh);
    }

    // Schatten
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-2, -2);
    common(P.shadow, time);
    GL.bind(gl, P.shadow, quad);
    gl.uniform3f(P.shadow.u.u_col, 0.05, 0.02, 0.1);
    const shadowOf = (p, r, strength) => {
      const hit = Engine.raycast(map, p, [0, -1, 0], 25);
      if (!hit) return;
      const h = hit.t;
      const n = hit.box.up;
      const gp = [p[0], p[1] - h + 0.01, p[2]];
      // auf geneigten Flächen: Scheibe in die Ebene legen
      if (n[1] < 0.999) gp[1] = p[1] - h;
      let tx = [n[1], -n[0], 0]; const tl = Math.hypot(...tx) || 1; tx = tx.map(x => x / tl);
      const tz = [n[1] * tx[2] - n[2] * tx[1], n[2] * tx[0] - n[0] * tx[2], n[0] * tx[1] - n[1] * tx[0]];
      const s = r * Math.max(0.4, 1.1 - h * 0.06);
      gl.uniformMatrix4fv(P.shadow.u.u_model, false, M4.basis(gp, tx.map(x => x * s), n, tz.map(x => x * s)));
      gl.uniform1f(P.shadow.u.u_alpha, strength * Math.max(0.15, 0.6 - h * 0.04));
      GL.draw(gl, quad);
    };
    for (const b of g.balls) if (!b.out) shadowOf(b.p, Engine.RULES.radius, 1);
    if (opts.ghost) shadowOf(opts.ghost.p, Engine.RULES.radius, 0.35);
    for (const s of g.shots) shadowOf(s.p, 0.2, 0.6);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Bälle
    common(P.ball, time);
    GL.bind(gl, P.ball, sphere);
    const ghosts = [];
    for (const b of g.balls) {
      if (b.out > 0) continue;
      const v = visOf(b.id);
      updateWobble(b, v, dt);
      v.flash = Math.max(0, v.flash - dt * 5);
      v.blink -= dt;
      if (v.blink <= 0) { v.blinkT = 0.12; v.blink = 2 + Math.random() * 4; }
      v.blinkT = Math.max(0, v.blinkT - dt);
      updateSpin(b, v, dt);
      if (b.prot > 0) { ghosts.push([b, v]); continue; }
      drawBall(P.ball, b, v, time, 1);
    }
    // Tore (Rennen): das nächste leuchtet, das Ziel ist golden, durchfahrene sind weg
    if (g.gates && g.gates.length) {
      const next = opts.nextGate != null ? opts.nextGate : 0;
      g.gates.forEach((gt, i) => {
        if (i < next) return;
        const last = i === g.gates.length - 1;
        const isNext = i === next;
        const r = gt.r * 0.85;
        const fx = Math.sin(gt.yaw), fz = Math.cos(gt.yaw);
        const pulse = isNext ? 1 + 0.05 * Math.sin(time * 6) : 1;
        gl.uniformMatrix4fv(P.ball.u.u_model, false, M4.basis(gt.p, [fz * r * pulse, 0, -fx * r * pulse], [0, r * pulse, 0], [fx * r, 0, fz * r]));
        gl.uniform3fv(P.ball.u.u_col, last ? [1, 0.82, 0.3] : isNext ? [0.45, 1, 0.75] : [0.55, 0.5, 0.75]);
        gl.uniform1f(P.ball.u.u_alpha, 1);
        gl.uniform1f(P.ball.u.u_emis, isNext || last ? 0.7 : 0.1);
        gl.uniform1f(P.ball.u.u_spec, 0.6);
        GL.bind(gl, P.ball, torus); GL.draw(gl, torus);
      });
      GL.bind(gl, P.ball, sphere);
    }

    // Schüsse
    for (const s of g.shots) {
      const c = GL.hexRgb(s.color);
      drawSphere(P.ball, s.p, 0.16, 0.16, 0.16, c, { emis: 0.6, spec: 0.8 });
    }
    // Wölkchen
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.life -= dt;
      if (q.life <= 0) { particles.splice(i, 1); continue; }
      q.v[1] -= 6 * dt;
      q.p[0] += q.v[0] * dt; q.p[1] += q.v[1] * dt; q.p[2] += q.v[2] * dt;
      const s = q.size * (q.life / q.max);
      drawSphere(P.ball, q.p, s, s, s, q.c, { emis: 0.4, spec: 0 });
    }
    // Geschützte Bälle halb durchsichtig, dazu der Geist der Bestzeit
    const gh = opts.ghost;
    if (ghosts.length || gh) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      for (const [b, v] of ghosts) drawBall(P.ball, b, v, time, 0.35 + 0.25 * Math.sin(time * 20));
      if (gh) {
        const gb = { id: '__ghost', p: gh.p, v: gh.v, face: gh.face, color: GHOST_COLOR, ctrl: 'remote', ground: true };
        const v = visOf(gb.id);
        updateWobble(gb, v, dt);
        v.blink -= dt;
        if (v.blink <= 0) { v.blinkT = 0.12; v.blink = 2 + Math.random() * 4; }
        v.blinkT = Math.max(0, v.blinkT - dt);
        updateSpin(gb, v, dt);
        gl.depthMask(false);
        drawBall(P.ball, gb, v, time, gh.done ? 0.18 : 0.38);
        gl.depthMask(true);
      }
      gl.disable(gl.BLEND);
    }
    if (glass) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      common(P.world, time);
      gl.uniform3f(P.world.u.u_off, 0, 0, 0);
      gl.uniform1f(P.world.u.u_alpha, 0.22);
      GL.bind(gl, P.world, glass); GL.draw(gl, glass);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    drawHud(g, meId, opts);
  }

  // ---------- Namen und Wumms ----------
  function wummsColor(w) {
    const t = Math.min(1, w / 120);
    const r = 255, gch = Math.round(255 - 200 * t), bch = Math.round(255 - 235 * Math.min(1, t * 2));
    return `rgb(${r},${gch},${bch})`;
  }

  const GHOST_COLOR = '#ece8ff';

  function drawHud(g, meId, opts = {}) {
    hctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    hctx.clearRect(0, 0, W, H);
    hctx.textAlign = 'center';
    const small = W < 600;
    // Schild über dem Geist
    if (opts.ghost && opts.ghost.label) {
      const s = project([opts.ghost.p[0], opts.ghost.p[1] + 1.35, opts.ghost.p[2]]);
      if (s && s[0] > -50 && s[0] < W + 50 && s[1] > -20 && s[1] < H + 20) {
        const near = Math.max(0.55, Math.min(1, 9 / s[2]));
        hctx.globalAlpha = 0.75;
        hctx.font = `600 ${Math.round((small ? 11 : 12) * near)}px system-ui, sans-serif`;
        hctx.lineWidth = 3; hctx.lineJoin = 'round';
        hctx.strokeStyle = 'rgba(21,13,38,.8)';
        hctx.fillStyle = GHOST_COLOR;
        hctx.strokeText(opts.ghost.label, s[0], s[1]);
        hctx.fillText(opts.ghost.label, s[0], s[1]);
        hctx.globalAlpha = 1;
      }
    }
    for (const b of g.balls) {
      if (b.out > 0 || meId == null) continue;      // im Menü-Hintergrund keine Namen
      const s = project([b.p[0], b.p[1] + 0.9, b.p[2]]);
      if (!s || s[0] < -50 || s[0] > W + 50 || s[1] < -20 || s[1] > H + 20) continue;
      const near = Math.max(0.55, Math.min(1, 9 / s[2]));
      const me = b.id === meId;
      hctx.globalAlpha = me ? 0.9 : Math.max(0.5, near);
      hctx.font = `700 ${Math.round((small ? 11 : 13) * near)}px system-ui, sans-serif`;
      hctx.lineWidth = 3;
      hctx.lineJoin = 'round';
      hctx.strokeStyle = 'rgba(21,13,38,.85)';
      const label = `${b.wumms}%`;
      if (!me) {
        hctx.fillStyle = b.color;
        hctx.strokeText(b.name, s[0], s[1] - 14 * near);
        hctx.fillText(b.name, s[0], s[1] - 14 * near);
      }
      hctx.fillStyle = wummsColor(b.wumms);
      hctx.strokeText(label, s[0], s[1]);
      hctx.fillText(label, s[0], s[1]);
    }
    hctx.globalAlpha = 1;
    // Wegweiser zum nächsten Tor
    const gt = g.gates && opts.nextGate != null ? g.gates[opts.nextGate] : null;
    const me = g.balls.find(b => b.id === (opts.gateFor != null ? opts.gateFor : meId));   // beim Zuschauen: Tor des Beobachteten
    if (gt && me && !me.out && me.finish == null) gateMarker(gt, me, opts.nextGate === g.gates.length - 1);
  }

  function gateMarker(gt, me, last) {
    const s = project(gt.p);
    const dist = Math.round(Math.hypot(gt.p[0] - me.p[0], gt.p[1] - me.p[1], gt.p[2] - me.p[2]));
    const col = last ? '#ffd56b' : '#74ffbf';
    const m = 26;
    let x, y, onScreen = s && s[0] > m && s[0] < W - m && s[1] > m && s[1] < H - m;
    if (onScreen) { x = s[0]; y = s[1]; } else {
      // Pfeil am Rand in Richtung des Tors
      let dx, dy;
      if (s) { dx = s[0] - W / 2; dy = s[1] - H / 2; } else {
        const q = project([2 * me.p[0] - gt.p[0], gt.p[1], 2 * me.p[2] - gt.p[2]]);
        dx = q ? W / 2 - q[0] : 0; dy = q ? H / 2 - q[1] : 1;
      }
      const l = Math.hypot(dx, dy) || 1;
      const k = Math.min((W / 2 - m) / Math.abs(dx / l || 1e-6), (H / 2 - m) / Math.abs(dy / l || 1e-6));
      x = W / 2 + dx / l * k; y = H / 2 + dy / l * k;
      hctx.save();
      hctx.translate(x, y);
      hctx.rotate(Math.atan2(dy, dx));
      hctx.fillStyle = col;
      hctx.beginPath(); hctx.moveTo(14, 0); hctx.lineTo(-6, -9); hctx.lineTo(-6, 9); hctx.closePath(); hctx.fill();
      hctx.restore();
    }
    hctx.font = '700 12px system-ui, sans-serif';
    hctx.textAlign = 'center';
    hctx.lineWidth = 3; hctx.lineJoin = 'round';
    hctx.strokeStyle = 'rgba(21,13,38,.85)';
    hctx.fillStyle = col;
    const ty = onScreen ? y - gt.r * 0 - 4 : y + (y > H / 2 ? -16 : 22);
    hctx.strokeText(`${dist} m`, x, ty);
    hctx.fillText(`${dist} m`, x, ty);
  }

  return { init, setMap, resize, setCamera, frame, onEvents, project, puff };
})();
