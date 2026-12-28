// Zeichnen auf Canvas: Hintergrund und Spuren liegen auf eigenen Ebenen,
// neue Spurstücke werden nur dazugemalt; darüber jedes Bild die Köpfe.
const Render = (() => {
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
    // feines Punkteraster alle 25 Einheiten
    const step = 25 * s;
    const r = Math.max(0.7, s * 0.55);
    ctx.fillStyle = 'rgba(167,123,243,.16)';
    for (let y = step; y < h - 1; y += step) {
      for (let x = step; x < w - 1; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Wand
    ctx.strokeStyle = 'rgba(167,123,243,.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
  }

  /** Nur die noch nicht gemalten Spurstücke ergänzen. */
  function trails(ctx, game, s, drawn) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = RULES.line * s;
    game.snakes.forEach((sn, i) => {
      let k = drawn[i] || 1;
      if (k >= sn.px.length) return;
      ctx.strokeStyle = CURVE_COLORS[sn.color];
      ctx.beginPath();
      let open = false;
      for (; k < sn.px.length; k++) {
        if (sn.pg[k]) { open = false; continue; }
        if (!open) { ctx.moveTo(sn.px[k - 1] * s, sn.py[k - 1] * s); open = true; }
        ctx.lineTo(sn.px[k] * s, sn.py[k] * s);
      }
      ctx.stroke();
      drawn[i] = k;
    });
  }

  /** Vorausberechnetes Stück ab dem letzten bestätigten Punkt; bei den anderen blasser, weil nur geschätzt. */
  function predicted(ctx, sn, s, isMe) {
    const p = sn.pred, n = p.px.length;
    ctx.strokeStyle = CURVE_COLORS[sn.color];
    ctx.lineWidth = RULES.line * s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = isMe ? 1 : 0.5;
    ctx.beginPath();
    let open = false, lx = sn.x * s, ly = sn.y * s;
    for (let k = 0; k < n; k++) {
      const f = (k + 1) / n; // Abweichung zur Spitze hin verteilt, damit die Linie nicht abreißt
      const x = (p.px[k] + p.ox * f) * s, y = (p.py[k] + p.oy * f) * s;
      if (p.pg[k]) open = false;
      else {
        if (!open) { ctx.moveTo(lx, ly); open = true; }
        ctx.lineTo(x, y);
      }
      lx = x; ly = y;
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** Wo der Kopf zu sehen ist. */
  const headOf = sn => (sn.pred && sn.pred.px.length
    ? [sn.pred.x + sn.pred.ox, sn.pred.y + sn.pred.oy] : [sn.x, sn.y]);

  function circle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function arrow(ctx, x, y, a, len, color) {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.85;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - Math.cos(a + side * 0.5) * 7, ey - Math.sin(a + side * 0.5) * 7);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /**
   * Das ganze Feld.
   * @param {object} opt { me: eigene ID, label: Text am eigenen Kopf, arrows: Startrichtung zeigen, now }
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
      canvas._trail = layer(w, h);
      canvas._game = null;
    }
    if (canvas._game !== game) {
      // neues Spiel oder neue Größe: Spuren von vorn malen
      canvas._game = game;
      canvas._drawn = [];
      canvas._trail._ctx.clearRect(0, 0, w, h);
    }
    trails(canvas._trail._ctx, game, s, canvas._drawn);

    const ctx = canvas._ctx;
    ctx.drawImage(canvas._bg, 0, 0, w, h);
    ctx.drawImage(canvas._trail, 0, 0, w, h);
    if (game.status === 'idle') return;

    const now = opt.now || performance.now();
    const r = Math.max(2.6, RULES.line * 0.8 * s);
    // der eigene Kopf zuletzt, damit er oben liegt
    const order = [...game.snakes].sort((a, b) => (a.id === opt.me) - (b.id === opt.me));
    for (const sn of order) {
      if (sn.pred) predicted(ctx, sn, s, sn.id === opt.me);
      const [x, y] = headOf(sn).map(v => v * s);
      const col = CURVE_COLORS[sn.color];
      if (sn.alive) {
        ctx.shadowColor = col;
        ctx.shadowBlur = 10;
        ctx.fillStyle = col;
        circle(ctx, x, y, r);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#fff';
        circle(ctx, x, y, r * 0.45);
        if (opt.arrows) arrow(ctx, x, y, sn.a, Math.max(22, 26 * s), col);
      } else {
        // Absturzstelle: kleines Kreuz
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
        ctx.stroke();
      }
    }

    const mine = opt.me && game.snakes.find(sn => sn.id === opt.me && sn.alive);
    if (mine && opt.label) {
      const [x, y] = headOf(mine).map(v => v * s);
      const pulse = 0.5 + 0.5 * Math.sin(now / 150);
      ctx.strokeStyle = `rgba(255,255,255,${0.4 + 0.5 * pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * (2.4 + 0.8 * pulse), 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 4;
      const ty = y - r * 3.4 < 16 ? y + r * 3.4 + 14 : y - r * 3.4;
      ctx.fillText(opt.label, Math.min(w - 20, Math.max(20, x)), ty);
      ctx.shadowBlur = 0;
    }
  }

  return { field };
})();
