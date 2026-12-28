// Zeichnen auf Canvas: Sternenhintergrund auf eigener Ebene, darüber jedes Bild Brocken, Geschosse,
// Schiffe und Funken. Die Ränder sind offen: was über den Rand ragt, erscheint auch gegenüber.
const Render = (() => {
  const ROCK_FILL = ['#4a3870', '#3f2f63', '#352757'];
  const ROCK_EDGE = ['#a99bc4', '#8f7db5', '#7d68ad'];
  const shapes = new Map();   // Brocken-Umriss je id
  let sparks = [];            // Funken: { x, y, vx, vy, life, max, color } in Feld-Einheiten

  /** Canvas auf Gerätepixel einstellen; gibt den 2D-Kontext in CSS-Pixeln zurück. */
  function setup(canvas, w, h) {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function layer(w, h) {
    const c = document.createElement('canvas');
    c._ctx = setup(c, w, h);
    return c;
  }

  function background(ctx, w, h, s) {
    ctx.fillStyle = '#150d26';
    ctx.fillRect(0, 0, w, h);
    // Sterne: immer dieselben (fester Seed), dezent
    const rnd = mulberry32(4242);
    const count = Math.round((w * h) / (s * s) / 900);
    for (let i = 0; i < count; i++) {
      const x = rnd() * w, y = rnd() * h;
      const big = rnd() < 0.12;
      ctx.fillStyle = `rgba(167,123,243,${big ? 0.35 : 0.08 + rnd() * 0.14})`;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.6, s * (big ? 0.9 : 0.5)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Unregelmäßiger Umriss je Brocken (aus der id, damit er überall gleich aussieht). */
  function shape(id) {
    let sh = shapes.get(id);
    if (sh) return sh;
    const rnd = mulberry32(id * 7919 + 13);
    const n = 9 + Math.floor(rnd() * 4);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
      pts.push([Math.cos(a), Math.sin(a), 0.8 + rnd() * 0.24]);
    }
    const craters = [];
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * 0.45;
      craters.push([Math.cos(a) * d, Math.sin(a) * d, 0.12 + rnd() * 0.12]);
    }
    sh = { pts, craters, spin: (rnd() - 0.5) * 1.2, a0: rnd() * Math.PI * 2 };
    shapes.set(id, sh);
    if (shapes.size > 3000) shapes.clear();
    return sh;
  }

  /** fn(x, y) für die Stelle und – falls das Objekt über den Rand ragt – für die gegenüberliegende. */
  function wrapped(x, y, r, W, H, fn) {
    const xs = [x], ys = [y];
    if (x < r) xs.push(x + W); else if (x > W - r) xs.push(x - W);
    if (y < r) ys.push(y + H); else if (y > H - r) ys.push(y - H);
    for (const px of xs) for (const py of ys) fn(px, py);
  }

  function rock(ctx, o, s, t) {
    const sh = shape(o.id);
    const r = o.r * s;
    const rot = sh.a0 + sh.spin * t;
    const c = Math.cos(rot), sn = Math.sin(rot);
    ctx.beginPath();
    sh.pts.forEach(([px, py, k], i) => {
      const x = (px * c - py * sn) * r * k, y = (px * sn + py * c) * r * k;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = ROCK_FILL[o.size];
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, 1.6 * s);
    ctx.strokeStyle = ROCK_EDGE[o.size];
    ctx.stroke();
    ctx.fillStyle = 'rgba(21,13,38,.45)';
    for (const [cx, cy, cr] of sh.craters) {
      ctx.beginPath();
      ctx.arc((cx * c - cy * sn) * r, (cx * sn + cy * c) * r, cr * r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** Schiff: rundliche Pfeilform mit Kanzel; Schub als Flamme, Schutzschild als Ring. */
  function ship(ctx, sh, s, now, isMe) {
    const R = RULES.shipR * s;
    const col = SHIP_COLORS[sh.color];
    ctx.rotate(sh.a);
    if (sh.thrust) {
      const len = R * (1.1 + 0.5 * Math.random());
      ctx.fillStyle = '#f4b942';
      ctx.beginPath();
      ctx.moveTo(-R * 0.55, -R * 0.45);
      ctx.lineTo(-R * 0.55 - len, 0);
      ctx.lineTo(-R * 0.55, R * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f08a4b';
      ctx.beginPath();
      ctx.moveTo(-R * 0.55, -R * 0.25);
      ctx.lineTo(-R * 0.55 - len * 0.55, 0);
      ctx.lineTo(-R * 0.55, R * 0.25);
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(R * 1.45, 0);
    ctx.quadraticCurveTo(R * 0.2, -R * 0.35, -R, -R * 0.95);
    ctx.quadraticCurveTo(-R * 0.45, 0, -R, R * 0.95);
    ctx.quadraticCurveTo(R * 0.2, R * 0.35, R * 1.45, 0);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = isMe ? 12 : 6;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(R * 0.15, 0, R * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(-sh.a);
    if (sh.shield) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** Funken an einer Stelle (Feld-Einheiten). */
  function burst(x, y, color, n = 12, speed = 80) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
      const max = 350 + Math.random() * 450;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, color });
    }
    if (sparks.length > 600) sparks = sparks.slice(-600);
  }

  let lastNow = 0;
  function moveSparks(now, W, H) {
    const dt = Math.min(50, lastNow ? now - lastNow : 0);
    lastNow = now;
    for (const p of sparks) {
      p.life -= dt;
      p.x = wrap(p.x + p.vx * dt / 1000, W);
      p.y = wrap(p.y + p.vy * dt / 1000, H);
      p.vx *= 0.985;
      p.vy *= 0.985;
    }
    sparks = sparks.filter(p => p.life > 0);
  }

  /**
   * Das ganze Feld.
   * @param {object} opt { me: eigene ID, label: Text am eigenen Schiff, now }
   */
  function field(canvas, game, scale, opt = {}) {
    const w = Math.round(game.w * scale), h = Math.round(game.h * scale);
    const s = w / game.w;
    const key = `${w}x${h}x${window.devicePixelRatio || 1}`;
    if (canvas._key !== key) {
      canvas._ctx = setup(canvas, w, h);
      canvas._key = key;
      canvas._bg = layer(w, h);
      background(canvas._bg._ctx, w, h, s);
    }
    if (canvas._game !== game) {
      canvas._game = game;
      sparks = [];
    }
    const ctx = canvas._ctx;
    ctx.drawImage(canvas._bg, 0, 0, w, h);
    const now = opt.now || performance.now();
    const t = game.time / 1000;

    for (const o of game.rocks) {
      wrapped(o.x * s, o.y * s, o.r * s * 1.1, w, h, (x, y) => {
        ctx.save();
        ctx.translate(x, y);
        rock(ctx, o, s, t);
        ctx.restore();
      });
    }
    if (game.status === 'idle') return;

    for (const b of game.bullets) {
      const x = b.x * s, y = b.y * s;
      ctx.fillStyle = SHIP_COLORS[b.c];
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2.5, 3.2 * s), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.2, 1.4 * s), 0, Math.PI * 2);
      ctx.fill();
    }

    moveSparks(now, game.w, game.h);
    for (const p of sparks) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x * s - 1.2, p.y * s - 1.2, 2.4, 2.4);
    }
    ctx.globalAlpha = 1;

    // das eigene Schiff zuletzt, damit es oben liegt
    const order = [...game.ships].sort((a, b) => (a.id === opt.me) - (b.id === opt.me));
    for (const sh of order) {
      if (sh.dead || sh.out) continue;
      const view = { a: sh.a + sh.oa, color: sh.color, thrust: sh.thrust, shield: game.tick < sh.shieldUntil };
      wrapped(wrap(sh.x + sh.ox, game.w) * s, wrap(sh.y + sh.oy, game.h) * s, RULES.shipR * s * 2, w, h, (x, y) => {
        ctx.save();
        ctx.translate(x, y);
        ship(ctx, view, s, now, sh.id === opt.me);
        ctx.restore();
      });
    }

    const mine = opt.me && game.ships.find(sh => sh.id === opt.me && !sh.dead && !sh.out);
    if (mine && opt.label) {
      const x = wrap(mine.x + mine.ox, game.w) * s, y = wrap(mine.y + mine.oy, game.h) * s;
      const r = RULES.shipR * s;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      const ty = y - r * 2.6 < 16 ? y + r * 2.6 + 14 : y - r * 2.6;
      ctx.fillText(opt.label, Math.min(w - 20, Math.max(20, x)), ty);
      ctx.shadowBlur = 0;
    }
  }

  return { field, burst };
})();
