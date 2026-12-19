// Grußvideo „Alles Gute zum 40.“ als 3D-Retro-Demo (wie aus der Demoszene): niedrige Auflösung (320×180, grob
// hochskaliert), Sternenflug, Punktkugel, die zur 3D-„40“ wird, Synthwave-Abfahrt mit Neon-Gitter und Fahrer,
// rotierende Voxel-„40“ auf Plasma mit Feuerwerk, dazu Copper-Balken, Chrom-Schrift und Sinus-Laufschrift.
// Das Bild läuft im Takt der Musik (Music.start('demo'): „Happy Birthday“ als Chiptune-Walzer).
const Demo = (() => {
  const W = 320, H = 180;
  let cv = null, c = null, raf = 0, open = false, t0 = 0, lastT = 0, txt = null, onClose = null;
  const TAU = Math.PI * 2;
  const R = (a, b) => a + Math.random() * (b - a);
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const FONT = s => `900 ${s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

  // ---------- Hilfen ----------
  /** Pixel einer Schrift als Punkte (Mitte 0,0; Breite auf 1 normiert). */
  function glyph(text, w, h, size, step = 1) {
    const o = document.createElement('canvas');
    o.width = w; o.height = h;
    const g = o.getContext('2d');
    g.fillStyle = '#fff'; g.font = FONT(size); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
    const d = g.getImageData(0, 0, w, h).data, pts = [];
    let x0 = w, x1 = 0;
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      if (d[(y * w + x) * 4 + 3] > 128) { pts.push([x, y]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    }
    const cx = (x0 + x1) / 2, sc = 1 / Math.max(1, x1 - x0);
    return { pts: pts.map(([x, y]) => [(x - cx) * sc, (y - h / 2) * sc]), grid: pts, w, h };
  }

  // Sterne
  const stars = Array.from({ length: 220 }, () => ({ x: R(-1, 1), y: R(-1, 1), z: R(0.05, 1) }));
  function drawStars(dt, speed) {
    for (const s of stars) {
      s.z -= dt * speed;
      if (s.z <= 0.03) { s.x = R(-1, 1); s.y = R(-1, 1); s.z = 1; }
      const sx = W / 2 + s.x / s.z * 60, sy = H / 2 + s.y / s.z * 60;
      if (sx < 0 || sx >= W || sy < 0 || sy >= H) continue;
      const b = 1 - s.z, sz = b > 0.8 ? 2 : 1;
      c.fillStyle = `rgba(241,236,250,${0.25 + b * 0.75})`;
      c.fillRect(sx | 0, sy | 0, sz, sz);
      if (speed > 1.2 && b > 0.5) {   // Warp-Streifen
        const px = W / 2 + s.x / (s.z + 0.04) * 60, py = H / 2 + s.y / (s.z + 0.04) * 60;
        c.strokeStyle = `rgba(167,123,243,${b * 0.6})`; c.lineWidth = 1;
        c.beginPath(); c.moveTo(px, py); c.lineTo(sx, sy); c.stroke();
      }
    }
  }

  /** Copper-Balken: waagerechte Farbverläufe, die auf und ab schwingen. */
  function copper(T, y0, span, n = 6) {
    const cols = ['#e8577e', '#f4b942', '#7bd389', '#2ec4b6', '#4d8ef0', '#a77bf3'];
    for (let i = 0; i < n; i++) {
      const y = y0 + span / 2 + Math.sin(T * 2.2 + i * 0.55) * span / 2;
      const g = c.createLinearGradient(0, y - 5, 0, y + 5);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, cols[i % cols.length]); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, y - 5, W, 10);
    }
  }

  /** Chrom-Schrift im 80er-Stil, Buchstaben einzeln (Wackeln, Einflug), mit Tiefe. */
  function chrome(text, cx, y, size, T, opt = {}) {
    c.font = FONT(size); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    const ws = [...text].map(ch => c.measureText(ch).width), total = ws.reduce((a, b) => a + b, 0);
    let x = cx - total / 2;
    const depth = opt.depth ?? Math.max(2, size / 8);
    [...text].forEach((ch, i) => {
      let yy = y;
      if (opt.wave) yy += Math.sin(T * opt.wave + i * 0.6) * (opt.amp ?? 3);
      if (opt.drop != null) {   // fällt Buchstabe für Buchstabe von oben ein und federt nach
        const k = opt.drop - i * 0.07;
        if (k < 0) { x += ws[i]; return; }
        yy -= Math.max(0, 1 - k * 2.2) * 90 * Math.abs(Math.cos(k * 9)) * Math.exp(-k * 1.5);
      }
      for (let d = depth; d > 0; d--) { c.fillStyle = d === depth ? '#150d26' : '#3a2160'; c.fillText(ch, x + d * 0.6, yy + d * 0.8); }
      const g = c.createLinearGradient(0, yy - size * 0.78, 0, yy + 1);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.42, '#9fd8f2'); g.addColorStop(0.5, '#2a1c45');
      g.addColorStop(0.56, '#e8577e'); g.addColorStop(1, '#f4b942');
      c.fillStyle = g; c.fillText(ch, x, yy);
      x += ws[i];
    });
  }

  /** Sinus-Laufschrift unten. */
  let scrollW = 0;
  function scroller(T) {
    c.font = FONT(16); c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    if (!scrollW) scrollW = c.measureText(txt.scroll).width;
    let x = W - (T * 62) % (scrollW + W);
    for (const ch of txt.scroll) {
      const w = c.measureText(ch).width;
      if (x > -20 && x < W + 4) {
        const y = 168 + Math.sin(x * 0.035 + T * 3.5) * 6;
        c.fillStyle = '#150d26'; c.fillText(ch, x + 1.5, y + 1.5);
        c.fillStyle = `hsl(${(x * 1.2 + T * 120) % 360},90%,68%)`; c.fillText(ch, x, y);
      }
      x += w;
    }
  }

  // ---------- Szene 1: Punktkugel wird zur 3D-„40“ ----------
  let dots = null;
  function makeDots() {
    const g = glyph('40', 72, 44, 42, 1), N = g.pts.length * 2, out = [];
    g.pts.forEach(([x, y], i) => {
      for (const z of [-0.1, 0.1]) out.push({ t: [x * 3.0, y * 3.0, z], s: null, k: out.length });
    });
    out.forEach((p, i) => {   // Fibonacci-Kugel
      const yy = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - yy * yy), a = i * 2.399963;
      p.s = [Math.cos(a) * r * 1.1, yy * 1.1, Math.sin(a) * r * 1.1];
    });
    return out;
  }
  function scene40(u, T, dt) {
    c.fillStyle = '#0a0414'; c.fillRect(0, 0, W, H);
    drawStars(dt, 0.25);
    copper(T, 4, 30);
    if (!dots) dots = makeDots();
    const m = smooth(1.5, 3.6, u), boom = smooth(9.2, 10.6, u);
    // dreht sich während der Verwandlung und kommt genau von vorn zur Ruhe, dann sanftes Hin- und Herschwenken
    const ay = u < 3.6 ? (3.6 - u) * (3.6 - u) * 0.9 : Math.sin((u - 3.6) * 1.1) * 0.6, ax = Math.sin(u * 0.7) * 0.22;
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const pr = [];
    for (const p of dots) {
      let x = p.s[0] + (p.t[0] - p.s[0]) * m, y = p.s[1] + (p.t[1] - p.s[1]) * m, z = p.s[2] + (p.t[2] - p.s[2]) * m;
      if (boom > 0) { const k = 1 + boom * 2.5; x *= k; y *= k; z *= k; }
      const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
      const y1 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
      const f = 165 / (z2 + 3.4);
      pr.push([W / 2 + x1 * f, 96 + y1 * f, z2, p.k]);
    }
    pr.sort((a, b) => b[2] - a[2]);
    for (const [x, y, z, k] of pr) {
      const b = clamp01(0.75 - z * 0.45);
      c.fillStyle = `hsla(${(k * 1.3 + T * 60) % 360},85%,${35 + b * 40}%,${1 - boom})`;
      c.fillRect(x | 0, y | 0, 2, 2);
    }
    chrome(txt.title, W / 2, 30, 22, T, { drop: u - 0.4, wave: 3, amp: 2 });
  }

  // ---------- Szene 2: Synthwave-Abfahrt ----------
  const peaks = Array.from({ length: 14 }, (_, i) => [i * 28 - 20, 92 - R(6, 20)]);
  function sceneDownhill(u, T, dt) {
    const sky = c.createLinearGradient(0, 0, 0, 100);
    sky.addColorStop(0, '#0a0414'); sky.addColorStop(0.6, '#2a1c45'); sky.addColorStop(1, '#8a2a5a');
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    drawStars(dt, 0.08);
    c.save();
    c.translate(W / 2, H / 2); c.rotate(0.16); c.translate(-W / 2, -H / 2);   // alles geht nach rechts bergab
    const hy = 92;
    // Sonne mit Streifen
    const sun = c.createLinearGradient(0, hy - 46, 0, hy);
    sun.addColorStop(0, '#f4b942'); sun.addColorStop(1, '#e8577e');
    c.fillStyle = sun; c.beginPath(); c.arc(214, hy, 40, Math.PI, TAU); c.fill();
    for (let k = 0; k < 6; k++) {
      const y = hy - 4 - ((k * 7 + T * 8) % 40);
      c.fillStyle = '#4a1c45'; c.fillRect(170, y, 90, 1 + (hy - y) * 0.06);
    }
    // Drahtgitter-Berge
    c.beginPath(); c.moveTo(-40, hy);
    for (const [x, y] of peaks) c.lineTo(x, y);
    c.lineTo(W + 40, hy); c.closePath();
    c.fillStyle = '#1c1230'; c.fill();
    c.strokeStyle = '#2ec4b6'; c.lineWidth = 1; c.stroke();
    for (const [x, y] of peaks) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + 10, hy); c.stroke(); }
    // Neon-Gitter, rast auf uns zu
    c.fillStyle = '#150d26'; c.fillRect(-60, hy, W + 120, H);
    c.strokeStyle = '#e8577e'; c.shadowColor = '#e8577e'; c.shadowBlur = 4;
    const fr = (T * 3) % 1;
    for (let i = 0; i < 18; i++) {
      const d = i + 1 - fr, y = hy + 70 / d;
      if (y > H + 40) continue;
      c.globalAlpha = clamp01(1.4 - d * 0.08);
      c.beginPath(); c.moveTo(-60, y); c.lineTo(W + 60, y); c.stroke();
    }
    c.globalAlpha = 1;
    for (let j = -14; j <= 14; j++) { c.beginPath(); c.moveTo(W / 2 + j * 7, hy); c.lineTo(W / 2 + j * 70, H + 60); c.stroke(); }
    c.shadowBlur = 0;
    // Weg im Vordergrund mit Buckeln, darauf der Fahrer
    const off = T * 140, gy = x => 146 + Math.sin((x + off) * 0.045) * 4 + Math.sin((x + off) * 0.013) * 5;
    c.beginPath(); c.moveTo(-60, H + 60);
    for (let x = -60; x <= W + 60; x += 4) c.lineTo(x, gy(x));
    c.lineTo(W + 60, H + 60); c.closePath();
    c.fillStyle = '#1c1230'; c.fill();
    c.strokeStyle = '#7bd389'; c.shadowColor = '#7bd389'; c.shadowBlur = 5; c.lineWidth = 2; c.stroke();
    c.shadowBlur = 0; c.lineWidth = 1;
    // Fahrtwind
    for (let i = 0; i < 9; i++) {
      const x = W + 40 - ((T * 420 + i * 97) % (W + 120)), y = 60 + (i * 37) % 80;
      c.strokeStyle = 'rgba(241,236,250,.35)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 26, y); c.stroke();
    }
    // Fahrer: alle 2,7 s ein Sprung
    const bx = 120, ph = (u % 2.7) / 2.7, air = ph > 0.55 ? Math.sin((ph - 0.55) / 0.45 * Math.PI) : 0;
    const by = (gy(bx - 12) + gy(bx + 12)) / 2 - air * 26;
    const ang = Math.atan2(gy(bx + 12) - gy(bx - 12), 24) - air * 0.35 * Math.sin((ph - 0.55) / 0.45 * Math.PI * 2);
    rider(bx, by, ang, T);
    c.restore();
    chrome(txt.downhill, W / 2, 36, 34, T, { wave: 5, amp: 4, depth: 6 });
    if (Math.floor(T * 2.5) % 2) { c.font = FONT(10); c.textAlign = 'center'; c.fillStyle = '#f4b942'; c.fillText(txt.edition, W / 2, 50); }
  }
  /** Neon-Fahrer seitlich: Räder, Rahmen, Körper, Helm, lange braune Haare im Wind. */
  function rider(x, y, a, T) {
    c.save(); c.translate(x, y); c.rotate(a);
    const L = (pts, col, w = 2) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p); c.stroke(); };
    c.shadowBlur = 5;
    for (const wx of [-12, 12]) {
      c.shadowColor = '#2ec4b6'; c.strokeStyle = '#2ec4b6'; c.lineWidth = 2;
      c.beginPath(); c.arc(wx, -8, 8, 0, TAU); c.stroke();
      const sp = T * 20;
      L([[wx + Math.cos(sp) * 7, -8 + Math.sin(sp) * 7], [wx - Math.cos(sp) * 7, -8 - Math.sin(sp) * 7]], '#2ec4b6', 1);
    }
    c.shadowColor = '#7bd389';
    L([[-12, -8], [-1, -9], [-4, -20], [-12, -8]], '#7bd389');
    L([[-4, -20], [9, -20], [-1, -9]], '#7bd389');
    L([[9, -20], [12, -8]], '#7bd389');
    L([[9, -20], [8, -25]], '#cfc6e0');
    c.shadowColor = '#e8577e';
    L([[-5, -21], [1, -32]], '#e8577e', 5);   // Rumpf
    L([[1, -31], [8, -25]], '#f2c6a0', 2);    // Arm
    L([[-4, -21], [2, -15], [-1, -9]], '#574384', 3);   // Bein
    c.shadowBlur = 0;
    // Haare wehen nach hinten
    for (let k = 0; k < 3; k++) {
      const w = Math.sin(T * 14 + k) * 1.5;
      L([[0, -37 + k], [-6, -36 + k + w], [-12 - k, -35 + k - w]], k ? '#7a4a26' : '#5a341a', 2);
    }
    c.fillStyle = '#f2c6a0'; c.beginPath(); c.arc(2, -36, 3.2, 0, TAU); c.fill();
    c.fillStyle = '#f4b942'; c.beginPath(); c.arc(2, -37, 4, Math.PI, TAU); c.fill();
    c.restore();
  }

  // ---------- Szene 3: Voxel-„40“ auf Plasma, Feuerwerk ----------
  let vox = null, plasma = null, pal = null;
  function makeVox() {
    const g = glyph('40', 22, 14, 13, 1), set = new Set(g.grid.map(([x, y]) => x + ',' + y));
    let x0 = 99, x1 = 0, y0 = 99, y1 = 0;
    for (const [x, y] of g.grid) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const s = 2.6 / (x1 - x0 + 1), faces = [];
    const F = [[[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]],
      [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]],
      [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]]];
    for (const [gx, gy] of g.grid) for (const [n, q] of F) {
      if (n[2] === 0 && set.has((gx + n[0]) + ',' + (gy + n[1]))) continue;   // innen liegende Seiten weglassen
      const ox = gx - (x0 + x1 + 1) / 2, oy = gy - (y0 + y1 + 1) / 2, oz = -0.5;
      faces.push({ n, v: q.map(([a, b, d]) => [(ox + a) * s, (oy + b) * s, (oz + d) * s * 1.6]), hue: (gx - x0) / (x1 - x0 + 1) });
    }
    return faces;
  }
  function makePlasma() {
    const o = document.createElement('canvas'); o.width = 80; o.height = 45;
    pal = [];
    for (let i = 0; i < 256; i++) {
      const a = i / 256 * TAU;
      pal.push([28 + 30 * (0.5 + 0.5 * Math.sin(a)), 14 + 22 * (0.5 + 0.5 * Math.sin(a + 2)), 48 + 50 * (0.5 + 0.5 * Math.sin(a + 4))]);
    }
    return { o, g: o.getContext('2d'), img: o.getContext('2d').createImageData(80, 45) };
  }
  let sparks = [], nextBurst = 0;
  function sceneVoxel(u, T, dt) {
    if (!plasma) plasma = makePlasma();
    const d = plasma.img.data;
    for (let y = 0; y < 45; y++) for (let x = 0; x < 80; x++) {
      const v = Math.sin(x * 0.13 + T) + Math.sin(y * 0.17 + T * 1.3) + Math.sin((x + y) * 0.09 + T * 0.7) + Math.sin(Math.hypot(x - 40, y - 22) * 0.22 - T * 2);
      const p = pal[((v + 4) * 32 + T * 40) & 255], k = (y * 80 + x) * 4;
      d[k] = p[0]; d[k + 1] = p[1]; d[k + 2] = p[2]; d[k + 3] = 255;
    }
    plasma.g.putImageData(plasma.img, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(plasma.o, 0, 0, W, H);
    if (!vox) vox = makeVox();
    const ay = T * 1.1, ax = Math.sin(T * 0.8) * 0.35, cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const rot = ([x, y, z]) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1, y * cx - z1 * sx, y * sx + z1 * cx + 4.2]; };
    const Lt = [-0.45, -0.6, -0.66], list = [];
    const scale = 1 + Math.sin(u * 3.2) * 0.05 * smooth(0, 1, u);
    for (const f of vox) {
      const n = rot(f.n); n[2] -= 4.2;
      const vs = f.v.map(p => rot([p[0] * scale, p[1] * scale, p[2] * scale]));
      const cz = (vs[0][2] + vs[2][2]) / 2;
      const mid = [(vs[0][0] + vs[2][0]) / 2, (vs[0][1] + vs[2][1]) / 2, cz];
      if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] >= 0) continue;   // Rückseite
      const b = 0.3 + 0.7 * Math.max(0, n[0] * Lt[0] + n[1] * Lt[1] + n[2] * Lt[2]);
      list.push({ vs, cz, b, hue: f.hue });
    }
    list.sort((a, b) => b.cz - a.cz);
    for (const q of list) {
      c.beginPath();
      q.vs.forEach(([x, y, z], i) => { const f = 165 / z, px = W / 2 + x * f, py = 92 + y * f; i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.closePath();
      c.fillStyle = `hsl(${(q.hue * 300 + T * 50) % 360},75%,${18 + q.b * 52}%)`; c.fill();
      c.strokeStyle = 'rgba(21,13,38,.5)'; c.lineWidth = 0.5; c.stroke();
    }
    // Feuerwerk (zum Ende hin mehr)
    if (u > nextBurst || u < nextBurst - 20) {
      nextBurst = u + (u > 6.5 ? R(0.15, 0.35) : R(0.6, 1.1));
      const x = R(30, W - 30), y = R(20, 90), col = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#2ec4b6'][Math.random() * 6 | 0];
      for (let i = 0; i < 40; i++) { const a = R(0, TAU), v = R(20, 60); sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: R(0.8, 1.4), col }); }
    }
    for (const s of sparks) { s.vy += 40 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.l -= dt; }
    sparks = sparks.filter(s => s.l > 0);
    for (const s of sparks) { c.globalAlpha = clamp01(s.l); c.fillStyle = s.col; c.fillRect(s.x | 0, s.y | 0, 2, 2); }
    c.globalAlpha = 1;
    const which = Math.floor(u / 2.7) % 2;
    chrome(which ? txt.downhill : txt.title, W / 2, 30, which ? 30 : 22, T, { wave: 4, amp: 3 });
  }

  // ---------- Vorspann ----------
  function sceneIntro(u, T, dt) {
    c.fillStyle = '#05020a'; c.fillRect(0, 0, W, H);
    drawStars(dt, 0.3 + smooth(2.8, 4.4, u) * 2.2);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    const type = (s, y, size, t1, col) => {
      const n = Math.max(0, Math.min(s.length, Math.floor((u - t1) * 14)));
      if (!n) return;
      c.font = FONT(size); c.fillStyle = col;
      c.fillText(s.slice(0, n) + (n < s.length && Math.floor(u * 8) % 2 ? '_' : ''), W / 2, y);
    };
    type('GAMEFRENS', 82, 20, 0.6, '#7bd389');
    type(txt.presents, 104, 10, 1.6, '#a99bc4');
    if (u > 4.2) { c.fillStyle = `rgba(255,255,255,${smooth(4.2, 4.8, u)})`; c.fillRect(0, 0, W, H); }
  }

  // ---------- Ablauf ----------
  function frame(now) {
    if (!open) return;
    raf = requestAnimationFrame(frame);
    const el = Music.elapsed();
    const T = el != null ? Math.max(0, el) : (now - t0) / 1000;
    const dt = Math.min(0.05, Math.max(0, T - lastT)) || 1 / 60;
    lastT = T;
    const tm = Music.demoTiming(), seg = tm.loop / 3;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    let u, sc;
    if (T < tm.intro) { sc = 0; u = T; }
    else { const k = (T - tm.intro) % tm.loop; sc = 1 + Math.floor(k / seg); u = k % seg; }
    if (sc === 0) sceneIntro(u, T, dt);
    else if (sc === 1) scene40(u, T, dt);
    else if (sc === 2) sceneDownhill(u, T, dt);
    else sceneVoxel(u, T, dt);
    if (sc > 0) {
      scroller(T);
      const len = sc === 0 ? tm.intro : seg, f = Math.min(1, u / 0.3, (len - u) / 0.3);   // Blende
      if (f < 1) { c.fillStyle = sc === 1 && u < 0.3 ? `rgba(255,255,255,${1 - f})` : `rgba(5,2,10,${1 - f})`; c.fillRect(0, 0, W, H); }
    }
    // Rasterzeilen wie am Röhrenbildschirm
    c.fillStyle = 'rgba(0,0,0,.18)';
    for (let y = 1; y < H; y += 2) c.fillRect(0, y, W, 1);
  }

  /** Grußvideo öffnen. texts: {title, downhill, edition, presents, scroll}; close: wird beim Schließen gerufen. */
  function start(canvas, texts, close) {
    cv = canvas; c = cv.getContext('2d'); txt = texts; onClose = close; scrollW = 0;
    cv.width = W; cv.height = H;
    open = true; t0 = performance.now(); lastT = 0; sparks = []; nextBurst = 0;
    Music.start('demo');
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!open) return;
    open = false;
    cancelAnimationFrame(raf);
    Music.stop();
    if (onClose) onClose();
  }

  return { start, stop, get open() { return open; }, W, H };
})();
