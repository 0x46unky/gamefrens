// 3D-Retro-Video: MO spielt im Rampenlicht. Echtes 3D per WebGL in 240 Zeilen Höhe, grob hochskaliert,
// Farben geordnet gedithert, Rasterzeilen. MO ist eine Figur im Stil einfacher Avatar-Figuren: großer runder Kopf,
// schwarzer Bartkranz um den Mund, kurzer Haarkranz, Brille, schlichter Körper. Hände, Füße und Kopf folgen genau den Noten des Lieds.
// Modi: 'video' (Intro mit Musik, Kameraschnitte im Takt, Schrift) und 'menu' (MO wartet im Hintergrund).
const Intro = (() => {
  const TAU = Math.PI * 2;
  let H = 240, W = 320, cssW = 320, cssH = 240, scan = null, lastFrame = 0;
  const FRAME_MS = 1000 / 30 - 4;   // höchstens 30 Bilder/s (Retro-Video; spart auf 90/120-Hz-Handys viel)
  let cv = null, gl = null, ov = null, oc = null, P = null, PB = null, M = {}, tex = null, ok = false;
  let mode = 'off', raf = 0, song = null, ev = null, onEnd = null, txt = {}, t0 = 0, songLen = 0, barDur = 2;

  // ---------- Mathe ----------
  const mul = (...ms) => ms.reduce((a, b) => GL.M4.multiply(a, b));
  const Tr = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const Sc = (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
  const RX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
  const RY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
  const RZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const nrm = a => scl(a, 1 / (len(a) || 1));
  const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const k = clamp01((x - a) / (b - a || 1e-6)); return k * k * (3 - 2 * k); };
  const tp = m => [m[12], m[13], m[14]];

  function nmat(m) {
    const a00 = m[0], a01 = m[4], a02 = m[8], a10 = m[1], a11 = m[5], a12 = m[9], a20 = m[2], a21 = m[6], a22 = m[10];
    const c00 = a11 * a22 - a12 * a21, c01 = a12 * a20 - a10 * a22, c02 = a10 * a21 - a11 * a20;
    const c10 = a02 * a21 - a01 * a22, c11 = a00 * a22 - a02 * a20, c12 = a01 * a20 - a00 * a21;
    const c20 = a01 * a12 - a02 * a11, c21 = a02 * a10 - a00 * a12, c22 = a00 * a11 - a01 * a10;
    const s = a00 * c00 + a01 * c01 + a02 * c02 < 0 ? -1 : 1;
    return [c00 * s, c10 * s, c20 * s, c01 * s, c11 * s, c21 * s, c02 * s, c12 * s, c22 * s];
  }
  /** Modellmatrix für einen Zylinder (y 0…1, Radius 1) von a nach b. */
  function segM(a, b, r) {
    const y = sub(b, a), yn = nrm(y);
    const t = Math.abs(yn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const x = nrm(cross(t, yn)), z = cross(yn, x);
    return GL.M4.basis(a, scl(x, r), y, scl(z, r));
  }

  // ---------- Formen ----------
  const pv = (a, p, n, uv = [0, 0]) => a.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]);
  const LAYOUT = [['a_pos', 3], ['a_nrm', 3], ['a_uv', 2]];
  function sphere(seg = 16, rings = 12) {
    const a = [], P_ = (i, j) => { const th = i / rings * Math.PI, ph = j / seg * TAU; return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; };
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
      const q = [P_(i, j), P_(i + 1, j), P_(i + 1, j + 1), P_(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) pv(a, q[k], q[k]);
    }
    return a;
  }
  function cylinder(seg = 18) {
    const a = [];
    for (let j = 0; j < seg; j++) {
      const a0 = j / seg * TAU, a1 = (j + 1) / seg * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const q = [[c0, 0, s0], [c1, 0, s1], [c1, 1, s1], [c0, 1, s0]];
      for (const k of [0, 1, 2, 0, 2, 3]) pv(a, q[k], [q[k][0], 0, q[k][2]]);
      pv(a, [0, 1, 0], [0, 1, 0], [0.5, 0.5]); pv(a, [c0, 1, s0], [0, 1, 0], [c0 * 0.5 + 0.5, s0 * 0.5 + 0.5]); pv(a, [c1, 1, s1], [0, 1, 0], [c1 * 0.5 + 0.5, s1 * 0.5 + 0.5]);
      pv(a, [0, 0, 0], [0, -1, 0]); pv(a, [c1, 0, s1], [0, -1, 0]); pv(a, [c0, 0, s0], [0, -1, 0]);
    }
    return a;
  }
  /** Scheibe in der xy-Ebene, Blick nach +z, mit Texturkoordinaten. */
  function disc(seg = 28) {
    const a = [];
    for (let j = 0; j < seg; j++) {
      const a0 = j / seg * TAU, a1 = (j + 1) / seg * TAU, p0 = [Math.cos(a0), Math.sin(a0), 0], p1 = [Math.cos(a1), Math.sin(a1), 0];
      const uv = p => [p[0] * 0.5 + 0.5, 0.5 - p[1] * 0.5];
      pv(a, [0, 0, 0], [0, 0, 1], [0.5, 0.5]); pv(a, p0, [0, 0, 1], uv(p0)); pv(a, p1, [0, 0, 1], uv(p1));
    }
    return a;
  }
  /** Offener Kegel (Spitze unten bei 0, Boden bei y = 1, Radius 1); uv.y = Höhe. */
  function cone(seg = 28) {
    const a = [];
    for (let j = 0; j < seg; j++) {
      const a0 = j / seg * TAU, a1 = (j + 1) / seg * TAU;
      const n0 = nrm([Math.cos(a0), -1, Math.sin(a0)]), n1 = nrm([Math.cos(a1), -1, Math.sin(a1)]);
      pv(a, [0, 0, 0], nrm(add(n0, n1)), [0, 0]); pv(a, [Math.cos(a0), 1, Math.sin(a0)], n0, [0, 1]); pv(a, [Math.cos(a1), 1, Math.sin(a1)], n1, [0, 1]);
    }
    return a;
  }
  function box() {
    const a = [], F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
      [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
    for (const [n, u, v] of F) {
      const c = scl(n, 0.5), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => add(c, add(scl(u, s * 0.5), scl(v, t * 0.5))));
      for (const k of [0, 1, 2, 0, 2, 3]) pv(a, q[k], n);
    }
    return a;
  }
  /** Ring um die y-Achse (Radius 1, Rohr r), Winkel von a0 bis a1 (0 = vorne, +z). */
  function torus(r, a0 = 0, a1 = TAU, seg = 28, tseg = 8) {
    const a = [], P_ = (i, j) => {
      const th = a0 + (a1 - a0) * i / seg, ph = j / tseg * TAU, rad = [Math.sin(th), 0, Math.cos(th)];
      const n = add(scl(rad, Math.cos(ph)), [0, Math.sin(ph), 0]);
      return [add(rad, scl(n, r)), n];
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < tseg; j++) {
      const q = [P_(i, j), P_(i + 1, j), P_(i + 1, j + 1), P_(i, j + 1)];
      for (const k of [0, 1, 2, 0, 2, 3]) pv(a, q[k][0], q[k][1]);
    }
    return a;
  }

  // ---------- Shader ----------
  const VS = `
attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec2 a_uv;
uniform mat4 u_vp; uniform mat4 u_model; uniform mat3 u_nm;
varying vec3 v_w; varying vec3 v_n; varying vec2 v_uv;
void main() { vec4 w = u_model * vec4(a_pos, 1.0); v_w = w.xyz; v_n = normalize(u_nm * a_nrm); v_uv = a_uv; gl_Position = u_vp * w; }`;
  // Rechengenauigkeit: mediump reicht auf vielen Handy-Chips nicht (schwarze Pixel), daher highp, wo vorhanden
  const PREC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif`;
  const FS = PREC + `
varying vec3 v_w; varying vec3 v_n; varying vec2 v_uv;
uniform vec3 u_col; uniform float u_emit; uniform float u_spec; uniform float u_tex; uniform sampler2D u_smp;
uniform vec3 u_eye; uniform vec3 u_amb; uniform vec3 u_rim;
uniform vec3 u_lp[3]; uniform vec3 u_ld[3]; uniform vec3 u_lc[3]; uniform vec2 u_lk[3];
float b2(vec2 a) { return mod(2.0 * a.x + 3.0 * a.y, 4.0); }
float bayer(vec2 p) { vec2 a = mod(floor(p), 2.0); vec2 b = mod(floor(p * 0.5), 2.0); return (4.0 * b2(a) + b2(b) + 0.5) / 16.0; }
void main() {
  vec3 n = normalize(v_n);
  vec3 base = u_col;
  if (u_tex > 0.5) { vec4 t = texture2D(u_smp, v_uv); base = mix(base, t.rgb, t.a); }
  vec3 V = normalize(u_eye - v_w);
  vec3 c = base * u_amb;
  for (int i = 0; i < 3; i++) {
    vec3 L = normalize(u_lp[i] - v_w);
    float cone = smoothstep(u_lk[i].x, u_lk[i].y, dot(-L, u_ld[i]));
    float d = max(dot(n, L), 0.0);
    vec3 Hh = normalize(L + V);
    c += u_lc[i] * cone * (base * (0.12 + 0.88 * d) + u_spec * pow(max(dot(n, Hh), 0.0), 24.0));
  }
  c += base * u_rim * pow(1.0 - max(dot(n, V), 0.0), 2.5);
  c += base * u_emit;
  c = clamp(c, 0.0, 1.0);
  c = floor(c * 7.0 + bayer(gl_FragCoord.xy)) / 7.0;
  gl_FragColor = vec4(c, 1.0);
}`;
  const VSB = `
attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec2 a_uv;
uniform mat4 u_vp; uniform mat4 u_model; uniform mat3 u_nm;
varying vec3 v_w; varying vec3 v_n; varying float v_h;
void main() { vec4 w = u_model * vec4(a_pos, 1.0); v_w = w.xyz; v_n = normalize(u_nm * a_nrm); v_h = a_uv.y; gl_Position = u_vp * w; }`;
  const FSB = PREC + `
varying vec3 v_w; varying vec3 v_n; varying float v_h;
uniform vec3 u_col; uniform vec3 u_eye;
float b2(vec2 a) { return mod(2.0 * a.x + 3.0 * a.y, 4.0); }
float bayer(vec2 p) { vec2 a = mod(floor(p), 2.0); vec2 b = mod(floor(p * 0.5), 2.0); return (4.0 * b2(a) + b2(b) + 0.5) / 16.0; }
void main() {
  float f = abs(dot(normalize(v_n), normalize(u_eye - v_w)));
  vec3 c = u_col * f * f * (1.0 - 0.7 * v_h);
  c = floor(c * 14.0 + bayer(gl_FragCoord.xy)) / 14.0;
  gl_FragColor = vec4(c, 1.0);
}`;

  // ---------- Farben ----------
  const C = {};
  ['#f2c6a0', '#e0a882', '#110c09', '#2a1014', '#c46a6a', '#1c1612', '#2ec4b6', '#3a2a5e', '#1c1230', '#150d26', '#d9a76a', '#d9dce8', '#efe8f5',
    '#9aa0b4', '#e0b040', '#e8c890', '#2a1c45', '#3a2a5e', '#ffffff', '#4a3870', '#0f0a1a', '#3a1a20', '#7bd389', '#e8577e'].forEach(h => { C[h] = GL.hexRgb(h); });
  const SKIN = C['#f2c6a0'], SKIN2 = C['#e0a882'], HAIR = C['#110c09'], BEARD = C['#1c1612'], SHIRT = C['#2ec4b6'], PANTS = C['#3a2a5e'];
  const SHOE = C['#1c1230'], SHELL = C['#d9a76a'], CHROME = C['#d9dce8'], HEAD = C['#efe8f5'], METAL = C['#9aa0b4'];
  const BRASS = C['#e0b040'], WOOD = C['#e8c890'], FRAME = C['#0f0a1a'];

  function texture() {
    const o = document.createElement('canvas'); o.width = o.height = 128;
    const g = o.getContext('2d');
    g.fillStyle = '#efe8f5'; g.beginPath(); g.arc(64, 64, 64, 0, TAU); g.fill();
    g.strokeStyle = '#e8577e'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 52, 0, TAU); g.stroke();
    g.strokeStyle = '#2ec4b6'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 44, 0, TAU); g.stroke();
    g.font = '900 46px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#1c1230'; g.fillText('MO', 66, 60);
    g.fillStyle = '#e8577e'; g.fillText('MO', 64, 58);
    g.font = '800 11px system-ui, sans-serif'; g.fillStyle = '#4a3870'; g.fillText('DRUMFRENS', 64, 88);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function init(glCanvas, ovCanvas) {
    cv = glCanvas; ov = ovCanvas; oc = ov.getContext('2d');
    try {
      gl = cv.getContext('webgl', { antialias: false, alpha: false });
      if (!gl) return false;
      P = GL.program(gl, VS, FS);
      PB = GL.program(gl, VSB, FSB);
      const mk = d => GL.mesh(gl, d, LAYOUT);
      M = {
        sph: mk(sphere()), sphLo: mk(sphere(10, 7)), cyl: mk(cylinder()), disc: mk(disc()), cone: mk(cone()), box: mk(box()),
        ring: mk(torus(0.16, 0, TAU, 24, 6)), hoop: mk(torus(0.05, 0, TAU, 28, 4)),
        hair: mk(torus(0.12, Math.PI * 0.36, Math.PI * 1.64, 22, 8)),
      };
      tex = texture();
      ok = true;
    } catch (e) {
      console.warn('Intro: WebGL nicht verfügbar', e);
      ok = false;
    }
    return ok;
  }

  function resize(w, h) {
    if (!ok) return;
    cssW = w; cssH = h;
    W = Math.max(140, Math.min(H * 7 / 3, Math.round(H * cssW / Math.max(1, cssH))));
    cv.width = W; cv.height = H; ov.width = W; ov.height = H;
    scan = null; lastFrame = 0;   // sofort neu zeichnen, sonst blitzt die geleerte Fläche schwarz auf
  }
  /** Qualität 0 (schwache Geräte): 180 statt 240 Zeilen. */
  function quality(qv) {
    const nh = qv > 0 ? 240 : 180;
    if (nh !== H) { H = nh; resize(cssW, cssH); }
  }

  // ---------- Zeichnen ----------
  let cur = P;
  function use(p) { cur = p; gl.useProgram(p.p); }
  const u = n => cur.u[n] ?? null;
  function draw(mesh, model, col, o = {}) {
    gl.uniformMatrix4fv(u('u_model'), false, model);
    gl.uniformMatrix3fv(u('u_nm'), false, nmat(model));
    gl.uniform3fv(u('u_col'), col);
    if (cur === P) {
      gl.uniform1f(u('u_emit'), o.emit || 0);
      gl.uniform1f(u('u_spec'), o.spec ?? 0.25);
      gl.uniform1f(u('u_tex'), o.tex ? 1 : 0);
    }
    GL.bind(gl, cur, mesh); GL.draw(gl, mesh);
  }
  const ell = (parent, p, r, col, o) => draw(M.sph, mul(parent, Tr(...p), Sc(...r)), col, o);
  const seg = (parent, a, b, r, col, o) => draw(M.cyl, mul(parent, segM(a, b, r)), col, o);
  /** Zylinder mit Mitte p (Achse y), Radius r, Höhe h. */
  const cylC = (parent, p, r, h, col, o) => draw(M.cyl, mul(parent, Tr(p[0], p[1] - h / 2, p[2]), Sc(r, h, r)), col, o);

  // Schlagpunkte (wo die Stockspitze auftrifft), im Bühnen-Koordinatensystem; MO blickt nach +z
  const HIT = {
    hh: [0.44, 0.885, 0.25], snare: [0.21, 0.705, 0.3], tom1: [0.16, 0.95, 0.52], tom2: [-0.16, 0.95, 0.52],
    floor: [-0.46, 0.68, 0.26], crash: [0.56, 1.21, 0.5], ride: [-0.55, 1.09, 0.45], kick: null, hhp: null,
  };

  // ---------- Bewegung aus den Noten ----------
  /** Ereignislisten je Glied: rh, lh (Hände), rf (Bassdrum-Fuß), lf (Hi-Hat-Fuß); dazu je Trommel (Wackeln). */
  function buildEvents(s) {
    const notes = Engine.buildChart(s, 'hard');
    const E = { rh: [], lh: [], rf: [], lf: [], drum: {} };
    const hhSteps = new Set(notes.filter(n => n.lane === 0).map(n => n.step));
    const openSteps = new Set(notes.filter(n => n.kind === 'o').map(n => n.step));
    for (const n of notes) {
      let limb, d;
      if (n.lane === 0) { limb = 'rh'; d = n.kind === 'c' ? 'crash' : 'hh'; }
      else if (n.lane === 2) { limb = 'rf'; d = 'kick'; }
      else {
        d = n.kind === 't' ? 'tom1' : n.kind === 'm' ? 'tom2' : n.kind === 'f' ? 'floor' : 'snare';
        limb = d !== 'snare' && !hhSteps.has(n.step) && (n.step % 2 === 0 || d === 'floor') ? 'rh' : 'lh';
      }
      E[limb].push({ t: n.t, d, open: n.kind === 'o' });
      (E.drum[d] = E.drum[d] || []).push(n.t);
    }
    const bars = SONGS.bars(s);
    for (let i = 0; i < bars.length * 16; i += 4) {
      if (bars[i >> 4].end) break;
      if (!openSteps.has(i)) E.lf.push({ t: SONGS.stepTime(s, i), d: 'hhp' });
    }
    for (const k of ['rh', 'lh', 'rf', 'lf']) E[k].sort((a, b) => a.t - b.t);
    return E;
  }
  function upper(arr, T, key = x => x.t) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (key(arr[m]) <= T) lo = m + 1; else hi = m; }
    return lo;
  }
  /** Zustand eines Glieds: Hub (0 = auf dem Fell, 1 = ganz oben), Trommel davor/danach und Überblendung. */
  function limb(list, T, rest) {
    if (!list || !list.length) return { lift: 0.3, a: rest, b: rest, k: 0, since: 9 };
    const i = upper(list, T), prev = list[i - 1], next = list[i];
    const up = prev ? T - prev.t : 9, down = next ? next.t - T : 9;
    const gap = prev && next ? next.t - prev.t : 9;
    const maxL = Math.max(0.2, Math.min(0.8, gap / 0.45));
    const rise = smooth(0, Math.min(0.16, gap * 0.45), up), fall = smooth(0, Math.min(0.1, gap * 0.45), down);
    const lift = maxL * Math.min(rise, fall);
    const a = prev ? prev.d : next.d, b = next ? next.d : a;
    const k = gap < 9 ? smooth(0.15, 0.75, up / gap) : (prev ? 0 : 1);
    return { lift, a, b, k, since: up, open: prev && prev.open && up < (gap < 9 ? gap : 0.4) };
  }
  function wob(d, T) {
    const l = ev && ev.drum[d];
    if (!l) return 0;
    const i = upper(l, T, x => x);
    if (!i) return 0;
    const age = T - l[i - 1];
    return age < 1.2 ? Math.exp(-age * 6) * Math.sin(age * 42) : 0;
  }

  // ---------- Szene ----------
  function stage(base) {
    draw(M.cyl, mul(Tr(0, -0.05, 0), Sc(7, 0.05, 7)), C['#150d26'], { spec: 0.05 });
    draw(M.cyl, mul(Tr(0, 0, 0), Sc(1.7, 0.1, 1.7)), C['#3a2a5e'], { spec: 0.15 });
    draw(M.box, mul(Tr(0, 3, -4.9), Sc(18, 7, 0.2)), C['#1c1230'], { spec: 0 });
    // Traverse mit Scheinwerfern
    draw(M.box, mul(Tr(0, 3.75, -1.8), Sc(6.2, 0.08, 0.08)), C['#4a3870'], { spec: 0.4 });
    for (const x of [-2.6, 2.6]) draw(M.cyl, mul(Tr(x, 3.55, -1.8), Sc(0.12, 0.2, 0.12)), C['#2a1c45'], { emit: L.beamOn * 1.2 });
    draw(M.cyl, mul(Tr(0, 4.35, 1.2), Sc(0.16, 0.18, 0.16)), C['#2a1c45'], { emit: L.spotOn * 2 });
  }

  function kit(base, T) {
    // Bassdrum (Achse z) mit Logo-Fell vorn und Schlägel
    const kw = wob('kick', T);
    draw(M.cyl, mul(base, Tr(0, 0.33, 0.37), RX(Math.PI / 2), Sc(0.33, 0.36, 0.33)), SHELL, { spec: 0.45 });
    for (const z of [0.37, 0.71]) draw(M.cyl, mul(base, Tr(0, 0.33, z), RX(Math.PI / 2), Sc(0.345, 0.025, 0.345)), CHROME, { spec: 0.9 });
    draw(M.disc, mul(base, Tr(0, 0.33, 0.737), Sc(0.322 * (1 + Math.abs(kw) * 0.02))), HEAD, { tex: true, spec: 0.1 });
    seg(base, [-0.25, 0.08, 0.6], [-0.36, 0, 0.66], 0.012, METAL);
    seg(base, [0.25, 0.08, 0.6], [0.36, 0, 0.66], 0.012, METAL);
    const rf = limb(ev && ev.rf, T, 'kick');
    const ba = mode === 'menu' ? 0.5 : 0.15 + rf.lift * 0.9, piv = [0, 0.07, 0.3];
    const tip = add(piv, [0, Math.cos(ba) * 0.24, -Math.sin(ba) * 0.24 + 0.05]);
    seg(base, piv, tip, 0.008, METAL);
    ell(base, tip, [0.035, 0.035, 0.035], C['#e8577e']);
    draw(M.box, mul(base, Tr(-0.03, 0.03, 0.2), RX(-0.15), Sc(0.08, 0.02, 0.22)), METAL);
    // Snare
    const sw = wob('snare', T);
    cylC(base, [0.24, 0.645, 0.36], 0.17, 0.11, SHELL, { spec: 0.45 });
    cylC(base, [0.24, 0.703, 0.36], 0.168, 0.006 + Math.abs(sw) * 0.004, HEAD, { spec: 0.1 });
    draw(M.hoop, mul(base, Tr(0.24, 0.703, 0.36), Sc(0.172)), CHROME, { spec: 0.9 });
    seg(base, [0.24, 0, 0.36], [0.24, 0.59, 0.36], 0.012, METAL);
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.5; seg(base, [0.24, 0.2, 0.36], [0.24 + Math.cos(a) * 0.2, 0, 0.36 + Math.sin(a) * 0.2], 0.008, METAL); }
    // Hi-Hat (oben auf, wenn offen oder der Fuß hoch ist)
    const lf = limb(ev && ev.lf, T, 'hhp'), rh = limb(ev && ev.rh, T, 'hh');
    const hw = wob('hh', T), open = (rh.open ? 0.05 : 0) + (mode === 'menu' ? 0 : lf.lift * 0.012);
    seg(base, [0.52, 0, 0.3], [0.52, 0.98, 0.3], 0.01, METAL);
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 1; seg(base, [0.52, 0.25, 0.3], [0.52 + Math.cos(a) * 0.2, 0, 0.3 + Math.sin(a) * 0.2], 0.008, METAL); }
    cymbal(base, [0.52, 0.85, 0.3], 0.19, 0, 0);
    cymbal(base, [0.52, 0.875 + open, 0.3], 0.19, hw * 0.05, 0);
    draw(M.box, mul(base, Tr(0.5, 0.025, 0.24), RX(-0.12 + lf.lift * 0.12), Sc(0.08, 0.02, 0.22)), METAL);
    // Toms
    for (const [d, x] of [['tom1', 0.17], ['tom2', -0.17]]) {
      const w = wob(d, T), m = mul(base, Tr(x, 0.86, 0.6), RX(-0.42));
      draw(M.cyl, mul(m, Tr(0, -0.075, 0), Sc(0.13, 0.15, 0.13)), SHELL, { spec: 0.45 });
      draw(M.cyl, mul(m, Tr(0, 0.075, 0), Sc(0.126, 0.006 + Math.abs(w) * 0.004, 0.126)), HEAD, { spec: 0.1 });
      draw(M.hoop, mul(m, Tr(0, 0.076, 0), Sc(0.132)), CHROME, { spec: 0.9 });
    }
    seg(base, [0, 0.62, 0.62], [0, 0.82, 0.62], 0.014, METAL);
    // Stand-Tom
    const fw = wob('floor', T);
    cylC(base, [-0.5, 0.52, 0.3], 0.19, 0.3, SHELL, { spec: 0.45 });
    cylC(base, [-0.5, 0.671, 0.3], 0.186, 0.006 + Math.abs(fw) * 0.004, HEAD, { spec: 0.1 });
    draw(M.hoop, mul(base, Tr(-0.5, 0.672, 0.3), Sc(0.192)), CHROME, { spec: 0.9 });
    for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.3; seg(base, [-0.5 + Math.cos(a) * 0.2, 0.5, 0.3 + Math.sin(a) * 0.2], [-0.5 + Math.cos(a) * 0.25, 0, 0.3 + Math.sin(a) * 0.25], 0.009, METAL); }
    // Becken
    const cw = wob('crash', T), rw = wob('ride', T);
    seg(base, [0.75, 0, 0.7], [0.66, 1.2, 0.62], 0.011, METAL);
    cymbal(base, [0.66, 1.22, 0.62], 0.26, -0.3 + cw * 0.15, 0.22 + cw * 0.1);
    seg(base, [-0.75, 0, 0.62], [-0.66, 1.06, 0.55], 0.011, METAL);
    cymbal(base, [-0.66, 1.08, 0.55], 0.29, -0.25 + rw * 0.1, -0.2);
    // Hocker
    seg(base, [0, 0, -0.1], [0, 0.4, -0.1], 0.025, METAL);
    cylC(base, [0, 0.43, -0.1], 0.19, 0.07, C['#1c1230'], { spec: 0.3 });
  }
  function cymbal(base, p, r, ax, az) {
    const m = mul(base, Tr(...p), RX(ax), RZ(az));
    draw(M.cyl, mul(m, Sc(r, 0.008, r)), BRASS, { spec: 1.2 });
    draw(M.sphLo, mul(m, Sc(r * 0.25, 0.025, r * 0.25)), BRASS, { spec: 1.2 });
  }

  /** Arm mit zwei Gliedern (einfache inverse Kinematik). */
  function arm(base, S, Hd, side) {
    const L1 = 0.27, L2 = 0.27;
    let d = sub(Hd, S), dl = len(d);
    if (dl > L1 + L2 - 0.005) { d = scl(d, (L1 + L2 - 0.005) / dl); Hd = add(S, d); dl = L1 + L2 - 0.005; }
    const dn = scl(d, 1 / dl), a = (L1 * L1 - L2 * L2 + dl * dl) / (2 * dl), hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const pole = [side, -0.8, -0.5], pp = nrm(sub(pole, scl(dn, dot(pole, dn))));
    const E = add(add(S, scl(dn, a)), scl(pp, hh));
    seg(base, S, E, 0.05, SHIRT, { spec: 0.15 });
    ell(base, E, [0.047, 0.047, 0.047], SKIN);
    seg(base, E, Hd, 0.039, SKIN, { spec: 0.15 });
    return Hd;
  }

  /** Hand mit Stock: Schlagpunkt, Hub. Liefert die Handposition. */
  function hand(base, S, side, st, T) {
    const Pa = HIT[st.a] || HIT.snare, Pb = HIT[st.b] || HIT.snare, Pt = lerp(Pa, Pb, st.k);
    const piv = add(S, [side * 0.22, 0, -0.12]);
    const d0 = nrm([Pt[0] - piv[0], 0, Pt[2] - piv[2]]);
    const Ls = 0.36, tilt = -0.32, ang = tilt + st.lift * 1.15;
    const dBase = nrm(add(d0, [0, Math.tan(tilt), 0]));
    let Hd = sub(Pt, scl(dBase, Ls));
    Hd = add(Hd, [0, st.lift * 0.11, 0]);
    Hd = sub(Hd, scl(d0, st.lift * 0.03));
    Hd = arm(base, S, Hd, side);
    const dr = nrm(add(scl(d0, Math.cos(ang)), [0, Math.sin(ang), 0]));
    ell(base, Hd, [0.05, 0.05, 0.05], SKIN);
    const tip = add(Hd, scl(dr, Ls));
    seg(base, sub(Hd, scl(dr, 0.07)), tip, 0.011, WOOD, { spec: 0.4 });
    ell(base, tip, [0.016, 0.016, 0.02], WOOD);
  }

  function leg(base, hip, knee, ankle, footRot) {
    seg(base, hip, knee, 0.068, PANTS, { spec: 0.1 });
    ell(base, knee, [0.068, 0.068, 0.068], PANTS);
    seg(base, knee, ankle, 0.055, PANTS, { spec: 0.1 });
    draw(M.box, mul(base, Tr(...ankle), RX(footRot), Tr(0, -0.03, 0.06), Sc(0.1, 0.06, 0.2)), SHOE, { spec: 0.4 });
  }

  /** MO: Körper, Beine, Arme mit Stöcken, Kopf mit Bart, Haarkranz und Brille. */
  function drummer(base, T) {
    const beat = song ? 60 / song.bpm : 0.6;
    const bt = mode === 'menu' ? T / 0.62 : T / beat;
    const pulse = Math.pow(Math.max(0, Math.cos((bt % 1) * Math.PI)), 2) * (mode === 'menu' ? 0.4 : 1);
    const bob = -pulse * 0.012;
    let rh, lh, rf, lf;
    if (mode === 'menu') {
      const s = Math.sin(T * 1.4);
      rh = { lift: 0.3 + s * 0.08, a: 'hh', b: 'hh', k: 0 };
      lh = { lift: 0.25 - s * 0.06, a: 'snare', b: 'snare', k: 0 };
      rf = { lift: 0 }; lf = { lift: 0 };
    } else {
      rh = limb(ev.rh, T, 'hh'); lh = limb(ev.lh, T, 'snare'); rf = limb(ev.rf, T, 'kick'); lf = limb(ev.lf, T, 'hhp');
    }
    const b = mul(base, Tr(0, bob, 0));
    // Rumpf
    ell(b, [0, 0.52, -0.08], [0.155, 0.1, 0.14], PANTS, { spec: 0.1 });
    ell(b, [0, 0.82, -0.09], [0.165, 0.3, 0.135], SHIRT, { spec: 0.15 });
    // Hals
    seg(b, [0, 1.04, -0.08], [0, 1.24, -0.07], 0.058, SKIN2, { spec: 0.1 });
    // Beine
    leg(base, [-0.1, 0.5, -0.05], [-0.12, 0.53 + rf.lift * 0.04, 0.24], [-0.07, 0.12 + rf.lift * 0.05, 0.27], -rf.lift * 0.35);
    leg(base, [0.1, 0.5, -0.05], [0.25, 0.53 + lf.lift * 0.03, 0.18], [0.42, 0.12 + lf.lift * 0.03, 0.2], -lf.lift * 0.3);
    // Arme
    const SR = [-0.165, 1.02 + bob, -0.07], SL = [0.165, 1.02 + bob, -0.07];
    ell(base, SR, [0.057, 0.057, 0.057], SHIRT); ell(base, SL, [0.057, 0.057, 0.057], SHIRT);
    hand(base, SR, -1, rh, T);
    hand(base, SL, 1, lh, T);
    // Kopf: nickt im Takt, schaut leicht zur Trommel der rechten Hand
    const look = rh.b === 'floor' || rh.b === 'ride' ? -0.25 : rh.b === 'crash' ? 0.25 : 0.08;
    const head = mul(base, Tr(0, 1.4 + bob * 1.5, -0.06), RY(look * (mode === 'menu' ? 0.4 : 1)), RX(0.06 + pulse * 0.1), Sc(0.88, 0.95, 0.92));
    face(head, T, lh.since ?? 9);
  }

  function face(hm, T, snareAge) {
    // schmales, rundes Gesicht
    ell(hm, [0, 0.0, 0], [0.235, 0.275, 0.265], SKIN, { spec: 0.2 });
    // Ohren
    for (const s of [-1, 1]) ell(hm, [s * 0.232, -0.01, -0.01], [0.04, 0.07, 0.04], SKIN2);
    // Haarkranz: kurz und flach anliegend, hinten und an den Seiten, oben kahl
    // zwei flache Ringe übereinander, jeweils dem Kopf angepasst
    for (const [y, rx, rz] of [[0.13, 0.21, 0.238], [0.075, 0.226, 0.252]]) draw(M.hair, mul(hm, Tr(0, y, -0.005), Sc(rx, 0.45, rz)), HAIR, { spec: 0.02 });
    ell(hm, [0, 0.035, -0.165], [0.208, 0.13, 0.13], HAIR, { spec: 0.02 });
    // Bartkranz: flach anliegend rund um den Mund und übers Kinn, Wangen frei.
    // Ein Ellipsoid knapp unter der Haut – nur seine Kappe ragt heraus und bildet den flachen Fleck.
    ell(hm, [0, -0.182, 0.125], [0.112, 0.115, 0.095], BEARD, { spec: 0.08 });
    // flacher Schnurrbart über dem Mund, geht seitlich in den Kranz über
    ell(hm, [0, -0.143, 0.175], [0.092, 0.04, 0.055], BEARD, { spec: 0.08 });
    // Mund (lacht bei Snare-Schlägen) mitten im Kranz: Lippen, Öffnung, Zähne
    const grin = Math.max(0, 1 - snareAge / 0.25);
    ell(hm, [0, -0.182, 0.224], [0.035, 0.019 + grin * 0.006, 0.014], C['#c46a6a'], { spec: 0.3 });
    ell(hm, [0, -0.18, 0.236], [0.027 + grin * 0.005, 0.004 + grin * 0.011, 0.008], C['#2a1014']);
    if (grin > 0.05) ell(hm, [0, -0.173, 0.241], [0.021, 0.004 * grin + 0.001, 0.006], C['#ffffff'], { spec: 0.4 });
    // Nase
    ell(hm, [0, -0.03, 0.27], [0.038, 0.045, 0.045], SKIN2, { spec: 0.3 });
    // Augen (blinzeln ab und zu)
    const blink = (T % 3.7) < 0.12 ? 0.15 : 1;
    for (const s of [-1, 1]) {
      ell(hm, [s * 0.085, 0.04, 0.242], [0.04, 0.05 * blink, 0.02], C['#ffffff'], { spec: 0.4 });
      ell(hm, [s * 0.081, 0.035, 0.258], [0.023, 0.033 * blink, 0.011], C['#1c1230'], { spec: 0.6 });
      // Augenbrauen
      draw(M.box, mul(hm, Tr(s * 0.087, 0.125, 0.236), RZ(s * -0.12), Sc(0.075, 0.02, 0.03)), HAIR);
    }
    // Brille: zwei Ringe, Steg, Bügel bis zu den Ohren
    for (const s of [-1, 1]) {
      draw(M.ring, mul(hm, Tr(s * 0.087, 0.04, 0.28), RX(Math.PI / 2), Sc(0.066, 0.066, 0.056)), FRAME, { spec: 0.8 });
      // Bügel außen am Kopf entlang (zwei Stücke, sonst verschwindet er in der Schläfe)
      seg(hm, [s * 0.15, 0.05, 0.27], [s * 0.224, 0.048, 0.13], 0.008, FRAME);
      seg(hm, [s * 0.224, 0.048, 0.13], [s * 0.245, 0.045, 0.0], 0.008, FRAME);
    }
    seg(hm, [-0.022, 0.055, 0.29], [0.022, 0.055, 0.29], 0.009, FRAME);
  }

  // ---------- Licht ----------
  const L = { spotOn: 1, beamOn: 0, beamSw: 0, flash: 0 };
  function setLights(eye, T) {
    const spotPos = [0, 4.35, 1.2], spotAt = [0, 0.75, -0.05], sd = nrm(sub(spotAt, spotPos));
    const sw = Math.sin(T * 1.3) * 0.9, sw2 = Math.sin(T * 1.1 + 2) * 0.9;
    const b1 = [-2.6, 3.5, -1.8], b2 = [2.6, 3.5, -1.8];
    const d1 = nrm(sub([sw, 0, 0.8], b1)), d2 = nrm(sub([sw2, 0, 0.8], b2));
    const s = L.spotOn * (1 + L.flash * 1.5), bo = L.beamOn;
    use(P);
    gl.uniform3fv(u('u_lp'), [...spotPos, ...b1, ...b2]);
    gl.uniform3fv(u('u_ld'), [...sd, ...d1, ...d2]);
    gl.uniform3fv(u('u_lc'), [1.0 * 1.5 * s, 0.94 * 1.5 * s, 0.84 * 1.5 * s, 0.18 * 1.4 * bo, 0.77 * 1.4 * bo, 0.71 * 1.4 * bo, 0.91 * 1.4 * bo, 0.34 * 1.4 * bo, 0.49 * 1.4 * bo]);
    gl.uniform2fv(u('u_lk'), [0.925, 0.965, 0.955, 0.985, 0.955, 0.985]);
    gl.uniform3fv(u('u_amb'), [0.05 + L.flash * 0.3, 0.035 + L.flash * 0.3, 0.09 + L.flash * 0.3]);
    gl.uniform3fv(u('u_rim'), [0.12 + bo * 0.15, 0.06, 0.2 + bo * 0.1]);
    gl.uniform3fv(u('u_eye'), eye);
    gl.uniform1i(u('u_smp'), 0);
    return { spot: [spotPos, sd, 0.36], beams: [[b1, d1, 0.2], [b2, d2, 0.2]] };
  }
  function beams(info, eye) {
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    use(PB);
    gl.uniform3fv(u('u_eye'), eye);
    const cone_ = ([p, d, tanA], col) => {
      const Lh = (p[1] + 0.05) / Math.max(0.2, -d[1]), r = Lh * tanA;
      const t = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], x = nrm(cross(t, d)), z = cross(d, x);
      draw(M.cone, GL.M4.basis(p, scl(x, r), scl(d, Lh), scl(z, r)), col);
    };
    if (L.spotOn > 0.01) { const s = 0.14 * L.spotOn; cone_(info.spot, [s, s * 0.95, s * 0.85]); }
    if (L.beamOn > 0.01) {
      const b = 0.12 * L.beamOn;
      cone_(info.beams[0], [0.18 * b, 0.77 * b, 0.71 * b]);
      cone_(info.beams[1], [0.91 * b, 0.34 * b, 0.49 * b]);
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  // ---------- Kamera ----------
  const orbit = (a, r, y, at, fov) => ({ eye: [Math.sin(a) * r + at[0], y, Math.cos(a) * r + at[2]], at, fov });
  function camera(T) {
    if (mode === 'menu') {
      const a = Math.sin(T * 0.12) * 0.5 + 0.25, at = [-0.75 * Math.cos(a), 0.95, 0.75 * Math.sin(a)];
      return orbit(a, 3.6, 1.55, at, 40);
    }
    const bar = T / barDur;
    const shot = (b0, b1) => clamp01((bar - b0) / (b1 - b0));
    if (bar < 2) { const k = shot(0, 2); return { eye: [0, 1.2, 5.6 - k * 1.0], at: [0, 0.9, 0], fov: 40 }; }
    if (bar < 4) { const k = shot(2, 4); return orbit(-0.6 + k * 0.8, 4.2, 1.6, [0, 0.85, 0], 38); }
    if (bar < 6) { const k = shot(4, 6); return { eye: [0.16 - k * 0.3, 1.47, 1.3 - k * 0.12], at: [0, 1.46, 0], fov: 32 }; }
    if (bar < 10) { const k = shot(6, 10); return orbit(0.95 - k * 0.6, 3.4, 1.75, [0, 1.42, 0], 40); }
    if (bar < 13) { const k = smooth(0, 1, shot(10, 13)); return { eye: [0.05, 0.5 + k * 0.55, 2.75 + k * 0.25], at: [0, 0.85 + k * 0.1, 0.2], fov: 46 }; }
    if (bar < 14) { const k = shot(13, 14); return { eye: [0.3 + k * 0.3, 3.3, 0.95], at: [0, 0.6, 0.2], fov: 50 }; }
    if (bar < 15) { const k = shot(14, 15); return { eye: [1.5 - k * 0.25, 1.65, 1.85], at: [0.08, 1.12, 0.15], fov: 42 }; }
    if (bar < 16) { const k = shot(15, 16); return { eye: [-0.4 - k * 0.3, 3.2, 1.05], at: [0, 0.6, 0.2], fov: 50 }; }
    if (bar < 20) { const k = shot(16, 20); return orbit(0.5 + k * TAU * 0.55, 3.8, 1.8, [0, 0.8, 0], 40); }
    if (bar < 24) { const k = smooth(0, 1, shot(20, 24)); return { eye: [0, 1.4 + k * 0.1, 5 - k * 1.5], at: [0, 1.4 + k * 0.08, 0], fov: 36 }; }
    return { eye: [0, 2, 5.5], at: [0, 1.2, 0], fov: 40 };
  }

  // ---------- 2D-Schicht: Schrift, Publikum, Rasterzeilen ----------
  const VH = 180;
  let VW = 320;
  const FONT = s => `900 ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  function chrome(text, cx, y, size, T, opt = {}) {
    oc.font = FONT(size); oc.textAlign = 'left'; oc.textBaseline = 'alphabetic';
    const ch = [...text], ws = ch.map(c => oc.measureText(c).width), total = ws.reduce((a, b) => a + b, 0);
    let x = cx - total / 2;
    const depth = opt.depth ?? Math.max(2, size / 8);
    ch.forEach((c, i) => {
      let yy = y;
      if (opt.wave) yy += Math.sin(T * opt.wave + i * 0.6) * (opt.amp ?? 3);
      if (opt.drop != null) {
        const k = opt.drop - i * 0.06;
        if (k < 0) { x += ws[i]; return; }
        yy -= Math.max(0, 1 - k * 2.2) * 90 * Math.abs(Math.cos(k * 9)) * Math.exp(-k * 1.5);
      }
      for (let d = depth; d > 0; d--) { oc.fillStyle = d === depth ? '#150d26' : '#3a2160'; oc.fillText(c, x + d * 0.6, yy + d * 0.8); }
      const g = oc.createLinearGradient(0, yy - size * 0.78, 0, yy + 1);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.42, '#a6efb1'); g.addColorStop(0.5, '#2a1c45');
      g.addColorStop(0.56, '#2ec4b6'); g.addColorStop(1, '#f4b942');
      oc.fillStyle = g; oc.fillText(c, x, yy);
      x += ws[i];
    });
  }
  function title(T, drop) {
    const sz = Math.min(34, VW / 8.5);
    oc.font = FONT(sz * 0.42); oc.textAlign = 'center'; oc.fillStyle = '#e8577e';
    if (drop == null || drop > 0.3) { oc.fillStyle = '#150d26'; oc.fillText("MO's", VW / 2 + 1, 22 + 1); oc.fillStyle = '#e8577e'; oc.fillText("MO's", VW / 2, 22); }
    chrome('DRUMFRENS', VW / 2, 22 + sz * 0.95, sz, T, { drop, wave: 3.5, amp: 2 });
    if (drop == null || drop > 1.2) {
      const y = 22 + sz * 0.95 + 11;
      oc.font = FONT(8); oc.textAlign = 'center';
      oc.fillStyle = '#150d26'; oc.fillText('EDITION 40', VW / 2 + 1, y + 1);
      oc.fillStyle = '#f4b942'; oc.fillText('EDITION 40', VW / 2, y);
    }
  }
  function crowd(T, beat, hands) {
    const n = Math.ceil(VW / 22) + 1;
    for (let i = 0; i < n; i++) {
      const x = i * 22 - 6 + (i % 2) * 6, ph = (i * 0.41) % 1;
      const bob = Math.max(0, Math.sin((T / beat + ph) * TAU)) * 2.5;
      const y = VH - 14 - (i % 3) * 4 - bob;
      oc.fillStyle = '#0d0719';
      oc.beginPath(); oc.arc(x, y, 7, 0, TAU); oc.fill();
      // Schultern bis unter den Bildrand
      oc.beginPath(); oc.ellipse(x, y + 19, 13, 13, 0, Math.PI, 0); oc.lineTo(x + 13, VH + 2); oc.lineTo(x - 13, VH + 2); oc.closePath(); oc.fill();
      if (hands && (i * 5) % 3 === 0) {   // Arme von der Schulter bis zur Hand
        const up = 10 + Math.sin((T / beat + ph) * Math.PI) * 4;
        oc.strokeStyle = '#0d0719'; oc.lineWidth = 4.5; oc.lineCap = oc.lineJoin = 'round';
        for (const sd of [-1, 1]) { oc.beginPath(); oc.moveTo(x + sd * 9, y + 14); oc.lineTo(x + sd * 13, y + 4); oc.lineTo(x + sd * 11, y - up); oc.stroke(); }
        oc.lineCap = 'butt';
      }
      oc.strokeStyle = 'rgba(167,123,243,.35)'; oc.lineWidth = 1;
      oc.beginPath(); oc.arc(x, y, 7, Math.PI * 1.1, Math.PI * 1.9); oc.stroke();
    }
  }
  /** Schriftgröße, bei der die breiteste Zeile ins Bild passt (Hochformat-Handys sind schmal). */
  function fit(lines, size) {
    oc.font = FONT(size);
    const wd = Math.max(1, ...lines.map(l => oc.measureText(l).width));
    return Math.min(size, size * (VW - 12) / wd);
  }
  /** Mehrzeiliger Text ('|' trennt die Zeilen), y = Grundlinie der letzten Zeile. */
  function lines(text, y, size, col) {
    const ls = (text || '').split('|'), sz = fit(ls, size);
    oc.font = FONT(sz); oc.textAlign = 'center'; oc.textBaseline = 'alphabetic';
    ls.forEach((l, i) => {
      const yy = y - (ls.length - 1 - i) * sz * 1.15;
      oc.fillStyle = '#150d26'; oc.fillText(l, VW / 2 + 1, yy + 1);
      oc.fillStyle = col; oc.fillText(l, VW / 2, yy);
    });
  }
  function typed(s, y, size, T, t1, col) {
    const n = Math.max(0, Math.min(s.length, Math.floor((T - t1) * 16)));
    if (!n) return;
    oc.font = FONT(fit([s + '_'], size)); oc.fillStyle = col; oc.textAlign = 'center'; oc.textBaseline = 'alphabetic';
    oc.fillText(s.slice(0, n) + (n < s.length && Math.floor(T * 8) % 2 ? '_' : ''), VW / 2, y);
  }
  function overlay(T) {
    oc.setTransform(1, 0, 0, 1, 0, 0);
    oc.clearRect(0, 0, W, H);
    // Schrift und Publikum in einem 180 Zeilen hohen Raster, auf die echte Auflösung skaliert
    const S = H / VH;
    VW = W / S;
    oc.setTransform(S, 0, 0, S, 0, 0);
    if (mode === 'video') {
      const bar = T / barDur, beat = barDur / 4;
      const wide = (bar >= 2 && bar < 4) || (bar >= 6 && bar < 10) || bar >= 16;
      if (wide) crowd(T, beat, bar >= 16);
      if (bar < 2) {
        typed('GAMEFRENS', VH * 0.42, 18, T, 0.4, '#7bd389');
        typed(txt.presents || '', VH * 0.42 + 16, 9, T, 1.6, '#a99bc4');
      }
      if (bar >= 6 && bar < 10) title(T, (bar - 6) * barDur * 0.55);
      if (bar >= 10 && bar < 13) lines(txt.tagline, VH - 20, 12, '#f4b942');
      if (bar >= 20) {
        title(T);
        if (Math.floor(T * 2.5) % 2 && bar < 24.5) lines(txt.ready, VH * 0.76, 13, '#f1ecfa');
      }
      // Blitz beim Licht-an und am Schluss; Abblende am Ende
      const fl = Math.max(0, 1 - Math.abs(bar - 2) * 8) + (bar >= 24 ? Math.max(0, 1 - (bar - 24) * 3) : 0);
      if (fl > 0) { oc.fillStyle = `rgba(255,255,255,${Math.min(1, fl) * 0.8})`; oc.fillRect(0, 0, VW, VH); }
      const fade = smooth(songLen + 0.6, songLen + 1.6, T);
      if (fade > 0) { oc.fillStyle = `rgba(5,2,10,${fade})`; oc.fillRect(0, 0, VW, VH); }
    }
    oc.setTransform(1, 0, 0, 1, 0, 0);
    if (!scan) {
      const t = document.createElement('canvas'); t.width = 1; t.height = 2;
      const g = t.getContext('2d'); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 1, 1, 1);
      scan = oc.createPattern(t, 'repeat');
    }
    oc.fillStyle = scan; oc.fillRect(0, 0, W, H);
  }

  // ---------- Ablauf ----------
  function frame() {
    if (mode === 'off') return;
    raf = requestAnimationFrame(frame);
    const nowMs = performance.now();
    if (nowMs - lastFrame < FRAME_MS) return;
    lastFrame = nowMs;
    if (onFrame) onFrame(nowMs);
    const T = mode === 'video' ? Math.max(0, Music.time()) : (performance.now() - t0) / 1000;
    if (mode === 'video') {
      const bar = T / barDur;
      L.spotOn = bar < 2 ? 0.03 + (bar > 1.9 ? Math.random() * 0.2 : 0) : 1;
      L.flash = bar >= 2 ? Math.max(0, 1 - (bar - 2) * 6) : 0;
      L.beamOn = bar >= 6 && bar < 24.5 ? (bar < 14 || bar >= 16 ? 1 : 0.4) : 0;
      if (T > songLen + 1.8) { const f = onEnd; stop(); if (f) f(); return; }
    } else { L.spotOn = 1; L.flash = 0; L.beamOn = 0.45; }
    const cam = camera(T);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0.02, 0.01, 0.04, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const vp = mul(GL.M4.perspective(cam.fov * Math.PI / 180, W / H, 0.2, 40), GL.M4.lookAt(cam.eye, cam.at, [0, 1, 0]));
    const info = setLights(cam.eye, T);
    gl.uniformMatrix4fv(u('u_vp'), false, vp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    const base = Tr(0, 0.1, 0);
    stage(base);
    kit(base, T);
    drummer(base, T);
    use(PB); gl.uniformMatrix4fv(u('u_vp'), false, vp);
    beams(info, cam.eye);
    overlay(T);
  }

  /** Intro-Video mit Musik. texts: {presents, tagline, ready}. end: wird am Ende gerufen (nicht bei stop()). */
  function play(s, texts, end) {
    if (!ok) return false;
    stop();
    song = s; ev = buildEvents(s); txt = texts || {}; onEnd = end;
    barDur = 60 / s.bpm * 4; songLen = SONGS.length(s);
    if (Music.start(s, { drums: true, lead: 0.3 }) == null) return false;
    mode = 'video';
    raf = requestAnimationFrame(frame);
    return true;
  }
  /** MO wartet im Hintergrund des Menüs. */
  function menu() {
    if (!ok) return false;
    if (mode === 'video') Music.stop();
    cancelAnimationFrame(raf);
    mode = 'menu'; song = null; ev = null; t0 = performance.now();
    raf = requestAnimationFrame(frame);
    return true;
  }
  function stop() {
    if (mode === 'video') Music.stop();
    mode = 'off'; onEnd = null;
    cancelAnimationFrame(raf);
  }

  let onFrame = null;
  return {
    init, resize, play, menu, stop, quality,
    /** Rückruf je gezeichnetem Bild (Zeitstempel in ms), für die Lastmessung. */
    set onFrame(f) { onFrame = f; }, get mode() { return mode; }, get ok() { return ok; } };
})();
