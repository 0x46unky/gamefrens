// Strecken: geschlossene Mittellinie in Welt-Einheiten (y nach unten), Extras darauf abgebildet.
// Strecke 1 (Neon-Hafen) ist eine Spline mit eigenem Look (Berater-Demo) und der Hafen-Skyline aus VELOCITY; die Strecken 2–8 folgen den Strecken 2–8 aus VELOCITY
// (velocity/gen_art.py, COURSES): achteckige Linienführung mit abgerundeten Ecken, je Thema eigene Farben,
// Himmel, Skyline und Griff, dazu Schanzen, Lücken, Abschnitte ohne Leitplanke und Minen.
// buildTrack() tastet die Mittellinie gleichmäßig ab (STEP) und rechnet Tangenten, Normalen (zeigen nach
// rechts in Fahrtrichtung), Leitplanken-/Lückenmarken je Punkt und ein Tempo-Profil für die Computer-Fahrer.
const Tracks = (() => {
  const STEP = 8;
  const VMAP = 1024, VS = 4, DASH_W = 32, DASH_L = 24;   // VELOCITY-Karte 1024 px → Welt 4096

  /** Strecke aus VELOCITY übernehmen (Koordinaten in VELOCITY-Pixeln, Segmentnummern wie dort). */
  function V(c) {
    const my = y => (c.mirror ? VMAP - y : y);
    const P = c.track.map(([x, y]) => [x, my(y)]);
    const n = P.length, S = v => v * VS;
    const segPt = (k, d) => {
      const A = P[k], B = P[(k + 1) % n], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
      return [S(A[0] + (B[0] - A[0]) * d / l), S(A[1] + (B[1] - A[1]) * d / l)];
    };
    const y0 = P[0][1];
    return {
      id: c.id, name: c.name, size: VMAP * VS, width: 150, laps: 3, shape: 'poly', grip: c.grip,
      // Start auf der Startgeraden bei finishX, die alte Ecke P[0] wird letzter Punkt
      pts: [[S(c.finishX), S(y0)], ...P.slice(1).map(p => [S(p[0]), S(p[1])]), [S(P[0][0]), S(P[0][1])]],
      pitW: [[S(c.pit[0]), S(y0)], [S(c.pit[1]), S(y0)]],
      dashW: c.dash.map(([x, y, d]) => {
        const ns = d === 'N' || d === 'S', h = ns ? DASH_L : DASH_W, w = ns ? DASH_W : DASH_L;
        const yy = c.mirror ? VMAP - y - h : y;
        return [S(x + w / 2), S(yy + h / 2)];
      }),
      mines: c.mines.map(([x, y]) => [S(x), S(my(y))]),
      jumps: c.jumps.map(([k, d, l]) => [segPt(k, d), segPt(k, d + l)]),
      gaps: c.gaps.map(([k, d, l]) => [segPt(k, d), segPt(k, d + l)]),
      norail: c.norail.map(k => [[S(P[k][0]), S(P[k][1])], [S(P[(k + 1) % n][0]), S(P[(k + 1) % n][1])]]),
      theme: { id: c.theme, colors: c.colors, sky: c.sky, below: c.below, skyline: `img/skyline_${c.theme}.webp` },
    };
  }

  const DEFS = [
    {
      id: 'neon',                                   // Kennung bleibt (Bestzeiten)
      name: { de: 'Neon-Hafen', en: 'Neon Harbor' },
      skyline: 'img/skyline_hafen.webp',          // Hintergrund aus VELOCITY
      size: 4096, width: 150, laps: 3, shape: 'spline', grip: 1,
      pts: [
        [1500, 3550], [2300, 3500], [3000, 3400], [3500, 3100], [3650, 2600], [3400, 2150], [2900, 2000],
        [2550, 1750], [2650, 1350], [3150, 1100], [3550, 800], [3400, 450], [2800, 350], [2100, 500],
        [1700, 900], [1400, 1400], [1000, 1580], [600, 1560], [430, 1900], [700, 2300], [1050, 2550],
        [980, 2930], [620, 3130], [690, 3470],
      ],
      // Beschleunigerfelder: Anteil der Strecke, seitlicher Versatz (– links, + rechts)
      dash: [[0.075, -35], [0.075, 35], [0.36, 0], [0.55, -30], [0.62, 30], [0.83, 0]],
      pit: [0.012, 0.07],      // Boxengasse: Anteil von–bis, linker Rand (Breite 46)
      mines: [], jumps: [], gaps: [], norail: [],
      theme: null,             // eigener Look (Berater-Demo), siehe render.js
    },
    V({"id": "duenen", "name": {"de": "Dünenstadt", "en": "Dune City"}, "theme": "wueste", "grip": 1.0, "mirror": true, "track": [[256, 880], [768, 880], [896, 752], [896, 224], [800, 128], [640, 128], [576, 192], [576, 512], [512, 576], [448, 576], [384, 512], [384, 192], [320, 128], [224, 128], [128, 224], [128, 752]], "finishX": 400, "pit": [464, 704], "dash": [[880, 416, "N"], [560, 352, "S"], [112, 480, "S"]], "mines": [[120, 400], [136, 584]], "jumps": [[2, 60, 24]], "gaps": [[2, 98, 32]], "norail": [6], "colors": {"w0": "#a56b3a", "w1": "#bd7b42", "w2": "#d69c52", "w3": "#efc573", "f0": "#6b3a31", "f1": "#7b423a", "fgrid": "#9c5a3a", "frim": "#e68431", "rframe": "#311919", "rmetal": "#8c6352", "lampA": "#ffa521", "lampB": "#ff4a3a", "glowA": "#945219", "glowB": "#8c2921", "asph0": "#5a424a", "asph1": "#634a52", "edge": "#ffd694", "chkW": "#fff7d6", "chkB": "#211010", "dot": "#7b5a5a", "pit0": "#a54221", "pit1": "#ff9431"}, "sky": [[0.0, "#211052"], [0.316, "#632184"], [0.633, "#c54273"], [0.861, "#ff844a"], [1.0, "#ffce63"]], "below": ["#ef9452", "#a56b3a"]}),
    V({"id": "frost", "name": {"de": "Frostkanal", "en": "Frost Canal"}, "theme": "eis", "grip": 0.586, "mirror": false, "track": [[240, 880], [640, 880], [768, 752], [880, 752], [880, 560], [768, 448], [768, 352], [864, 256], [864, 192], [768, 96], [608, 96], [512, 192], [512, 320], [448, 384], [320, 384], [224, 288], [160, 288], [112, 336], [112, 752]], "finishX": 360, "pit": [424, 600], "dash": [[864, 624, "N"], [96, 560, "S"]], "mines": [[720, 104], [640, 88]], "jumps": [[18, 150, 24]], "gaps": [], "norail": [5, 13], "colors": {"w0": "#9cbde6", "w1": "#b5d6f7", "w2": "#def7ff", "w3": "#ffffff", "f0": "#4a6394", "f1": "#5a73a5", "fgrid": "#7b9cce", "frim": "#c5e6ff", "rframe": "#192142", "rmetal": "#7384b5", "lampA": "#63c5ff", "lampB": "#c563ff", "glowA": "#316394", "glowB": "#633194", "asph0": "#314273", "asph1": "#3a4a84", "edge": "#d6f7ff", "chkW": "#efffff", "chkB": "#101931", "dot": "#526ba5", "pit0": "#4273b5", "pit1": "#84e6ff"}, "sky": [[0.0, "#081031"], [0.38, "#102152"], [0.696, "#214a73"], [0.911, "#4a7ba5"], [1.0, "#73a5ce"]], "below": ["#84a5d6", "#9cbde6"]}),
    V({"id": "orbit", "name": {"de": "Orbitalring", "en": "Orbital Ring"}, "theme": "orbit", "grip": 1.0, "mirror": true, "track": [[256, 880], [704, 880], [896, 688], [896, 512], [832, 448], [896, 384], [896, 288], [704, 96], [512, 96], [448, 160], [384, 96], [320, 96], [128, 288], [128, 432], [192, 496], [128, 560], [128, 752]], "finishX": 400, "pit": [464, 672], "dash": [[880, 560, "N"], [112, 640, "S"]], "mines": [[136, 360], [120, 680]], "jumps": [[7, 50, 24]], "gaps": [[7, 90, 32]], "norail": [6], "colors": {"w0": "#080819", "w1": "#19193a", "w2": "#7373a5", "w3": "#ffffff", "f0": "#424a63", "f1": "#4a5273", "fgrid": "#737ba5", "frim": "#42c5e6", "rframe": "#101021", "rmetal": "#848cb5", "lampA": "#ffe642", "lampB": "#42f7a5", "glowA": "#736321", "glowB": "#217352", "asph0": "#31314a", "asph1": "#3a3a5a", "edge": "#e6e6f7", "chkW": "#f7f7ff", "chkB": "#101019", "dot": "#5a5a7b", "pit0": "#8431a5", "pit1": "#e663ff"}, "sky": [[0.0, "#000010"], [0.506, "#080821"], [0.886, "#10103a"], [1.0, "#212963"]], "below": ["#192152", "#080819"]}),
    V({"id": "stahl", "name": {"de": "Stahlwerk", "en": "Steelworks"}, "theme": "stahl", "grip": 1.0, "mirror": false, "track": [[208, 880], [736, 880], [880, 736], [880, 608], [816, 544], [672, 544], [608, 480], [608, 368], [672, 304], [816, 304], [880, 240], [880, 176], [800, 96], [288, 96], [192, 192], [192, 288], [288, 384], [384, 384], [448, 448], [448, 608], [384, 672], [208, 672], [128, 752], [128, 800]], "finishX": 400, "pit": [464, 704], "dash": [[864, 640, "N"], [592, 400, "N"], [288, 656, "W"]], "mines": [[760, 88], [728, 104]], "jumps": [[12, 120, 24]], "gaps": [[12, 158, 32]], "norail": [6, 18], "colors": {"w0": "#631908", "w1": "#942908", "w2": "#e66310", "w3": "#ffd642", "f0": "#3a3a42", "f1": "#42424a", "fgrid": "#63636b", "frim": "#c57321", "rframe": "#191919", "rmetal": "#73737b", "lampA": "#ff8410", "lampB": "#ffe673", "glowA": "#733a08", "glowB": "#736331", "asph0": "#31313a", "asph1": "#3a3a42", "edge": "#e6c552", "chkW": "#f7f7ef", "chkB": "#101019", "dot": "#5a5a63", "pit0": "#a53173", "pit1": "#ff63c5"}, "sky": [[0.0, "#100810"], [0.38, "#291019"], [0.696, "#522119"], [0.911, "#943a19"], [1.0, "#d66321"]], "below": ["#b54a10", "#631908"]}),
    V({"id": "dschungel", "name": {"de": "Dschungeltal", "en": "Jungle Valley"}, "theme": "dschungel", "grip": 1.0, "mirror": true, "track": [[240, 880], [672, 880], [864, 688], [864, 560], [768, 464], [768, 368], [864, 272], [864, 176], [784, 96], [624, 96], [560, 160], [560, 368], [480, 448], [400, 448], [320, 368], [320, 176], [240, 96], [176, 96], [112, 160], [112, 592], [176, 656], [176, 816]], "finishX": 400, "pit": [464, 640], "dash": [[848, 608, "N"], [688, 80, "W"], [96, 224, "S"]], "mines": [[312, 296], [328, 232]], "jumps": [[18, 136, 24]], "gaps": [[18, 174, 32]], "norail": [11], "colors": {"w0": "#104242", "w1": "#19524a", "w2": "#296b5a", "w3": "#73b594", "f0": "#424a29", "f1": "#4a5231", "fgrid": "#636b42", "frim": "#84a542", "rframe": "#192110", "rmetal": "#635231", "lampA": "#ffc531", "lampB": "#42e684", "glowA": "#735a19", "glowB": "#216b42", "asph0": "#42423a", "asph1": "#4a4a42", "edge": "#d6e6b5", "chkW": "#f7f7ef", "chkB": "#101019", "dot": "#636352", "pit0": "#943173", "pit1": "#ff63c5"}, "sky": [[0.0, "#101042"], [0.38, "#292173"], [0.696, "#634294"], [0.911, "#a57394"], [1.0, "#d6a584"]], "below": ["#426373", "#104242"]}),
    V({"id": "rotstaub", "name": {"de": "Rotstaub", "en": "Red Dust"}, "theme": "rot", "grip": 0.875, "mirror": false, "track": [[208, 880], [688, 880], [880, 688], [880, 592], [800, 512], [880, 432], [880, 272], [704, 96], [528, 96], [448, 176], [448, 272], [560, 384], [560, 480], [464, 576], [336, 576], [240, 480], [240, 208], [176, 144], [112, 208], [112, 784]], "finishX": 400, "pit": [464, 664], "dash": [[864, 336, "N"], [400, 560, "W"], [96, 256, "S"]], "mines": [[440, 216], [456, 248]], "jumps": [[18, 200, 24]], "gaps": [[18, 238, 32]], "norail": [11], "colors": {"w0": "#943a21", "w1": "#a54229", "w2": "#bd5231", "w3": "#de7b4a", "f0": "#5a2921", "f1": "#6b3129", "fgrid": "#844231", "frim": "#c5633a", "rframe": "#291010", "rmetal": "#7b5a52", "lampA": "#ffa531", "lampB": "#42d6ff", "glowA": "#734a19", "glowB": "#216373", "asph0": "#523a3a", "asph1": "#5a4242", "edge": "#f7c594", "chkW": "#f7f7ef", "chkB": "#101019", "dot": "#735252", "pit0": "#a53173", "pit1": "#ff63c5"}, "sky": [[0.0, "#523142"], [0.38, "#945252"], [0.696, "#d67b5a"], [0.911, "#f7a573"], [1.0, "#ffc58c"]], "below": ["#c56b42", "#943a21"]}),
    V({"id": "sternen", "name": {"de": "Sternenmeer", "en": "Star Sea"}, "theme": "nebel", "grip": 1.0, "mirror": true, "track": [[176, 880], [624, 880], [912, 592], [912, 432], [624, 144], [288, 144], [224, 208], [224, 400], [352, 528], [512, 528], [592, 608], [592, 688], [528, 752], [176, 752], [112, 816]], "finishX": 400, "pit": [464, 592], "dash": [[896, 496, "N"], [208, 304, "S"], [576, 640, "S"]], "mines": [[424, 520], [456, 536]], "jumps": [[12, 40, 24]], "gaps": [[12, 78, 32]], "norail": [0, 1, 2, 3, 4, 6, 8, 12], "colors": {"w0": "#081042", "w1": "#102163", "w2": "#2942a5", "w3": "#a5d6ff", "f0": "#192963", "f1": "#213173", "fgrid": "#4263c5", "frim": "#52c5ff", "rframe": "#081029", "rmetal": "#5263a5", "lampA": "#52e6ff", "lampB": "#a563ff", "glowA": "#216384", "glowB": "#4a2984", "asph0": "#21295a", "asph1": "#29316b", "edge": "#b5e6ff", "chkW": "#f7f7ef", "chkB": "#101019", "dot": "#4a5aa5", "pit0": "#a53173", "pit1": "#ff63c5"}, "sky": [[0.0, "#000021"], [0.443, "#08104a"], [0.759, "#19297b"], [1.0, "#3152b5"]], "below": ["#213a94", "#081042"]}),
  ];

  // ---------- Mittellinie ----------
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  }

  function denseSpline(P) {
    const n = P.length, out = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      for (let k = 0; k < 60; k++) out.push(catmull(p0, p1, p2, p3, k / 60));
    }
    return out;
  }

  /** Vieleck mit abgerundeten Ecken (quadratische Bézierkurve je Ecke). */
  function densePoly(P, cut) {
    const n = P.length, out = [];
    const corner = i => {
      const A = P[(i - 1 + n) % n], B = P[i], C = P[(i + 1) % n];
      const l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1]);
      const t = Math.min(cut, l1 * 0.48, l2 * 0.48);
      return [[B[0] + (A[0] - B[0]) * t / l1, B[1] + (A[1] - B[1]) * t / l1], B, [B[0] + (C[0] - B[0]) * t / l2, B[1] + (C[1] - B[1]) * t / l2]];
    };
    for (let i = 0; i < n; i++) {
      const [a, b, c] = corner(i);
      for (let k = 0; k <= 16; k++) {
        const t = k / 16, u = 1 - t;
        out.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
      }
      const [d] = corner((i + 1) % n);
      const l = Math.hypot(d[0] - c[0], d[1] - c[1]), steps = Math.max(1, Math.floor(l / 16));
      for (let k = 1; k < steps; k++) out.push([c[0] + (d[0] - c[0]) * k / steps, c[1] + (d[1] - c[1]) * k / steps]);
    }
    return out;
  }

  function buildTrack(def, turn) {
    const dense = def.shape === 'poly' ? densePoly(def.pts, 150) : denseSpline(def.pts);
    let L = 0;
    const segLen = dense.map((p, i) => {
      const q = dense[(i + 1) % dense.length];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      L += d;
      return d;
    });
    const N = Math.round(L / STEP), step = L / N;
    const X = new Float32Array(N), Y = new Float32Array(N);
    let seg = 0, acc = 0;
    for (let i = 0; i < N; i++) {
      const want = i * step;
      while (acc + segLen[seg] < want) { acc += segLen[seg]; seg++; }
      const f = segLen[seg] ? (want - acc) / segLen[seg] : 0, p = dense[seg], q = dense[(seg + 1) % dense.length];
      X[i] = p[0] + (q[0] - p[0]) * f;
      Y[i] = p[1] + (q[1] - p[1]) * f;
    }
    const TX = new Float32Array(N), TY = new Float32Array(N), NX = new Float32Array(N), NY = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      const dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy);
      TX[i] = dx / l; TY[i] = dy / l;
      NX[i] = -TY[i]; NY[i] = TX[i];
    }
    const K = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 4 + N) % N, b = (i + 4) % N;
      let d = Math.atan2(TY[b], TX[b]) - Math.atan2(TY[a], TX[a]);
      d = Math.atan2(Math.sin(d), Math.cos(d));
      K[i] = Math.abs(d) / (8 * step);
    }
    const tr = {
      def, id: def.id, name: def.name, size: def.size, width: def.width, laps: def.laps, theme: def.theme,
      grip: def.grip || 1, n: N, step, len: L, X, Y, TX, TY, NX, NY, K,
      rail: new Uint8Array(N).fill(1), gap: new Uint8Array(N), jumps: [], mines: [],
    };
    const at = p => locate(tr, p[0], p[1], -1);
    const latOf = (p, i) => (p[0] - X[i]) * NX[i] + (p[1] - Y[i]) * NY[i];
    const span = (a, b) => { const i0 = at(a), i1 = at(b); return { i0, i1, len: (i1 - i0 + N) % N }; };
    const mark = (arr, s, v) => { for (let k = 0; k <= s.len; k++) arr[(s.i0 + k) % N] = v; };
    // Beschleunigerfelder
    tr.dash = def.dashW
      ? def.dashW.map(p => { const i = at(p); return { i: (i - 3 + N) % N, lat: Math.max(-50, Math.min(50, latOf(p, i) * 0.6)), len: 7 }; })
      : def.dash.map(([f, lat]) => ({ i: Math.round(f * N) % N, lat, len: 7 }));
    // Box (linker Rand)
    const pi = def.pitW ? [at(def.pitW[0]), at(def.pitW[1])] : [Math.round(def.pit[0] * N), Math.round(def.pit[1] * N)];
    tr.pit = { i0: pi[0], i1: pi[1], lat0: -def.width / 2, lat1: -def.width / 2 + 46 };
    for (const [a, b] of def.norail || []) mark(tr.rail, span(a, b), 0);
    for (const [a, b] of def.gaps || []) mark(tr.gap, span(a, b), 1);
    tr.jumps = (def.jumps || []).map(([a, b]) => span(a, b));
    tr.mines = (def.mines || []).map(p => {
      const i = at(p);
      const lat = Math.max(-55, Math.min(55, latOf(p, i) * 0.6));
      return { x: X[i] + NX[i] * lat, y: Y[i] + NY[i] * lat, i };
    });
    if (turn) tr.vsafe = speedProfile(tr, turn);
    return tr;
  }

  /** Höchsttempo je Punkt: Kurvenradius, dann Bremsweg rückwärts. turn.rate(v) = Lenkrate bei Tempo v. */
  function speedProfile(tr, turn) {
    const { n, K, step } = tr, V2 = new Float32Array(n);
    const margin = turn.margin * (0.55 + 0.45 * tr.grip);
    for (let i = 0; i < n; i++) {
      let lo = 50, hi = 1200;
      for (let it = 0; it < 24; it++) {
        const m = (lo + hi) / 2;
        if (m * K[i] <= turn.rate(m) * margin) lo = m; else hi = m;
      }
      V2[i] = lo;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let k = n - 1; k >= 0; k--) {
        const j = (k + 1) % n;
        V2[k] = Math.min(V2[k], Math.sqrt(V2[j] * V2[j] + 2 * turn.brake * step));
      }
    }
    return V2;
  }

  /** Nächster Mittellinienpunkt in der Nähe von hint (oder global, wenn hint < 0). */
  function locate(tr, x, y, hint) {
    const { n, X, Y } = tr;
    let best = 0, bd = Infinity;
    if (hint < 0) {
      for (let i = 0; i < n; i++) {
        const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }
    for (let k = -28; k <= 28; k++) {
      const i = (hint + k + n) % n;
      const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (bd > (tr.width * 1.5) ** 2) return locate(tr, x, y, -1);
    return best;
  }

  return { DEFS, STEP, buildTrack, locate, get: id => DEFS.find(d => d.id === id) || DEFS[0] };
})();
if (typeof module !== 'undefined') module.exports = Tracks;
