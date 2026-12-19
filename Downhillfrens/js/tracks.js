// Landschaften und Strecken. Eine Strecke wird aus Bausteinen gebaut (fester Zufallswert = auf allen Geräten gleich):
//   ['run', länge, gefälle]          Weg mit Zielgefälle (dy/dx, negativ = bergab), sanfter Übergang
//   ['kick', länge, höhe]            Rampe (wird zur Kante hin steiler)
//   ['gap', breite, dy, gefälle]     Abgrund; danach geht es dy höher/tiefer weiter
//   ['drop', höhe] / ['up', höhe]    Stufe runter / hoch (hoch braucht einen Hüpfer)
//   ['tree', länge] / ['boulder', länge, höhe]  großer Stamm / Felsblock (nur mit Hüpfer)
//   ['rocks', länge, anzahl, größe]  Steinfeld   ['logs', länge, anzahl]  Baumstämme   ['roll', länge, anzahl, höhe]  Wellen
//   ['cp']                           Kontrollpunkt
// Ergebnis: Bodenlinien (je Stück eine Linie von links nach rechts, an den Enden senkrechte Wände in die Tiefe),
// Deko (Steine, Stämme), Kontrollpunkte, Abgründe, Kanten und Stufen (für den Autopiloten), Start und Ziel.
const TRACKS = (() => {
  const THEMES = {
    forest: {
      sky: ['#5aa6dc', '#cfe8ef'], fog: '#c2dfe6', trail: '#8b6a49', grass: '#4e9a48', hill: '#3c7d3f',
      soil: ['#6e4c33', '#2f1d12'], far: ['#7d9db8', '#a9c2d4'], snow: false, props: 'pine', gap: 'creek', fogR: [40, 230],
    },
    alm: {
      sky: ['#3f8fe0', '#dcefff'], fog: '#d6e9f7', trail: '#a08463', grass: '#7cc45a', hill: '#5ea84a',
      soil: ['#7a5a3c', '#3a2a1c'], far: ['#8c9fc0', '#b8c6dc'], snow: true, props: 'alm', gap: 'creek', fogR: [50, 260],
    },
    canyon: {
      sky: ['#e8955a', '#f8d9a8'], fog: '#f0cfa0', trail: '#c98d5c', grass: '#d4a070', hill: '#bf7a4c',
      soil: ['#b0583a', '#5e2416'], far: ['#d08a66', '#e8b48a'], snow: false, props: 'cactus', gap: 'sand', fogR: [45, 240],
    },
    glacier: {
      sky: ['#3d6fb8', '#cfe2f6'], fog: '#dbe8f5', trail: '#cdd9e8', grass: '#eef4fb', hill: '#dfe9f5',
      soil: ['#9db6d1', '#3e5878'], far: ['#9fb4d2', '#c9d7ea'], snow: true, props: 'snowpine', gap: 'ice', fogR: [40, 220],
    },
    volcano: {
      sky: ['#1c1230', '#8a3a2a'], fog: '#5a2a2a', trail: '#5a4642', grass: '#3d302e', hill: '#2e2424',
      soil: ['#4a3430', '#160c0c'], far: ['#3a2430', '#6a3430'], snow: false, props: 'dead', gap: 'lava', fogR: [30, 200],
    },
  };

  // rev: Fassung der Strecke – bei jeder Änderung erhöhen, dann beginnt die Bestenliste der Strecke neu
  const DEFS = [
    {
      id: 'forest', theme: 'forest', level: 1, rev: 2, seed: 11, name: { de: 'Waldweg', en: 'Forest Trail' },
      segs: [
        ['run', 20, -0.12], ['run', 25, -0.25], ['logs', 12, 2], ['run', 20, -0.2], ['tree', 6], ['run', 22, -0.3],
        ['kick', 4, 0.6], ['gap', 4.5, -1.5, -0.35], ['run', 20, -0.25], ['cp'],
        ['rocks', 10, 3, 0.35], ['run', 20, -0.3], ['roll', 24, 3, 0.6], ['run', 15, -0.15], ['up', 0.45], ['run', 12, -0.2],
        ['drop', 1.2], ['run', 20, -0.25], ['tree', 6], ['run', 10, -0.2], ['cp'],
        ['run', 25, -0.35], ['kick', 5, 0.7], ['gap', 5.5, -2, -0.4], ['run', 20, -0.25], ['boulder', 6, 0.5],
        ['run', 15, -0.2], ['rocks', 12, 4, 0.4], ['run', 25, -0.3], ['cp'],
        ['run', 20, -0.2], ['roll', 30, 4, 0.8], ['kick', 4, 0.7], ['gap', 4.5, -1.6, -0.35], ['run', 20, -0.25], ['logs', 10, 2],
        ['run', 10, -0.25], ['tree', 6], ['run', 20, -0.15],
      ],
    },
    {
      id: 'alm', theme: 'alm', level: 2, rev: 1, seed: 23, name: { de: 'Almwiese', en: 'Alpine Meadow' },
      segs: [
        ['run', 25, -0.2], ['roll', 30, 4, 0.8], ['run', 15, -0.3], ['tree', 6], ['run', 15, -0.3], ['kick', 5, 0.9],
        ['gap', 8, -2, -0.35], ['run', 20, -0.3], ['drop', 1.4], ['run', 15, -0.2], ['cp'],
        ['run', 20, -0.4], ['logs', 12, 3], ['run', 15, -0.25], ['up', 0.55], ['run', 10, -0.1], ['boulder', 6, 0.55],
        ['run', 10, -0.3], ['kick', 5, 1], ['gap', 9, -2.5, -0.4], ['run', 25, -0.3], ['cp'],
        ['roll', 36, 5, 1], ['run', 15, -0.3], ['drop', 1.6], ['run', 15, -0.35], ['tree', 6], ['rocks', 14, 4, 0.45],
        ['run', 15, -0.3], ['kick', 5, 1.1], ['gap', 10, -3, -0.45], ['run', 25, -0.3], ['cp'],
        ['run', 15, -0.2], ['up', 0.55], ['run', 12, -0.2], ['tree', 6], ['roll', 24, 3, 1], ['run', 15, -0.4],
        ['kick', 4, 0.8], ['gap', 7, -1.5, -0.35], ['run', 30, -0.2],
      ],
    },
    {
      id: 'canyon', theme: 'canyon', level: 3, rev: 1, seed: 37, name: { de: 'Felsenschlucht', en: 'Red Canyon' },
      segs: [
        ['run', 25, -0.25], ['rocks', 16, 5, 0.45], ['run', 20, -0.35], ['boulder', 6, 0.6], ['run', 15, -0.35],
        ['kick', 6, 1.1], ['gap', 11, -3, -0.4], ['run', 25, -0.3], ['cp'],
        ['rocks', 18, 6, 0.5], ['run', 15, -0.4], ['drop', 2], ['run', 15, -0.3], ['boulder', 6, 0.65], ['run', 10, -0.3],
        ['kick', 5, 1.1], ['gap', 10, -2, -0.35], ['run', 20, -0.25], ['up', 0.6], ['run', 12, -0.15], ['cp'],
        ['run', 30, -0.45], ['kick', 6, 1.3], ['gap', 13, -4, -0.45], ['run', 20, -0.3], ['rocks', 14, 5, 0.5],
        ['run', 10, -0.25], ['boulder', 6, 0.6], ['run', 15, -0.3], ['drop', 1.8], ['run', 15, -0.3], ['cp'],
        ['roll', 30, 4, 1.1], ['run', 20, -0.4], ['kick', 5, 1.1], ['gap', 9, -1, -0.3], ['run', 15, -0.3], ['up', 0.6],
        ['run', 12, -0.35], ['kick', 5, 1], ['gap', 10, -2.5, -0.4], ['run', 20, -0.3], ['boulder', 6, 0.65],
        ['rocks', 12, 4, 0.45], ['run', 25, -0.2],
      ],
    },
    {
      id: 'glacier', theme: 'glacier', level: 4, rev: 1, seed: 41, name: { de: 'Gletscher', en: 'Glacier' },
      segs: [
        ['run', 20, -0.3], ['run', 25, -0.5], ['kick', 5, 1], ['gap', 10, -3, -0.5], ['run', 20, -0.4], ['boulder', 6, 0.6],
        ['run', 10, -0.4], ['drop', 2], ['run', 15, -0.3], ['cp'],
        ['roll', 30, 4, 1.2], ['run', 20, -0.5], ['kick', 6, 1.2], ['gap', 12, -4, -0.5], ['run', 20, -0.35], ['up', 0.65],
        ['run', 10, -0.2], ['rocks', 14, 4, 0.5], ['run', 10, -0.25], ['tree', 6], ['cp'],
        ['run', 25, -0.55], ['drop', 2.4], ['run', 15, -0.4], ['kick', 6, 1.3], ['gap', 14, -5, -0.5], ['run', 20, -0.35],
        ['logs', 10, 3], ['run', 10, -0.25], ['boulder', 6, 0.65], ['run', 10, -0.3], ['cp'],
        ['run', 25, -0.5], ['kick', 5, 1.1], ['gap', 10, -2, -0.4], ['run', 10, -0.3], ['kick', 5, 1.1], ['gap', 10, -2, -0.4],
        ['run', 15, -0.45], ['up', 0.6], ['run', 10, -0.3], ['drop', 1.8], ['run', 30, -0.3],
      ],
    },
    {
      id: 'volcano', theme: 'volcano', level: 5, rev: 1, seed: 53, name: { de: 'Vulkan', en: 'Volcano' },
      segs: [
        ['run', 20, -0.3], ['rocks', 16, 5, 0.5], ['run', 10, -0.25], ['boulder', 6, 0.65], ['run', 20, -0.45], ['kick', 6, 1.2],
        ['gap', 12, -3.5, -0.45], ['run', 15, -0.35], ['up', 0.7], ['run', 12, -0.2], ['tree', 6], ['cp'],
        ['run', 20, -0.5], ['drop', 2.2], ['run', 10, -0.3], ['kick', 5, 1.1], ['gap', 11, -2.5, -0.4], ['rocks', 14, 5, 0.55],
        ['run', 10, -0.25], ['boulder', 6, 0.7], ['run', 15, -0.4], ['cp'],
        ['roll', 30, 4, 1.2], ['run', 25, -0.55], ['kick', 6, 1.4], ['gap', 15, -5, -0.5], ['run', 15, -0.35],
        ['kick', 5, 1.1], ['gap', 10, -2, -0.4], ['run', 25, -0.3], ['up', 0.7], ['run', 10, -0.2], ['tree', 6], ['cp'],
        ['logs', 12, 3], ['run', 20, -0.5], ['drop', 2.4], ['run', 12, -0.35], ['kick', 6, 1.3], ['gap', 14, -4, -0.5],
        ['run', 12, -0.35], ['boulder', 6, 0.7], ['rocks', 14, 5, 0.55], ['run', 15, -0.45], ['kick', 5, 1.1],
        ['gap', 11, -2.5, -0.4], ['run', 15, -0.3], ['tree', 6], ['run', 25, -0.25],
      ],
    },
  ];

  /** Gleichmäßiger Zufall aus festem Startwert (mulberry32). */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const smooth = t => t * t * (3 - 2 * t);
  const WALL = 60;   // so tief reichen die Wände an Abgründen

  function build(def) {
    const R = rng(def.seed);
    const pieces = [], deco = [], cps = [], gaps = [], lips = [], hops = [];   // hops: Hindernisse, die einen Hüpfer brauchen
    let cur = null, x = 0, y = 0, slope = 0;
    const ph = [R() * 6.28, R() * 6.28], rough = def.rough != null ? def.rough : 0.05;

    function start(xx, yy) {
      x = xx; y = yy;
      cur = { xs: [x, x], ys: [y - WALL, y], bs: [y - WALL, y] };   // bs: Grundlinie ohne Hindernisse (fürs Bild)
      pieces.push(cur);
    }
    const pt = (yy = y) => { cur.xs.push(x); cur.ys.push(yy); cur.bs.push(yy === y ? yy : y); };
    /** Wegstück mit Übergang zum Zielgefälle; bump(x) hebt einzelne Punkte an (Steine, Stämme, Wellen). */
    function run(len, target, step = 0.5, bump = null, blend = 6) {
      const s0 = slope, n = Math.max(1, Math.round(len / step)), bl = Math.min(blend, len * 0.5);
      for (let i = 1; i <= n; i++) {
        const d = i * step;
        slope = s0 + (target - s0) * (d >= bl ? 1 : smooth(d / bl));
        const sl = slope + rough * (Math.sin(x * 0.9 + ph[0]) + 0.6 * Math.sin(x * 2.3 + ph[1]));
        x += step; y += sl * step;
        pt(bump ? y + bump(x) : y);
      }
      slope = target;
    }

    start(-40, 0);   // eben vor dem Start (nur fürs Bild)
    run(52, 0);
    cps.push({ x: 4, y: 0 });
    const startX = 4;
    for (const s of def.segs) {
      const [type, a, b, c] = s;
      if (type === 'run') run(a, b);
      else if (type === 'kick') {
        const x0 = x, y0 = y, s0 = slope, n = Math.round(a / 0.25);
        for (let i = 1; i <= n; i++) {
          const d = i * 0.25, t = d / a;
          x = x0 + d; y = y0 + s0 * d + b * t * t; pt();
        }
        slope = s0 + 2 * b / a;
      } else if (type === 'gap') {
        const x0 = x, y0 = y;
        pt(y - WALL);
        lips.push({ x: x0, y: y0, w: a, dy: b });
        gaps.push({ x0, x1: x0 + a, y0, y1: y0 + b, bottom: Math.min(y0, y0 + b) - 9 });
        start(x0 + a, y0 + b);
        slope = c != null ? c : -0.35;
        // kurz eben auslaufende Landezone, damit die Kante nicht spitz ist
        run(1, slope, 0.25, null, 0.1);
      } else if (type === 'drop') {
        y -= a; pt();
      } else if (type === 'up') {
        hops.push({ x, h: a });
        y += a; pt();
      } else if (type === 'rocks') {
        const size = c || 0.4, list = [];
        for (let i = 0; i < b; i++) {
          const r = size * (0.7 + R() * 0.5);
          list.push({ cx: x + (i + 0.5 + (R() - 0.5) * 0.5) * a / b, r });
        }
        const bump = xx => {
          let h = 0;
          // flacher Buckel ohne senkrechte Kanten (Höhe 0,6 r, Breite ±1,4 r): mit Schwung überrollbar
          for (const k of list) { const dx = (xx - k.cx) / (k.r * 1.4); if (dx > -1 && dx < 1) h = Math.max(h, k.r * 0.6 * (0.5 + 0.5 * Math.cos(Math.PI * dx))); }
          return h;
        };
        const x0 = x, y0 = y, s0 = slope;
        run(a, slope, 0.1, bump);
        for (const k of list) deco.push({ type: 'rock', x: k.cx, y: y0 + s0 * (k.cx - x0), r: k.r, seed: R() });
      } else if (type === 'logs') {
        const list = [];
        for (let i = 0; i < b; i++) list.push({ cx: x + (i + 0.5) * a / b, r: 0.17 + R() * 0.06 });
        // Stamm im Boden: für die Räder ein runder Buckel (so wie die Nabe über einen Stamm rollt), oben so hoch wie der Stamm
        const bump = xx => {
          let h = 0;
          for (const k of list) {
            const dx = Math.abs(xx - k.cx) / (k.r + 0.4);
            if (dx < 1) h = Math.max(h, k.r * 1.1 * (0.5 + 0.5 * Math.cos(Math.PI * dx)));
          }
          return h;
        };
        const x0 = x, y0 = y, s0 = slope;
        run(a, slope, 0.1, bump);
        for (const k of list) deco.push({ type: 'log', x: k.cx, y: y0 + s0 * (k.cx - x0) + k.r * 0.1, r: k.r });
      } else if (type === 'tree') {
        // großer Baumstamm quer über dem Weg: vorne steil – ohne Hüpfer fliegt man drüber ab
        const r = 0.3 + R() * 0.06, cx = x + a * 0.5;
        const bump = xx => { const dx = xx - cx; return Math.abs(dx) < r ? 0.4 * r + Math.sqrt(r * r - dx * dx) : 0; };
        const x0 = x, y0 = y, s0 = slope;
        run(a, slope, 0.05, bump);
        const by = y0 + s0 * (cx - x0);
        deco.push({ type: 'tree', x: cx, y: by + 0.4 * r, r });
        hops.push({ x: cx - r, h: 1.4 * r });
      } else if (type === 'boulder') {
        // Felsblock mit fast senkrechter Vorderseite, hinten flach auslaufend
        const H = b, W = H * 1.8, fx = x + a * 0.35, F = 0.12;
        const bump = xx => {
          const u = xx - fx;
          if (u <= 0 || u >= W) return 0;
          if (u < F) return H * Math.sqrt(u / F) * 0.92;
          const v = (u - F) / (W - F);
          return H * (0.92 + 0.08 * Math.sin(v * Math.PI)) * (1 - v * v);
        };
        const x0 = x, y0 = y, s0 = slope;
        run(a, slope, 0.05, bump);
        deco.push({ type: 'boulder', x: fx + W * 0.42, y: y0 + s0 * (fx + W * 0.42 - x0), w: W * 0.55, h: H, seed: R() });
        hops.push({ x: fx, h: H });
      } else if (type === 'roll') {
        const x0 = x, len = a, n = b, h = c;
        run(len, slope, 0.25, xx => h * (0.5 - 0.5 * Math.cos(2 * Math.PI * n * (xx - x0) / len)));
      } else if (type === 'cp') {
        cps.push({ x, y });
      }
    }
    const finishX = x + 4;
    run(60, -0.05);
    pt(y - WALL);

    for (const p of pieces) {
      p.xs = Float64Array.from(p.xs); p.ys = Float64Array.from(p.ys); p.bs = Float64Array.from(p.bs);
      p.x0 = p.xs[0]; p.x1 = p.xs[p.xs.length - 1];
    }
    let minY = Infinity, maxY = -Infinity;
    for (const p of pieces) for (let i = 1; i < p.ys.length - 1; i++) { minY = Math.min(minY, p.ys[i]); maxY = Math.max(maxY, p.ys[i]); }
    return { def, theme: THEMES[def.theme], pieces, deco, cps, gaps, lips, hops, startX, finishX, endX: x, minY, maxY };
  }

  /** Index des ersten Punkts mit xs[i] >= x (binäre Suche). */
  function lower(xs, x) {
    let lo = 0, hi = xs.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x) lo = m + 1; else hi = m; }
    return lo;
  }

  /** Höhe der Oberfläche bei x (höchster Punkt bei senkrechten Stufen) oder null über einem Abgrund. */
  function groundAt(track, x) {
    for (const p of track.pieces) {
      const xs = p.xs, ys = p.ys, n = xs.length;
      if (x < xs[0] || x > xs[n - 1]) continue;
      let i = lower(xs, x);
      if (i <= 0) i = 1;
      if (i >= n) i = n - 1;

      const x0 = xs[i - 1], x1 = xs[i];
      if (x1 === x0) return Math.max(ys[i - 1], ys[i]);
      const t = (x - x0) / (x1 - x0);
      return ys[i - 1] + (ys[i] - ys[i - 1]) * t;
    }
    return null;
  }

  /** Gefälle (dy/dx) der Oberfläche um x, gemittelt über ±w. */
  function slopeAt(track, x, w = 0.6) {
    const a = groundAt(track, x - w), b = groundAt(track, x + w);
    if (a == null || b == null) return 0;
    return (b - a) / (2 * w);
  }

  const cache = new Map();
  return {
    THEMES, DEFS, lower, groundAt, slopeAt,
    byId: id => DEFS.find(d => d.id === id) || DEFS[0],
    get(id) {
      if (!cache.has(id)) cache.set(id, build(DEFS.find(d => d.id === id) || DEFS[0]));
      return cache.get(id);
    },
  };
})();
if (typeof module !== 'undefined') module.exports = TRACKS;
