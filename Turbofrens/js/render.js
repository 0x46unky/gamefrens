// Mode-7-Darstellung: Boden zeilenweise aus einer vorgerechneten Streckentextur (mit Mip-Stufen), Nebel zum
// Horizont, Himmel mit Synthwave-Sonne und Skyline als 360°-Panorama, Leuchtpfosten und Gleiter als kleine
// 3D-Modelle. Gezeichnet wird in niedriger Auflösung (Puffer) und pixelig auf die Anzeige hochskaliert.
const Render = (() => {
  const CAM_H = 30, CAM_BACK = 62, FAR = 3000, FOG0 = 600;
  const TEX = 2048;
  const TEX_PREVIEW = 1024;              // Vorschau-Karten: ein Viertel der Texel, kaum sichtbar im kleinen Bild
  let pvMode = false, texSize = TEX;
  const keyOf = id => id + '@' + texSize;
  const RULES_COUNT = Engine.RULES.countdown;   // Countdown-Dauer (s)                      // Texturgröße (Texel) für die ganze Welt
  let haze = [86, 22, 112];              // Nebelfarbe am Horizont (je Strecke)
  const images = {};                     // Skyline-Bilder: src -> Image
  const MAG = '#ff2bd6', CYAN = '#29f0ff';

  let canvas, ctx, buf, bctx, img, pix, W = 0, H = 0, HY = 0, F = 1;
  // Auflösungsfaktor gegenüber 240 Zeilen. Start mit der höchsten Stufe; braucht ein Bild im Mittel zu lange,
  // geht es eine Stufe herunter (nie wieder hinauf, damit es nicht pendelt).
  const QUALITY = [3, 2.5, 2, 1.5, 1];
  let qi = 0, perfQi = 0, RS = QUALITY[0], perfSum = 0, perfN = 0;
  const BUDGET_MS = 9;
  let world = null;                      // { trackId, levels: [{ size, data, tile }], scale }
  let sky = null, pano = null, mini = null;
  let pylons = [];
  const tags = [];

  const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  function init(el) {
    canvas = el;
    ctx = canvas.getContext('2d');
    buf = document.createElement('canvas');
    bctx = buf.getContext('2d');
  }

  /** Anderes Ziel-Canvas (z. B. Vorschau in der Streckenauswahl); das alte behält sein letztes Bild. */
  /** @param {boolean} pv Vorschau: kleinere Bodentextur, feste niedrige Auflösung, keine Qualitätsanpassung */
  function setTarget(el, pv = false) {
    if (el === canvas && pv === pvMode) return;
    pvMode = pv; texSize = pv ? TEX_PREVIEW : TEX;
    canvas = el;
    ctx = canvas.getContext('2d');
    resize();
  }

  // ---------- Größe ----------
  // Layoutgröße ohne CSS-Transformationen (Karten in der Streckenauswahl werden beim Wechsel skaliert)
  let geoKey = '';
  function resize() {
    const r = { width: canvas.offsetWidth, height: canvas.offsetHeight };
    if (!r.width || !r.height) { const b = canvas.getBoundingClientRect(); r.width = b.width; r.height = b.height; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(r.width * dpr)), chh = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== chh) canvas.height = chh;
    const aspect = r.width / Math.max(1, r.height);
    // nicht mehr Zeilen rechnen, als das Display hat
    qi = pvMode ? QUALITY.length - 1 : perfQi;
    while (!pvMode && qi < QUALITY.length - 1 && 240 * QUALITY[qi + 1] >= Math.min(canvas.width, canvas.height) * (aspect >= 1 ? 1 : 0.6)) qi++;
    RS = QUALITY[qi];
    if (aspect >= 1) { H = Math.round(240 * RS); W = Math.min(Math.round(560 * RS), Math.round(H * aspect)); }
    else { W = Math.round(300 * RS); H = Math.min(Math.round(640 * RS), Math.round(W / aspect)); }
    perfSum = 0; perfN = 0;
    F = Math.min(W * 0.62, H * 1.05);
    HY = Math.round(H * (aspect >= 1 ? 0.8 : 0.72) - CAM_H * F / CAM_BACK);
    // gleiche Puffergröße (z. B. Wechsel zwischen gleich großen Vorschau-Karten): Puffer und Himmel behalten
    const key = `${W}x${H}x${HY}`;
    if (key === geoKey && img) return;
    geoKey = key;
    buf.width = W; buf.height = H;
    img = bctx.createImageData(W, H);
    pix = new Uint32Array(img.data.buffer);
    pano = null;
    sky = null;
  }

  // ---------- Strecke backen ----------
  // Farbpalette je Strecke: Neon-Hafen eigene Werte (Berater-Look), sonst aus den VELOCITY-Farben
  function paletteOf(tr) {
    const th = tr.theme;
    if (!th) {
      return {
        neon: true, glow: 'rgba(255,43,214,.12)', shoulder: '#0b0516', railA: MAG, seam: '#3a0f5a', railB: CYAN,
        road: '#241640', stripe: 'rgba(167,123,243,', speck: ['rgba(10,4,20,.5)', 'rgba(167,123,243,.18)'],
        lane: 'rgba(241,236,250,.32)', pit0: 'rgba(46,196,182,.30)', pit1: '#2ec4b6', chkW: '#f1ecfa', chkB: '#12081f',
        lampA: MAG, lampB: CYAN, haze: [86, 22, 112], horizon: 'rgba(255,90,220,.75)',
      };
    }
    const C = th.colors, h = hex(th.sky[th.sky.length - 1][1]);
    return {
      neon: false, glow: rgba(hex(C.glowA), 0.35), shoulder: C.rframe, railA: C.lampA, seam: C.rframe, railB: C.lampB,
      road: C.asph0, stripe: `rgba(${hex(C.edge).join(',')},`,
      speck: [rgba(hex(C.asph1), 0.9), rgba(hex(C.dot), 0.5)], lane: rgba(hex(C.edge), 0.35),
      pit0: rgba(hex(C.pit0), 0.75), pit1: C.pit1, chkW: C.chkW, chkB: C.chkB,
      lampA: C.lampA, lampB: C.lampB, haze: h, horizon: rgba(mix(h, [255, 255, 255], 0.35), 0.6),
      floor0: C.f0, floor1: C.f1, rim: C.frim, metal: C.rmetal, below: th.below, w: [C.w0, C.w1, C.w2, C.w3],
    };
  }

  /** Zusammenhängende Bereiche mit arr[i] === v (ringförmig) als [i0, i1]. */
  function runs(arr, v) {
    const n = arr.length, out = [];
    let start = -1;
    for (let k = 0; k <= n; k++) {
      const on = k < n && arr[k] === v;
      if (on && start < 0) start = k;
      if (!on && start >= 0) { out.push([start, k - 1]); start = -1; }
    }
    if (out.length > 1 && out[0][0] === 0 && out[out.length - 1][1] === n - 1) {   // über den Nullpunkt
      const last = out.pop(); out[0][0] = last[0] - n;
    }
    return out;
  }

  // Zuletzt gebackene Strecken bleiben im Speicher, damit das Blättern in der Streckenauswahl nicht neu backt
  const baked = new Map();
  const BAKED_MAX = 2;                   // Renntexturen: je Strecke gut 20 MB (2048² mit Mip-Stufen)
  const BAKED_PREVIEW = 8;               // Vorschauen: je gut 5 MB (1024²) – alle Strecken passen hinein
  let skyGen = 0;                        // zählt hoch, wenn ein Skyline-Bild nachlädt (Himmel-Zwischenspeicher ungültig)
  // Backen als Folge von Schritten: bake() rechnet alles auf einmal, prebake() einen Schritt je Aufruf
  // (Vorbereiten der Nachbarn in der Streckenauswahl, ohne dass das laufende Bild ruckelt).
  function bake(tr) { const st = bakeSteps(tr); while (!st.next().done) { /* weiter */ } }
  const flushG = g => g.getImageData(0, 0, 1, 1);     // zwingt den Browser, bisherige Zeichenbefehle auszuführen
  function* bakeSteps(tr) {
    const TEX = texSize, key = keyOf(tr.id);
    if (world && world.key === key) return;
    pano = null; sky = null;
    const hit = baked.get(key);
    if (hit) {
      baked.delete(key); baked.set(key, hit);
      world = hit; pylons = hit.pylons; mini = hit.mini; haze = hit.pal.haze;
      if (hit.skyKey === geoKey + ':' + skyGen) { pano = hit.pano; sky = hit.sky; }
      return;
    }
    const pal = paletteOf(tr);
    haze = pal.haze;
    const size = tr.size, s = TEX / size, Wd = tr.width, n = tr.n;
    const c = document.createElement('canvas');
    c.width = c.height = TEX;
    const g = c.getContext('2d');
    const R = Engine.rng(52375);
    g.scale(s, s);
    const BL = 256;
    const at = (i, lat) => { i = ((i % n) + n) % n; return [tr.X[i] + tr.NX[i] * lat, tr.Y[i] + tr.NY[i] * lat]; };
    const path = new Path2D();
    path.moveTo(tr.X[0], tr.Y[0]);
    for (let i = 1; i < n; i++) path.lineTo(tr.X[i], tr.Y[i]);
    path.closePath();
    const sub = ([i0, i1]) => {
      const p = new Path2D();
      for (let i = i0; i <= i1; i++) { const q = at(i, 0); i === i0 ? p.moveTo(q[0], q[1]) : p.lineTo(q[0], q[1]); }
      return p;
    };
    const quad = (i0, i1, l0, l1) => {
      g.beginPath();
      for (let i = i0; i <= i1; i++) { const q = at(i, l0); g.lineTo(q[0], q[1]); }
      for (let i = i1; i >= i0; i--) { const q = at(i, l1); g.lineTo(q[0], q[1]); }
      g.closePath();
    };

    if (pal.neon) {
      // Neon-Hafen: Wasser mit Wellen und Neon-Spiegelungen, die Strecke liegt auf einer Kaimauer
      g.fillStyle = '#0a0d33'; g.fillRect(0, 0, size, size);
      for (let k = 0; k < 900; k++) {                     // breite, dunklere Wellenbänder
        g.fillStyle = R() < 0.5 ? 'rgba(6,8,38,.6)' : 'rgba(20,26,78,.45)';
        g.fillRect(R() * size, R() * size, 120 + R() * 380, 10 + R() * 26);
      }
      const ripple = ['rgba(41,240,255,.28)', 'rgba(255,43,214,.24)', 'rgba(130,150,255,.22)', 'rgba(241,236,250,.16)'];
      for (let k = 0; k < 7000; k++) {                    // kurze Lichtreflexe auf den Wellen
        g.fillStyle = ripple[(R() * ripple.length) | 0];
        g.fillRect(R() * size, R() * size, 14 + R() * 60, 3 + R() * 3);
      }
      g.lineJoin = 'round'; g.lineCap = 'round';
      const quay = (w, col) => { g.lineWidth = w; g.strokeStyle = col; g.stroke(path); };
      quay(Wd + 360, 'rgba(255,43,214,.06)');            // Spiegelung der Kaimauer-Lichter im Wasser
      quay(Wd + 320, 'rgba(41,240,255,.08)');
      quay(Wd + 262, 'rgba(255,43,214,.65)');            // Neonkante der Kaimauer
      quay(Wd + 254, '#120a24');
      quay(Wd + 246, '#24163e');                          // Kaifläche
      g.save(); g.setLineDash([6, 58]); quay(Wd + 240, '#1b1030'); g.restore();   // Fugen der Kaiplatten
      g.lineJoin = 'round'; g.lineCap = 'round';
      const layer = (w, col) => { g.lineWidth = w; g.strokeStyle = col; g.stroke(path); };
      layer(Wd + 90, 'rgba(255,43,214,.10)');
      layer(Wd + 60, 'rgba(255,43,214,.14)');
      layer(Wd + 40, pal.shoulder);
      layer(Wd + 24, pal.railA);
      layer(Wd + 14, pal.seam);
      layer(Wd + 8, pal.railB);
      layer(Wd, pal.road);
    } else {
      // Außenfläche (Wasser, Sand, Eis, Schlacke, All …): Grundfarbe mit Flecken und Glanzpunkten
      g.fillStyle = pal.w[1]; g.fillRect(0, 0, size, size);
      for (let k = 0; k < 1600; k++) {
        g.fillStyle = pal.w[R() < 0.5 ? 0 : 2];
        g.globalAlpha = 0.35 + R() * 0.4;
        const w = 30 + R() * 160, h = 8 + R() * 30;
        g.fillRect(R() * size, R() * size, w, h);
      }
      g.globalAlpha = 1;
      for (let k = 0; k < 2500; k++) {
        g.fillStyle = R() < 0.7 ? pal.w[3] : pal.w[2];
        g.fillRect(R() * size, R() * size, 6, 6);
      }
      // Plattform und Leitplanken nur dort, wo es Leitplanken gibt
      const railRuns = runs(tr.rail, 1), openRuns = runs(tr.rail, 0);
      g.lineJoin = 'round';
      const closed = openRuns.length === 0;
      const strokeRail = (w, col) => {
        g.lineWidth = w; g.strokeStyle = col;
        if (closed) g.stroke(path); else for (const r of railRuns) g.stroke(sub(r));
      };
      g.lineCap = closed ? 'round' : 'butt';
      strokeRail(Wd + 236, pal.rim);
      strokeRail(Wd + 226, pal.floor0);
      // Plattform-Raster
      g.save();
      g.lineWidth = Wd + 220; g.strokeStyle = pal.floor1;
      g.setLineDash([12, 52]);
      if (closed) g.stroke(path); else for (const r of railRuns) g.stroke(sub(r));
      g.restore();
      strokeRail(Wd + 52, pal.glow);
      strokeRail(Wd + 28, pal.railA);
      strokeRail(Wd + 18, pal.seam);
      strokeRail(Wd + 12, pal.metal);
      strokeRail(Wd + 6, pal.railB);
      // ohne Leitplanke: gelb-schwarze Gefahrenkante
      for (const r of openRuns) {
        const p = sub(r);
        g.lineCap = 'butt';
        g.lineWidth = Wd + 12; g.strokeStyle = '#f8d020'; g.stroke(p);
        g.save(); g.setLineDash([18, 18]); g.strokeStyle = '#181008'; g.stroke(p); g.restore();
      }
      g.lineCap = 'round';
      g.lineWidth = Wd; g.strokeStyle = pal.road; g.stroke(path);
    }
    flushG(g); yield;
    // Querstreifen und Sprenkel (Tempogefühl)
    g.lineCap = 'butt';
    for (let i = 0; i < n; i += 8) {
      const a = at(i, -Wd / 2 + 2), b = at(i, Wd / 2 - 2);
      g.strokeStyle = pal.stripe + ((i / 8) % 4 === 0 ? '.20)' : '.08)');
      g.lineWidth = (i / 8) % 4 === 0 ? 6 : 3;
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    for (let k = 0; k < n * 3; k++) {
      const i = (R() * n) | 0, p = at(i, (R() - 0.5) * (Wd - 10));
      g.fillStyle = pal.speck[R() < 0.5 ? 0 : 1];
      g.fillRect(p[0], p[1], 4, 4);
    }
    // Fahrbahnmarkierung
    g.strokeStyle = pal.lane; g.lineWidth = 3;
    for (const lat of [-Wd / 6, Wd / 6]) {
      for (let i = 0; i < n; i += 10) {
        const a = at(i, lat), b = at(i + 4, lat);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    // Box
    const p = tr.pit;
    g.fillStyle = pal.pit0;
    quad(p.i0, p.i1, p.lat0, p.lat1); g.fill();
    g.strokeStyle = pal.pit1; g.lineWidth = 3; g.stroke();
    g.lineWidth = 5;
    for (let i = p.i0 + 4; i < p.i1 - 2; i += 6) {
      const a = at(i, p.lat0 + 10), b = at(i + 3, p.lat1 - 8);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    // Beschleunigerfelder: gelbe Pfeile
    for (const d of tr.dash) {
      g.fillStyle = '#4a2a10';
      quad(d.i, d.i + d.len, d.lat - 22, d.lat + 22); g.fill();
      g.strokeStyle = '#f08a4b'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = '#f4b942'; g.lineWidth = 6; g.lineJoin = 'miter';
      for (let k = 0; k < 3; k++) {
        const ib = d.i + k * 2, it = ib + 2;
        const a = at(ib, d.lat - 16), m = at(it, d.lat), b = at(ib, d.lat + 16);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(m[0], m[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
      g.lineJoin = 'round';
    }
    // Schanzen: Querstreifen Weiß/Lampenfarbe
    for (const j of tr.jumps) {
      for (let k = 0; k <= j.len; k += 2) {
        g.fillStyle = (k / 2) % 2 ? pal.lampA : '#f8f8f8';
        quad(j.i0 + k, j.i0 + k + 2, -Wd / 2, Wd / 2); g.fill();
      }
    }
    // Lücken: dunkle Schlucht quer über Fahrbahn und Plattform, mit Gefahrenkanten
    for (const [i0, i1] of runs(tr.gap, 1)) {
      g.fillStyle = '#08060f'; quad(i0, i1 + 1, -Wd / 2 - 125, Wd / 2 + 125); g.fill();
      g.fillStyle = '#100c1c';
      for (let i = i0 + 2; i < i1; i += 3) { quad(i, i + 1, -Wd / 2 - 125, Wd / 2 + 125); g.fill(); }
      for (const e of [i0, i1 + 1]) {
        g.strokeStyle = '#f8d020'; g.lineWidth = 6;
        const a = at(e, -Wd / 2), b = at(e, Wd / 2);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    flushG(g); yield;
    // Startlinie (Schachbrett) und Startplätze
    const sq = 10, cols = Math.floor(Wd / sq);
    for (let r = 0; r < 2; r++) {
      for (let k = 0; k < cols; k++) {
        g.fillStyle = (r + k) % 2 ? pal.chkW : pal.chkB;
        const lat = -Wd / 2 + k * sq, i = (r === 0 ? 0 : n - 1);
        quad(i, i + 1, lat, lat + sq); g.fill();
      }
    }
    g.strokeStyle = pal.lane; g.lineWidth = 3;
    for (let k = 0; k < 8; k++) {
      const row = k >> 1, side = k & 1 ? 1 : -1;
      const back = 40 + row * 46 + (k & 1) * 18 - 16;
      const i = n - Math.round(back / tr.step);
      const a = at(i + 3, side * 34 - 12), b = at(i, side * 34 - 12), c2 = at(i, side * 34 + 12), d2 = at(i + 3, side * 34 + 12);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c2[0], c2[1]); g.lineTo(d2[0], d2[1]); g.stroke();
    }

    flushG(g); yield;
    // Mip-Stufen
    const levels = [];
    let src = c;
    for (let sz = TEX; sz >= 256; sz >>= 1) {
      let cv = src;
      if (sz !== TEX) {
        cv = document.createElement('canvas'); cv.width = cv.height = sz;
        const cg = cv.getContext('2d');
        cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = 'high';
        cg.drawImage(src, 0, 0, sz, sz);
      }
      const data = new Uint32Array(cv.getContext('2d').getImageData(0, 0, sz, sz).data.buffer);
      yield;
      levels.push({ size: sz, data, tile: (BL * s * sz / TEX) | 0, scale: s * sz / TEX });
      src = cv;
    }
    world = { trackId: tr.id, key, tex: TEX, levels, pal };

    // Leuchtpfosten (nur an Leitplanken)
    pylons = [];
    for (let i = 0; i < n; i += 24) {
      if (!tr.rail[i] || tr.gap[i]) continue;
      for (const sd of [-1, 1]) {
        const lat = sd * (Wd / 2 + 16);
        pylons.push({ x: tr.X[i] + tr.NX[i] * lat, y: tr.Y[i] + tr.NY[i] * lat, col: hex(sd < 0 ? pal.lampA : pal.lampB), gate: false });
      }
    }
    const gl = at(4, -Wd / 2 - 18), gr = at(4, Wd / 2 + 18);
    pylons.push({ gate: true, a: gl, b: gr });

    // Minikarte
    mini = document.createElement('canvas');
    mini.width = mini.height = 160;
    const m = mini.getContext('2d'), ms = 140 / size;
    m.translate(10, 10); m.scale(ms, ms);
    m.lineJoin = 'round';
    m.strokeStyle = rgba(hex(pal.lampA), 0.5); m.lineWidth = Wd + 120; m.stroke(path);
    m.strokeStyle = '#f1ecfa'; m.lineWidth = Wd + 20; m.stroke(path);
    m.strokeStyle = '#2a1c45'; m.lineWidth = Wd - 30; m.stroke(path);
    const st = at(0, -Wd / 2), en = at(0, Wd / 2);
    m.strokeStyle = '#7bd389'; m.lineWidth = 90; m.beginPath(); m.moveTo(st[0], st[1]); m.lineTo(en[0], en[1]); m.stroke();

    world.pylons = pylons; world.mini = mini;
    baked.set(key, world);
    // älteste zuerst verwerfen, aber nie die gerade gezeigte; Vorschauen (klein) und Renntexturen getrennt gezählt
    const limit = TEX === TEX_PREVIEW ? BAKED_PREVIEW : BAKED_MAX;
    let cnt = 0;
    for (const v of baked.values()) if (v.tex === TEX) cnt++;
    for (const [k, v] of [...baked]) {
      if (cnt <= limit) break;
      if (v.tex === TEX && k !== key && k !== keepId) { baked.delete(k); cnt--; }
    }
  }
  let keepId = null;

  /**
   * Strecke im Voraus backen, ohne die gezeigte zu wechseln – je Aufruf nur ein Schritt, zuletzt der Himmel.
   * @returns {boolean} ob noch Arbeit getan wurde
   */
  let pre = null;
  function prebake(tr) {
    const key = keyOf(tr.id), ready = baked.get(key);
    const skyOk = ready && (!W || ready.skyKey === geoKey + ':' + skyGen);
    if ((ready && skyOk) || (world && world.key === key)) return false;
    const keep = { world, pylons, mini, haze, pano, sky };
    keepId = world && world.key;
    if (!ready) {
      if (!pre || pre.id !== key) pre = { id: key, steps: bakeSteps(tr) };
      world = null;
      if (pre.steps.next().done) pre = null;
    } else {                                   // Himmel für die aktuelle Puffergröße
      world = ready; haze = ready.pal.haze;
      buildSky(tr);
      ready.pano = pano; ready.sky = sky; ready.skyKey = geoKey + ':' + skyGen;
    }
    keepId = null;
    ({ world, pylons, mini, haze, pano, sky } = keep);
    return true;
  }
  const isBaked = id => baked.has(keyOf(id)) || (world && world.key === keyOf(id));

  // ---------- Himmel ----------
  function loadImage(src) {
    if (!images[src]) { const im = new Image(); im.onload = () => { pano = null; skyGen++; }; im.src = src; images[src] = im; }
    return images[src];
  }

  function buildSky(tr) {
    if (tr.theme) return buildThemedSky(tr.theme);
    sky = document.createElement('canvas');
    sky.width = 4; sky.height = Math.max(1, HY + 2);
    const g = sky.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, HY);
    gr.addColorStop(0, '#05010c'); gr.addColorStop(0.45, '#1a0735'); gr.addColorStop(0.8, '#45105f'); gr.addColorStop(1, '#a3227c');
    g.fillStyle = gr; g.fillRect(0, 0, 4, HY + 2);

    const PW = Math.round(Math.PI * 2 * F);
    pano = document.createElement('canvas');
    pano.width = PW; pano.height = Math.max(1, HY);
    const p = pano.getContext('2d');
    const R = Engine.rng(99);
    // Sterne
    for (let k = 0; k < PW / (2 * RS); k++) {
      const x = R() * PW, y = R() * HY * 0.7, q = R();
      p.fillStyle = q < 0.15 ? 'rgba(41,240,255,.9)' : q > 0.88 ? 'rgba(255,43,214,.9)' : `rgba(241,236,250,${(0.3 + R() * 0.6).toFixed(2)})`;
      p.fillRect(x | 0, y | 0, q > 0.95 ? RS + 1 : RS, q > 0.95 ? RS + 1 : RS);
    }
    // Level 1: Skyline „Neon-Hafen“ aus der Vorlage; bis das Bild geladen ist, die gezeichnete Ersatz-Skyline
    if (tr.def.skyline && drawSkyline(p, tr.def.skyline, PW)) return;
    // Sonne (Richtung 0 = Osten) – zweimal, damit sie am Rand weiterläuft
    const Rs = HY * 0.55;
    for (const cx of [0, PW]) {
      const cy = HY - Rs * 0.35;
      const glow = p.createRadialGradient(cx, cy, Rs * 0.6, cx, cy, Rs * 2.4);
      glow.addColorStop(0, 'rgba(255,43,214,.35)'); glow.addColorStop(1, 'rgba(255,43,214,0)');
      p.fillStyle = glow; p.fillRect(cx - Rs * 2.5, cy - Rs * 2.5, Rs * 5, Rs * 2.5 + HY);
      p.save();
      p.beginPath(); p.arc(cx, cy, Rs, 0, Math.PI * 2); p.clip();
      const sg = p.createLinearGradient(0, cy - Rs, 0, cy + Rs);
      sg.addColorStop(0, '#fff0d8'); sg.addColorStop(0.35, '#ff8ad8'); sg.addColorStop(0.7, MAG); sg.addColorStop(1, '#9a1aa8');
      p.fillStyle = sg; p.fillRect(cx - Rs, cy - Rs, Rs * 2, Rs * 2);
      p.fillStyle = '#5a1470';
      for (let i = 0; i < 7; i++) p.fillRect(cx - Rs, cy + Rs * (0.05 + i * 0.14), Rs * 2, Math.max(1, Rs * (0.015 + i * 0.018)));
      p.restore();
    }
    // Skyline in zwei Ebenen
    const layer = (cols, hMin, hMax, wMin, wMax, winA, haze) => {
      let x = 0;
      while (x < PW) {
        const w = Math.round((wMin + R() * (wMax - wMin)) * RS), h = Math.round(HY * (hMin + R() * (hMax - hMin)));
        const y = HY - h;
        p.fillStyle = cols[(R() * cols.length) | 0];
        p.fillRect(x, y, w, h);
        if (R() < 0.3) { // Antenne mit Licht
          p.fillStyle = '#6d4d95'; p.fillRect(x + (w >> 1), y - 6 * RS, RS, 6 * RS);
          p.fillStyle = MAG; p.fillRect(x + (w >> 1) - 1, y - 7 * RS, RS + 2, RS + 1);
        }
        for (let wy = y + 2 * RS; wy < HY - 2 * RS; wy += 2 + RS) {
          for (let wx = x + 2 * RS; wx < x + w - 2 * RS; wx += 2 + RS) {
            if (R() < winA) {
              const q = R();
              p.fillStyle = q < 0.45 ? `rgba(90,240,255,${haze})` : q < 0.75 ? `rgba(255,80,220,${haze})` : `rgba(228,208,255,${haze})`;
              p.fillRect(wx, wy, RS, RS);
            }
          }
        }
        x += w + (R() < 0.3 ? Math.round(R() * 6 * RS) : 0);
      }
    };
    layer(['#2c1650', '#30185a', '#281446'], 0.18, 0.5, 8, 22, 0.18, 0.55);
    layer(['#160a2a', '#1b0d33', '#120824'], 0.08, 0.32, 10, 28, 0.25, 0.9);
    // Dunst am Horizont
    const hz = p.createLinearGradient(0, HY * 0.7, 0, HY);
    hz.addColorStop(0, 'rgba(86,22,112,0)'); hz.addColorStop(1, 'rgba(86,22,112,.55)');
    p.fillStyle = hz; p.fillRect(0, 0, PW, HY);
  }

  /** Himmel aus den VELOCITY-Verlaufsfarben, darüber die Skyline als 360°-Panorama (pixelig hochskaliert). */
  function buildThemedSky(th) {
    sky = document.createElement('canvas');
    sky.width = 4; sky.height = Math.max(1, HY + 2);
    const g = sky.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, HY);
    for (const [f, col] of th.sky) gr.addColorStop(f, col);
    g.fillStyle = gr; g.fillRect(0, 0, 4, HY + 2);
    const PW = Math.round(Math.PI * 2 * F);
    pano = document.createElement('canvas');
    pano.width = PW; pano.height = Math.max(1, HY);
    const p = pano.getContext('2d');
    drawSkyline(p, th.skyline, PW);
  }

  /** Skyline-Bild als 360°-Panorama: ganze Anzahl Kacheln je Vollkreis (nichts springt), Höhe = Himmel bis zum
   *  Horizont, geglättet gezeichnet (Bilder liegen in doppelter Auflösung vor). false = Bild noch nicht geladen. */
  function drawSkyline(p, src, PW) {
    const im = loadImage(src);
    if (!im.complete || !im.naturalWidth) return false;   // wird nach dem Laden neu gebaut
    const h = HY, w0 = im.naturalWidth * h / im.naturalHeight;
    const reps = Math.max(1, Math.round(PW / w0)), w = PW / reps;
    p.imageSmoothingEnabled = true; p.imageSmoothingQuality = 'high';
    for (let k = 0; k < reps; k++) p.drawImage(im, k * w, 0, w + 0.5, h);
    const hz = p.createLinearGradient(0, HY * 0.8, 0, HY);
    hz.addColorStop(0, rgba(haze, 0)); hz.addColorStop(1, rgba(haze, 0.45));
    p.fillStyle = hz; p.fillRect(0, 0, PW, HY);
    return true;
  }

  // ---------- Boden ----------
  function floor(cx, cy, ch) {
    const fx = Math.cos(ch), fy = Math.sin(ch), rx = -fy, ry = fx;
    const L = world.levels;
    const hr = haze[0] | 0, hg = haze[1] | 0, hb = haze[2] | 0;
    const hazeC = 0xff000000 | (hb << 16) | (hg << 8) | hr;
    for (let y = HY + 1; y < H; y++) {
      const dy = y - HY, z = camHgt * F / dy;
      let row = y * W;
      if (z > FAR) { pix.fill(hazeC, row, row + W); continue; }
      let fog = (z - FOG0) / (FAR - FOG0);
      fog = fog <= 0 ? 0 : Math.round(Math.pow(fog, 0.75) * 256);
      const per = z / F;                       // Welt-Einheiten je Pixel
      const texPer = per * L[0].scale;
      const lv = texPer < 1.4 ? 0 : texPer < 2.8 ? 1 : texPer < 5.6 ? 2 : 3;
      const lev = L[Math.min(lv, L.length - 1)], sc = lev.scale, sz = lev.size, data = lev.data, tile = lev.tile;
      let wx = (cx + fx * z - rx * per * (W / 2 - 0.5)) * sc, wy = (cy + fy * z - ry * per * (W / 2 - 0.5)) * sc;
      const sx = rx * per * sc, sy = ry * per * sc;
      const f1 = 256 - fog, fr = hr * fog, fg = hg * fog, fb = hb * fog;
      if (lv === 0 && texPer < 0.85) {
        // Nahbereich: Textur wird vergrößert – bilinear filtern statt Klötzchen
        wx -= 0.5; wy -= 0.5;
        for (let x = 0; x < W; x++, row++, wx += sx, wy += sy) {
          const tx = Math.floor(wx), ty = Math.floor(wy);
          let r, g, b;
          if (tx < 0 || ty < 0 || tx >= sz - 1 || ty >= sz - 1) {
            const c = data[(((ty % tile) + tile) % tile) * sz + (((tx % tile) + tile) % tile)];
            r = c & 255; g = (c >> 8) & 255; b = (c >> 16) & 255;
          } else {
          const ax = ((wx - tx) * 256) | 0, ay = ((wy - ty) * 256) | 0, bx = 256 - ax, by = 256 - ay;
          const i = ty * sz + tx;
          const c00 = data[i], c10 = data[i + 1], c01 = data[i + sz], c11 = data[i + sz + 1];
          const w00 = bx * by, w10 = ax * by, w01 = bx * ay, w11 = ax * ay;
          r = ((c00 & 255) * w00 + (c10 & 255) * w10 + (c01 & 255) * w01 + (c11 & 255) * w11) >>> 16;
          g = (((c00 >> 8) & 255) * w00 + ((c10 >> 8) & 255) * w10 + ((c01 >> 8) & 255) * w01 + ((c11 >> 8) & 255) * w11) >>> 16;
          b = (((c00 >> 16) & 255) * w00 + ((c10 >> 16) & 255) * w10 + ((c01 >> 16) & 255) * w01 + ((c11 >> 16) & 255) * w11) >>> 16;
          }
          if (fog) { r = (r * f1 + fr) >> 8; g = (g * f1 + fg) >> 8; b = (b * f1 + fb) >> 8; }
          pix[row] = 0xff000000 | (b << 16) | (g << 8) | r;
        }
        continue;
      }
      for (let x = 0; x < W; x++, row++, wx += sx, wy += sy) {
        let tx = wx | 0, ty = wy | 0, c;
        if (tx >= 0 && ty >= 0 && tx < sz && ty < sz) c = data[ty * sz + tx];
        else c = data[(((ty % tile) + tile) % tile) * sz + (((tx % tile) + tile) % tile)];
        if (fog) {
          c = 0xff000000 | ((((c >> 16) & 255) * f1 + fb) >> 8) << 16 | ((((c >> 8) & 255) * f1 + fg) >> 8) << 8 | (((c & 255) * f1 + fr) >> 8);
        }
        pix[row] = c;
      }
    }
    bctx.putImageData(img, 0, 0, 0, HY + 1, W, H - HY - 1);
  }

  // ---------- Projektion ----------
  let cam = { x: 0, y: 0, h: 0, fx: 1, fy: 0 };
  let camHgt = CAM_H;                     // Kamerahöhe: steigt mit dem eigenen Gleiter im Sprung
  function proj(x, y, w) {
    const dx = x - cam.x, dy = y - cam.y;
    const z = dx * cam.fx + dy * cam.fy;
    const xr = -dx * cam.fy + dy * cam.fx;
    return [W / 2 + xr * F / z, HY + (camHgt - w) * F / z, z];
  }

  // ---------- Gleiter-Modell ----------
  // Koordinaten [vorwärts u, rechts v, hoch w]. Teile aus Querschnitten; jede Fläche kennt ihre Art (Farbe/Material)
  // und ihre nach außen zeigende Normale (beim Aufbau gegen einen Mittelpunkt des Teils ausgerichtet).
  /**
   * Gleiter-Modell aus Parametern (eine Form je Gleiter, siehe Engine.CRAFTS):
   * nose Länge der Nase, bw/bh Rumpfbreite/-höhe, pods Gondeln (podV Abstand, podR Radius), delta Deltaflügel statt
   * Gondeln, finPod/finCenter Flossenhöhe (0 = keine), canard Spannweite der Canards (0 = keine), armor Panzerplatten.
   */
  function buildModel(p) {
    const V = [], Fc = [];
    const pt = q => { V.push(q); return V.length - 1; };
    const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    function face(idx, kind, center, two = false) {
      const a = V[idx[0]], b = V[idx[1]], c = V[idx[2]];
      const e1 = sub3(b, a), e2 = sub3(c, a);
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map(x => x / l);
      const m = idx.reduce((s, i) => [s[0] + V[i][0], s[1] + V[i][1], s[2] + V[i][2]], [0, 0, 0]).map(x => x / idx.length);
      const out = sub3(m, center);
      if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map(x => -x);
      Fc.push({ idx, kind, n, two });
    }
    function loft(secs, kinds, center, capEnd) {
      const S = secs.map(sec => (typeof sec[0] === 'number' ? pt(sec) : sec.map(pt)));
      for (let s = 0; s < S.length - 1; s++) {
        const A = S[s], B = S[s + 1];
        if (typeof A === 'number') { for (let k = 0; k < B.length; k++) face([A, B[k], B[(k + 1) % B.length]], kinds(k, s), center); continue; }
        for (let k = 0; k < A.length; k++) face([A[k], A[(k + 1) % A.length], B[(k + 1) % B.length], B[k]], kinds(k, s), center);
      }
      if (capEnd) face(S[S.length - 1].slice().reverse(), capEnd, center);
    }
    const bw = p.bw || 1, bh = p.bh || 1, W = w => 3 + (w - 3) * bh;
    // Achteck-Querschnitt: oben ein schmaler, leicht erhöhter Mittelstreifen
    const sec = (u, hw, wb, wm, wt, ht) => {
      hw *= bw; ht *= bw; wb = W(wb); wm = W(wm); wt = W(wt);
      return [[u, -ht, wt], [u, -0.8, wt + 0.25], [u, 0.8, wt + 0.25], [u, ht, wt], [u, hw, wm], [u, hw * 0.7, wb], [u, -hw * 0.7, wb], [u, -hw, wm]];
    };
    const nose = p.nose || 19, k = (nose - 11) / 8;
    loft([[nose, 0, W(3.0)], sec(11 - (1 - k) * 2, 4.2, 1.8, 3.2, 4.6, 1.8), sec(2, 6.2, 1.5, 3.6, 5.8, 2.8), sec(-8, 6.8, 1.5, 3.8, 6.2, 3.2), sec(-15, 5.6, 1.9, 3.7, 5.6, 2.6)],
      (kk, s) => (kk === 1 && s >= 1 ? 'stripe' : kk === 5 ? 'dark' : p.armor && (kk === 4 || kk === 7) && s >= 1 ? 'armor' : 'body'), [0, 0, 3.6], 'plate');
    // Glaskuppel
    const cs = p.canopy || 1, ct = W(5.8) - 5.8;
    const cc = [0, 0, 5.5 + ct];
    const C = (u, v, w) => pt([u, v * cs * bw, w + ct]);
    const c0 = C(9.5, 0, 4.9), c1 = C(3, -2.2, 7.6), c2 = C(3, 2.2, 7.6), c3 = C(-4, -2.4, 8.3), c4 = C(-4, 2.4, 8.3), c5 = C(-9, 0, 6.8);
    const bl1 = C(4, -2.75, 5.75), bl2 = C(-6.5, -3.15, 6.25), br1 = C(4, 2.75, 5.75), br2 = C(-6.5, 3.15, 6.25);
    face([c0, c1, c2], 'glass', cc); face([c1, c3, c4, c2], 'glass', cc); face([c3, c5, c4], 'trim', cc);
    face([c0, bl1, c1], 'glass', cc); face([c1, bl1, bl2, c3], 'glass', cc); face([c3, bl2, c5], 'trim', cc);
    face([c0, c2, br1], 'glass', cc); face([c2, c4, br2, br1], 'glass', cc); face([c4, c5, br2], 'trim', cc);
    const noz = [[-15.3, 0, 3.7, 3.0 * (p.bigNozzle || 1)]], lights = [];
    for (const s of [-1, 1]) {
      if (p.pods) {
        const pv = p.podV, pr = p.podR;
        const ring = (u, r) => Array.from({ length: 6 }, (_, kk) => {
          const a = (kk * 60 + 30) * Math.PI / 180;
          return [u, s * pv + r * Math.cos(a) * s, 3.2 + r * Math.sin(a)];
        });
        loft([[p.podFront || 6, s * pv, 3.1], ring(1, pr * 0.68), ring(-4, pr), ring(-13.5, pr * 1.04)],
          (kk, sg) => (sg === 1 ? 'body' : sg === 2 && (kk === 4 || kk === 5) ? 'stripe' : 'pod'), [-4, s * pv, 3.2], 'plate');
        const inner = 5.6 * bw, outer = pv - pr * 0.6;
        const w1 = pt([4, s * inner, 3.7]), w2 = pt([-9, s * (inner + 0.8), 4.0]), w3 = pt([-11, s * outer, 3.6]), w4 = pt([-1, s * outer, 3.4]);
        const u1 = pt([4, s * inner, 2.6]), u2 = pt([-9, s * (inner + 0.8), 2.6]), u3 = pt([-11, s * outer, 2.7]), u4 = pt([-1, s * outer, 2.7]);
        face([w1, w2, w3, w4], 'wing', [-4, s * (inner + outer) / 2, 0]);
        face([u1, u2, u3, u4], 'dark', [-4, s * (inner + outer) / 2, 6]);
        face([w4, w3, u3, u4], 'wing', [-4, s * inner, 3]);
        noz.push([-13.8, s * pv, 3.2, pr * 0.85]);
        if (p.finPod) {
          face([pt([-6, s * pv, 3.2 + pr + 0.3]), pt([-13.5, s * pv, 3.4 + pr + 0.3]), pt([-15, s * pv, p.finPod])], 'fin', [-11, s * pv - s, 7], true);
          lights.push([-15, s * pv, p.finPod]);
        } else lights.push([-12, s * pv, 3.2 + pr + 0.4]);
      }
      if (p.delta) {
        // Deltaflügel bis zur Spitze, dort kleine Düse
        const tip = p.delta;
        const a = pt([6, s * 5.2 * bw, 3.8]), b = pt([-12, s * 6.6 * bw, 4.1]), c = pt([-15, s * tip, 3.4]), d = pt([-9, s * tip, 3.3]);
        const a2 = pt([6, s * 5.2 * bw, 2.7]), b2 = pt([-12, s * 6.6 * bw, 2.8]), c2 = pt([-15, s * tip, 2.8]), d2 = pt([-9, s * tip, 2.8]);
        face([a, b, c, d], 'wing', [-6, s * 9, 0]);
        face([a2, b2, c2, d2], 'dark', [-6, s * 9, 6]);
        face([d, c, c2, d2], 'stripe', [-12, s * (tip - 3), 3]);
        face([a, d, d2, a2], 'wing', [-12, s * 6, 3]);
        face([pt([-12, s * (tip - 0.5), 3.6]), pt([-15.5, s * (tip - 0.5), 3.6]), pt([-16, s * (tip - 0.5), 6.5])], 'fin', [-14, s * (tip - 1.5), 4.5], true);
        noz.push([-15.6, s * (tip - 1.6), 3.1, 1.5]);
        lights.push([-16, s * (tip - 0.5), 6.5]);
      }
      if (p.canard) face([pt([12, s * 3.6 * bw, 3.0]), pt([8, s * 4.4 * bw, 3.2]), pt([7.5, s * p.canard, 2.9])], 'wing', [9, s * 5, 0], true);
      if (p.armor) {
        // seitliche Panzerplatten
        const hw = 6.9 * bw;
        face([pt([6, s * (hw - 0.6), W(4.4)]), pt([-12, s * (hw + 0.3), W(4.6)]), pt([-12, s * (hw + 0.6), W(2.2)]), pt([6, s * (hw - 0.3), W(2.0)])], 'armor', [-3, 0, 3.5]);
      }
    }
    if (p.finCenter) {
      face([pt([-9, 0, W(6.3)]), pt([-15, 0, W(5.6)]), pt([-16.5, 0, p.finCenter])], 'fin', [-12, 1, 7], true);
      if (!lights.length) lights.push([-16.5, 0, p.finCenter]);
    }
    return { V, F: Fc, noz, lights };
  }

  // Formen je Gleiter (Reihenfolge wie Engine.CRAFTS)
  const MODELS = [
    { pods: true, podV: 11, podR: 2.5, finPod: 10.2, finCenter: 9.4, canard: 8.5 },                         // NOVA: ausgewogen
    { pods: true, podV: 13.5, podR: 2.2, finPod: 8.4, finCenter: 0, canard: 11, bw: 0.95, bh: 0.9 },          // AZUR: breit, flach
    { pods: true, podV: 8.2, podR: 2.0, finPod: 0, finCenter: 11.5, canard: 0, nose: 26, bw: 0.85, bigNozzle: 1.3, podFront: 2 }, // AURUM: Nadelnase
    { pods: true, podV: 11.5, podR: 3.1, finPod: 11.5, finCenter: 0, canard: 0, nose: 15, bw: 1.05 },        // VIRIDIS: kurz, große Gondeln
    { pods: true, podV: 9.8, podR: 3.0, finPod: 7.4, finCenter: 7.8, canard: 0, nose: 16, bw: 1.25, bh: 1.2, armor: true, canopy: 0.85 }, // FLAMMA: Panzer
    { pods: false, delta: 14.5, finCenter: 11.5, canard: 0, bw: 0.8, nose: 21 },                              // LUMEN: Delta
  ].map(buildModel);
  const LIGHT = (() => { const l = [-0.35, -0.45, 0.82], k = Math.hypot(...l); return l.map(x => x / k); })();
  const WHITE3 = [255, 255, 255];

  function drawCar(c, t, isMe) {
    const MODEL = MODELS[c.craft] || MODELS[0];
    if (c.fallT > 0 && (c.z || 0) < -12) return null;          // ist in der Tiefe verschwunden
    const col = hex(c.color);
    const h = c.rh, ch = Math.cos(h), sh = Math.sin(h);
    const roll = -(c.steer || 0) * 0.32, cr = Math.cos(roll), sr = Math.sin(roll);
    const air = (c.z || 0) > 1, pitch = air ? Math.max(-0.25, Math.min(0.25, (c.vz || 0) / 900)) : 0;
    const cp = Math.cos(pitch), spp = Math.sin(pitch);
    const lift = 1.5 + Math.sin(t * 7 + c.slot) * 0.6 + (c.z || 0);
    // lokale Drehung (Schräglage um die Längsachse, Nicken im Sprung) → Welt
    const toWorld = (u, v, w, isNormal) => {
      const wz = isNormal ? w : w - 3;
      let v2 = v * cr - wz * sr, w2 = v * sr + wz * cr;
      const u2 = u * cp - w2 * spp; w2 = u * spp + w2 * cp;
      return [ch * u2 - sh * v2, sh * u2 + ch * v2, isNormal ? w2 : w2 + 3 + lift];
    };
    const Wv = MODEL.V.map(([u, v, w]) => { const p = toWorld(u, v, w, false); return [c.rx + p[0], c.ry + p[1], p[2]]; });
    const P = Wv.map(p => proj(p[0], p[1], p[2]));
    if (P.some(p => p[2] < 4)) return null;
    const zc = proj(c.rx, c.ry, 4)[2];
    const fog = Math.max(0, Math.min(1, (zc - FOG0) / (FAR - FOG0)));
    const s = F / zc;
    // Schatten und Neon-Unterboden
    if (!(c.fallT > 0)) {
      const sp = [[17, 0], [-6, -13], [-15, -12], [-15, 12], [-6, 13]].map(([u, v]) => proj(c.rx + ch * u - sh * v, c.ry + sh * u + ch * v, 0));
      bctx.fillStyle = `rgba(5,0,12,${(0.5 / (1 + (c.z || 0) / 40)).toFixed(3)})`;
      bctx.beginPath(); sp.forEach(p => bctx.lineTo(p[0], p[1])); bctx.fill();
      const g0 = proj(c.rx - ch * 2, c.ry - sh * 2, 0);
      const rr = 20 * s, flat = Math.max(0.12, Math.min(0.6, camHgt / zc * 1.4));
      bctx.save();
      bctx.globalCompositeOperation = 'lighter';
      bctx.translate(g0[0], g0[1]); bctx.scale(1, flat);
      const ug = bctx.createRadialGradient(0, 0, 0, 0, 0, rr);
      ug.addColorStop(0, rgba(col, 0.45 * (1 - fog) / (1 + (c.z || 0) / 25))); ug.addColorStop(1, rgba(col, 0));
      bctx.fillStyle = ug; bctx.beginPath(); bctx.arc(0, 0, rr, 0, Math.PI * 2); bctx.fill();
      bctx.restore();
    }
    // Flächen: Rückseiten weglassen, nach Tiefe sortieren, je Fläche beleuchten
    const camP = [cam.x, cam.y, camHgt];
    const vis = [];
    for (const f of MODEL.F) {
      let n = toWorld(f.n[0], f.n[1], f.n[2], true);
      const a = Wv[f.idx[0]];
      let tc = [camP[0] - a[0], camP[1] - a[1], camP[2] - a[2]];
      let d = n[0] * tc[0] + n[1] * tc[1] + n[2] * tc[2];
      if (d <= 0) { if (!f.two) continue; n = n.map(x => -x); d = -d; }
      let z = 0;
      for (const i of f.idx) z += P[i][2];
      vis.push({ f, n, tc, d, z: z / f.idx.length });
    }
    vis.sort((a, b) => b.z - a.z);
    const accent = mix(col, WHITE3, 0.7);
    for (const { f, n, tc } of vis) {
      let base, specK = 0.3, specP = 14;
      switch (f.kind) {
        case 'body': base = col; break;
        case 'stripe': base = accent; break;
        case 'wing': base = mix(col, [20, 12, 40], 0.3); break;
        case 'fin': base = mix(col, WHITE3, 0.4); break;
        case 'glass': base = [24, 120, 170]; specK = 1.1; specP = 24; break;
        case 'trim': base = [210, 205, 225]; break;
        case 'pod': base = [74, 70, 96]; specK = 0.5; break;
        case 'armor': base = mix(col, [60, 56, 80], 0.55); specK = 0.6; specP = 20; break;
        case 'plate': base = [26, 20, 40]; specK = 0; break;
        default: base = [36, 28, 54]; specK = 0.1;
      }
      const dif = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const tl = Math.hypot(tc[0], tc[1], tc[2]) || 1;
      const hx = LIGHT[0] + tc[0] / tl, hy = LIGHT[1] + tc[1] / tl, hz = LIGHT[2] + tc[2] / tl, hl = Math.hypot(hx, hy, hz) || 1;
      const spec = specK * Math.pow(Math.max(0, (n[0] * hx + n[1] * hy + n[2] * hz) / hl), specP);
      const lit = 0.38 + 0.75 * dif;
      let cl = [base[0] * lit + 255 * spec, base[1] * lit + 255 * spec, base[2] * lit + 255 * spec].map(v => Math.min(255, v));
      cl = mix(cl, haze, fog);
      const css = rgba(cl, 1);
      bctx.fillStyle = css; bctx.strokeStyle = css; bctx.lineWidth = Math.max(0.6, 0.35 * RS);
      bctx.beginPath();
      for (const i of f.idx) bctx.lineTo(P[i][0], P[i][1]);
      bctx.closePath(); bctx.fill(); bctx.stroke();
    }
    // Düsen und Boost-Schweif
    const boost = c.boostT > 0 || c.dashT > 0;
    // Düsen leuchten nach hinten: von vorn gesehen nur schwach
    const back = Math.max(0, -((cam.x - c.rx) * ch + (cam.y - c.ry) * sh) / (Math.hypot(cam.x - c.rx, cam.y - c.ry) || 1));
    const glowK = 0.25 + 0.75 * Math.min(1, back * 1.6);
    bctx.globalCompositeOperation = 'lighter';
    for (const [u, v, w, r0] of MODEL.noz) {
      const p = toWorld(u, v, w, false), q = proj(c.rx + p[0], c.ry + p[1], p[2]);
      if (q[2] < 4) continue;
      const fl = 0.85 + Math.random() * 0.3;
      const r = Math.max(1, (boost ? r0 * 2 : r0 * 1.15) * F / q[2]) * fl * glowK;
      if (boost) {
        const tail = toWorld(u - 26 - Math.random() * 14, v, w, false), tq = proj(c.rx + tail[0], c.ry + tail[1], tail[2]);
        if (tq[2] > 4) {
          const lg = bctx.createLinearGradient(q[0], q[1], tq[0], tq[1]);
          lg.addColorStop(0, 'rgba(255,230,180,.8)'); lg.addColorStop(0.4, 'rgba(255,140,60,.45)'); lg.addColorStop(1, 'rgba(255,43,214,0)');
          bctx.strokeStyle = lg; bctx.lineCap = 'round'; bctx.lineWidth = r * 1.1;
          bctx.beginPath(); bctx.moveTo(q[0], q[1]); bctx.lineTo(tq[0], tq[1]); bctx.stroke();
          bctx.lineCap = 'butt';
        }
      }
      const gr = bctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
      gr.addColorStop(0, 'rgba(255,255,255,.95)');
      gr.addColorStop(0.35, boost ? 'rgba(255,190,90,.85)' : rgba(mix(col, [41, 240, 255], 0.6), 0.8));
      gr.addColorStop(1, 'rgba(255,43,214,0)');
      bctx.fillStyle = gr; bctx.fillRect(q[0] - r, q[1] - r, r * 2, r * 2);
    }
    // Positionslichter an den Flossen
    if (Math.floor(t * 2 + c.slot * 0.37) % 2 === 0) {
      for (const [lu, lv, lw] of MODEL.lights) {
        const sd = lv < 0 ? -1 : 1;
        const p = toWorld(lu, lv, lw, false), q = proj(c.rx + p[0], c.ry + p[1], p[2]);
        const r = Math.max(0.8, 0.6 * F / q[2]);
        bctx.fillStyle = sd < 0 ? 'rgba(255,60,90,.9)' : 'rgba(80,255,140,.9)';
        bctx.beginPath(); bctx.arc(q[0], q[1], r, 0, Math.PI * 2); bctx.fill();
      }
    }
    bctx.globalCompositeOperation = 'source-over';
    const top = proj(c.rx, c.ry, 12 + lift);
    return { x: top[0], y: top[1], z: top[2] };
  }

  /** Drehende Vorschau eines Gleiters (Gleiterwahl). */
  function preview(cv, craft, color, t) {
    const M = MODELS[craft] || MODELS[0];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(cv.clientWidth * dpr), chh = Math.round(cv.clientHeight * dpr);
    if (cv.width !== cw || cv.height !== chh) { cv.width = cw; cv.height = chh; }
    const g = cv.getContext('2d');
    g.clearRect(0, 0, cw, chh);
    const yaw = t * 0.8, cy = Math.cos(yaw), sy = Math.sin(yaw), pitch = 0.42, cp = Math.cos(pitch), sp = Math.sin(pitch);
    const sc = Math.min(cw / 42, chh / 22);
    const ox = cw / 2, oy = chh * 0.6;
    // Modell → Welt (gedreht um die Hochachse), Blick schräg von oben
    const rot = ([u, v, w]) => [u * cy - v * sy, u * sy + v * cy, w];
    const view = q => { const depth = q[1] * cp - q[2] * sp; return [ox + q[0] * sc, oy - (q[2] * cp + q[1] * sp - 3) * sc, depth]; };
    const toCam = [0, -sp, cp];                            // Richtung zur Kamera (Welt)
    const L = [0.45, -0.55, 0.7], Ll = Math.hypot(...L), Ln = L.map(x => x / Ll);
    const col = hex(color);
    const P = M.V.map(v => view(rot(v)));
    // Boden-Schein
    const ug = g.createRadialGradient(ox, oy + 2 * sc, 0, ox, oy + 2 * sc, 22 * sc);
    ug.addColorStop(0, rgba(col, 0.35)); ug.addColorStop(1, rgba(col, 0));
    g.save(); g.translate(0, oy + 2 * sc); g.scale(1, 0.35); g.translate(0, -(oy + 2 * sc));
    g.fillStyle = ug; g.beginPath(); g.arc(ox, oy + 2 * sc, 22 * sc, 0, Math.PI * 2); g.fill(); g.restore();
    const vis = [];
    for (const f of M.F) {
      let n = rot(f.n);
      let d = n[0] * toCam[0] + n[1] * toCam[1] + n[2] * toCam[2];
      if (d <= 0) { if (!f.two) continue; n = n.map(x => -x); }
      vis.push({ f, n, z: f.idx.reduce((s2, i) => s2 + P[i][2], 0) / f.idx.length });
    }
    vis.sort((a, b) => b.z - a.z);
    const accent = mix(col, WHITE3, 0.7);
    for (const { f, n } of vis) {
      const base = { body: col, stripe: accent, wing: mix(col, [20, 12, 40], 0.3), fin: mix(col, WHITE3, 0.4), glass: [24, 120, 170],
        trim: [210, 205, 225], pod: [74, 70, 96], plate: [26, 20, 40], armor: mix(col, [60, 56, 80], 0.55) }[f.kind] || [36, 28, 54];
      const dif = Math.max(0, n[0] * Ln[0] + n[1] * Ln[1] + n[2] * Ln[2]);
      const hx = Ln[0] + toCam[0], hy = Ln[1] + toCam[1], hz = Ln[2] + toCam[2], hl = Math.hypot(hx, hy, hz);
      const spec = (f.kind === 'glass' ? 1.1 : 0.3) * Math.pow(Math.max(0, (n[0] * hx + n[1] * hy + n[2] * hz) / hl), f.kind === 'glass' ? 24 : 14);
      const lit = 0.38 + 0.75 * dif;
      const css = rgba(base.map(v => Math.min(255, v * lit + 255 * spec)), 1);
      g.fillStyle = css; g.strokeStyle = css; g.lineWidth = 0.8;
      g.beginPath(); for (const i of f.idx) g.lineTo(P[i][0], P[i][1]); g.closePath(); g.fill(); g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    for (const [u, v, w, r0] of M.noz) {
      const q = view(rot([u - 0.4, v, w]));
      const r = r0 * sc * (0.35 + 0.85 * Math.max(0, sy)) * (0.9 + Math.random() * 0.2);   // Heck zur Kamera: hell
      const gr = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], r);
      gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.4, rgba(mix(col, [41, 240, 255], 0.6), 0.7)); gr.addColorStop(1, 'rgba(255,43,214,0)');
      g.fillStyle = gr; g.fillRect(q[0] - r, q[1] - r, r * 2, r * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }

  function drawPylon(p) {
    const a = proj(p.x, p.y, 0);
    if (a[2] < 45 || a[2] > FAR) return;
    const b = proj(p.x, p.y, 30);
    if (a[0] < -20 || a[0] > W + 20) return;
    const fog = Math.max(0, Math.min(1, (a[2] - FOG0) / (FAR - FOG0)));
    const s = F / a[2];
    bctx.strokeStyle = rgba(mix([109, 77, 149], haze, fog), 1);
    bctx.lineWidth = Math.max(1, 2 * s);
    bctx.beginPath(); bctx.moveTo(a[0], a[1]); bctx.lineTo(b[0], b[1]); bctx.stroke();
    const r = Math.max(0.8, 2.6 * s);
    bctx.globalCompositeOperation = 'lighter';
    bctx.fillStyle = rgba(p.col, 0.35 * (1 - fog));
    bctx.beginPath(); bctx.arc(b[0], b[1], r * 1.6, 0, Math.PI * 2); bctx.fill();
    bctx.fillStyle = rgba([255, 255, 255], 0.9 * (1 - fog));
    bctx.beginPath(); bctx.arc(b[0], b[1], r * 0.8, 0, Math.PI * 2); bctx.fill();
    bctx.globalCompositeOperation = 'source-over';
  }

  function drawMine(m, t) {
    if (m.t > 0) return;
    const a = proj(m.x, m.y, 6);
    if (a[2] < 8 || a[2] > FAR) return;
    const s = F / a[2], fog = Math.max(0, Math.min(1, (a[2] - FOG0) / (FAR - FOG0)));
    const r = Math.max(1, 7 * s);
    bctx.fillStyle = rgba(mix([120, 118, 135], haze, fog), 1);
    bctx.strokeStyle = rgba(mix([40, 40, 50], haze, fog), 1); bctx.lineWidth = Math.max(1, 2 * s);
    bctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const an = k * Math.PI / 4 + t;
      bctx.moveTo(a[0] + Math.cos(an) * r * 0.8, a[1] + Math.sin(an) * r * 0.8);
      bctx.lineTo(a[0] + Math.cos(an) * r * 1.5, a[1] + Math.sin(an) * r * 1.5);
    }
    bctx.stroke();
    bctx.beginPath(); bctx.arc(a[0], a[1], r, 0, Math.PI * 2); bctx.fill();
    if (Math.floor(t * 3) % 2 === 0) {
      bctx.globalCompositeOperation = 'lighter';
      bctx.fillStyle = rgba([255, 40, 40], 0.9 * (1 - fog));
      bctx.beginPath(); bctx.arc(a[0], a[1] - r * 0.9, Math.max(1, r * 0.45), 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = rgba([255, 40, 40], 0.3 * (1 - fog));
      bctx.beginPath(); bctx.arc(a[0], a[1] - r * 0.9, r * 1.4, 0, Math.PI * 2); bctx.fill();
      bctx.globalCompositeOperation = 'source-over';
    }
  }

  // Start-Ziel-Tor: zwei Pfeiler mit Neonstreifen, Querträger mit Zielflagge und Lauflichtern, darunter die
  // Startampel. Countdown: drei rote Lampen gehen nacheinander an (3, 2, 1), bei „Los“ springen alle auf Grün und
  // das Tor blitzt auf; danach laufen grüne/farbige Lichter. rt = Rennzeit (negativ im Countdown).
  function drawGate(gt, t, rt) {
    const H1 = 100, ax = gt.a[0], ay = gt.a[1], bx = gt.b[0], by = gt.b[1];
    const gp = (u, h) => proj(ax + (bx - ax) * u, ay + (by - ay) * u, h);
    const c0 = gp(-0.04, 0), c1 = gp(1.04, 0);
    if (c0[2] < 8 || c1[2] < 8 || c0[2] > FAR) return;
    const fog = Math.max(0, Math.min(1, (Math.min(c0[2], c1[2]) - FOG0) / (FAR - FOG0)));
    const lit = 1 - fog;
    const pa = hex(world.pal.lampA), pb = hex(world.pal.lampB);
    const quad = (u0, u1, h0, h1, fill, stroke, lw) => {
      const p = [gp(u0, h0), gp(u1, h0), gp(u1, h1), gp(u0, h1)];
      bctx.beginPath(); bctx.moveTo(p[0][0], p[0][1]);
      for (let k = 1; k < 4; k++) bctx.lineTo(p[k][0], p[k][1]);
      bctx.closePath();
      if (fill) { bctx.fillStyle = fill; bctx.fill(); }
      if (stroke) { bctx.strokeStyle = stroke; bctx.lineWidth = lw || 1; bctx.stroke(); }
    };
    const sOf = (u, h) => F / gp(u, h)[2];
    const glow = (u, h, rw, col, a) => {          // weicher Lichtpunkt (additiv)
      const p = gp(u, h), r = Math.max(1, rw * F / p[2]);
      const g = bctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
      bctx.fillStyle = g; bctx.fillRect(p[0] - r, p[1] - r, r * 2, r * 2);
    };
    const pre = rt < -RULES_COUNT;                 // vor dem Countdown
    const count = rt >= -RULES_COUNT && rt < 0;
    const go = rt >= 0 && rt < 1.6 ? 1 - rt / 1.6 : 0;   // Abklingen des Startblitzes
    const RED = [255, 50, 70], GREEN = [60, 255, 140], AMBER = [255, 190, 60];
    const lw = Math.max(1, sOf(0.5, H1) * 1.4);
    const dark = rgba(mix([29, 18, 51], haze, fog), 1), darker = rgba(mix([14, 6, 26], haze, fog), 1);

    // Pfeiler
    for (const [u0, u1] of [[-0.05, 0.0], [1.0, 1.05]]) {
      quad(u0, u1, 0, H1 + 8, dark, rgba(mix([74, 56, 112], haze, fog), 1), lw);
      quad(u0 + 0.012, u1 - 0.012, 4, H1 - 18, darker);
    }
    // Querträger
    quad(-0.06, 1.06, H1 - 16, H1 + 10, darker, rgba(pa, lit), lw * 1.2);
    // Zielflagge unten am Träger
    const nC = 28;
    for (let k = 0; k < nC; k++) for (let r = 0; r < 2; r++) {
      if ((k + r) & 1) continue;
      quad(k / nC, (k + 1) / nC, H1 - 16 + r * 4, H1 - 12 + r * 4, rgba(mix([241, 236, 250], haze, fog), 1));
    }

    bctx.globalCompositeOperation = 'lighter';
    // Neonstreifen an den Pfeilern: im Countdown von unten nach oben füllen
    for (const u of [-0.025, 1.025]) {
      const n = 10;
      for (let k = 0; k < n; k++) {
        const h0 = 6 + k * (H1 - 26) / n, h1 = h0 + (H1 - 26) / n * 0.7;
        let col = pb, a = 0.25;
        if (count) { const f = (rt + RULES_COUNT) / RULES_COUNT; if (k / n < f) { col = RED; a = 0.9; } }
        else if (go > 0) { col = GREEN; a = 0.5 + 0.5 * go; }
        else if (!pre) { a = ((k - Math.floor(t * 12)) % n + n) % n < 3 ? 0.95 : 0.25; }
        quad(u - 0.005, u + 0.005, h0, h1, rgba(col, a * lit));
      }
    }
    // Lauflichter oben auf dem Träger
    const nL = 16;
    for (let k = 0; k < nL; k++) {
      const u = (k + 0.5) / nL;
      let col, a;
      if (count) { col = RED; a = (k + Math.floor(t * 10)) % 4 === 0 ? 0.95 : 0.25; }
      else if (go > 0) { col = GREEN; a = 0.6 + 0.4 * go; }
      else { col = (k + Math.floor(t * 4)) & 1 ? pa : pb; a = ((k - Math.floor(t * 8)) % nL + nL) % nL < 4 ? 1 : 0.35; }
      quad(u - 0.012, u + 0.012, H1 + 1, H1 + 6, rgba(col, a * lit));
    }
    bctx.globalCompositeOperation = 'source-over';

    // Ampelkasten in der Mitte unter dem Träger
    quad(0.47, 0.53, H1 - 20, H1 - 16, dark);
    quad(0.28, 0.72, H1 - 48, H1 - 19, darker, rgba(mix([74, 56, 112], haze, fog), 1), lw);
    quad(0.28, 0.72, H1 - 48, H1 - 45, rgba(mix([74, 56, 112], haze, fog), 1));
    quad(0.29, 0.71, H1 - 21, H1 - 19.5, rgba(pb, 0.8 * lit));
    const lamps = [0.36, 0.5, 0.64];
    for (let k = 0; k < 3; k++) {
      const u = lamps[k], h = H1 - 33, p = gp(u, h), r = Math.max(1, 7.5 * F / p[2]);
      let col = null, a = 0;
      if (count) { if (rt + RULES_COUNT >= k) { col = RED; a = 0.85 + 0.15 * Math.sin(t * 20); } }
      else if (rt >= 0) { col = GREEN; a = 1; }
      else if (pre) { col = AMBER; a = 0.25 + 0.2 * Math.sin(t * 3 + k); }
      // Gehäuse und Blende
      bctx.fillStyle = '#05010c';
      bctx.beginPath(); bctx.arc(p[0], p[1], r * 1.25, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = rgba(mix([74, 56, 112], haze, fog), 1);   // Blende oben
      bctx.beginPath(); bctx.arc(p[0], p[1], r * 1.32, Math.PI * 1.05, Math.PI * 1.95); bctx.arc(p[0], p[1] - r * 0.15, r * 1.1, Math.PI * 1.9, Math.PI * 1.1, true); bctx.fill();
      bctx.fillStyle = col ? rgba(mix(col, [20, 10, 30], 0.75), 1) : '#1a0d22';
      bctx.beginPath(); bctx.arc(p[0], p[1], r, 0, Math.PI * 2); bctx.fill();
      if (!col) continue;
      bctx.globalCompositeOperation = 'lighter';
      glow(u, h, 7.5 * (2.4 + 3 * go), col, 0.5 * a * lit);
      bctx.fillStyle = rgba(col, a);
      bctx.beginPath(); bctx.arc(p[0], p[1], r * 0.85, 0, Math.PI * 2); bctx.fill();
      bctx.fillStyle = rgba([255, 255, 255], 0.75 * a);
      bctx.beginPath(); bctx.arc(p[0] - r * 0.2, p[1] - r * 0.25, r * 0.35, 0, Math.PI * 2); bctx.fill();
      bctx.globalCompositeOperation = 'source-over';
    }
    // Startblitz: das ganze Tor leuchtet grün auf
    if (go > 0) {
      bctx.globalCompositeOperation = 'lighter';
      glow(0.5, H1 - 10, 90 * (1.4 - go * 0.4), GREEN, 0.35 * go * go * lit);
      quad(-0.06, 1.06, H1 - 16, H1 + 10, null, rgba([200, 255, 220], go * lit), lw * (1 + 2 * go));
      bctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---------- Bild ----------
  /**
   * view: { x, y, h, boost } Kamera-Ziel (eigener Gleiter), race, me (eigener Gleiter oder null), t Zeit (s)
   */
  function frame(race, view, me, t, tilt) {
    if (!W) resize();
    bake(race.track);
    if (!pano) {
      buildSky(race.track);
      world.pano = pano; world.sky = sky; world.skyKey = geoKey + ':' + skyGen;
    }
    const t0 = performance.now();
    const back = CAM_BACK * (1 + view.boost * 0.18);
    camHgt = CAM_H + Math.max(0, view.z || 0) * 0.9;
    cam.h = view.h; cam.fx = Math.cos(view.h); cam.fy = Math.sin(view.h);
    cam.x = view.x - cam.fx * back; cam.y = view.y - cam.fy * back;
    floor(cam.x, cam.y, cam.h);
    // Himmel
    bctx.drawImage(sky, 0, 0, W, HY + 1);
    const PW = pano.width;
    let off = (W / 2 - (((cam.h % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) * F) % PW;
    if (off > 0) off -= PW;
    for (let x = off; x < W; x += PW) bctx.drawImage(pano, Math.round(x), 0);
    bctx.fillStyle = world.pal.horizon; bctx.fillRect(0, HY, W, Math.max(1, RS >> 1));

    // Objekte nach Entfernung
    const items = [];
    for (const p of pylons) {
      const px = p.gate ? (p.a[0] + p.b[0]) / 2 : p.x, py = p.gate ? (p.a[1] + p.b[1]) / 2 : p.y;
      const z = (px - cam.x) * cam.fx + (py - cam.y) * cam.fy;
      if (z > 6 && z < FAR) items.push({ z, p });
    }
    for (const m of race.mines || []) {
      const z = (m.x - cam.x) * cam.fx + (m.y - cam.y) * cam.fy;
      if (z > 8 && z < FAR) items.push({ z, m });
    }
    for (const c of race.cars) {
      const z = (c.rx - cam.x) * cam.fx + (c.ry - cam.y) * cam.fy;
      if (z > 6 && z < FAR) items.push({ z, c });
    }
    for (const c of race.ghosts || []) {           // Geist im Zeitfahren (fährt durch alles hindurch)
      const z = (c.rx - cam.x) * cam.fx + (c.ry - cam.y) * cam.fy;
      if (z > 10 && z < FAR) items.push({ z, c });
    }
    items.sort((a, b) => b.z - a.z);
    tags.length = 0;
    for (const it of items) {
      if (it.m) drawMine(it.m, t);
      else if (it.p) { if (it.p.gate) drawGate(it.p, t, race.time); else drawPylon(it.p); }
      else {
        if (it.c.ghost) {
          // näher als ~60 Einheiten blendet er aus, damit er den eigenen Gleiter nicht verdeckt
          bctx.globalAlpha = 0.42 * Math.max(0, Math.min(1, (it.z - 20) / 50));
          if (bctx.globalAlpha > 0.02) drawCar(it.c, t, false);
          bctx.globalAlpha = 1;
          continue;
        }
        const tag = drawCar(it.c, t, it.c === me);
        if (tag && it.c !== me && it.c.human && it.z < 900) tags.push({ ...tag, c: it.c });
      }
    }

    // Rechenzeit messen, bei Bedarf Auflösung senken
    perfSum += performance.now() - t0;
    if (++perfN >= 90) {
      const avg = perfSum / perfN;
      perfSum = 0; perfN = 0;
      if (!pvMode && avg > BUDGET_MS && qi < QUALITY.length - 1) { perfQi = qi + 1; resize(); return; }
    }
    // Anzeige: hochskalieren, leicht neigen
    const cw = canvas.width, chh = canvas.height;
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    ctx.fillStyle = '#05010c'; ctx.fillRect(0, 0, cw, chh);
    ctx.translate(cw / 2, chh / 2);
    ctx.rotate(tilt);
    const sc = 1 + Math.abs(tilt) * 1.6;
    ctx.drawImage(buf, -cw / 2 * sc, -chh / 2 * sc, cw * sc, chh * sc);
    // Namen über Mitspielern
    const kx = cw * sc / W, ky = chh * sc / H;
    ctx.font = `700 ${Math.round(chh / 32)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    for (const g of tags) {
      ctx.fillStyle = g.c.color;
      ctx.shadowColor = '#000'; ctx.shadowBlur = 4;
      ctx.fillText(g.c.name, g.x * kx - cw / 2 * sc, g.y * ky - chh / 2 * sc);
    }
    ctx.restore();
  }

  /** Minikarte in ein eigenes Canvas (160 × 160). */
  function minimap(mc, race, me) {
    const g = mc.getContext('2d');
    g.clearRect(0, 0, mc.width, mc.height);
    if (!mini) return;
    g.drawImage(mini, 0, 0, mc.width, mc.height);
    const k = mc.width / 160, ms = 140 / race.track.size;
    for (const c of race.cars.slice().sort((a, b) => (a === me) - (b === me))) {
      const x = (10 + c.rx * ms) * k, y = (10 + c.ry * ms) * k;
      g.fillStyle = c.color;
      g.beginPath(); g.arc(x, y, (c === me ? 5 : 3.2) * k, 0, Math.PI * 2); g.fill();
      if (c === me) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * k; g.stroke(); }
    }
  }

  return { init, setTarget, resize, frame, prebake, isBaked, minimap, bake, loadImage, preview, get quality() { return { RS, W, H }; } };
})();
