// Zeichnen auf Canvas: Labyrinth auf eigener Ebene (nur neu, wenn sich Labyrinth oder Größe ändern),
// darüber jedes Bild Geschosse, Panzer und Funken.
const Render = (() => {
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

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Boden mit dezentem Zellraster und die Wände. */
  function background(ctx, maze, w, h, s) {
    ctx.fillStyle = '#150d26';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(167,123,243,.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < maze.cols; x++) { ctx.moveTo(x * CELL * s + 0.5, 0); ctx.lineTo(x * CELL * s + 0.5, h); }
    for (let y = 1; y < maze.rows; y++) { ctx.moveTo(0, y * CELL * s + 0.5); ctx.lineTo(w, y * CELL * s + 0.5); }
    ctx.stroke();
    // kleine Punkte in den Zellmitten
    ctx.fillStyle = 'rgba(167,123,243,.1)';
    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) {
        ctx.beginPath();
        ctx.arc((x + 0.5) * CELL * s, (y + 0.5) * CELL * s, Math.max(1, s), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Wände: Schatten, Füllung, helle Oberkante
    const r = Math.min(3, WALL * s / 2);
    for (const pass of ['shadow', 'fill', 'edge']) {
      for (const o of maze.rects) {
        const x = o.x0 * s, y = o.y0 * s, ww = (o.x1 - o.x0) * s, hh = (o.y1 - o.y0) * s;
        if (pass === 'shadow') {
          ctx.fillStyle = 'rgba(0,0,0,.35)';
          roundRect(ctx, x + 1.5 * s, y + 2 * s, ww, hh, r);
          ctx.fill();
        } else if (pass === 'fill') {
          ctx.fillStyle = '#574384';
          roundRect(ctx, x, y, ww, hh, r);
          ctx.fill();
        } else {
          ctx.strokeStyle = 'rgba(169,155,196,.55)';
          ctx.lineWidth = 1;
          roundRect(ctx, x + 0.5, y + 0.5, ww - 1, hh - 1, r);
          ctx.stroke();
        }
      }
    }
  }

  /** Panzer: Ketten, Wanne in Spielerfarbe, Turm mit Rohr; Schutzschild als Ring. */
  function tank(ctx, t, s, now, isMe, time) {
    const R = RULES.tankR * s;
    const col = TANK_COLORS[t.color];
    ctx.rotate(t.a);
    // Ketten (laufen sichtbar, wenn der Panzer fährt)
    const L = R * 1.05, tw = R * 0.42;
    for (const side of [-1, 1]) {
      const y = side * (R * 0.78) - tw / 2;
      ctx.fillStyle = '#2a1c45';
      roundRect(ctx, -L, y, L * 2, tw, tw * 0.35);
      ctx.fill();
      ctx.strokeStyle = 'rgba(241,236,250,.28)';
      ctx.lineWidth = 1;
      const off = t.move ? ((time * 40) % 4) * s : 0;
      ctx.beginPath();
      for (let x = -L + off; x < L; x += 4 * s) { ctx.moveTo(x, y + 1); ctx.lineTo(x, y + tw - 1); }
      ctx.stroke();
    }
    // Wanne
    ctx.fillStyle = col;
    ctx.shadowColor = col;
    ctx.shadowBlur = isMe ? 12 : 5;
    roundRect(ctx, -R * 0.9, -R * 0.62, R * 1.8, R * 1.24, R * 0.3);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(21,13,38,.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Rohr und Turm
    ctx.fillStyle = '#e6dcf7';
    roundRect(ctx, 0, -R * 0.15, R * 1.45, R * 0.3, R * 0.1);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.rotate(-t.a);
    if (t.shield) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 90);
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.35 + 0.45 * pulse;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, R * 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  /** Funken an einer Stelle (Feld-Einheiten). */
  function burst(x, y, color, n = 12, speed = 80) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
      const max = 300 + Math.random() * 450;
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, color });
    }
    if (sparks.length > 600) sparks = sparks.slice(-600);
  }

  let lastNow = 0;
  function moveSparks(now) {
    const dt = Math.min(50, lastNow ? now - lastNow : 0);
    lastNow = now;
    for (const p of sparks) {
      p.life -= dt;
      p.x += p.vx * dt / 1000;
      p.y += p.vy * dt / 1000;
      p.vx *= 0.95;
      p.vy *= 0.95;
    }
    sparks = sparks.filter(p => p.life > 0);
  }

  /**
   * Das ganze Feld.
   * @param {object} opt { me: eigene ID, label: Text am eigenen Panzer, now }
   */
  function field(canvas, game, scale, opt = {}) {
    const w = Math.round(game.w * scale), h = Math.round(game.h * scale);
    const s = w / game.w;
    const key = `${w}x${h}x${window.devicePixelRatio || 1}`;
    if (canvas._key !== key) {
      canvas._ctx = setup(canvas, w, h);
      canvas._key = key;
      canvas._bg = layer(w, h);
      canvas._maze = null;
    }
    if (canvas._maze !== game.maze) {
      canvas._maze = game.maze;
      canvas._bg._ctx.clearRect(0, 0, w, h);
      background(canvas._bg._ctx, game.maze, w, h, s);
    }
    if (canvas._game !== game) {
      canvas._game = game;
      sparks = [];
    }
    const ctx = canvas._ctx;
    ctx.drawImage(canvas._bg, 0, 0, w, h);
    const now = opt.now || performance.now();
    if (game.status === 'idle') return;
    const time = now / 1000;

    // das eigene Fahrzeug zuletzt, damit es oben liegt
    const order = [...game.tanks].sort((a, b) => (a.id === opt.me) - (b.id === opt.me));
    for (const t of order) {
      if (t.dead || t.out) continue;
      const view = { a: t.a, color: t.color, move: t.move, shield: game.tick < t.shieldUntil };
      ctx.save();
      ctx.translate(t.x * s, t.y * s);
      tank(ctx, view, s, now, t.id === opt.me, time);
      ctx.restore();
    }

    for (const b of game.bullets) {
      const x = b.x * s, y = b.y * s;
      ctx.fillStyle = TANK_COLORS[b.c];
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, RULES.bulletR * 1.6 * s), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.8, RULES.bulletR * 0.9 * s), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.9, RULES.bulletR * 0.4 * s), 0, Math.PI * 2);
      ctx.fill();
    }

    moveSparks(now);
    for (const p of sparks) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x * s - 1.3, p.y * s - 1.3, 2.6, 2.6);
    }
    ctx.globalAlpha = 1;

    const mine = opt.me && game.tanks.find(t => t.id === opt.me && !t.dead && !t.out);
    if (mine && opt.label) {
      const x = mine.x * s, y = mine.y * s;
      const r = RULES.tankR * s;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      const ty = y - r * 2.2 < 16 ? y + r * 2.2 + 14 : y - r * 2.2;
      ctx.fillText(opt.label, Math.min(w - 20, Math.max(20, x)), ty);
      ctx.shadowBlur = 0;
    }
  }

  return { field, burst };
})();
