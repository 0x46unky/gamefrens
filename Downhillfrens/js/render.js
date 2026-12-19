// WebGL-Darstellung: die Strecke als Schnitt durch die Landschaft (Diorama), Berge, Bäume, Deko, Fahrer, Staub.
// Gespielt wird in 2D (x vor, y hoch); das Bild ist echtes 3D mit der Kamera seitlich vor der Strecke (z > 0).
const Render = (() => {
  const { M4 } = GL;
  let gl = null, prog = null, hud = null, hctx = null;
  let W = 1, H = 1, DPR = 1;
  let scene = null;          // statische Meshes der Strecke
  let unit = null;           // Würfel, Kugel, Rad
  let profileCanvas = null;  // Streckenleiste (vorgezeichnet)
  const cam = { x: 0, y: 0, z: 12, tx: 0, ty: 0, snap: true };
  let parts = [];            // Staub, Funken, Konfetti

  const VS = `
    attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec3 a_col;
    uniform mat4 u_vp; uniform mat4 u_model; uniform vec3 u_tint;
    varying vec3 v_col; varying vec3 v_nrm; varying vec3 v_wp;
    void main() {
      vec4 wp = u_model * vec4(a_pos, 1.0);
      v_wp = wp.xyz; v_nrm = mat3(u_model) * a_nrm; v_col = a_col * u_tint;
      gl_Position = u_vp * wp;
    }`;
  const FS = `
    precision mediump float;
    varying vec3 v_col; varying vec3 v_nrm; varying vec3 v_wp;
    uniform vec3 u_eye; uniform vec3 u_light; uniform vec3 u_fog; uniform vec2 u_fogR;
    uniform float u_emis; uniform float u_alpha;
    void main() {
      vec3 n = normalize(v_nrm);
      vec3 V = normalize(u_eye - v_wp);
      if (dot(n, V) < 0.0) n = -n;
      float d = max(dot(n, u_light), 0.0);
      vec3 c = mix(v_col * (0.52 + 0.62 * d), v_col, u_emis);
      float f = clamp((length(u_eye - v_wp) - u_fogR.x) / (u_fogR.y - u_fogR.x), 0.0, 1.0);
      gl_FragColor = vec4(mix(c, u_fog, f * 0.9), u_alpha);
    }`;

  const rgb = h => GL.hexRgb(h);
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  // ---------- Geometrie sammeln ----------
  function Builder() {
    const d = [];
    function vert(p, n, c) { d.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2]); }
    function normal(a, b, c) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    }
    const api = {
      data: d,
      tri(a, b, c, ca, cb = ca, cc = ca) { const n = normal(a, b, c); vert(a, n, ca); vert(b, n, cb); vert(c, n, cc); },
      quad(a, b, c, e, ca, cb = ca, cc = ca, ce = ca) { api.tri(a, b, c, ca, cb, cc); api.tri(a, c, e, ca, cc, ce); },
      /** Kegel (Spitze oben); bottomR 0 = Spitze unten nicht nötig. */
      cone(cx, cy, cz, r, h, col, sides = 7, tip = null) {
        for (let i = 0; i < sides; i++) {
          const a0 = i / sides * Math.PI * 2, a1 = (i + 1) / sides * Math.PI * 2;
          const p0 = [cx + Math.cos(a0) * r, cy, cz + Math.sin(a0) * r], p1 = [cx + Math.cos(a1) * r, cy, cz + Math.sin(a1) * r];
          api.tri(p0, p1, [cx, cy + h, cz], col, col, tip || col);
        }
      },
      /** Zylinder entlang y (oder z, wenn axis = 'z'). */
      cyl(cx, cy, cz, r, h, col, sides = 7, axis = 'y', cap = null) {
        const P = (a, t) => axis === 'y' ? [cx + Math.cos(a) * r, cy + t, cz + Math.sin(a) * r] : [cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz + t];
        for (let i = 0; i < sides; i++) {
          const a0 = i / sides * Math.PI * 2, a1 = (i + 1) / sides * Math.PI * 2;
          api.quad(P(a0, 0), P(a1, 0), P(a1, h), P(a0, h), col);
          if (cap) { const c0 = axis === 'y' ? [cx, cy + h, cz] : [cx, cy, cz + h]; api.tri(P(a0, h), P(a1, h), c0, cap); }
        }
      },
      /** Klumpen (verbeulte Kugel) für Steine, Laubkronen, Büsche. */
      blob(cx, cy, cz, sx, sy, sz, col, rnd, rough = 0.18) {
        const rings = 4, segs = 7, pts = [];
        for (let i = 0; i <= rings; i++) {
          const v = i / rings * Math.PI, row = [];
          for (let j = 0; j < segs; j++) {
            const u = j / segs * Math.PI * 2, k = (i === 0 || i === rings) ? 1 : 1 + (rnd() - 0.5) * rough * 2;
            row.push([cx + Math.sin(v) * Math.cos(u) * sx * k, cy + Math.cos(v) * sy * k, cz + Math.sin(v) * Math.sin(u) * sz * k]);
          }
          pts.push(row);
        }
        for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
          const j1 = (j + 1) % segs, c = shade(col, 0.9 + rnd() * 0.2);
          api.quad(pts[i][j], pts[i][j1], pts[i + 1][j1], pts[i + 1][j], c);
        }
      },
      box(x0, y0, z0, x1, y1, z1, col) {
        const p = (x, y, z) => [x, y, z];
        api.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), col);
        api.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), col);
        api.quad(p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), p(x0, y1, z0), col);
        api.quad(p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), p(x0, y0, z1), col);
        api.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), col);
        api.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), col);
      },
    };
    return api;
  }
  const LAYOUT = [['a_pos', 3], ['a_nrm', 3], ['a_col', 3]];
  const toMesh = b => GL.mesh(gl, b.data, LAYOUT);

  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---------- Einheitskörper ----------
  function buildUnit() {
    const white = [1, 1, 1];
    const cube = Builder(); cube.box(-0.5, -0.5, -0.5, 0.5, 0.5, 0.5, white);
    const sph = Builder();
    {
      const R = 8, S = 12, pts = [];
      for (let i = 0; i <= R; i++) { const v = i / R * Math.PI, row = []; for (let j = 0; j <= S; j++) { const u = j / S * Math.PI * 2; row.push([Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)]); } pts.push(row); }
      for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) sph.quad(pts[i][j], pts[i][j + 1], pts[i + 1][j + 1], pts[i + 1][j], white);
    }
    // Rad: Reifen (Ring), Felge, Speichen, Nabe – in der xy-Ebene, Radius 0,36
    const wheel = Builder();
    {
      const tire = rgb('#2b2233'), rim = rgb('#cfc6e0'), spoke = rgb('#a99bc4');
      const ring = (r0, r1, w, col) => {
        const n = 20;
        for (let i = 0; i < n; i++) {
          const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
          const P = (a, r, z) => [Math.cos(a) * r, Math.sin(a) * r, z];
          wheel.quad(P(a0, r1, w), P(a1, r1, w), P(a1, r1, -w), P(a0, r1, -w), col);       // Lauffläche
          wheel.quad(P(a0, r0, w), P(a1, r0, w), P(a1, r1, w), P(a0, r1, w), col);         // Seite vorn
          wheel.quad(P(a0, r0, -w), P(a1, r0, -w), P(a1, r1, -w), P(a0, r1, -w), col);     // Seite hinten
        }
      };
      ring(0.28, 0.36, 0.055, tire);
      ring(0.26, 0.285, 0.03, rim);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = 0.008;
        wheel.quad([-s * w, c * w, 0.012], [c * 0.27 - s * w, s * 0.27 + c * w, 0.012], [c * 0.27 + s * w, s * 0.27 - c * w, 0.012], [s * w, -c * w, 0.012], spoke);
      }
      wheel.cyl(0, 0, -0.05, 0.035, 0.1, rgb('#574384'), 8, 'z', rgb('#574384'));
    }
    return { cube: toMesh(cube), sph: toMesh(sph), wheel: toMesh(wheel) };
  }

  // ---------- Strecke bauen ----------
  const BANDS = [
    { z: 3.4, sm: 0, off: () => -0.04, col: 'grass' },
    { z: 1.7, sm: 0, off: () => 0, col: 'trail' },
    { z: -1.7, sm: 0, off: () => 0, col: 'grass' },
    { z: -5, sm: 0.6, off: n => 0.2 + 0.4 * n(0.9, 1), col: 'hill' },
    { z: -12, sm: 1, off: n => 1.0 + 1.2 * n(1.3, 2), col: 'hill' },
    { z: -24, sm: 1, off: n => 2.5 + 2.5 * n(0.8, 3), col: 'hill' },
    { z: -44, sm: 1, off: n => 5 + 5 * n(0.6, 4), col: 'hill' },
  ];
  const FRONT = BANDS[0].z, BACK = BANDS[BANDS.length - 1].z;
  const GAPCOL = { creek: ['#3f8fd8', 0.25], sand: ['#e0b07a', 0], ice: ['#9fd8f2', 0.2], lava: ['#ff6a24', 1] };

  function buildScene(track) {
    const th = track.theme, R = rng(track.def.seed * 7 + 1);
    const C = {
      trail: rgb(th.trail), grass: rgb(th.grass), hill: rgb(th.hill), soil0: rgb(th.soil[0]), soil1: rgb(th.soil[1]),
      far0: rgb(th.far[0]), far1: rgb(th.far[1]), fog: rgb(th.fog),
    };
    const ph = [R() * 9, R() * 9, R() * 9, R() * 9];
    const noise = (x, f, k) => Math.sin(x * 0.05 * f + ph[k % 4]) * 0.5 + Math.sin(x * 0.13 * f + ph[(k + 1) % 4] * 2) * 0.3 + Math.sin(x * 0.37 * f + k) * 0.2;
    const hash = x => { const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
    const main = Builder(), glow = Builder();

    // Geländehöhe einer Band-Kante an Punkt i eines Stücks
    const pieceData = track.pieces.map(p => {
      const n = p.xs.length, xs = [], ys = [], bs = [];
      for (let i = 1; i < n - 1; i++) { xs.push(p.xs[i]); ys.push(p.ys[i]); bs.push(p.bs[i]); }
      // geglättete Höhe (±5 m) für die Hänge dahinter
      const sm = ys.map((_, i) => {
        let s = 0, c = 0;
        for (let j = i; j >= 0 && xs[i] - xs[j] < 5; j--) { s += ys[j]; c++; }
        for (let j = i + 1; j < xs.length && xs[j] - xs[i] < 5; j++) { s += ys[j]; c++; }
        return s / c;
      });
      return { xs, ys, bs, sm };
    });
    // Höhe einer Band-Kante: der Weg (trail) trägt die Hindernisse, die Wiese daneben nur die Grundlinie
    const bandY = (pd, i, b, trail = false) => {
      const x = pd.xs[i], y0 = trail ? pd.ys[i] : pd.bs[i];
      return y0 + (pd.sm[i] - y0) * b.sm + b.off((f, k) => noise(x, f, k));
    };
    const bandCol = (b, x, y, z) => shade(C[b.col], 0.95 + 0.07 * hash(Math.round(x * 0.7) + z));

    for (const pd of pieceData) {
      const n = pd.xs.length;
      for (let k = 0; k < BANDS.length - 1; k++) {
        const b0 = BANDS[k], b1 = BANDS[k + 1];
        const stepI = k < 3 ? 1 : k === 3 ? 2 : 4;
        // Punkte dieses Bands (weiter hinten ausgedünnt, Enden immer dabei)
        const idx = [];
        for (let i = 0; i < n; i += stepI) idx.push(i);
        if (idx[idx.length - 1] !== n - 1) idx.push(n - 1);
        for (let m = 0; m < idx.length - 1; m++) {
          const i = idx[m], j = idx[m + 1];
          const xi = pd.xs[i], xj = pd.xs[j];
          const c = bandCol(k === 1 ? { col: 'trail' } : b0.col === 'hill' || k >= 3 ? { col: 'hill' } : { col: 'grass' }, xi, 0, k);
          const tr = k === 1;
          main.quad([xi, bandY(pd, i, b0, tr), b0.z], [xj, bandY(pd, j, b0, tr), b0.z], [xj, bandY(pd, j, b1, tr), b1.z], [xi, bandY(pd, i, b1, tr), b1.z], c);
          // Seitenwand des Wegs, wo ein Hindernis ihn anhebt
          if (tr && (pd.ys[i] - pd.bs[i] > 0.01 || pd.ys[j] - pd.bs[j] > 0.01)) {
            for (const z of [b0.z, b1.z]) main.quad([xi, pd.bs[i], z], [xj, pd.bs[j], z], [xj, pd.ys[j], z], [xi, pd.ys[i], z], shade(C.trail, 0.75));
          }
        }
      }
      // vordere Schnittkante: Erdschichten
      for (let i = 0; i < n - 1; i++) {
        const xi = pd.xs[i], xj = pd.xs[i + 1];
        const yi = bandY(pd, i, BANDS[0]), yj = bandY(pd, i + 1, BANDS[0]);
        main.quad([xi, yi, FRONT], [xj, yj, FRONT], [xj, yj - 0.25, FRONT], [xi, yi - 0.25, FRONT], shade(C.grass, 0.8));
        main.quad([xi, yi - 0.25, FRONT], [xj, yj - 0.25, FRONT], [xj, yj - 9, FRONT], [xi, yi - 9, FRONT], C.soil0, C.soil0, C.soil1, C.soil1);
        main.quad([xi, yi - 9, FRONT], [xj, yj - 9, FRONT], [xj, yj - 40, FRONT], [xi, yi - 40, FRONT], C.soil1, C.soil1, shade(C.soil1, 0.5), shade(C.soil1, 0.5));
      }
    }

    // Abgründe: Wände über die ganze Tiefe, Boden mit Bach / Sand / Eis / Lava
    const gapC = GAPCOL[th.gap] || GAPCOL.sand;
    for (const gp of track.gaps) {
      const pdL = pieceData.find(pd => Math.abs(pd.xs[pd.xs.length - 1] - gp.x0) < 0.01);
      const pdR = pieceData.find(pd => Math.abs(pd.xs[0] - gp.x1) < 0.01);
      for (const [pd, i, x] of [[pdL, pdL && pdL.xs.length - 1, gp.x0], [pdR, 0, gp.x1]]) {
        if (!pd) continue;
        for (let k = 0; k < BANDS.length - 1; k++) {
          const b0 = BANDS[k], b1 = BANDS[k + 1];
          const t0 = bandY(pd, i, b0), t1 = bandY(pd, i, b1);
          main.quad([x, t0, b0.z], [x, t1, b1.z], [x, gp.bottom, b1.z], [x, gp.bottom, b0.z], C.soil0, C.soil0, C.soil1, C.soil1);
        }
        main.quad([x, gp.bottom, FRONT], [x, gp.bottom - 30, FRONT], [x, gp.bottom - 30, BACK], [x, gp.bottom, BACK], C.soil1);
      }
      const fc = rgb(gapC[0]), fb = gapC[1] > 0.5 ? glow : main;
      fb.quad([gp.x0, gp.bottom, FRONT], [gp.x1, gp.bottom, FRONT], [gp.x1, gp.bottom, BACK], [gp.x0, gp.bottom, BACK], fc);
      main.quad([gp.x0, gp.bottom, FRONT], [gp.x1, gp.bottom, FRONT], [gp.x1, gp.bottom - 30, FRONT], [gp.x0, gp.bottom - 30, FRONT], shade(C.soil1, 0.7));
      // ein paar Steine am Grund
      for (let k = 0; k < 5; k++) {
        const x = gp.x0 + R() * (gp.x1 - gp.x0), z = FRONT - R() * 20, s = 0.3 + R() * 0.8;
        main.blob(x, gp.bottom, z, s, s * 0.6, s, shade(C.soil0, 0.9), R);
      }
    }

    // Höhe des Geländes hinter dem Weg bei (x, z) – für Bäume
    const surfY = (x, z) => {
      const gy = TRACKS.groundAt(track, x);
      if (gy == null) return null;
      for (let k = 0; k < BANDS.length - 1; k++) {
        const b0 = BANDS[k], b1 = BANDS[k + 1];
        if (z <= b0.z && z >= b1.z) {
          const t = (b0.z - z) / (b0.z - b1.z);
          const nf = (f, kk) => noise(x, f, kk);
          const y0 = gy + b0.off(nf), y1 = gy + b1.off(nf);
          return y0 + (y1 - y0) * t;
        }
      }
      return gy;
    };
    const inGap = x => track.gaps.some(g => x > g.x0 - 1.5 && x < g.x1 + 1.5);

    // Bäume und Pflanzen
    const prop = (x, y, z, s, near) => {
      const kind = th.props;
      if (kind === 'pine' || kind === 'snowpine' || (kind === 'alm' && R() < 0.35)) {
        const green = kind === 'snowpine' ? rgb('#2f5a4a') : shade(rgb('#2f6b3a'), 0.85 + R() * 0.3);
        const snow = kind === 'snowpine' ? rgb('#f4f8ff') : null;
        main.cyl(x, y - 0.2, z, 0.12 * s, 1.0 * s, rgb('#5a3b26'), 5);
        for (let k = 0; k < 3; k++) main.cone(x, y + (0.6 + k * 0.9) * s, z, (1.3 - k * 0.32) * s, 1.6 * s, green, 7, snow || shade(green, 1.25));
      } else if (kind === 'alm') {
        main.cyl(x, y - 0.2, z, 0.14 * s, 1.4 * s, rgb('#6a4a30'), 5);
        main.blob(x, y + 2.0 * s, z, 1.1 * s, 1.0 * s, 1.1 * s, shade(rgb('#5aa83e'), 0.85 + R() * 0.3), R);
      } else if (kind === 'cactus') {
        if (R() < 0.55) {
          const g = shade(rgb('#5c9a4a'), 0.85 + R() * 0.25);
          main.cyl(x, y - 0.2, z, 0.22 * s, 2.6 * s, g, 7, 'y', g);
          if (R() < 0.8) { main.cyl(x + 0.5 * s, y + 1.0 * s, z, 0.14 * s, 1.0 * s, g, 6, 'y', g); main.box(x + 0.15 * s, y + 0.9 * s, z - 0.1 * s, x + 0.55 * s, y + 1.15 * s, z + 0.1 * s, g); }
          if (R() < 0.6) { main.cyl(x - 0.5 * s, y + 1.4 * s, z, 0.13 * s, 0.8 * s, g, 6, 'y', g); main.box(x - 0.55 * s, y + 1.3 * s, z - 0.1 * s, x - 0.15 * s, y + 1.52 * s, z + 0.1 * s, g); }
        } else {
          // Tafelberg / Felsturm mit flacher Kuppe
          const c = shade(rgb(th.soil[0]), 0.9 + R() * 0.3), hgt = (1.5 + R() * 3.5) * s, r = (0.8 + R() * 0.8) * s;
          main.cyl(x, y - 0.3, z, r, hgt, c, 6, 'y', shade(rgb(th.trail), 1.05));
          main.cyl(x, y - 0.3, z, r * 1.35, hgt * 0.3, shade(c, 0.9), 6, 'y', shade(c, 1.1));
        }
      } else if (kind === 'dead') {
        const c = rgb('#2a1c1c');
        main.cyl(x, y - 0.2, z, 0.1 * s, 2.2 * s, c, 5);
        main.box(x, y + 1.3 * s, z - 0.05, x + 0.8 * s, y + 1.4 * s, z + 0.05, c);
        main.box(x - 0.6 * s, y + 1.7 * s, z - 0.05, x, y + 1.78 * s, z + 0.05, c);
        if (R() < 0.4) glow.blob(x + 1.2 * s, y, z, 0.25, 0.15, 0.25, rgb('#ff8a3a'), R);
      }
      if (near) return;
      if (R() < 0.25) main.blob(x + 1.5, y, z + 0.6, 0.5 + R() * 0.5, 0.35, 0.5, shade(rgb('#8a8296'), 0.8 + R() * 0.3), R);
    };
    for (let x = -30; x < track.endX + 20; x += 1.6 + R() * 3.4) {
      if (inGap(x)) continue;
      const z = -3.2 - Math.pow(R(), 1.6) * 34;
      const y = surfY(x, z);
      if (y == null) continue;
      prop(x, y, z, 0.8 + R() * 0.7 + Math.max(0, -z - 10) * 0.02, false);
    }
    // vorn am Rand: kleine Büsche / Steine (verdecken den Weg nicht)
    for (let x = -20; x < track.endX + 10; x += 3 + R() * 6) {
      if (inGap(x)) continue;
      const y = TRACKS.groundAt(track, x);
      if (y == null) continue;
      const z = 2.3 + R() * 0.9;
      if (th.props === 'cactus' || th.props === 'dead' || R() < 0.5) main.blob(x, y - 0.05, z, 0.3 + R() * 0.3, 0.2 + R() * 0.15, 0.3, shade(rgb(th.soil[0]), 0.9 + R() * 0.3), R);
      else main.blob(x, y + 0.1, z, 0.4 + R() * 0.3, 0.3 + R() * 0.2, 0.35, shade(rgb(th.props === 'snowpine' ? '#e6eef8' : '#3f8a3c'), 0.85 + R() * 0.3), R);
    }

    // Hindernisse auf dem Weg
    for (const d of track.deco) {
      if (d.type === 'rock') {
        const c = shade(rgb(th.props === 'cactus' ? '#b07a5a' : th.props === 'dead' ? '#4a3a3a' : '#8f8a99'), 0.85 + d.seed * 0.3);
        main.blob(d.x, d.y - 0.05, 0, d.r * 1.4, d.r * 0.75, 1.5, c, R, 0.25);
      } else if (d.type === 'tree') {
        // großer Stamm quer über den Weg, mit Aststummeln und hellen Schnittflächen
        const bark = rgb(th.props === 'dead' ? '#3a2a26' : '#5a3b26'), wood = rgb('#e0bc8a');
        main.cyl(d.x, d.y, -2.3, d.r, 4.6, bark, 11, 'z', wood);
        main.cyl(d.x, d.y, -2.3, d.r * 0.98, 0.0001, wood, 11, 'z', wood);
        main.cyl(d.x, d.y, -2.3, d.r * 0.5, 4.61, shade(wood, 0.8), 9, 'z', shade(wood, 0.85));
        main.box(d.x - 0.05, d.y + d.r * 0.6, -1.2, d.x + 0.05, d.y + d.r + 0.35, -1.1, bark);
        main.box(d.x - 0.04, d.y + d.r * 0.5, 1.0, d.x + 0.25, d.y + d.r * 0.6, 1.1, bark);
        if (th.snow) main.blob(d.x, d.y + d.r * 0.95, 0, d.r * 0.8, 0.08, 2.1, rgb('#f6f9ff'), R, 0.05);
      } else if (d.type === 'boulder') {
        const c = shade(rgb(th.props === 'cactus' ? '#a8684a' : th.props === 'dead' ? '#3e3232' : '#7e7a8a'), 0.85 + d.seed * 0.3);
        main.blob(d.x, d.y - 0.05, 0, d.w, d.h * 1.08, 1.9, c, R, 0.12);
        main.blob(d.x + d.w * 0.3, d.y + d.h * 0.5, -0.9, d.w * 0.5, d.h * 0.6, 0.6, shade(c, 0.9), R, 0.2);
        if (th.snow) main.blob(d.x + d.w * 0.15, d.y + d.h * 0.95, 0, d.w * 0.6, 0.1, 1.6, rgb('#f6f9ff'), R, 0.05);
      } else if (d.type === 'log') {
        const bark = rgb('#6a4a30'), wood = rgb('#d8b080');
        main.cyl(d.x, d.y, -1.9, d.r, 3.8, bark, 9, 'z', wood);
        main.cyl(d.x, d.y, -1.9, d.r * 0.98, 0.0001, wood, 9, 'z', wood);
      }
    }

    // Kontrollpunkte, Start und Ziel
    const pole = (x, y, z, h, col) => main.box(x - 0.05, y - 0.1, z - 0.05, x + 0.05, y + h, z + 0.05, col);
    track.cps.forEach((cp, k) => {
      const y = TRACKS.groundAt(track, cp.x);
      if (k === 0) {
        // Startbogen etwas vor dem Rad, damit die vordere Stange den Fahrer beim Warten nicht verdeckt
        const sx = cp.x + 2.6, sy = TRACKS.groundAt(track, sx);
        pole(sx, sy, -2.1, 2.8, rgb('#f1ecfa')); pole(sx, sy, 2.1, 2.8, rgb('#f1ecfa'));
        main.box(sx - 0.08, sy + 2.5, -2.1, sx + 0.08, sy + 2.9, 2.1, rgb('#2ec4b6'));
        return;
      }
      pole(cp.x, y, -2.0, 2.4, rgb('#f1ecfa'));
      main.tri([cp.x, y + 2.4, -2.0], [cp.x + 0.9, y + 2.15, -2.0], [cp.x, y + 1.9, -2.0], rgb('#f4b942'));
    });
    {
      const x = track.finishX, y = TRACKS.groundAt(track, x);
      pole(x, y, -2.2, 3.2, rgb('#f1ecfa')); pole(x, y, 2.2, 3.2, rgb('#f1ecfa'));
      for (let i = 0; i < 11; i++) for (let j = 0; j < 2; j++) {
        const z0 = -2.2 + i * 0.4, c = (i + j) % 2 ? rgb('#1c1230') : rgb('#f1ecfa');
        main.box(x - 0.06, y + 2.7 + j * 0.25, z0, x + 0.06, y + 2.95 + j * 0.25, z0 + 0.4, c);
      }
    }

    // Berge in zwei Ebenen
    const far = Builder();
    const tyAt = x => {
      const xc = Math.max(track.startX, Math.min(track.finishX, x));
      let y = TRACKS.groundAt(track, xc);
      for (let d = 1; y == null && d < 30; d++) y = TRACKS.groundAt(track, xc + d);
      return y || 0;
    };
    const snowC = rgb('#f6f9ff');
    [[-80, 16, 8, C.far0, 0.045, 5], [-160, 40, 22, C.far1, 0.02, 9]].forEach(([z, amp, base, col, f, step], L) => {
      let prev = null;
      for (let x = -260; x < track.endX + 280; x += step) {
        const ty = tyAt(x) * 0.8;
        const r = Math.abs(Math.sin(x * f + ph[L]) * 0.6 + Math.sin(x * f * 2.3 + ph[L + 1]) * 0.3 + Math.sin(x * f * 5.1) * 0.1);
        const top = ty + base + amp * r, bot = ty - 90;
        const snow = th.snow && r > 0.55;
        const cur = { x, top, bot, ct: snow ? snowC : shade(col, 1.05), cb: mix3(col, C.fog, 0.4) };
        if (prev) far.quad([prev.x, prev.bot, z], [x, cur.bot, z], [x, cur.top, z], [prev.x, prev.top, z], prev.cb, cur.cb, cur.ct, prev.ct);
        prev = cur;
      }
    });

    return { main: toMesh(main), glow: toMesh(glow), far: toMesh(far), track, C };
  }

  // ---------- Streckenleiste (unten im Bild) ----------
  function buildProfile(track) {
    const c = document.createElement('canvas');
    c.width = 600; c.height = 60;
    const x = c.getContext('2d');
    const sx = v => (v - track.startX) / (track.finishX - track.startX) * 600;
    const sy = v => 6 + (track.maxY - v) / (track.maxY - track.minY) * 48;
    x.fillStyle = 'rgba(241, 236, 250, .55)';
    for (const p of track.pieces) {
      x.beginPath();
      let first = true;
      for (let i = 1; i < p.xs.length - 1; i += 2) {
        const px = sx(p.xs[i]), py = sy(p.ys[i]);
        if (px < -2 || px > 602) continue;
        if (first) { x.moveTo(px, 60); x.lineTo(px, py); first = false; } else x.lineTo(px, py);
      }
      const last = Math.min(602, sx(p.xs[p.xs.length - 2]));
      x.lineTo(last, 60);
      x.closePath(); x.fill();
    }
    return c;
  }

  // ---------- Öffentliche Funktionen ----------
  function init(glCanvas, hudCanvas) {
    gl = glCanvas.getContext('webgl', { antialias: true, alpha: true }) || glCanvas.getContext('experimental-webgl');
    hud = hudCanvas; hctx = hud.getContext('2d');
    if (!gl) return false;
    prog = GL.program(gl, VS, FS);
    unit = buildUnit();
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    return true;
  }

  function resize(w, h, dpr) {
    W = w; H = h; DPR = Math.min(2, dpr || 1);
    for (const c of [gl && gl.canvas, hud]) {
      if (!c) continue;
      c.width = Math.round(w * DPR); c.height = Math.round(h * DPR);
      c.style.width = w + 'px'; c.style.height = h + 'px';
    }
  }

  function setTrack(track) {
    if (scene && scene.track === track) return;
    if (scene) for (const m of [scene.main, scene.glow, scene.far]) { gl.deleteBuffer(m.vbo); }
    scene = buildScene(track);
    profileCanvas = buildProfile(track);
    parts = [];
    debris = [];
    cam.snap = true;
  }

  let vp = null, eye = [0, 0, 0];
  function drawMesh(m, model, tint = [1, 1, 1], emis = 0, alpha = 1) {
    gl.uniformMatrix4fv(prog.u.u_model, false, model);
    gl.uniform3fv(prog.u.u_tint, tint);
    gl.uniform1f(prog.u.u_emis, emis);
    gl.uniform1f(prog.u.u_alpha, alpha);
    GL.bind(gl, prog, m);
    GL.draw(gl, m);
  }

  // Beim Sturz wird das Rad nicht gezeichnet, sondern in Einzelteile zerlegt: drawBike schreibt dann seine Teile hierhin
  let capture = null, capGroup = 0;
  /** Quader zwischen zwei Punkten p, q (3D), Dicke t. */
  function limb(p, q, t, col, tz = t) {
    if (capture) { capture.push({ k: 'limb', p, q, t, col, tz, grp: capGroup }); return; }
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dx, dy, dz) || 1e-4;
    const pl = Math.hypot(dx, dy), mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    // quer zur Bildebene (Lenker): Dicke in y und x
    if (pl < 1e-3) { drawMesh(unit.cube, M4.basis(mid, [dx, dy, dz], [0, t, 0], [tz, 0, 0]), col); return; }
    drawMesh(unit.cube, M4.basis(mid, [dx, dy, dz], [-dy / pl * t, dx / pl * t, 0], [0, 0, tz]), col);
  }
  const ball = (p, r, col, sy = r, sz = r) => {
    if (capture) { capture.push({ k: 'ball', p, r, col, sy, sz, grp: capGroup }); return; }
    drawMesh(unit.sph, M4.scaleAt(p, r, sy, sz), col);
  };
  const wheelAt = (p, ang) => {
    if (capture) { capture.push({ k: 'wheel', p, ang, grp: 0 }); return; }
    drawMesh(unit.wheel, M4.basis(p, [Math.cos(ang), Math.sin(ang), 0], [-Math.sin(ang), Math.cos(ang), 0], [0, 0, 1]));
  };

  /** Zweigelenk (Knie/Ellbogen): Punkt zwischen a und b mit Gliedlängen l1, l2, nach „bend“ abgeknickt. */
  function joint(a, b, l1, l2, bend) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-3);
    const ang = Math.atan2(dy, dx), k = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
    const off = Math.acos(Math.max(-1, Math.min(1, k))) * bend;
    return [a[0] + Math.cos(ang + off) * l1, a[1] + Math.sin(ang + off) * l1];
  }

  const COL = {
    frame: rgb('#7bd389'), frame2: rgb('#4f9e5c'), jersey: rgb('#e8577e'), pants: rgb('#3a2c5a'), skin: rgb('#f2c6a0'),
    helmet: rgb('#f4b942'), shoe: rgb('#1c1230'), white: rgb('#ffffff'), pupil: rgb('#150d26'), bar: rgb('#2b2233'),
    hair: rgb('#7a4a26'), hair2: rgb('#5a341a'),
  };

  function drawBike(v) {
    const c = Math.cos(v.a), s = Math.sin(v.a);
    const W3 = (lx, ly, z = 0) => [v.x + c * lx - s * ly, v.y + s * lx + c * ly, z];
    // Räder
    for (const hx of [-0.55, 0.55]) {
      wheelAt(W3(hx, 0), v.spin);
    }
    // Rahmen
    const RH = [-0.55, 0], FH = [0.55, 0], BB = [-0.04, -0.04], ST = [-0.2, 0.6], HT = [0.36, 0.6], HB = [0.42, 0.4], BAR = [0.3, 0.84];
    const fz = 0.0, P = (q, z = fz) => W3(q[0], q[1], z);
    limb(P(RH), P(BB), 0.035, COL.frame2, 0.05);
    limb(P(RH), P(ST), 0.03, COL.frame2, 0.05);
    limb(P(BB), P(ST), 0.05, COL.frame, 0.06);
    limb(P(ST), P(HT), 0.05, COL.frame, 0.06);
    limb(P(BB), P(HB), 0.06, COL.frame, 0.07);
    limb(P(HB), P(FH), 0.04, COL.bar, 0.12);
    limb(P(HT), P(BAR), 0.04, COL.bar, 0.05);
    limb(P(BAR, -0.32), P(BAR, 0.32), 0.03, COL.bar, 0.03);
    limb(P([ST[0] - 0.12, ST[1] + 0.06]), P([ST[0] + 0.1, ST[1] + 0.06]), 0.05, COL.bar, 0.12);   // Sattel

    // Fahrer: Gewicht nach hinten (lean > 0) oder vorn; beim Bremsen etwas tiefer
    const lb = v.lean, crouch = v.brake ? 0.06 : 0;
    const HIP = [-0.18 - lb * 0.22, 0.86 - Math.abs(lb) * 0.08 - crouch];
    const SH = [0.08 - lb * 0.28, 1.22 - Math.abs(lb) * 0.08 - crouch];
    const HEAD = [SH[0] + 0.1, SH[1] + 0.3];
    // Beine zu den Pedalen (Kurbel dreht beim Treten)
    for (const side of [1, -1]) {
      const ca = v.crank + (side > 0 ? 0 : Math.PI);
      const ped = [BB[0] + Math.cos(ca) * 0.17, BB[1] + Math.sin(ca) * 0.17];
      const z = side * 0.12;
      limb(P(BB, z * 0.6), P(ped, z), 0.025, COL.bar, 0.02);
      const knee = joint(HIP, ped, 0.46, 0.46, 1);
      const zl = side * 0.11;
      limb(P(HIP, zl), P(knee, zl), 0.1, COL.pants, 0.12);
      limb(P(knee, zl), P(ped, zl), 0.08, COL.pants, 0.1);
      limb(P([ped[0] - 0.04, ped[1]], zl), P([ped[0] + 0.12, ped[1]], zl), 0.06, COL.shoe, 0.09);
    }
    // Oberkörper, Arme, Kopf
    limb(P(HIP), P(SH), 0.2, COL.jersey, 0.26);
    for (const side of [1, -1]) {
      const z = side * 0.17;
      const el = joint(SH, BAR, 0.32, 0.32, -1);
      limb(P(SH, z), P(el, z * 1.2), 0.08, COL.jersey, 0.08);
      limb(P(el, z * 1.2), P(BAR, z * 1.5), 0.065, COL.skin, 0.07);
    }
    capGroup = 1;   // Kopf mit Helm und Augen bleibt beim Sturz ein Stück
    const hp = P(HEAD);
    // lange braune Haare kommen hinten aus dem Helm und wehen mit dem Tempo nach hinten
    const sp = Math.min(1, Math.hypot(v.vx || 0, v.vy || 0) / 14), ph = performance.now() / 1000 * 14;
    for (const [z, k, col] of [[-0.11, 0, COL.hair2], [0.0, 1, COL.hair], [0.11, 2, COL.hair]]) {
      const root = [HEAD[0] - 0.14, HEAD[1] + 0.02 - k * 0.02];
      const flap = Math.sin(ph + k * 1.3) * 0.035 * sp;
      const mid = [root[0] - 0.08 - 0.16 * sp, root[1] - 0.2 + 0.12 * sp + flap];
      const end = [mid[0] - 0.06 - 0.2 * sp, mid[1] - 0.2 + 0.14 * sp + flap * 2];
      limb(P(root, z), P(mid, z), 0.07, col, 0.07);
      limb(P(mid, z), P(end, z), 0.055, col, 0.06);
    }
    ball(hp, 0.2, COL.skin);
    ball(P([HEAD[0] - 0.03, HEAD[1] + 0.07]), 0.225, COL.helmet, 0.17, 0.215);
    limb(P([HEAD[0] + 0.12, HEAD[1] + 0.12]), P([HEAD[0] + 0.3, HEAD[1] + 0.08]), 0.025, COL.helmet, 0.3);   // Schirm
    // große Augen in Fahrtrichtung, zur Kamera hin sichtbar
    const look = Math.max(-0.4, Math.min(0.4, Math.atan2(v.vy, Math.max(1, Math.abs(v.vx))) - v.a)) * 0.04;
    for (const [ex, ez] of [[0.1, 0.13], [0.17, 0.02]]) {
      const ep = P([HEAD[0] + ex, HEAD[1] + 0.01], ez);
      ball(ep, 0.075, COL.white, 0.085, 0.06);
      ball(P([HEAD[0] + ex + 0.04, HEAD[1] + 0.01 + look], ez + 0.035), 0.038, COL.pupil, 0.045, 0.03);
    }
    capGroup = 0;
  }

  // ---------- Sturz: Fahrer und Rad fliegen auseinander ----------
  let debris = [], debrisT = 0;
  const hooks = { bounce: null };
  function explode(e) {
    capture = [];
    capGroup = 0;
    drawBike({ x: e.x, y: e.y, a: e.a, spin: e.spin || 0, crank: e.crank || 0, lean: 0, brake: false, vx: e.vx, vy: e.vy });
    const prims = capture;
    capture = null;
    debris = [];
    debrisT = 0;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const add = (cx, cy, cz, list, r, kind) => {
      // Fahrer fliegt über den Lenker nach vorn, Rad- und Rahmenteile platzen in alle Richtungen
      const rider = kind === 'rider' || kind === 'head';
      debris.push({
        x: cx, y: cy, z: cz, list, r, kind,
        vx: e.vx * (rider ? 0.85 : 0.55) + rnd(-2.5, 2.5) + (rider ? 2 : 0), vy: Math.max(e.vy, 0) * 0.5 + rnd(2, rider ? 7 : 6),
        vz: rnd(-2.2, 2.2), a: 0, w: rnd(-14, 14), rest: 0,
      });
    };
    const head = prims.filter(q => q.grp === 1);
    if (head.length) { const c = head[0].p; add(c[0], c[1], c[2], head, 0.24, 'head'); }
    for (const q of prims) {
      if (q.grp === 1) continue;
      if (q.k === 'wheel') add(q.p[0], q.p[1], q.p[2], [q], 0.36, 'wheel');
      else if (q.k === 'limb') {
        const c = [(q.p[0] + q.q[0]) / 2, (q.p[1] + q.q[1]) / 2, (q.p[2] + q.q[2]) / 2];
        const len = Math.hypot(q.q[0] - q.p[0], q.q[1] - q.p[1]);
        const rider = q.col === COL.jersey || q.col === COL.pants || q.col === COL.skin || q.col === COL.shoe;
        add(c[0], c[1], c[2], [q], Math.max(0.06, Math.min(0.3, len * 0.4)), rider ? 'rider' : 'part');
      } else add(q.p[0], q.p[1], q.p[2], [q], q.r, 'part');
    }
    // Teile relativ zu ihrer Mitte speichern
    for (const d of debris) {
      d.list = d.list.map(q => {
        const o = { ...q };
        const rel = pt => [pt[0] - d.x, pt[1] - d.y, pt[2] - d.z];
        o.p = rel(q.p);
        if (q.q) o.q = rel(q.q);
        return o;
      });
    }
  }
  function stepDebris(dt) {
    if (!debris.length || dt <= 0) return;
    debrisT += dt;
    const tr = scene.track;
    for (const d of debris) {
      d.vy -= 18 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.a += d.w * dt;
      d.vz *= 1 - 1.5 * dt;
      const gy = TRACKS.groundAt(tr, d.x);
      if (gy != null && d.y - d.r < gy && d.y > gy - 1.5) {
        d.y = gy + d.r;
        if (d.vy < -1.5 && hooks.bounce && d.rest < 3) hooks.bounce(-d.vy, d.kind);
        if (d.vy < 0) { d.vy = -d.vy * (d.kind === 'wheel' ? 0.55 : 0.35); d.rest++; }
        d.vx *= d.kind === 'wheel' ? 0.92 : 0.7;
        d.w = d.kind === 'wheel' ? -d.vx / d.r : d.w * 0.6;
      }
    }
  }
  function drawDebris(time) {
    for (const d of debris) {
      const c = Math.cos(d.a), s = Math.sin(d.a);
      const T = p => [d.x + c * p[0] - s * p[1], d.y + s * p[0] + c * p[1], d.z + p[2]];
      for (const q of d.list) {
        if (q.k === 'wheel') wheelAt(T(q.p), q.ang + d.a);
        else if (q.k === 'limb') limb(T(q.p), T(q.q), q.t, q.col, q.tz);
        else ball(T(q.p), q.r, q.col, q.sy, q.sz);
      }
      // Sternchen um den Kopf
      if (d.kind === 'head') {
        for (let i = 0; i < 4; i++) {
          const ang = time * 5 + i * Math.PI / 2, sz = 0.07;
          drawMesh(unit.cube, M4.basis([d.x + Math.cos(ang) * 0.38, d.y + 0.32 + Math.sin(ang * 2) * 0.05, d.z + Math.sin(ang) * 0.38],
            [Math.cos(time * 9) * sz, Math.sin(time * 9) * sz, 0], [-Math.sin(time * 9) * sz, Math.cos(time * 9) * sz, 0], [0, 0, sz]), rgb('#f4b942'), 1);
        }
      }
    }
  }

  // ---------- Partikel ----------
  function spawn(n, x, y, col, opt = {}) {
    for (let i = 0; i < n; i++) {
      parts.push({
        x, y, z: (Math.random() - 0.5) * (opt.zs || 1.6),
        vx: (opt.vx || 0) + (Math.random() - 0.5) * (opt.sp || 3), vy: (opt.vy || 1.5) + Math.random() * (opt.up || 2.5), vz: (Math.random() - 0.5) * 2,
        life: opt.life || 0.6 + Math.random() * 0.4, t: 0, col, size: opt.size || 0.07 + Math.random() * 0.07, g: opt.g != null ? opt.g : 6,
      });
    }
    if (parts.length > 500) parts.splice(0, parts.length - 500);
  }

  function onEvents(game, events) {
    if (!scene) return;
    const b = game.bike, th = scene.track.theme;
    const dust = th.props === 'snowpine' ? rgb('#ffffff') : th.props === 'dead' ? rgb('#7a6058') : shade(rgb(th.trail), 1.25);
    for (const e of events) {
      if (e.type === 'land') spawn(Math.min(24, 4 + e.v * 2), b.x, b.y - 0.3, dust, { vx: b.vx * 0.2, sp: 4, up: 1.5 });
      else if (e.type === 'crash') { explode(e); spawn(30, e.x, e.y + 0.3, dust, { vx: e.vx * 0.3, sp: 6, up: 4 }); }
      else if (e.type === 'respawn') { debris = []; }
      else if (e.type === 'cp') spawn(30, b.x + 1, b.y + 2.5, rgb('#f4b942'), { sp: 5, up: 3, g: 4, life: 1.2, zs: 3 });
      else if (e.type === 'finish') {
        for (const c of ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#2ec4b6']) spawn(18, b.x + 1, b.y + 3, rgb(c), { sp: 7, up: 5, g: 4, life: 1.8, zs: 4 });
      }
    }
  }

  // ---------- Bild ----------
  function frame(game, opt) {
    if (!gl || !scene) return;
    const dt = opt.dt || 0, v = Engine.view(game), th = scene.track.theme;
    // Staub beim Bremsen und auf Stein/Schnee
    if (dt > 0 && v.ground && !v.crash && Math.abs(v.vx) > 3 && (v.brake ? Math.random() < 0.7 : Math.random() < Math.abs(v.vx) * 0.012)) {
      const dust = th.props === 'snowpine' ? rgb('#ffffff') : shade(rgb(th.trail), 1.25);
      const c = Math.cos(v.a), s = Math.sin(v.a);
      spawn(1, v.x - c * 0.55 + s * 0.35, v.y - s * 0.55 - c * 0.35, dust, { vx: -v.vx * 0.1, sp: 1.5, up: 1.2, g: 3, size: 0.09 });
    }

    // Kamera: seitlich vor der Strecke, schaut etwas voraus und weiter weg, je schneller; beim Sturz dem Kopf nach
    stepDebris(dt);
    const headD = v.crash && debris.find(d => d.kind === 'head');
    const fx = headD ? headD.x : v.x, fy = headD ? Math.max(headD.y, v.y - 4) : v.y;
    const fvx = headD ? headD.vx * 0.5 : v.vx, fvy = headD ? 0 : v.vy;
    const sp = Math.hypot(fvx, fvy), aspect = W / H;
    const tx = fx + Math.max(-2, Math.min(5, fvx * 0.3)) + 1.5, ty = fy + 0.6 + Math.max(-2, Math.min(1, fvy * 0.08));
    const wantZ = Math.max(9 + Math.min(4, sp * 0.13), 7 / (Math.tan(0.36) * Math.min(aspect, 1.4)));
    if (cam.snap || Math.hypot(tx - cam.tx, ty - cam.ty) > 25) { cam.tx = tx; cam.ty = ty; cam.z = wantZ; cam.snap = false; }
    const k = 1 - Math.exp(-dt * 4.5);
    cam.tx += (tx - cam.tx) * k; cam.ty += (ty - cam.ty) * (1 - Math.exp(-dt * 6)); cam.z += (wantZ - cam.z) * (1 - Math.exp(-dt * 1.5));
    eye = [cam.tx - 2.2, cam.ty + 1.8, cam.z];
    const at = [cam.tx, cam.ty, 0];
    const proj = M4.perspective(0.72, aspect, 0.5, 600);
    vp = M4.multiply(proj, M4.lookAt(eye, at, [0, 1, 0]));

    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.u_vp, false, vp);
    gl.uniform3fv(prog.u.u_eye, eye);
    const L = [-0.35, 0.82, 0.45], ll = Math.hypot(...L);
    gl.uniform3fv(prog.u.u_light, L.map(q => q / ll));
    gl.uniform3fv(prog.u.u_fog, scene.C.fog);
    gl.uniform2fv(prog.u.u_fogR, th.fogR);
    const I = M4.identity();
    gl.disable(gl.BLEND);
    drawMesh(scene.far, I);
    drawMesh(scene.main, I);
    if (scene.glow.count) drawMesh(scene.glow, I, [1, 1, 1], th.gap === 'lava' ? 0.85 + 0.15 * Math.sin(opt.time * 3) : 1);
    if (v.crash) drawDebris(opt.time || 0);
    else drawBike(v);

    // Schatten unter dem Rad, Partikel
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const gy = TRACKS.groundAt(scene.track, v.x);
    if (gy != null && v.y - gy < 8 && !v.crash) {
      const a = 0.32 * Math.max(0, 1 - (v.y - gy) / 8);
      drawMesh(unit.sph, M4.scaleAt([v.x, gy + 0.03, 0], 0.85, 0.02, 0.35), [0, 0, 0], 1, a);
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) { parts.splice(i, 1); continue; }
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const s = p.size * (1 - p.t / p.life * 0.5);
      drawMesh(unit.cube, M4.scaleAt([p.x, p.y, p.z], s, s, s), p.col, 0.4, Math.min(1, 2 * (1 - p.t / p.life)));
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    drawHud(game, v);
  }

  /** Streckenleiste unten: Profil, Kontrollpunkte, eigene Position. */
  function drawHud(game, v) {
    const c = hctx, w = hud.width, h = hud.height;
    c.clearRect(0, 0, w, h);
    if (!profileCanvas || game.demo) return;
    const tr = scene.track;
    const bw = Math.min(w * 0.6, 520 * DPR), bh = bw / 10, x0 = (w - bw) / 2, y0 = h - bh - 8 * DPR;
    c.globalAlpha = 0.85;
    c.drawImage(profileCanvas, x0, y0, bw, bh);
    c.globalAlpha = 1;
    const fx = q => x0 + Math.max(0, Math.min(1, (q - tr.startX) / (tr.finishX - tr.startX))) * bw;
    tr.cps.forEach((cp, k) => {
      if (k === 0) return;
      c.fillStyle = k <= game.cp ? '#7bd389' : '#f4b942';
      c.fillRect(fx(cp.x) - 1 * DPR, y0 - 3 * DPR, 2 * DPR, bh * 0.6);
    });
    c.fillStyle = '#f1ecfa';
    c.fillRect(fx(tr.finishX) - 2 * DPR, y0 - 4 * DPR, 4 * DPR, bh * 0.7);
    const px = fx(v.x), py = y0 + 6 * DPR + (tr.maxY - v.y) / (tr.maxY - tr.minY) * (bh - 12 * DPR);
    c.beginPath(); c.arc(px, Math.max(y0, Math.min(y0 + bh, py)), 5 * DPR, 0, Math.PI * 2);
    c.fillStyle = '#e8577e'; c.fill();
    c.lineWidth = 2 * DPR; c.strokeStyle = '#fff'; c.stroke();
  }

  return { init, resize, setTrack, frame, onEvents, buildProfile, hooks, snap() { cam.snap = true; debris = []; } };
})();
