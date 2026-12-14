// Mode-7-Darstellung: Boden zeilenweise aus einer vorgerechneten Streckentextur (mit Mip-Stufen), Nebel zum
// Horizont, Himmel mit Synthwave-Sonne und Skyline als 360°-Panorama, Leuchtpfosten und Gleiter als kleine
// 3D-Modelle. Gezeichnet wird in niedriger Auflösung (Puffer) und pixelig auf die Anzeige hochskaliert.
const Render = (() => {
  const CAM_H = 30, CAM_BACK = 62, FAR = 3000, FOG0 = 600;
  const TEX = 2048;                      // Texturgröße (Texel) für die ganze Welt
  const HAZE = [86, 22, 112];            // Nebelfarbe am Horizont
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

  // ---------- Größe ----------
  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    const aspect = r.width / Math.max(1, r.height);
    // nicht mehr Zeilen rechnen, als das Display hat
    qi = perfQi;
    while (qi < QUALITY.length - 1 && 240 * QUALITY[qi + 1] >= Math.min(canvas.width, canvas.height) * (aspect >= 1 ? 1 : 0.6)) qi++;
    RS = QUALITY[qi];
    if (aspect >= 1) { H = Math.round(240 * RS); W = Math.min(Math.round(560 * RS), Math.round(H * aspect)); }
    else { W = Math.round(300 * RS); H = Math.min(Math.round(640 * RS), Math.round(W / aspect)); }
    perfSum = 0; perfN = 0;
    buf.width = W; buf.height = H;
    F = Math.min(W * 0.62, H * 1.05);
    HY = Math.round(H * (aspect >= 1 ? 0.8 : 0.72) - CAM_H * F / CAM_BACK);
    img = bctx.createImageData(W, H);
    pix = new Uint32Array(img.data.buffer);
    pano = null;
    sky = null;
  }

  // ---------- Strecke backen ----------
  function bake(tr) {
    if (world && world.trackId === tr.id) return;
    const size = tr.size, s = TEX / size;
    const c = document.createElement('canvas');
    c.width = c.height = TEX;
    const g = c.getContext('2d');
    const R = Engine.rng(52375);
    g.scale(s, s);
    // Stadtboden: Blöcke mit Dächern, Straßen mit Cyan-Raster
    g.fillStyle = '#120820'; g.fillRect(0, 0, size, size);
    const BL = 256;
    for (let bx = 0; bx < size; bx += BL) {
      for (let by = 0; by < size; by += BL) {
        const cols = ['#1d0f33', '#221238', '#190c2c', '#25143f'];
        const split = R() < 0.5;
        const parts = split ? [[bx + 26, by + 26, BL / 2 - 34, BL - 52], [bx + BL / 2 + 8, by + 26, BL / 2 - 34, BL - 52]]
          : [[bx + 26, by + 26, BL - 52, BL - 52]];
        for (const [x, y, w, h] of parts) {
          g.fillStyle = cols[(R() * cols.length) | 0]; g.fillRect(x, y, w, h);
          g.strokeStyle = 'rgba(167,123,243,.18)'; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
          // Dachaufbauten und Lichter
          for (let k = 0; k < 3; k++) {
            g.fillStyle = 'rgba(10,4,20,.55)';
            g.fillRect(x + 12 + R() * (w - 50), y + 12 + R() * (h - 50), 14 + R() * 24, 14 + R() * 24);
          }
          for (let k = 0; k < 6; k++) {
            g.fillStyle = R() < 0.5 ? 'rgba(41,240,255,.8)' : R() < 0.5 ? 'rgba(255,43,214,.8)' : 'rgba(228,208,255,.7)';
            g.fillRect(x + 8 + R() * (w - 16), y + 8 + R() * (h - 16), 5, 5);
          }
        }
      }
    }
    g.strokeStyle = 'rgba(41,240,255,.28)'; g.lineWidth = 4;
    g.beginPath();
    for (let v = 0; v <= size; v += BL) { g.moveTo(v, 0); g.lineTo(v, size); g.moveTo(0, v); g.lineTo(size, v); }
    g.stroke();

    // Straße
    const path = new Path2D();
    path.moveTo(tr.X[0], tr.Y[0]);
    for (let i = 1; i < tr.n; i++) path.lineTo(tr.X[i], tr.Y[i]);
    path.closePath();
    const Wd = tr.width;
    g.lineJoin = 'round'; g.lineCap = 'round';
    const layer = (w, col) => { g.lineWidth = w; g.strokeStyle = col; g.stroke(path); };
    layer(Wd + 90, 'rgba(255,43,214,.10)');
    layer(Wd + 60, 'rgba(255,43,214,.14)');
    layer(Wd + 40, '#0b0516');
    layer(Wd + 24, MAG);
    layer(Wd + 14, '#3a0f5a');
    layer(Wd + 8, CYAN);
    layer(Wd, '#241640');
    // Querstreifen und Sprenkel (Tempogefühl)
    const at = (i, lat) => [tr.X[i] + tr.NX[i] * lat, tr.Y[i] + tr.NY[i] * lat];
    g.lineCap = 'butt';
    for (let i = 0; i < tr.n; i += 8) {
      const a = at(i, -Wd / 2 + 2), b = at(i, Wd / 2 - 2);
      g.strokeStyle = (i / 8) % 4 === 0 ? 'rgba(167,123,243,.20)' : 'rgba(167,123,243,.08)';
      g.lineWidth = (i / 8) % 4 === 0 ? 6 : 3;
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    for (let k = 0; k < tr.n * 3; k++) {
      const i = (R() * tr.n) | 0, p = at(i, (R() - 0.5) * (Wd - 10));
      g.fillStyle = R() < 0.5 ? 'rgba(10,4,20,.5)' : 'rgba(167,123,243,.18)';
      g.fillRect(p[0], p[1], 4, 4);
    }
    // Fahrbahnmarkierung
    g.strokeStyle = 'rgba(241,236,250,.32)'; g.lineWidth = 3;
    for (const lat of [-Wd / 6, Wd / 6]) {
      for (let i = 0; i < tr.n; i += 10) {
        const a = at(i, lat), b = at((i + 4) % tr.n, lat);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    // Box
    const p = tr.pit;
    g.fillStyle = 'rgba(46,196,182,.30)';
    g.beginPath();
    for (let i = p.i0; i <= p.i1; i++) { const q = at(i, p.lat0); g.lineTo(q[0], q[1]); }
    for (let i = p.i1; i >= p.i0; i--) { const q = at(i, p.lat1); g.lineTo(q[0], q[1]); }
    g.closePath(); g.fill();
    g.strokeStyle = '#2ec4b6'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(46,196,182,.75)'; g.lineWidth = 5;
    for (let i = p.i0 + 4; i < p.i1 - 2; i += 6) {
      const a = at(i, p.lat0 + 10), b = at(i + 3, p.lat1 - 8);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
    }
    // Beschleunigerfelder: gelbe Pfeile
    for (const d of tr.dash) {
      const i0 = d.i, i1 = (d.i + d.len) % tr.n;
      g.fillStyle = '#4a2a10';
      g.beginPath();
      for (const [i, l] of [[i0, d.lat - 22], [i1, d.lat - 22], [i1, d.lat + 22], [i0, d.lat + 22]]) { const q = at(i, l); g.lineTo(q[0], q[1]); }
      g.closePath(); g.fill();
      g.strokeStyle = '#f08a4b'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = '#f4b942'; g.lineWidth = 6; g.lineJoin = 'miter';
      for (let k = 0; k < 3; k++) {
        const ib = (d.i + k * 2) % tr.n, it = (ib + 2) % tr.n;
        const a = at(ib, d.lat - 16), m = at(it, d.lat), b = at(ib, d.lat + 16);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(m[0], m[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
      g.lineJoin = 'round';
    }
    // Startlinie (Schachbrett) und Startplätze
    const sq = 10, rows = 2, cols = Math.floor(Wd / sq);
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        g.fillStyle = (r + k) % 2 ? '#f1ecfa' : '#12081f';
        const lat = -Wd / 2 + k * sq, i = (r === 0 ? 0 : tr.n - 1);
        const a = at(i, lat), b = at(i, lat + sq), c2 = at((i + 1) % tr.n, lat + sq), d2 = at((i + 1) % tr.n, lat);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c2[0], c2[1]); g.lineTo(d2[0], d2[1]); g.fill();
      }
    }
    g.strokeStyle = 'rgba(241,236,250,.55)'; g.lineWidth = 3;
    for (let k = 0; k < 8; k++) {
      const row = k >> 1, side = k & 1 ? 1 : -1;
      const back = 40 + row * 46 + (k & 1) * 18 - 16;
      const i = (tr.n - Math.round(back / tr.step)) % tr.n;
      const a = at((i + 3) % tr.n, side * 34 - 12), b = at(i, side * 34 - 12), c2 = at(i, side * 34 + 12), d2 = at((i + 3) % tr.n, side * 34 + 12);
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c2[0], c2[1]); g.lineTo(d2[0], d2[1]); g.stroke();
    }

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
      levels.push({ size: sz, data, tile: (BL * s * sz / TEX) | 0, scale: s * sz / TEX });
      src = cv;
    }
    world = { trackId: tr.id, levels };

    // Leuchtpfosten
    pylons = [];
    for (let i = 0; i < tr.n; i += 24) {
      for (const sd of [-1, 1]) {
        const lat = sd * (Wd / 2 + 16);
        pylons.push({ x: tr.X[i] + tr.NX[i] * lat, y: tr.Y[i] + tr.NY[i] * lat, col: sd < 0 ? MAG : CYAN, gate: false });
      }
    }
    // Starttor
    const gl = at(4, -Wd / 2 - 18), gr = at(4, Wd / 2 + 18);
    pylons.push({ gate: true, a: gl, b: gr });

    // Minikarte
    mini = document.createElement('canvas');
    mini.width = mini.height = 160;
    const m = mini.getContext('2d'), ms = 140 / size;
    m.translate(10, 10); m.scale(ms, ms);
    m.lineJoin = 'round';
    m.strokeStyle = 'rgba(255,43,214,.5)'; m.lineWidth = Wd + 120; m.stroke(path);
    m.strokeStyle = '#f1ecfa'; m.lineWidth = Wd + 20; m.stroke(path);
    m.strokeStyle = '#2a1c45'; m.lineWidth = Wd - 30; m.stroke(path);
    const st = at(0, -Wd / 2), en = at(0, Wd / 2);
    m.strokeStyle = '#7bd389'; m.lineWidth = 90; m.beginPath(); m.moveTo(st[0], st[1]); m.lineTo(en[0], en[1]); m.stroke();
  }

  // ---------- Himmel ----------
  function buildSky() {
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

  // ---------- Boden ----------
  function floor(cx, cy, ch) {
    const fx = Math.cos(ch), fy = Math.sin(ch), rx = -fy, ry = fx;
    const L = world.levels;
    const hr = HAZE[0], hg = HAZE[1], hb = HAZE[2];
    const hazeC = 0xff000000 | (hb << 16) | (hg << 8) | hr;
    for (let y = HY + 1; y < H; y++) {
      const dy = y - HY, z = CAM_H * F / dy;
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
  function proj(x, y, w) {
    const dx = x - cam.x, dy = y - cam.y;
    const z = dx * cam.fx + dy * cam.fy;
    const xr = -dx * cam.fy + dy * cam.fx;
    return [W / 2 + xr * F / z, HY + (CAM_H - w) * F / z, z];
  }

  // Gleiter-Modell: [vorwärts, rechts, hoch]
  const MV = [
    [17, 0, 3], [7, -6, 2.5], [7, 6, 2.5], [-13, -9, 2], [-13, 9, 2], [-12, -7, 7], [-12, 7, 7], [-3, 0, 9],
    [6, -3, 5.5], [6, 3, 5.5],
    [2, -8, 3], [-7, -15, 3], [-14, -14, 3], [-12, -8, 3],
    [2, 8, 3], [-7, 15, 3], [-14, 14, 3], [-12, 8, 3],
  ];
  // [Punkte, Helligkeit, Art] Art: 0 Lack, 1 Glas, 2 dunkel, 3 Flügel
  const MF = [
    [[3, 5, 6, 4], 0.45, 4],
    [[10, 11, 12, 13], 0.75, 3], [[14, 15, 16, 17], 0.6, 3],
    [[0, 5, 3], 0.55, 0], [[0, 4, 6], 0.5, 0],
    [[0, 7, 5], 1.0, 0], [[0, 6, 7], 0.85, 0], [[5, 7, 6], 0.7, 0],
    [[8, 7, 9], 1, 1], [[0, 8, 9], 1.15, 1],
  ];

  function drawCar(c, t, isMe) {
    const col = hex(c.color);
    const h = c.rh, ch = Math.cos(h), sh = Math.sin(h);
    const roll = -(c.steer || 0) * 0.32, cr = Math.cos(roll), sr = Math.sin(roll);
    const bob = 1.5 + Math.sin(t * 7 + c.slot) * 0.6;
    const P = MV.map(([u, v, w]) => {
      const v2 = v * cr - (w - 3) * sr, w2 = v * sr + (w - 3) * cr + 3 + bob;
      return proj(c.rx + ch * u - sh * v2, c.ry + sh * u + ch * v2, w2);
    });
    if (P.some(p => p[2] < 4)) return null;
    const fog = Math.max(0, Math.min(1, (P[7][2] - FOG0) / (FAR - FOG0)));
    // Schatten
    const sp = [[16, 0], [-14, -14], [-14, 14]].map(([u, v]) => proj(c.rx + ch * u - sh * v, c.ry + sh * u + ch * v, 0));
    bctx.fillStyle = 'rgba(5,0,12,.45)';
    bctx.beginPath(); sp.forEach(p => bctx.lineTo(p[0], p[1])); bctx.fill();
    const faces = MF.map(([idx, sh2, kind]) => ({ idx, sh2, kind, z: idx.reduce((s, i) => s + P[i][2], 0) / idx.length }));
    faces.sort((a, b) => b.z - a.z);
    const edge = rgba(mix(mix(col, [255, 255, 255], 0.55), HAZE, fog), 1);
    for (const f of faces) {
      let base = f.kind === 1 ? [41, 200, 240] : f.kind === 2 ? [30, 16, 48] : f.kind === 3 ? mix(col, [20, 10, 40], 0.45) : f.kind === 4 ? mix(col, [20, 10, 40], 0.6) : col;
      base = mix(base.map(v => Math.min(255, v * f.sh2)), HAZE, fog);
      bctx.fillStyle = rgba(base, 1);
      bctx.beginPath();
      for (const i of f.idx) bctx.lineTo(P[i][0], P[i][1]);
      bctx.closePath(); bctx.fill();
      if (f.kind !== 2) { bctx.strokeStyle = edge; bctx.lineWidth = 0.6 * RS; bctx.stroke(); }
    }
    // Düse
    const rear = proj(c.rx - ch * 14, c.ry - sh * 14, 4.5 + bob);
    const boost = c.boostT > 0 || c.dashT > 0;
    const r = Math.max(1, (boost ? 7 : 3.6) * F / rear[2]) * (0.85 + Math.random() * 0.3);
    const gr = bctx.createRadialGradient(rear[0], rear[1], 0, rear[0], rear[1], r);
    gr.addColorStop(0, 'rgba(255,255,255,.95)');
    gr.addColorStop(0.35, boost ? 'rgba(255,190,90,.85)' : 'rgba(41,240,255,.8)');
    gr.addColorStop(1, 'rgba(255,43,214,0)');
    bctx.globalCompositeOperation = 'lighter';
    bctx.fillStyle = gr; bctx.fillRect(rear[0] - r, rear[1] - r, r * 2, r * 2);
    bctx.globalCompositeOperation = 'source-over';
    return { x: P[7][0], y: P[7][1] - 6, z: P[7][2] };
  }

  function drawPylon(p) {
    const a = proj(p.x, p.y, 0);
    if (a[2] < 45 || a[2] > FAR) return;
    const b = proj(p.x, p.y, 30);
    if (a[0] < -20 || a[0] > W + 20) return;
    const fog = Math.max(0, Math.min(1, (a[2] - FOG0) / (FAR - FOG0)));
    const s = F / a[2];
    bctx.strokeStyle = rgba(mix([109, 77, 149], HAZE, fog), 1);
    bctx.lineWidth = Math.max(1, 2 * s);
    bctx.beginPath(); bctx.moveTo(a[0], a[1]); bctx.lineTo(b[0], b[1]); bctx.stroke();
    const r = Math.max(0.8, 2.6 * s);
    bctx.globalCompositeOperation = 'lighter';
    bctx.fillStyle = p.col === MAG ? rgba([255, 43, 214], 0.35 * (1 - fog)) : rgba([41, 240, 255], 0.35 * (1 - fog));
    bctx.beginPath(); bctx.arc(b[0], b[1], r * 1.6, 0, Math.PI * 2); bctx.fill();
    bctx.fillStyle = rgba([255, 255, 255], 0.9 * (1 - fog));
    bctx.beginPath(); bctx.arc(b[0], b[1], r * 0.8, 0, Math.PI * 2); bctx.fill();
    bctx.globalCompositeOperation = 'source-over';
  }

  function drawGate(gt, t) {
    const H1 = 70;
    const a0 = proj(gt.a[0], gt.a[1], 0), a1 = proj(gt.a[0], gt.a[1], H1);
    const b0 = proj(gt.b[0], gt.b[1], 0), b1 = proj(gt.b[0], gt.b[1], H1);
    const a2 = proj(gt.a[0], gt.a[1], H1 - 16), b2 = proj(gt.b[0], gt.b[1], H1 - 16);
    if (a0[2] < 6 || b0[2] < 6 || a0[2] > FAR) return;
    const s = F / ((a0[2] + b0[2]) / 2);
    bctx.fillStyle = '#2a1c45';
    bctx.strokeStyle = CYAN; bctx.lineWidth = Math.max(1, s);
    for (const [p, q] of [[a0, a1], [b0, b1]]) {
      bctx.fillRect(p[0] - 3 * s, q[1], 6 * s, p[1] - q[1]);
      bctx.strokeRect(p[0] - 3 * s, q[1], 6 * s, p[1] - q[1]);
    }
    bctx.beginPath(); bctx.moveTo(a1[0], a1[1]); bctx.lineTo(b1[0], b1[1]); bctx.lineTo(b2[0], b2[1]); bctx.lineTo(a2[0], a2[1]); bctx.closePath();
    bctx.fillStyle = '#170a2a'; bctx.fill();
    bctx.strokeStyle = MAG; bctx.stroke();
    // Schachbrett-Lichter
    const n = 12;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const x = a1[0] + (b1[0] - a1[0]) * u, y = a1[1] + (b1[1] - a1[1]) * u + (a2[1] - a1[1]) * 0.5;
      const on = ((k + Math.floor(t * 4)) & 1) === 0;
      bctx.fillStyle = on ? MAG : CYAN;
      bctx.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
    }
  }

  // ---------- Bild ----------
  /**
   * view: { x, y, h, boost } Kamera-Ziel (eigener Gleiter), race, me (eigener Gleiter oder null), t Zeit (s)
   */
  function frame(race, view, me, t, tilt) {
    if (!W) resize();
    bake(race.track);
    if (!pano) buildSky();
    const t0 = performance.now();
    const back = CAM_BACK * (1 + view.boost * 0.18);
    cam.h = view.h; cam.fx = Math.cos(view.h); cam.fy = Math.sin(view.h);
    cam.x = view.x - cam.fx * back; cam.y = view.y - cam.fy * back;
    floor(cam.x, cam.y, cam.h);
    // Himmel
    bctx.drawImage(sky, 0, 0, W, HY + 1);
    const PW = pano.width;
    let off = (W / 2 - (((cam.h % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) * F) % PW;
    if (off > 0) off -= PW;
    for (let x = off; x < W; x += PW) bctx.drawImage(pano, Math.round(x), 0);
    bctx.fillStyle = 'rgba(255,90,220,.75)'; bctx.fillRect(0, HY, W, 1);

    // Objekte nach Entfernung
    const items = [];
    for (const p of pylons) {
      const px = p.gate ? (p.a[0] + p.b[0]) / 2 : p.x, py = p.gate ? (p.a[1] + p.b[1]) / 2 : p.y;
      const z = (px - cam.x) * cam.fx + (py - cam.y) * cam.fy;
      if (z > 6 && z < FAR) items.push({ z, p });
    }
    for (const c of race.cars) {
      const z = (c.rx - cam.x) * cam.fx + (c.ry - cam.y) * cam.fy;
      if (z > 6 && z < FAR) items.push({ z, c });
    }
    items.sort((a, b) => b.z - a.z);
    tags.length = 0;
    for (const it of items) {
      if (it.p) { if (it.p.gate) drawGate(it.p, t); else drawPylon(it.p); }
      else {
        const tag = drawCar(it.c, t, it.c === me);
        if (tag && it.c !== me && it.c.human && it.z < 900) tags.push({ ...tag, c: it.c });
      }
    }

    // Rechenzeit messen, bei Bedarf Auflösung senken
    perfSum += performance.now() - t0;
    if (++perfN >= 90) {
      const avg = perfSum / perfN;
      perfSum = 0; perfN = 0;
      if (avg > BUDGET_MS && qi < QUALITY.length - 1) { perfQi = qi + 1; resize(); return; }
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

  return { init, resize, frame, minimap, bake, get quality() { return { RS, W, H }; } };
})();
