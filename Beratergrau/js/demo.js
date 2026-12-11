// Grußdemo „10 Jahre Die Unternehmensberater“
// Software-3D in Canvas 2D (640×360, hochskaliert auf 1280×720), Oldschool-Effekte, Pixelschrift.
(() => {
  'use strict';

  const W = 640, H = 360, OW = 1280, OH = 720, END = 84, FOV = 1.2;
  const NEAR = 0.25, FOG0 = 260, FOG1 = 1150, FAR = 1250;
  const ROOF = 150, FZ = 1500; // Dach des Finalhauses (Höhe, Mitte z)

  const out = document.getElementById('screen');
  const octx = out.getContext('2d');
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const buf = mk(W, H), g = buf.getContext('2d');
  const small = mk(320, 180), sctx = small.getContext('2d');
  const simg = sctx.createImageData(320, 180), s32 = new Uint32Array(simg.data.buffer);

  // ---------- Hilfen ----------
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = k => { k = clamp(k); return k * k * (3 - 2 * k); };
  const backOut = k => { k = clamp(k); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  const rgb = c => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
  const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(a, b = 0) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  const MAG = [83, 142, 215], CYAN = [162, 187, 207], WHITE = [236, 242, 250], LAV = [190, 213, 240];
  const FOGC = [48, 58, 72];

  // ---------- Logo (Vektor, siehe logo.svg) ----------
  const P_SHIRT = new Path2D('M17.6 6.4 L20.6 3.4 H31 L33.4 6.6 V24 L30.6 31 H22.4 L18.6 24 Z');
  const P_BODY = new Path2D('M4 10.2 L18.5 5.3 V17 L20 24 L22.6 31.5 H30.4 L33 24 V6.2 L46.2 13 V36.8 L26 52.6 L4 36.2 Z ' +
    'M20.4 3 H31 L28 6.6 L26 8 L24.2 6.6 Z M22.2 8.8 H28.8 L27.1 11.6 L29.2 15.2 L29.9 31.5 H23 L23.1 15.2 L24.7 11.6 Z');
  function drawLogo(ctx, cx, cy, h, o = {}) {
    const s = h / 53;
    ctx.save();
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.translate(cx, cy); ctx.scale(s * (o.sx ?? 1), s); ctx.translate(-26, -27.5);
    ctx.lineJoin = 'round';
    if (o.glow) { ctx.shadowColor = '#538ed7'; ctx.shadowBlur = o.glow; }
    ctx.fillStyle = '#15191f'; ctx.fill(P_BODY);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ecf2fa'; ctx.fill(P_SHIRT);
    ctx.fillStyle = '#15191f'; ctx.fill(P_BODY);
    if (o.glow) { ctx.shadowColor = '#a2bbcf'; ctx.shadowBlur = o.glow * 0.4; }
    ctx.strokeStyle = '#a2bbcf'; ctx.lineWidth = o.line ?? 0.7; ctx.stroke(P_BODY);
    ctx.restore();
  }

  // ---------- Pixelschrift 5×7 ----------
  const GLYPHS = {
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
    C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
    E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
    I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
    K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
    O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
    Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
    U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
    W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
    'Ä': '01010 00000 01110 10001 11111 10001 10001', 'Ö': '01010 00000 01110 10001 10001 10001 01110',
    'Ü': '01010 00000 10001 10001 10001 10001 01110', 'ß': '01110 10001 10001 10110 10001 10001 10110',
    0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
    2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
    4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
    6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
    8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
    '!': '00100 00100 00100 00100 00100 00000 00100', '.': '00000 00000 00000 00000 00000 01100 01100',
    ',': '00000 00000 00000 00000 01100 00100 01000', '-': '00000 00000 00000 11111 00000 00000 00000',
    ':': '00000 01100 01100 00000 01100 01100 00000', "'": '00100 00100 01000 00000 00000 00000 00000',
    '?': '01110 10001 00001 00010 00100 00000 00100', '*': '00000 00100 10101 01110 10101 00100 00000',
    '+': '00000 00100 00100 11111 00100 00100 00000', '/': '00001 00010 00010 00100 01000 01000 10000',
    '&': '01100 10010 10100 01000 10101 10010 01101', '♥': '00000 01010 11111 11111 01110 00100 00000',
    '_': '00000 00000 00000 00000 00000 00000 11111',
  };
  const FONT = {};
  for (const k in GLYPHS) FONT[k] = GLYPHS[k].split(' ').map(r => parseInt(r, 2));
  const GRADS = {
    cm: [[0, '#a2bbcf'], [0.5, '#ecf2fa'], [1, '#538ed7']],
    mag: [[0, '#dee9f7'], [0.45, '#538ed7'], [1, '#225492']],
    cyan: [[0, '#d9e4ec'], [0.5, '#a2bbcf'], [1, '#2a65ae']],
    chrome: [[0, '#ffffff'], [0.45, '#cedce6'], [0.5, '#2a558a'], [0.7, '#538ed7'], [1, '#dee9f7']],
  };
  const tcache = new Map();
  function textCanvas(str, scale, grad) {
    const key = str + '|' + scale + '|' + grad;
    let c = tcache.get(key);
    if (c) return c;
    const chars = [...str], cw = 6 * scale, w = Math.max(1, chars.length * cw), h = 7 * scale, sh = Math.ceil(scale / 2);
    const mask = mk(w, h), m = mask.getContext('2d');
    m.fillStyle = '#ffffff';
    chars.forEach((ch, i) => {
      const gl = FONT[ch];
      if (!gl) return;
      for (let r = 0; r < 7; r++) for (let cc = 0; cc < 5; cc++)
        if (gl[r] & (16 >> cc)) m.fillRect(i * cw + cc * scale, r * scale, scale, scale);
    });
    const col = mk(w, h), x = col.getContext('2d');
    x.drawImage(mask, 0, 0); x.globalCompositeOperation = 'source-in';
    const gr = x.createLinearGradient(0, 0, 0, h);
    GRADS[grad].forEach(s => gr.addColorStop(s[0], s[1]));
    x.fillStyle = gr; x.fillRect(0, 0, w, h);
    const dark = mk(w, h), d = dark.getContext('2d');
    d.drawImage(mask, 0, 0); d.globalCompositeOperation = 'source-in';
    d.fillStyle = '#0b0d11'; d.fillRect(0, 0, w, h);
    c = mk(w + sh, h + sh);
    const f = c.getContext('2d');
    f.drawImage(dark, sh, sh); f.drawImage(col, 0, 0);
    c.cw = cw; c.n = chars.length;
    tcache.set(key, c);
    return c;
  }
  // o: align, wave, t, reveal (Zeichen, darf gebrochen sein), alpha
  function drawText(str, x, y, scale, grad, o = {}) {
    const c = textCanvas(str, scale, grad);
    const w = c.n * c.cw, x0 = o.align === 'left' ? x : x - w / 2;
    g.globalAlpha = o.alpha ?? 1;
    if (!o.wave && o.reveal === undefined) {
      g.drawImage(c, Math.round(x0), Math.round(y));
    } else {
      for (let i = 0; i < c.n; i++) {
        let dy = o.wave ? Math.sin((o.t || 0) * 5 + i * 0.55) * o.wave : 0;
        if (o.reveal !== undefined) {
          const k = o.reveal - i;
          if (k <= 0) break;
          dy -= (1 - backOut(clamp(k / 2))) * 24;
        }
        g.drawImage(c, i * c.cw, 0, c.cw, c.height, Math.round(x0 + i * c.cw), Math.round(y + dy), c.cw, c.height);
      }
    }
    g.globalAlpha = 1;
  }
  // Textblock mit Ein- und Ausblendung in einem Zeitfenster
  function textWindow(t, a, b, fn) {
    if (t < a || t > b) return;
    const alpha = Math.min(1, (b - t) / 0.4);
    fn(t - a, alpha);
  }

  const SCROLL = '*** HERZLICHEN GLÜCKWUNSCH AN DIE UNTERNEHMENSBERATER ZUM 10-JÄHRIGEN JUBILÄUM! ' +
    '*** ZEHN JAHRE VOLLER MEETINGS, FOLIEN, FLIPCHARTS UND KAFFEE *** ' +
    'GRÜSSE AN ALLE ANZUGTRÄGER, KRAWATTENKNOTER UND EXCEL-ZAUBERER *** ' +
    '52375 - HIER WIRD GEFEIERT! *** AUF DIE NÄCHSTEN 10 JAHRE! ***';
  function drawScroller(t) {
    const c = textCanvas(SCROLL, 3, 'cm');
    const pos = (t - 8.5) * 150 - W;
    if (pos > c.width) return;
    for (let sx = 0; sx < W; sx += 2) {
      const src = pos + sx;
      if (src < 0 || src >= c.width - 2) continue;
      const y = H - 46 + Math.sin(src * 0.018 + t * 2.6) * 11;
      g.drawImage(c, src, 0, 2, c.height, sx, Math.round(y), 2, c.height);
    }
  }

  // ---------- Oldschool-Effekte ----------
  const PAL = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = i / 256 * Math.PI * 2;
    const m = Math.pow((Math.sin(a) + 1) / 2, 2), c = Math.pow((Math.sin(a + 2.3) + 1) / 2, 3);
    const r = clamp(12 + MAG[0] * m * 0.9 + CYAN[0] * c * 0.7, 0, 255);
    const gg = clamp(16 + MAG[1] * m * 0.9 + CYAN[1] * c * 0.7, 0, 255);
    const b = clamp(24 + MAG[2] * m * 0.9 + CYAN[2] * c * 0.7, 0, 255);
    PAL[i] = (255 << 24) | (b << 16) | (gg << 8) | r;
  }
  function plasma(t) {
    let i = 0;
    for (let y = 0; y < 180; y++) {
      const sy = Math.sin(y * 0.05 - t * 1.3);
      for (let x = 0; x < 320; x++) {
        const dx = x - 160 - Math.sin(t * 0.7) * 80, dy = y - 90 - Math.cos(t * 0.9) * 40;
        const v = Math.sin(x * 0.045 + t) + sy + Math.sin((x + y) * 0.03 + t * 0.7) + Math.sin(Math.sqrt(dx * dx + dy * dy) * 0.07 - t * 2);
        s32[i++] = PAL[((v + 4) * 32 + t * 40) & 255];
      }
    }
    sctx.putImageData(simg, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(small, 0, 0, W, H);
  }
  let TEX = null;
  function buildTexture() {
    const c = mk(128, 128), x = c.getContext('2d');
    x.fillStyle = '#191f27'; x.fillRect(0, 0, 128, 128);
    x.strokeStyle = 'rgba(83,142,215,.55)'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, 125, 125);
    drawLogo(x, 64, 64, 84, { line: 1.4 });
    TEX = new Uint32Array(x.getImageData(0, 0, 128, 128).data.buffer);
  }
  function rotozoom(t) {
    const a = t * 0.55, z = 1.25 + 0.55 * Math.sin(t * 0.9), ca = Math.cos(a) * z, sa = Math.sin(a) * z;
    const ou = t * 22, ov = t * 9;
    let i = 0;
    for (let y = 0; y < 180; y++) {
      const yy = y - 90;
      let u = -160 * ca - yy * sa + ou, v = -160 * sa + yy * ca + ov;
      for (let x = 0; x < 320; x++) {
        s32[i++] = TEX[(((v | 0) & 127) << 7) | ((u | 0) & 127)];
        u += ca; v += sa;
      }
    }
    sctx.putImageData(simg, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(small, 0, 0, W, H);
  }
  function copperBars(t, n, alpha) {
    for (let i = 0; i < n; i++) {
      const y = H / 2 + Math.sin(t * 1.9 + i * 0.45) * 130;
      const c = i % 2 ? CYAN : MAG;
      const gr = g.createLinearGradient(0, y - 8, 0, y + 8);
      gr.addColorStop(0, rgba(c, 0)); gr.addColorStop(0.4, rgba(c, alpha));
      gr.addColorStop(0.5, rgba(WHITE, alpha)); gr.addColorStop(0.6, rgba(c, alpha)); gr.addColorStop(1, rgba(c, 0));
      g.fillStyle = gr; g.fillRect(0, y - 8, W, 16);
    }
  }
  let stars2d = [];
  function resetStars() {
    const R = rng(7);
    stars2d = [];
    for (let i = 0; i < 520; i++) stars2d.push({ x: (R() - 0.5) * 2, y: (R() - 0.5) * 2, z: R(), c: i % 3 });
  }
  function starfield(t, dt) {
    const speed = 0.12 + ease((t - 1.5) / 5) * 1.1;
    g.lineCap = 'round';
    for (const s of stars2d) {
      s.z -= dt * speed;
      if (s.z <= 0.03) { s.z += 1; }
      const k = 160 / s.z, k2 = 160 / (s.z + speed * 0.05);
      const x = W / 2 + s.x * k, y = H / 2 + s.y * k;
      if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
      const col = s.c === 0 ? CYAN : s.c === 1 ? MAG : WHITE;
      g.strokeStyle = rgba(col, clamp(1.15 - s.z));
      g.lineWidth = Math.max(1, 2.2 * (1 - s.z));
      g.beginPath(); g.moveTo(W / 2 + s.x * k2, H / 2 + s.y * k2); g.lineTo(x, y); g.stroke();
    }
  }

  // ---------- 3D-Kern ----------
  const cam = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
  const F = (H / 2) / Math.tan(FOV / 2);
  let cY = 1, sY = 0, cP = 1, sP = 0, cR = 1, sR = 0;
  function setCam() {
    cY = Math.cos(cam.yaw); sY = Math.sin(cam.yaw);
    cP = Math.cos(cam.pitch); sP = Math.sin(cam.pitch);
    cR = Math.cos(cam.roll); sR = Math.sin(cam.roll);
  }
  function rot(dx, dy, dz) {
    const x1 = dx * cY - dz * sY, z1 = dx * sY + dz * cY;
    const y2 = dy * cP - z1 * sP, z2 = dy * sP + z1 * cP;
    return [x1 * cR - y2 * sR, x1 * sR + y2 * cR, z2];
  }
  const tc = (x, y, z) => rot(x - cam.x, y - cam.y, z - cam.z);
  const SX = c => W / 2 + F * c[0] / c[2], SY = c => H / 2 - F * c[1] / c[2];
  function clipNear(ps) {
    const o = [];
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i], b = ps[(i + 1) % ps.length], ai = a[2] >= NEAR, bi = b[2] >= NEAR;
      if (ai) o.push(a);
      if (ai !== bi) {
        const k = (NEAR - a[2]) / (b[2] - a[2]);
        o.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]);
      }
    }
    return o;
  }
  function seg(ax, ay, az, bx, by, bz) {
    let a = tc(ax, ay, az), b = tc(bx, by, bz);
    if (a[2] < NEAR && b[2] < NEAR) return null;
    if (a[2] < NEAR) { const k = (NEAR - a[2]) / (b[2] - a[2]); a = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]; }
    else if (b[2] < NEAR) { const k = (NEAR - b[2]) / (a[2] - b[2]); b = [b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k, NEAR]; }
    return [SX(a), SY(a), SX(b), SY(b), (a[2] + b[2]) / 2, a[2], b[2]];
  }
  function inView(x, y, z, r) {
    const c = tc(x, y, z);
    if (c[2] < -r || c[2] > FAR + r) return false;
    const zz = Math.max(c[2], 1);
    if (Math.abs(c[0]) > zz * (W / 2) / F + r * 1.5) return false;
    if (Math.abs(c[1]) > zz * (H / 2) / F + r * 1.5) return false;
    return true;
  }

  // Schattierung: 'city' (Sonnenuntergang: Magenta von rechts, Cyan von links) oder 'fig' (Figuren)
  const LC = (() => { const v = [-0.35, 0.75, -0.55], l = Math.hypot(...v); return v.map(x => x / l); })();
  const LF = (() => { const v = [0.3, 0.55, -0.78], l = Math.hypot(...v); return v.map(x => x / l); })();
  function shade(col, n, mode) {
    if (!n) return col;
    if (mode === 'fig') {
      const k = 0.5 + 0.55 * Math.max(0, n[0] * LF[0] + n[1] * LF[1] + n[2] * LF[2]);
      const rim = Math.max(0, n[2]) * 0.45;
      return [col[0] * k + MAG[0] * rim, col[1] * k + MAG[1] * rim, col[2] * k + MAG[2] * rim];
    }
    const k = 0.4 + 0.6 * Math.max(0, n[0] * LC[0] + n[1] * LC[1] + n[2] * LC[2]);
    const m = Math.max(0, n[0]) * 0.22, c = Math.max(0, -n[0]) * 0.16;
    return [col[0] * k + MAG[0] * m + CYAN[0] * c, col[1] * k + MAG[1] * m + CYAN[1] * c, col[2] * k + MAG[2] * m + CYAN[2] * c];
  }

  const L0 = [], L1 = [], L2 = []; // Stadt / Dachboden / Dachobjekte
  function addPoly(L, pts, n, col, o = {}) {
    if (n) {
      const p = pts[0];
      if (n[0] * (cam.x - p[0]) + n[1] * (cam.y - p[1]) + n[2] * (cam.z - p[2]) <= 0) return null;
    }
    let cs = pts.map(p => tc(p[0], p[1], p[2]));
    let d = 0, inside = false, behind = false;
    for (const c of cs) { d += c[2]; if (c[2] >= NEAR) inside = true; else behind = true; }
    if (!inside) return null;
    d /= cs.length;
    if (behind) cs = clipNear(cs);
    if (cs.length < 3) return null;
    const sp = new Array(cs.length * 2);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < cs.length; i++) {
      const X = SX(cs[i]), Y = SY(cs[i]);
      sp[i * 2] = X; sp[i * 2 + 1] = Y;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
    if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) return null;
    const fog = o.nofog ? 0 : clamp((d - FOG0) / (FOG1 - FOG0));
    const c = mix(o.flat ? col : shade(col, n, o.mode), FOGC, fog);
    const it = { k: 0, d: d + (o.bias || 0), sp, f: rgb(c), s: null, lw: 1, win: o.win || null, fog };
    if (o.trim) { it.s = rgba(o.trim, 0.95 * (1 - fog)); it.lw = 1.5; }
    else if (o.edge && fog < 0.85) it.s = rgb(mix(c, [109, 159, 221], 0.3 * (1 - fog)));
    else if (o.stroke) it.s = o.stroke;
    L.push(it);
    return it;
  }
  const WINC = [[176, 198, 214], [113, 162, 222], [217, 230, 246]];
  const WINS = WINC.map(c => Array.from({ length: 17 }, (_, q) => rgba(c, q / 16))); // Füllfarben, Deckkraft in 16 Stufen
  function drawWindows(it) {
    const w = it.win;
    if (it.d > 620) return;
    const p0 = w.p0, ux = w.p1[0] - p0[0], uz = w.p1[2] - p0[2], len = Math.hypot(ux, uz);
    const cols = Math.max(1, Math.floor(len / 5.5)), rows = Math.max(2, Math.floor(w.h / 4.2));
    const nx = w.n[0] * 0.12, nz = w.n[2] * 0.12, a = 1 - it.fog;
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols, X = p0[0] + ux * u + nx, Z = p0[2] + uz * u + nz;
      for (let j = 0; j < rows - 1; j++) {
        const hv = hash(w.seed + i * 131 + w.face * 7919, j);
        if (hv > w.prob) continue;
        const c = tc(X, w.y0 + (j + 0.6) * (w.h / rows), Z);
        if (c[2] < NEAR) continue;
        const k = F / c[2], sx = W / 2 + k * c[0], sy = H / 2 - k * c[1];
        if (sx < -8 || sx > W + 8 || sy < -8 || sy > H + 8) continue;
        const ww = Math.min(16, Math.max(1, 1.8 * k)), hh = Math.min(20, Math.max(1, 2.3 * k));
        const ci = hv < w.prob * 0.72 ? w.ci : (w.ci + 1 + (j & 1)) % 3;
        g.fillStyle = WINS[ci][Math.round(16 * a * (0.55 + 0.45 * hash(i, j + w.seed)))];
        g.fillRect(sx - ww / 2, sy - hh / 2, ww, hh);
      }
    }
  }
  function drawItems(L) {
    for (const it of L) {
      if (it.k === 1) { it.draw(); continue; }
      const s = it.sp;
      g.beginPath(); g.moveTo(s[0], s[1]);
      for (let i = 2; i < s.length; i += 2) g.lineTo(s[i], s[i + 1]);
      g.closePath();
      g.fillStyle = it.f; g.fill();
      if (it.s) { g.lineWidth = it.lw; g.strokeStyle = it.s; g.stroke(); }
      if (it.win) drawWindows(it);
    }
  }
  const byDepth = (a, b) => b.d - a.d;

  // Kleine 3×4-Matrizen für Figuren und Objekte
  const mI = () => [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  function mMul(A, B) {
    const r = new Array(12);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) r[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
      r[9 + i] = A[i * 3] * B[9] + A[i * 3 + 1] * B[10] + A[i * 3 + 2] * B[11] + A[9 + i];
    }
    return r;
  }
  const mT = (x, y, z) => [1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z];
  const mRX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c, 0, 0, 0]; };
  const mRY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c, 0, 0, 0]; };
  const mRZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1, 0, 0, 0]; };
  const mAp = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[9], m[3] * x + m[4] * y + m[5] * z + m[10], m[6] * x + m[7] * y + m[8] * z + m[11]];
  const mDir = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  // Flächen: 0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z
  const BOXF = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
  const BOXN = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
  function addBox(L, M, x0, x1, y0, y1, z0, z1, col, o = {}) {
    const c = [];
    for (let i = 0; i < 8; i++) c.push(mAp(M, i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0));
    for (let f = 0; f < 6; f++) {
      if (o.skip && o.skip.includes(f)) continue;
      const n = mDir(M, ...BOXN[f]);
      const fc = (o.faces && o.faces[f]) || col;
      addPoly(L, BOXF[f].map(i => c[i]), n, fc, { mode: o.mode, bias: o.bias, edge: o.edge });
    }
  }

  // ---------- Stadt ----------
  const FIN = { x0: -22, x1: 22, z0: FZ - 22, z1: FZ + 22, h: ROOF };
  const BCOL = [[42, 48, 58], [34, 40, 48], [49, 57, 69], [29, 34, 41], [38, 43, 53]];
  const buildings = [];
  (function buildCity() {
    const R = rng(52375);
    for (let side = -1; side <= 1; side += 2) for (let kx = 0; kx < 7; kx++) for (let kz = 0; kz < 34; kz++) {
      const cx = side * (65 + kx * 70), cz = -250 + kz * 70;
      const parts = R() < 0.4 ? 2 : 1;
      for (let p = 0; p < parts; p++) {
        let w, d, x;
        if (parts === 1) { w = 30 + R() * 26; d = 30 + R() * 26; x = cx + (R() - 0.5) * (58 - w); }
        else { w = 20 + R() * 7; d = 26 + R() * 28; x = cx + (p ? 1 : -1) * 14.5 + (R() - 0.5) * (27 - w); }
        const z = cz + (R() - 0.5) * (58 - d);
        let h = 25 + Math.pow(R(), 2) * 175;
        if (kx < 2) h *= 1.2;
        if (cz > FZ + 60 && Math.abs(cx) < 220) h *= 0.55;
        if (Math.abs(cz - FZ) < 90 && kx < 2) h = Math.min(h, 105);
        const b = {
          cx: x, cz: z, h, col: BCOL[(R() * BCOL.length) | 0], seed: (R() * 1e6) | 0,
          prob: 0.22 + R() * 0.38, ci: R() < 0.4 ? 0 : R() < 0.66 ? 2 : 1,
          trim: R() < 0.3 ? CYAN : R() < 0.22 ? MAG : null, boxes: [],
        };
        b.boxes.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h]);
        if (h > 110 && R() < 0.55) {
          const h2 = 14 + R() * 30, s = 0.5 + R() * 0.2;
          b.boxes.push([x - w * s / 2, x + w * s / 2, z - d * s / 2, z + d * s / 2, h, h + h2]);
        }
        const top = b.boxes[b.boxes.length - 1][5];
        if (R() < 0.3) b.ant = { h: 8 + R() * 16, top };
        b.top = top + (b.ant ? b.ant.h : 0);
        b.r = Math.hypot(w, d) / 2 + b.top / 2;
        buildings.push(b);
      }
    }
    buildings.push({
      cx: 0, cz: FZ, h: ROOF, col: [44, 51, 62], seed: 4242, prob: 0.6, ci: 0, trim: CYAN, final: true,
      boxes: [[FIN.x0, FIN.x1, FIN.z0, FIN.z1, 0, ROOF]], top: ROOF, r: 31 + ROOF / 2,
    });
  })();

  function buildingFaces(b, roofMode) {
    const last = b.boxes.length - 1;
    b.boxes.forEach((bx, bi) => {
      const [x0, x1, z0, z1, y0, y1] = bx;
      const walls = [
        [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]],
        [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1]],
        [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0]],
        [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]],
      ];
      walls.forEach((wl, fi) => {
        const pts = wl.slice(0, 4), n = wl[4];
        addPoly(L0, pts, n, b.col, {
          edge: true,
          win: { p0: pts[0], p1: pts[1], y0: y0 + (bi ? 0 : 2), h: y1 - y0 - (bi ? 0 : 2), n, seed: b.seed + bi * 17, face: fi, prob: b.prob, ci: b.ci },
        });
      });
      if (!(b.final && roofMode))
        addPoly(L0, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], b.col,
          { edge: true, trim: bi === last ? b.trim : null });
    });
  }
  function antenna(b, t) {
    const a = b.ant, S = seg(b.cx, a.top, b.cz, b.cx, a.top + a.h, b.cz);
    if (!S) return;
    const on = Math.sin(t * 3.5 + b.seed) > 0.2;
    L0.push({
      k: 1, d: S[4] - 1, draw() {
        g.strokeStyle = '#666f7c'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
        if (on && S[6] > NEAR) {
          g.fillStyle = '#538ed7'; g.fillRect(S[2] - 1, S[3] - 1, 2, 2);
          g.fillStyle = 'rgba(83,142,215,.25)'; g.fillRect(S[2] - 3, S[3] - 3, 6, 6);
        }
      },
    });
  }

  // ---------- Kamera ----------
  function orbit(t) {
    const u = t - 54, a = 0.95 * Math.sin(u * 0.28), R = 11.5 - 1.5 * Math.sin(u * 0.2);
    return { t, p: [Math.sin(a) * R, ROOF + 2.3 + 0.7 * Math.sin(u * 0.35), FZ - Math.cos(a) * R], q: [0, ROOF + 2.6, FZ + 3], r: 0.04 * Math.sin(u * 0.5) };
  }
  const KEYS = [
    { t: 16, p: [0, 95, -280], q: [0, 30, 300], r: 0 },
    { t: 24, p: [0, 45, -60], q: [0, 30, 300], r: 0 },
    { t: 30, p: [9, 22, 260], q: [-4, 24, 620], r: -0.12 },
    { t: 36, p: [-9, 17, 560], q: [6, 28, 900], r: 0.14 },
    { t: 42, p: [0, 38, 850], q: [0, 110, FZ], r: -0.05 },
    { t: 47, p: [0, 128, 1200], q: [0, ROOF, FZ], r: 0 },
    { t: 51, p: [0, 160, 1415], q: [0, ROOF + 3, FZ], r: 0 },
    orbit(54), orbit(56),
  ];
  const cr = (a, b, c, d, u) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  function camAt(t) {
    let p, q, r;
    if (t < 54) {
      t = Math.max(t, KEYS[0].t);
      let i = 0;
      while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
      const A = KEYS[Math.max(0, i - 1)], B = KEYS[i], C = KEYS[i + 1], D = KEYS[Math.min(KEYS.length - 1, i + 2)];
      const u = (t - B.t) / (C.t - B.t);
      p = [0, 1, 2].map(k => cr(A.p[k], B.p[k], C.p[k], D.p[k], u));
      q = [0, 1, 2].map(k => cr(A.q[k], B.q[k], C.q[k], D.q[k], u));
      r = cr(A.r, B.r, C.r, D.r, u);
    } else if (t < 74) {
      ({ p, q, r } = orbit(t));
    } else {
      const o = orbit(74), k = ease((t - 74) / 9);
      p = [lerp(o.p[0], 30, k), lerp(o.p[1], 212, k), lerp(o.p[2], FZ - 105, k)];
      q = [lerp(o.q[0], 0, k), lerp(o.q[1], ROOF + 13, k), lerp(o.q[2], FZ + 20, k)];
      r = lerp(o.r, 0, k);
    }
    cam.x = p[0]; cam.y = p[1]; cam.z = p[2];
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
    cam.yaw = Math.atan2(dx, dz);
    cam.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    cam.roll = r;
    setCam();
  }

  // ---------- Himmel, Boden, Licht ----------
  const SKYSTARS = (() => {
    const R = rng(99), a = [];
    for (let i = 0; i < 260; i++) {
      const th = R() * Math.PI * 2, y = 0.04 + Math.pow(R(), 1.6) * 0.96, r = Math.sqrt(1 - y * y);
      a.push([Math.cos(th) * r, y, Math.sin(th) * r, R()]);
    }
    return a;
  })();
  function drawSky(t, sun) {
    const D = 1e5;
    const A = rot((sY - cY) * D, 0, (cY + sY) * D), B = rot((sY + cY) * D, 0, (cY - sY) * D);
    g.fillStyle = '#07080a'; g.fillRect(0, 0, W, H);
    if (A[2] <= 0 || B[2] <= 0) return;
    const ax = SX(A), ay = SY(A), bx = SX(B), by = SY(B);
    const ang = Math.atan2(by - ay, bx - ax), dx = Math.cos(ang), dy = Math.sin(ang);
    const k = (W / 2 - ax) * dx + (H / 2 - ay) * dy, Px = ax + dx * k, Py = ay + dy * k;
    g.save(); g.translate(Px, Py); g.rotate(ang);
    const sky = g.createLinearGradient(0, -H * 1.2, 0, 0);
    sky.addColorStop(0, '#050608'); sky.addColorStop(0.45, '#171d25');
    sky.addColorStop(0.8, sun > 0 ? '#2c3543' : '#191f27'); sky.addColorStop(1, sun > 0 ? '#255ca0' : '#293240');
    g.fillStyle = sky; g.fillRect(-W * 2, -H * 4, W * 4, H * 4);
    g.restore();

    for (const s of SKYSTARS) {
      const c = rot(s[0], s[1], s[2]);
      if (c[2] <= 0) continue;
      const x = SX(c), y = SY(c);
      if (x < 0 || x > W || y < 0 || y > H) continue;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1 + s[3] * 3) + s[3] * 20));
      g.fillStyle = rgba(s[3] < 0.2 ? CYAN : s[3] > 0.85 ? MAG : WHITE, tw * (sun > 0 ? 0.8 : 1));
      g.fillRect(x, y, s[3] > 0.92 ? 2 : 1, s[3] > 0.92 ? 2 : 1);
    }

    g.save(); g.translate(Px, Py); g.rotate(ang);
    if (sun > 0) {
      const S = rot(0, 0.06 * D, D);
      if (S[2] > 0) {
        const sx = SX(S) - Px, sy = SY(S) - Py;
        const lx = sx * dx + sy * dy, ly = -sx * dy + sy * dx, R = F * 0.2;
        const glow = g.createRadialGradient(lx, ly, R * 0.6, lx, ly, R * 2.6);
        glow.addColorStop(0, rgba(MAG, 0.35 * sun)); glow.addColorStop(1, rgba(MAG, 0));
        g.fillStyle = glow; g.fillRect(lx - R * 3, ly - R * 3, R * 6, R * 3);
        g.save();
        g.beginPath(); g.rect(-W * 2, -H * 4, W * 4, H * 4); g.clip();
        const sg = g.createLinearGradient(0, ly - R, 0, ly + R);
        sg.addColorStop(0, '#dfeaf8'); sg.addColorStop(0.35, '#a0c1e9'); sg.addColorStop(0.7, '#538ed7'); sg.addColorStop(1, '#255b9d');
        g.globalAlpha = sun;
        g.fillStyle = sg; g.beginPath(); g.arc(lx, ly, R, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#343f50';
        for (let i = 0; i < 7; i++) {
          const yy = ly + R * (0.05 + i * 0.14) + ((t * 6) % (R * 0.14)), hh = R * (0.015 + i * 0.016);
          g.fillRect(lx - R, yy, R * 2, hh);
        }
        g.restore();
      }
    }
    const grd = g.createLinearGradient(0, 0, 0, H * 0.8);
    grd.addColorStop(0, sun > 0 ? '#242c38' : '#11151b'); grd.addColorStop(1, '#090b0e');
    g.fillStyle = grd; g.fillRect(-W * 2, 0, W * 4, H * 4);
    g.fillStyle = sun > 0 ? 'rgba(121,167,224,.7)' : 'rgba(162,187,207,.35)';
    g.fillRect(-W * 2, -1, W * 4, 1.5);
    g.restore();
  }
  function drawGrid(a, col) {
    const step = 40;
    g.lineWidth = 1;
    const z0 = Math.floor((cam.z - 160) / step) * step;
    for (let z = z0; z < cam.z + FAR; z += step) {
      const S = seg(-760, 0, z, 760, 0, z);
      if (!S) continue;
      g.strokeStyle = rgba(col, a * clamp(1 - Math.abs(z - cam.z) / FAR));
      g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
    }
    for (let x = -760; x <= 760; x += step) {
      const al = a * clamp(1 - Math.abs(x - cam.x) / 900);
      for (const [za, zb, m] of [[cam.z - 160, cam.z + 360, 1], [cam.z + 360, cam.z + FAR, 0.4]]) {
        const S = seg(x, 0, za, x, 0, zb);
        if (!S) continue;
        g.strokeStyle = rgba(col, al * m);
        g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
      }
    }
  }
  function drawRoad() {
    const tmp = [];
    addPoly(tmp, [[-28, 0.05, Math.max(-400, cam.z - 300)], [28, 0.05, Math.max(-400, cam.z - 300)], [28, 0.05, 2150], [-28, 0.05, 2150]], [0, 1, 0], [17, 20, 25], { flat: true });
    drawItems(tmp);
    g.strokeStyle = 'rgba(162,187,207,.55)'; g.lineWidth = 1;
    const z0 = Math.floor((cam.z - 40) / 24) * 24;
    g.beginPath();
    for (let z = z0; z < Math.min(cam.z + 700, 2150); z += 24) {
      const S = seg(0, 0.1, z, 0, 0.1, z + 10);
      if (S) { g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); }
    }
    g.stroke();
  }
  const CARS = (() => {
    const R = rng(1234), a = [];
    for (let i = 0; i < 110; i++) {
      const lane = [-21, -12, 12, 21][i % 4];
      a.push({ lane, off: R() * 2500, spd: 22 + R() * 18, dir: lane > 0 ? 1 : -1 });
    }
    return a;
  })();
  function drawCars(t) {
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const c of CARS) {
      const z = -320 + ((((c.off + c.dir * t * c.spd) % 2500) + 2500) % 2500);
      if (z < cam.z - 30 || z > cam.z + 900) continue;
      const S = seg(c.lane, 0.8, z, c.lane, 0.8, z - c.dir * 9);
      if (!S) continue;
      const col = c.dir > 0 ? MAG : CYAN, fog = clamp((S[4] - FOG0) / (FOG1 - FOG0));
      g.strokeStyle = rgba(col, 0.9 * (1 - fog));
      g.lineWidth = Math.max(1, Math.min(8, F * 0.8 / S[4]));
      g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
    }
    g.restore();
  }
  function drawSearchlights(t) {
    const bases = [[-260, 1950, 0], [250, 2050, 2], [-120, 2350, 4], [380, 1500, 1]];
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const [bx, bz, ph] of bases) {
      const a = Math.sin(t * 0.45 + ph) * 0.55;
      const dir = [Math.sin(a), Math.cos(a * 0.7), -0.25 + 0.2 * Math.sin(t * 0.3 + ph)];
      const S = seg(bx, 0, bz, bx + dir[0] * 900, dir[1] * 900, bz + dir[2] * 900);
      if (!S) continue;
      const gr = g.createLinearGradient(S[0], S[1], S[2], S[3]);
      const col = ph % 2 ? CYAN : LAV;
      gr.addColorStop(0, rgba(col, 0.22)); gr.addColorStop(1, rgba(col, 0));
      const ang = Math.atan2(S[3] - S[1], S[2] - S[0]), nx = -Math.sin(ang), ny = Math.cos(ang);
      const w0 = 1.5, w1 = 28;
      g.fillStyle = gr; g.beginPath();
      g.moveTo(S[0] + nx * w0, S[1] + ny * w0); g.lineTo(S[2] + nx * w1, S[3] + ny * w1);
      g.lineTo(S[2] - nx * w1, S[3] - ny * w1); g.lineTo(S[0] - nx * w0, S[1] - ny * w0); g.fill();
    }
    g.restore();
  }

  // ---------- Drahtgitter-Stadt, die aus dem Boden wächst ----------
  function drawWire(t) {
    const B = [[], [], [], []];
    for (const b of buildings) {
      const dd = Math.hypot(b.cx, b.cz - 150);
      const k = backOut((t - 16.4 - dd * 0.0035) / 1.3);
      if (k <= 0.01) continue;
      if (!inView(b.cx, b.top * k / 2, b.cz, b.r)) continue;
      for (const [x0, x1, z0, z1, y0r, y1r] of b.boxes) {
        const y0 = y0r * k, y1 = y1r * k;
        const E = [
          [x0, y0, z0, x0, y1, z0, 0], [x1, y0, z0, x1, y1, z0, 0], [x0, y0, z1, x0, y1, z1, 0], [x1, y0, z1, x1, y1, z1, 0],
          [x0, y1, z0, x1, y1, z0, 1], [x1, y1, z0, x1, y1, z1, 1], [x1, y1, z1, x0, y1, z1, 1], [x0, y1, z1, x0, y1, z0, 1],
        ];
        for (const e of E) {
          const S = seg(e[0], e[1], e[2], e[3], e[4], e[5]);
          if (!S) continue;
          const bk = Math.min(1, Math.floor(S[4] / 350));
          B[e[6] * 2 + bk].push(S);
        }
      }
    }
    const cols = [rgba(CYAN, 0.95), rgba(CYAN, 0.45), rgba(MAG, 1), rgba(MAG, 0.5)];
    g.lineWidth = 1;
    B.forEach((list, i) => {
      g.strokeStyle = cols[i]; g.beginPath();
      for (const S of list) { g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); }
      g.stroke();
    });
  }

  // ---------- Dach: Tanzfläche, Leuchtreklame, Anzugträger ----------
  const DIG = {
    5: [[1, 1], [0, 1], [0, 0.55], [0.75, 0.56], [1, 0.4], [1, 0.15], [0.8, 0], [0, 0]],
    2: [[0, 0.8], [0.2, 1], [0.8, 1], [1, 0.8], [1, 0.62], [0, 0], [1, 0]],
    3: [[0, 1], [1, 1], [0.42, 0.58], [0.78, 0.56], [1, 0.36], [1, 0.15], [0.8, 0], [0.2, 0], [0, 0.15]],
    7: [[0, 1], [1, 1], [0.35, 0]],
  };
  const SIGN_Z = FZ + 8;
  function neonOn(i, t) {
    const t0 = 49 + i * 0.35;
    if (t < t0) return 0;
    if (t < t0 + 0.9) return hash(Math.floor(t * 22), i) > 0.45 ? 1 : 0;
    if (i === 2 && hash(Math.floor(t * 11), 99) > 0.93) return 0.25; // die „3“ wackelt ab und zu
    return 1;
  }
  function neonItem(lines, col, on, depth) {
    const P = [];
    let d = 0, n = 0;
    for (const ln of lines) {
      const pl = [];
      for (const p of ln) {
        const c = tc(p[0], p[1], p[2]);
        if (c[2] < NEAR) return;
        pl.push(SX(c), SY(c)); d += c[2]; n++;
      }
      P.push(pl);
    }
    d /= n;
    const w = Math.max(1, F * 0.16 / d);
    L2.push({
      k: 1, d: depth - 0.3, draw() {
        g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
        const path = () => {
          g.beginPath();
          for (const pl of P) { g.moveTo(pl[0], pl[1]); for (let i = 2; i < pl.length; i += 2) g.lineTo(pl[i], pl[i + 1]); }
        };
        if (on <= 0) {
          g.strokeStyle = 'rgba(108,116,127,.8)'; g.lineWidth = w; path(); g.stroke();
        } else {
          g.globalCompositeOperation = 'lighter';
          path();
          g.strokeStyle = rgba(col, 0.16 * on); g.lineWidth = w * 6; g.stroke();
          g.strokeStyle = rgba(col, 0.38 * on); g.lineWidth = w * 2.6; g.stroke();
          g.strokeStyle = rgba(mix(col, WHITE, 0.55), 0.95 * on); g.lineWidth = w; g.stroke();
        }
        g.restore();
      },
    });
  }
  function addSign(t) {
    const y0 = ROOF + 3.3, y1 = ROOF + 8.8, M = mI();
    addBox(L2, M, -9.6, 9.6, y0, y1, SIGN_Z, SIGN_Z + 0.5, [22, 26, 32], { edge: true });
    for (const x of [-7, 7]) addBox(L2, M, x - 0.15, x + 0.15, ROOF, y0, SIGN_Z + 0.1, SIGN_Z + 0.4, [69, 75, 83]);
    const zN = SIGN_Z - 0.12, dS = tc(0, (y0 + y1) / 2, SIGN_Z)[2];
    '52375'.split('').forEach((ch, i) => {
      const cx = -7 + i * 3.5, ln = DIG[ch].map(([u, v]) => [cx - 1.2 + u * 2.4, ROOF + 4.2 + v * 3.8, zN]);
      neonItem([ln], MAG, neonOn(i, t), dS);
    });
    const bOn = t < 51.6 ? 0 : t < 52.4 ? (hash(Math.floor(t * 20), 7) > 0.5 ? 1 : 0) : 1;
    neonItem([[[-9.2, ROOF + 3.65, zN], [9.2, ROOF + 3.65, zN], [9.2, ROOF + 8.45, zN], [-9.2, ROOF + 8.45, zN], [-9.2, ROOF + 3.65, zN]]], CYAN, bOn, dS);
  }
  function addParapet() {
    const M = mI(), y0 = ROOF, y1 = ROOF + 1, c = [57, 65, 77], e = 0.6;
    addBox(L2, M, FIN.x0, FIN.x1, y0, y1, FIN.z0, FIN.z0 + e, c, { edge: true });
    addBox(L2, M, FIN.x0, FIN.x1, y0, y1, FIN.z1 - e, FIN.z1, c, { edge: true });
    addBox(L2, M, FIN.x0, FIN.x0 + e, y0, y1, FIN.z0, FIN.z1, c, { edge: true });
    addBox(L2, M, FIN.x1 - e, FIN.x1, y0, y1, FIN.z0, FIN.z1, c, { edge: true });
    // Lautsprechertürme neben dem Schild
    for (const x of [-12.2, 12.2]) {
      const pump = 1 + 0.04 * Math.exp(-((curT / 0.5) % 1) * 6);
      addBox(L2, mMul(mT(x, ROOF, SIGN_Z), [pump, 0, 0, 0, 1, 0, 0, 0, pump, 0, 0, 0]), -1.1, 1.1, 0, 3.2, -0.9, 0.9, [29, 33, 39],
        { edge: true, faces: { 4: [47, 55, 67] } });
    }
  }
  function roofFloor(t) {
    const n = 11, s = 44 / n, bt = t / 0.5, bi = Math.floor(bt), pulse = Math.exp(-(bt - bi) * 3);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const ring = Math.max(Math.abs(i - 5), Math.abs(j - 5));
      const on = (ring + bi) % 3 === 0;
      const col = ((ring + (bi >> 2)) & 1) ? CYAN : MAG;
      const c = mix([24, 28, 34], col, on ? 0.22 + 0.55 * pulse : 0.04);
      const x0 = FIN.x0 + i * s, z0 = FIN.z0 + j * s;
      addPoly(L1, [[x0, ROOF, z0], [x0 + s, ROOF, z0], [x0 + s, ROOF, z0 + s], [x0, ROOF, z0 + s]], [0, 1, 0], c,
        { flat: true, stroke: '#0b0d11' });
    }
  }

  const SUIT = [44, 48, 54], PANTS = [33, 36, 41], SKIN = [226, 190, 172], HAIR = [22, 24, 28], SHIRT = [236, 242, 250], SHADES = [11, 13, 15];
  const DANCERS = [[-4.5, FZ - 2.5], [-1.5, FZ - 2.5], [1.5, FZ - 2.5], [4.5, FZ - 2.5], [-3, FZ + 0.8], [0, FZ + 0.8], [3, FZ + 0.8]];
  function pose(k, t) {
    const b = t / 0.5, sq = v => Math.sign(v) * Math.pow(Math.abs(v), 0.4);
    let move = Math.floor(b / 8) % 4;
    if (t < 54 || t > 74) move = 1;
    const p = { bounce: 0, yaw: 0, tilt: 0, lean: 0, lsw: 0.2, lsp: -0.15, rsw: 0.2, rsp: 0.15, legL: 0, legR: 0, nod: 0.12 * Math.exp(-(b % 1) * 4) };
    if (move === 0) {
      const o = sq(Math.sin((b - 0.5) * Math.PI));
      Object.assign(p, { rsw: 1.75 + 0.95 * o, rsp: 0.1 + 0.4 * o, lsw: 0.35, lsp: -0.8, tilt: 0.08 * o, legR: 0.22 * o, bounce: 0.05 * Math.exp(-(b % 1) * 4) });
    } else if (move === 1) {
      const o = sq(Math.sin((b - 0.5) * Math.PI));
      Object.assign(p, { lsw: 2.05 + 0.85 * o, rsw: 2.05 + 0.85 * o, lsp: -0.35, rsp: 0.35, bounce: 0.13 * Math.abs(Math.sin(b * Math.PI)) });
    } else if (move === 2) {
      const o = Math.sin(b * Math.PI);
      Object.assign(p, { legL: 0.5 * o, legR: -0.5 * o, lsw: -0.7 * o, rsw: 0.7 * o, yaw: 0.25 * o, lean: 0.08, bounce: 0.06 * Math.abs(Math.cos(b * Math.PI)) });
    } else {
      const w = Math.sin(t * 5 - k * 0.9);
      Object.assign(p, { lsp: -(1.3 + 0.5 * w), rsp: 1.3 + 0.5 * w, lsw: 0.2, rsw: 0.2, tilt: 0.12 * w, bounce: 0.04 * Math.abs(Math.sin(b * Math.PI)) });
    }
    if (k % 2 && move === 0) { // gespiegelt
      [p.lsw, p.rsw] = [p.rsw, p.lsw]; [p.lsp, p.rsp] = [-p.rsp, -p.lsp]; [p.legL, p.legR] = [p.legR, p.legL];
      p.tilt = -p.tilt; p.yaw = -p.yaw;
    }
    return p;
  }
  function addDancer(k, x, z, t) {
    const p = pose(k, t), o = { mode: 'fig' };
    const Mb = mMul(mMul(mT(x, ROOF + p.bounce, z), mRY(p.yaw)), mRZ(p.tilt));
    for (const [sx, a] of [[-0.1, p.legL], [0.1, p.legR]]) {
      const M = mMul(Mb, mMul(mT(sx, 0.95, 0), mRX(a)));
      addBox(L2, M, -0.075, 0.075, -0.95, 0, -0.085, 0.085, PANTS, { mode: 'fig', faces: { 2: [8, 9, 11] } });
    }
    const Mt = mMul(Mb, mMul(mT(0, 0.95, 0), mRX(-p.lean)));
    addBox(L2, Mt, -0.24, 0.24, 0, 0.62, -0.13, 0.13, SUIT, o);
    const n = mDir(Mt, 0, 0, -1);
    const shirt = [[-0.11, 0.62], [0.11, 0.62], [0, 0.28]].map(([a, b]) => mAp(Mt, a, b, -0.135));
    const tie = [[-0.025, 0.6], [0.025, 0.6], [0.04, 0.36], [0, 0.3], [-0.04, 0.36]].map(([a, b]) => mAp(Mt, a, b, -0.14));
    addPoly(L2, shirt, n, SHIRT, { mode: 'fig', bias: -0.08 });
    addPoly(L2, tie, n, MAG, { flat: true, bias: -0.1 });
    const Mh = mMul(Mt, mMul(mT(0, 0.64, 0), mRX(p.nod)));
    addBox(L2, Mh, -0.105, 0.105, 0, 0.25, -0.115, 0.115, SKIN, { mode: 'fig', faces: { 3: HAIR, 5: HAIR } });
    addPoly(L2, [[-0.1, 0.17], [0.1, 0.17], [0.1, 0.12], [-0.1, 0.12]].map(([a, b]) => mAp(Mh, a, b, -0.12)), mDir(Mh, 0, 0, -1), SHADES, { flat: true, bias: -0.05 });
    for (const [sx, sw, sp] of [[-0.31, p.lsw, p.lsp], [0.31, p.rsw, p.rsp]]) {
      const M = mMul(Mt, mMul(mMul(mT(sx, 0.58, 0), mRZ(sp)), mRX(sw)));
      addBox(L2, M, -0.06, 0.06, -0.6, 0.03, -0.065, 0.065, SUIT, o);
      addBox(L2, M, -0.05, 0.05, -0.72, -0.6, -0.05, 0.05, SKIN, o);
    }
  }

  // ---------- Feuerwerk und Laser ----------
  let fw = [], sparks = [], nextFw = 0, FR = rng(5);
  function resetFx() { fw = []; sparks = []; nextFw = 58; FR = rng(5); }
  function fireworks(t, dt) {
    if (t >= nextFw && t < 83) {
      fw.push({ x: -260 + FR() * 520, y: 60, z: 1650 + FR() * 380, vy: 120 + FR() * 40, burst: t + 1.1 + FR() * 0.4, col: [MAG, CYAN, WHITE, LAV][(FR() * 4) | 0] });
      nextFw = t + (t > 74 ? 0.32 : 0.75) * (0.5 + FR());
    }
    for (let i = fw.length - 1; i >= 0; i--) {
      const r = fw[i];
      r.y += r.vy * dt;
      if (t >= r.burst) {
        const n = 70;
        for (let j = 0; j < n; j++) {
          const th = FR() * Math.PI * 2, ph = Math.acos(FR() * 2 - 1), sp = 30 + FR() * 18;
          sparks.push({ x: r.x, y: r.y, z: r.z, vx: Math.sin(ph) * Math.cos(th) * sp, vy: Math.cos(ph) * sp, vz: Math.sin(ph) * Math.sin(th) * sp, life: 1.8 + FR() * 0.8, max: 2.6, col: j % 9 === 0 ? WHITE : r.col });
        }
        fw.splice(i, 1);
      }
    }
    const drag = Math.pow(0.35, dt);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.vx *= drag; s.vy = s.vy * drag - 14 * dt; s.vz *= drag;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.life -= dt;
      if (s.life <= 0) sparks.splice(i, 1);
    }
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const r of fw) {
      const S = seg(r.x, r.y, r.z, r.x, r.y - 14, r.z);
      if (!S) continue;
      g.strokeStyle = rgba(r.col, 0.9); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
    }
    for (const s of sparks) {
      const S = seg(s.x, s.y, s.z, s.x - s.vx * 0.08, s.y - s.vy * 0.08, s.z - s.vz * 0.08);
      if (!S) continue;
      const a = clamp(s.life / 1.2) * (hash(s.x * 100 | 0, Math.floor(t * 30)) > 0.15 ? 1 : 0.3);
      g.strokeStyle = rgba(s.col, a); g.lineWidth = Math.max(1, Math.min(3, F * 1.2 / S[4]));
      g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
    }
    g.restore();
  }
  function lasers(t) {
    const amt = ease((t - 54.5) / 0.6);
    if (amt <= 0) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const ox = i < 2 ? -9.6 : 9.6, oy = ROOF + 8.8, oz = SIGN_Z + 0.2;
      const a = t * (i % 2 ? 0.9 : -0.7) + i * 1.7;
      const dir = [Math.sin(a) * 0.8, 0.55 + 0.3 * Math.sin(t * 1.3 + i), -0.35 + Math.cos(a) * 0.5];
      const S = seg(ox, oy, oz, ox + dir[0] * 500, oy + dir[1] * 500, oz + dir[2] * 500);
      if (!S) continue;
      const col = i % 2 ? CYAN : MAG;
      g.strokeStyle = rgba(col, 0.22 * amt); g.lineWidth = 4;
      g.beginPath(); g.moveTo(S[0], S[1]); g.lineTo(S[2], S[3]); g.stroke();
      g.strokeStyle = rgba(mix(col, WHITE, 0.5), 0.9 * amt); g.lineWidth = 1;
      g.stroke();
    }
    g.restore();
  }
  function signGlow(t) {
    const on = neonOn(1, t);
    if (!on) return;
    const c = tc(0, ROOF + 0.1, SIGN_Z - 3);
    if (c[2] < NEAR) return;
    const x = SX(c), y = SY(c), r = Math.min(400, F * 14 / c[2]);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(MAG, 0.3 * on)); gr.addColorStop(1, rgba(MAG, 0));
    g.save(); g.globalCompositeOperation = 'lighter';
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }

  // ---------- Szenen ----------
  let curT = 0;
  function sceneIntro(t, dt) {
    g.fillStyle = '#07080a'; g.fillRect(0, 0, W, H);
    starfield(t, dt);
    if (t > 3.2) copperBars(t, 6, 0.35 * ease((t - 3.2) / 1.5));
    textWindow(t, 0.5, 8, (u, a) => drawText('EIN GRUSS AN', W / 2, 38, 3, 'cm', { reveal: u * 9, alpha: a }));
    textWindow(t, 5.4, 8, (u, a) => drawText('ZUM 10-JÄHRIGEN', W / 2, 300, 3, 'mag', { reveal: u * 12, alpha: a, wave: 3, t }));
  }
  function sceneOld(t) {
    if (t < 12) {
      plasma(t);
      g.fillStyle = 'rgba(10,12,15,.35)'; g.fillRect(0, 0, W, H);
      copperBars(t, 5, 0.5);
      drawText('10 JAHRE', W / 2, 70, 9, 'chrome', { wave: 12, t });
      textWindow(t, 9, 12, (u, a) => drawText('DIE UNTERNEHMENSBERATER', W / 2, 180, 3, 'cm', { reveal: u * 14, alpha: a }));
    } else {
      rotozoom(t);
      g.fillStyle = 'rgba(10,12,15,.5)'; g.fillRect(0, 0, W, H);
      drawText('DIE', W / 2, 46, 6, 'cyan', { wave: 5, t });
      drawText('UNTERNEHMENSBERATER', W / 2, 112, 4, 'chrome', { wave: 8, t });
      textWindow(t, 13, 16, (u, a) => drawText('SEIT ZEHN JAHREN IM ANZUG', W / 2, 190, 2, 'mag', { reveal: u * 16, alpha: a }));
    }
  }
  function sceneCity(t, dt) {
    camAt(t);
    const wire = t < 24;
    drawSky(t, wire ? 0 : ease((t - 24) / 1.5));
    if (wire) {
      drawGrid(0.6, MAG);
      drawWire(t);
    } else {
      drawSearchlights(t);
      drawRoad();
      drawGrid(0.28, MAG);
      drawCars(t);
      L0.length = L1.length = L2.length = 0;
      const roofMode = true;
      for (const b of buildings) {
        if (!inView(b.cx, b.top / 2, b.cz, b.r)) continue;
        buildingFaces(b, roofMode);
        if (b.ant) antenna(b, t);
      }
      L0.sort(byDepth); drawItems(L0);
      if (t > 40) {
        roofFloor(t); drawItems(L1);
        signGlow(t);
        addParapet(); addSign(t);
        if (t > 44) DANCERS.forEach(([x, z], k) => addDancer(k, x, z, t));
        L2.sort(byDepth); drawItems(L2);
      }
      lasers(t);
      fireworks(t, dt);
    }
    // Texte
    textWindow(t, 17, 23.6, (u, a) => {
      drawText('ZEHN JAHRE', W / 2, 30, 4, 'cm', { reveal: u * 10, alpha: a });
      drawText('STRATEGIE, STIL UND KRAWATTE', W / 2, 74, 2, 'mag', { reveal: u * 14 - 6, alpha: a });
    });
    textWindow(t, 46.5, 52.5, (u, a) => drawText('NÄCHSTER HALT: DAS DACH', W / 2, 30, 3, 'cm', { reveal: u * 12, alpha: a }));
    textWindow(t, 55.5, 61.8, (u, a) => drawText('HERZLICHEN GLÜCKWUNSCH!', W / 2, 22, 3, 'cm', { reveal: u * 12, alpha: a, wave: 3, t }));
    textWindow(t, 62, 67.8, (u, a) => drawText('10 JAHRE', W / 2, 14, 7, 'chrome', { reveal: u * 10, alpha: a, wave: 6, t }));
    textWindow(t, 68, 75.5, (u, a) => drawText('AUF DIE NÄCHSTEN 10!', W / 2, 22, 3, 'mag', { reveal: u * 12, alpha: a, wave: 3, t }));
    if (t > 76) {
      const a = ease((t - 76) / 1.2);
      g.fillStyle = `rgba(8,10,12,${(0.6 * a).toFixed(3)})`; g.fillRect(0, 0, W, H);
      drawText('10 JAHRE', W / 2, 196, 6, 'chrome', { reveal: (t - 76.6) * 10, wave: 4, t });
      drawText('DIE UNTERNEHMENSBERATER', W / 2, 254, 3, 'cm', { reveal: (t - 77.4) * 14 });
      drawText('AUF DIE NÄCHSTEN 10 JAHRE!', W / 2, 294, 2, 'mag', { reveal: (t - 78.6) * 14 });
    }
  }

  // ---------- Ausgabe auf 1280×720 mit CRT-Look ----------
  const scan = (() => {
    const c = mk(1, 2), x = c.getContext('2d');
    x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(0, 1, 1, 1);
    return octx.createPattern(c, 'repeat');
  })();
  const vignette = (() => {
    const c = mk(OW, OH), x = c.getContext('2d');
    const gr = x.createRadialGradient(OW / 2, OH / 2, OH * 0.35, OW / 2, OH / 2, OH * 0.95);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(4,5,7,.75)');
    x.fillStyle = gr; x.fillRect(0, 0, OW, OH);
    return c;
  })();
  const FLASHES = [8, 16, 24, 54, 76];
  const GLITCH = [[3.05, 3.4], [7.7, 8.15], [15.75, 16.2], [23.75, 24.2], [53.65, 54.15], [75.8, 76.25]];
  function glitchAmt(t) {
    for (const [a, b] of GLITCH) if (t >= a && t <= b) return Math.sin((t - a) / (b - a) * Math.PI);
    if (t > 24 && t < 46 && (t - 24) % 8 < 0.14) return 0.45;
    return 0;
  }
  function present(t) {
    octx.globalCompositeOperation = 'source-over'; octx.globalAlpha = 1;
    octx.imageSmoothingEnabled = false;
    const ga = glitchAmt(t);
    if (ga > 0.02) {
      octx.fillStyle = '#000000'; octx.fillRect(0, 0, OW, OH);
      const n = 18, f = Math.floor(t * 30);
      for (let i = 0; i < n; i++) {
        const y0 = Math.floor(i * H / n), h = Math.floor((i + 1) * H / n) - y0;
        const off = hash(i, f) > 0.55 ? (hash(f, i) - 0.5) * ga * 90 : 0;
        octx.drawImage(buf, 0, y0, W, h, off, y0 * 2, OW, h * 2);
      }
      octx.globalCompositeOperation = 'lighter'; octx.globalAlpha = 0.3 * ga;
      octx.drawImage(buf, 10 * ga, 0, OW, OH);
      octx.globalCompositeOperation = 'source-over'; octx.globalAlpha = 1;
    } else {
      octx.drawImage(buf, 0, 0, OW, OH);
    }
    // Hochaufgelöstes Logo
    if (t > 3 && t < 8.3) {
      const k = backOut((t - 3) / 1.3), spin = Math.max(0, 1 - (t - 3) / 1.6) * Math.PI * 4;
      const a = Math.min(1, (8.3 - t) / 0.5);
      drawLogo(octx, OW / 2 + (ga ? (hash(Math.floor(t * 40)) - 0.5) * 30 * ga : 0), OH / 2 - 10, 300 * k, { sx: Math.cos(spin), glow: 40, alpha: a, line: 0.6 });
    }
    if (t > 76) {
      const k = backOut((t - 76.2) / 1.2), spin = Math.max(0, 1 - (t - 76.2) / 1.4) * Math.PI * 2;
      if (k > 0) drawLogo(octx, OW / 2, 200, 230 * k, { sx: Math.cos(spin), glow: 36, line: 0.6 });
    }
    octx.fillStyle = scan; octx.fillRect(0, 0, OW, OH);
    octx.drawImage(vignette, 0, 0);
    for (const ft of FLASHES) {
      const d = t - ft;
      if (d >= 0 && d < 0.6) { octx.fillStyle = `rgba(231,239,249,${(0.85 * Math.exp(-d * 7)).toFixed(3)})`; octx.fillRect(0, 0, OW, OH); }
    }
    const fade = t < 0.6 ? 1 - t / 0.6 : t > 82.4 ? clamp((t - 82.4) / 1.4) : 0;
    if (fade > 0) { octx.fillStyle = `rgba(0,0,0,${fade.toFixed(3)})`; octx.fillRect(0, 0, OW, OH); }
  }

  function render(t, dt) {
    curT = t;
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (t < 8) sceneIntro(t, dt);
    else if (t < 16) sceneOld(t);
    else sceneCity(t, dt);
    if (t > 8.5 && t < 50) drawScroller(t);
    present(t);
  }

  // ---------- Ablauf, Aufnahme, Bedienung ----------
  const ui = {
    overlay: document.getElementById('overlay'), play: document.getElementById('play'), rec: document.getElementById('record'),
    full: document.getElementById('fullscreen'), dl: document.getElementById('download'), note: document.getElementById('note'),
    stage: document.getElementById('stage'),
  };
  let running = false, perf0 = 0, lastT = 0, recorder = null, chunks = [], aborted = false;

  function reset() { resetStars(); resetFx(); lastT = 0; }
  function start(record) {
    reset();
    ui.overlay.hidden = true; aborted = false;
    const at = Music.start();
    perf0 = performance.now() + (at - Music.now()) * 1000;
    if (record) startRecording(); else recorder = null;
    running = true;
    requestAnimationFrame(frame);
  }
  function frame(now) {
    if (!running) return;
    const t = (now - perf0) / 1000;
    const dt = clamp(t - lastT, 0, 0.1);
    lastT = t;
    render(Math.max(0, t), dt);
    if (t >= END + 0.3) { finish(); return; }
    requestAnimationFrame(frame);
  }
  function startRecording() {
    const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const type = window.MediaRecorder && types.find(x => MediaRecorder.isTypeSupported(x));
    if (!type) { ui.note.textContent = 'Dieser Browser kann leider kein Video aufnehmen.'; recorder = null; return; }
    const stream = new MediaStream([...out.captureStream(60).getVideoTracks(), ...Music.stream().getAudioTracks()]);
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12e6, audioBitsPerSecond: 192000 });
    chunks = [];
    recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.start(1000);
  }
  function finish() {
    running = false;
    const r = recorder; recorder = null;
    if (r && r.state !== 'inactive') {
      r.onstop = () => {
        if (aborted) return;
        const type = r.mimeType || 'video/webm', ext = type.includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(new Blob(chunks, { type }));
        ui.dl.href = url; ui.dl.download = `10-jahre-die-unternehmensberater.${ext}`;
        ui.dl.hidden = false; ui.dl.textContent = `⬇ Video herunterladen (.${ext})`;
        ui.dl.click();
      };
      r.stop();
    }
    Music.stop();
    ui.play.textContent = '▶ Nochmal abspielen';
    ui.overlay.hidden = false;
  }
  ui.play.addEventListener('click', () => start(false));
  ui.rec.addEventListener('click', () => { ui.dl.hidden = true; start(true); });
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (ui.stage.requestFullscreen) ui.stage.requestFullscreen().catch(() => {});
  };
  ui.full.addEventListener('click', toggleFull);
  out.addEventListener('dblclick', toggleFull);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && running) { aborted = true; finish(); }
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) toggleFull();
  });

  // Standbild hinter dem Startdialog
  buildTexture(); reset();
  render(63.2, 0);
  // Zum Testen: ?t=Sekunden zeigt ein Standbild dieser Stelle
  const qt = parseFloat(new URLSearchParams(location.search).get('t'));
  if (!isNaN(qt)) {
    reset();
    if (qt > 58) for (let tt = 58; tt < qt; tt += 1 / 30) { curT = tt; camAt(tt); fireworks(tt, 1 / 30); }
    render(qt, 1 / 30);
    if (new URLSearchParams(location.search).has('still')) ui.overlay.hidden = true;
  }
})();
