// Zeichnen auf Canvas: Hauptfeld, Vorschau/Halten, Mini-Felder der Gegner.
const Render = (() => {
  // Eigene Farben (passend zum Wrdfrens-Lila)
  const COLORS = {
    I: '#2ec4b6', O: '#f4b942', T: '#a77bf3', S: '#7bd389',
    Z: '#e8577e', J: '#4d8ef0', L: '#f08a4b', G: '#5d4d7a',
  };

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

  function cell(ctx, x, y, s, color, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
    if (s >= 10) {
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(x + 1, y + 1, s - 2, Math.max(2, s * 0.15));
      ctx.fillStyle = 'rgba(0,0,0,.18)';
      ctx.fillRect(x + 1, y + s - 1 - Math.max(2, s * 0.12), s - 2, Math.max(2, s * 0.12));
    }
    ctx.globalAlpha = 1;
  }

  function grid(ctx, w, h, s) {
    ctx.fillStyle = '#150d26';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(167,123,243,.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < COLS; x++) { ctx.moveTo(x * s + .5, 0); ctx.lineTo(x * s + .5, h); }
    for (let y = 1; y < ROWS; y++) { ctx.moveTo(0, y * s + .5); ctx.lineTo(w, y * s + .5); }
    ctx.stroke();
  }

  /** Hauptfeld mit Geisterstein und Anzeige für wartenden Müll. */
  function board(canvas, game, s, flash = null) {
    const w = COLS * s, h = ROWS * s;
    if (canvas._s !== s) { canvas._ctx = setup(canvas, w, h); canvas._s = s; }
    const ctx = canvas._ctx;
    grid(ctx, w, h, s);

    for (let y = HIDDEN; y < TOTAL_ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = game.board[y][x];
        if (c) cell(ctx, x * s, (y - HIDDEN) * s, s, COLORS[c]);
      }
    }

    if (game.active && game.status === 'playing') {
      const gy = game.ghostY();
      const color = COLORS[game.active.type];
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2;
      for (const [x, y] of game.cells({ ...game.active, y: gy })) {
        if (y >= HIDDEN) ctx.strokeRect(x * s + 2, (y - HIDDEN) * s + 2, s - 4, s - 4);
      }
      ctx.globalAlpha = 1;
      for (const [x, y] of game.cells()) {
        if (y >= HIDDEN) cell(ctx, x * s, (y - HIDDEN) * s, s, color);
      }
    }

    // Kurzes Aufleuchten nach gelöschten Reihen
    if (flash && flash.alpha > 0) {
      if (flash.rows && flash.rows.length) {
        ctx.fillStyle = `rgba(255,255,255,${flash.alpha * 0.8})`;
        for (const y of flash.rows) ctx.fillRect(0, y * s, w, s);
      } else {
        ctx.fillStyle = `rgba(255,255,255,${flash.alpha * 0.35})`;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Wartender Müll: roter Balken am linken Rand
    const pending = Math.min(ROWS, game.pendingLines);
    if (pending) {
      ctx.fillStyle = '#ff5d73';
      ctx.fillRect(0, h - pending * s, 4, pending * s);
    }
  }

  /** Einzelner Stein zentriert in einem kleinen Feld (Vorschau, Halten). */
  function piece(ctx, type, cx, cy, s, alpha = 1) {
    if (!type) return;
    const cells = ROTATIONS[type][0];
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const ox = cx - ((maxX - minX + 1) * s) / 2 - minX * s;
    const oy = cy - ((maxY - minY + 1) * s) / 2 - minY * s;
    for (const [x, y] of cells) cell(ctx, ox + x * s, oy + y * s, s, COLORS[type], alpha);
  }

  function side(canvas, types, s, dim = false) {
    const box = s * 3;
    const w = s * 5, h = box * Math.max(1, types.length);
    if (canvas._key !== `${s}/${types.length}`) {
      canvas._ctx = setup(canvas, w, h);
      canvas._key = `${s}/${types.length}`;
    }
    const ctx = canvas._ctx;
    ctx.clearRect(0, 0, w, h);
    types.forEach((t, i) => piece(ctx, t, w / 2, box * i + box / 2, i === 0 ? s : s * 0.8, dim ? 0.35 : 1));
  }

  /** Mini-Feld eines Gegners aus dem Text-Schnappschuss (COLS × ROWS Zeichen). */
  function mini(canvas, snap, s, dead = false) {
    const w = COLS * s, h = ROWS * s;
    if (canvas._s !== s) { canvas._ctx = setup(canvas, w, h); canvas._s = s; }
    const ctx = canvas._ctx;
    ctx.fillStyle = '#150d26';
    ctx.fillRect(0, 0, w, h);
    if (snap) {
      for (let i = 0; i < snap.length && i < COLS * ROWS; i++) {
        const c = snap[i];
        if (c !== '.' && COLORS[c]) cell(ctx, (i % COLS) * s, Math.floor(i / COLS) * s, s, COLORS[c], dead ? 0.35 : 1);
      }
    }
  }

  return { COLORS, board, side, mini };
})();
