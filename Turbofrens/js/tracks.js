// Strecken: Kontrollpunkte einer geschlossenen Spline (Welt-Einheiten, y nach unten), Extras als Anteil der
// Streckenlänge. buildTrack() tastet die Mittellinie gleichmäßig ab (STEP) und rechnet Tangenten, Normalen
// (zeigen nach rechts in Fahrtrichtung) und ein Tempo-Profil für die Computer-Fahrer.
const Tracks = (() => {
  const DEFS = [
    {
      id: 'neon',
      name: { de: 'Neonstadt', en: 'Neon City' },
      size: 4096,             // Welt ist size × size Einheiten
      width: 150,
      laps: 3,
      pts: [
        [1500, 3550], [2300, 3500], [3000, 3400], [3500, 3100], [3650, 2600], [3400, 2150], [2900, 2000],
        [2550, 1750], [2650, 1350], [3150, 1100], [3550, 800], [3400, 450], [2800, 350], [2100, 500],
        [1700, 900], [1400, 1400], [1000, 1580], [600, 1560], [430, 1900], [700, 2300], [1050, 2550],
        [980, 2930], [620, 3130], [690, 3470],
      ],
      // Beschleunigerfelder: Anteil der Strecke, seitlicher Versatz (– links, + rechts)
      dash: [[0.075, -35], [0.075, 35], [0.36, 0], [0.55, -30], [0.62, 30], [0.83, 0]],
      // Boxengasse: Anteil von–bis, linker Rand (Breite 46)
      pit: [0.012, 0.07],
    },
  ];

  const STEP = 8;

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  }

  function buildTrack(def, turn) {
    const P = def.pts, n = P.length, dense = [];
    for (let i = 0; i < n; i++) {
      const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
      for (let k = 0; k < 60; k++) dense.push(catmull(p0, p1, p2, p3, k / 60));
    }
    // Länge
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
      const f = (want - acc) / segLen[seg], p = dense[seg], q = dense[(seg + 1) % dense.length];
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
    // Krümmung (rad je Einheit) über ±4 Punkte
    const K = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 4 + N) % N, b = (i + 4) % N;
      let d = Math.atan2(TY[b], TX[b]) - Math.atan2(TY[a], TX[a]);
      d = Math.atan2(Math.sin(d), Math.cos(d));
      K[i] = Math.abs(d) / (8 * step);
    }
    const tr = {
      def, id: def.id, name: def.name, size: def.size, width: def.width, laps: def.laps,
      n: N, step, len: L, X, Y, TX, TY, NX, NY, K,
      dash: def.dash.map(([f, lat]) => ({ i: Math.round(f * N) % N, lat, len: 7 })),  // 7 Punkte lang
      pit: { i0: Math.round(def.pit[0] * N), i1: Math.round(def.pit[1] * N), lat0: -def.width / 2, lat1: -def.width / 2 + 46 },
    };
    if (turn) tr.vsafe = speedProfile(tr, turn);
    return tr;
  }

  /** Höchsttempo je Punkt: Kurvenradius, dann Bremsweg rückwärts. turn(v) = Lenkrate bei Tempo v. */
  function speedProfile(tr, turn) {
    const { n, K, step } = tr, V = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // größtes v mit v · k ≤ turn(v) · 0.8
      let lo = 50, hi = 1200;
      for (let it = 0; it < 24; it++) {
        const m = (lo + hi) / 2;
        if (m * K[i] <= turn.rate(m) * turn.margin) lo = m; else hi = m;
      }
      V[i] = lo;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let k = n - 1; k >= 0; k--) {
        const j = (k + 1) % n;
        V[k] = Math.min(V[k], Math.sqrt(V[j] * V[j] + 2 * turn.brake * step));
      }
    }
    return V;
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
