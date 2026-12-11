// Zeichnen auf dem Canvas. Welt: Höhe RULES.H, Breite je nach Bildschirm (viewW).
const PLAYER_COLORS = ['#7bd389', '#e8577e', '#f4b942', '#4d8ef0', '#a77bf3', '#f08a4b', '#2ec4b6', '#e6dcf7'];

const Render = (() => {
  const C = {
    field: '#150d26',
    pattern: 'rgba(167,123,243,.07)',
    far: 'rgba(167,123,243,.06)',
    marker: 'rgba(167,123,243,.18)',
    block: '#2a1c45',
    blockEdge: '#4a3870',
    blockTop: '#a77bf3',
    float: '#574384',
    spike: '#e8577e',
    coin: '#f4b942',
    best: '#2ec4b6',
    text: '#f1ecfa',
    muted: '#a99bc4',
  };
  const PX = 110;            // Bildschirmposition der Figur

  let ctx = null;
  let viewW = 480;
  let scale = 1;
  let skyPx = 0;             // zusätzlicher Himmel über der Welt (Gerätepixel)
  let fx = [];               // Staub/Funken: { x, y, vx, vy, t, life, c }

  /** cssH: ganze Canvas-Höhe; fieldH: davon die Welt (unten), darüber nur Himmel. */
  function setup(canvas, cssW, cssH, fieldH = cssH) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    scale = fieldH / RULES.H * dpr;
    skyPx = (cssH - fieldH) * dpr;
    viewW = cssW / fieldH * RULES.H;
    ctx = canvas.getContext('2d');
  }

  function burst(x, y, color, n = 6, spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI + Math.random() * Math.PI;
      const s = (40 + Math.random() * 80) * spread;
      fx.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.35 + Math.random() * 0.25, c: color });
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** Spielfigur: rundes Wesen mit Augen; sq > 0 gestaucht, < 0 gestreckt. */
  function fren(x, y, color, { sq = 0, alpha = 1, dead = false, blink = false } = {}) {
    const S = RULES.SIZE;
    const w = S * (1 + sq * 0.25), h = S * (1 - sq * 0.25);
    const left = x + (S - w) / 2;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    roundRect(left, y - h, w, h, 7);
    ctx.fill();
    // Augen
    const ey = y - h * 0.62;
    const ex = left + w * 0.58;
    ctx.fillStyle = '#fff';
    if (dead) {
      ctx.strokeStyle = '#150d26';
      ctx.lineWidth = 1.6;
      for (const ox of [0, 7]) {
        ctx.beginPath();
        ctx.moveTo(ex + ox - 2.5, ey - 2.5); ctx.lineTo(ex + ox + 2.5, ey + 2.5);
        ctx.moveTo(ex + ox + 2.5, ey - 2.5); ctx.lineTo(ex + ox - 2.5, ey + 2.5);
        ctx.stroke();
      }
    } else {
      for (const ox of [0, 7]) {
        ctx.beginPath();
        if (blink) ctx.rect(ex + ox - 3, ey, 6, 1.4);
        else ctx.ellipse(ex + ox, ey, 3, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!blink) {
        ctx.fillStyle = '#150d26';
        for (const ox of [0, 7]) { ctx.beginPath(); ctx.arc(ex + ox + 1.2, ey + 0.4, 1.6, 0, Math.PI * 2); ctx.fill(); }
      }
    }
    ctx.globalAlpha = 1;
  }

  function spikeRow(s) {
    ctx.fillStyle = C.spike;
    for (let x = s.x0; x < s.x1 - 1; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x + 1, s.y);
      ctx.lineTo(x + 8, s.y - 13);
      ctx.lineTo(x + 15, s.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  /**
   * @param run     eigener Lauf
   * @param ghosts  [{ run, name, color }]
   * @param opts    { now, dt, best, bestLabel, squash, blink, labelGhosts }
   */
  function draw(run, ghosts, opts) {
    if (!ctx) return;
    const H = RULES.H;
    const camX = run.x - PX;
    const sky = skyPx / scale;
    ctx.setTransform(scale, 0, 0, scale, 0, skyPx);
    ctx.fillStyle = C.field;
    ctx.fillRect(0, -sky - 1, viewW, H + sky + 2);

    // ferne Hügel (Parallaxe)
    ctx.fillStyle = C.far;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let sx = 0; sx <= viewW + 8; sx += 8) {
      const wx = (sx + camX * 0.25) / 60;
      ctx.lineTo(sx, 150 + Math.sin(wx) * 18 + Math.sin(wx * 0.37 + 1) * 26);
    }
    ctx.lineTo(viewW, H);
    ctx.fill();

    // Punktmuster
    ctx.fillStyle = C.pattern;
    const off = (camX * 0.5) % 24;
    for (let x = -off; x < viewW; x += 24) for (let y = 12 - Math.ceil(sky / 24) * 24; y < H; y += 24) ctx.fillRect(x, y, 2, 2);

    ctx.save();
    ctx.translate(-camX, 0);

    // Meter-Marken alle 100 m
    ctx.font = '600 9px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    const step = 100 * RULES.UNIT_PER_M;
    for (let mx = Math.ceil(camX / step) * step; mx < camX + viewW; mx += step) {
      if (mx <= 0) continue;
      ctx.strokeStyle = C.marker;
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.moveTo(mx, -sky); ctx.lineTo(mx, H); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C.muted;
      ctx.fillText(`${mx / RULES.UNIT_PER_M} m`, mx + 3, 12 - sky);
    }
    // eigener Bestwert
    if (opts.best > 0) {
      const bx = opts.best * RULES.UNIT_PER_M;
      if (bx > camX - 40 && bx < camX + viewW + 40) {
        ctx.strokeStyle = C.best;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(bx, -sky); ctx.lineTo(bx, H); ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        ctx.fillStyle = C.best;
        ctx.fillText(opts.bestLabel || '', bx + 3, 24 - sky);
      }
    }

    const vis = o => o.x1 > camX - 20 && o.x0 < camX + viewW + 20;
    // Plattformen
    for (const s of run.solids) {
      if (!vis(s)) continue;
      ctx.fillStyle = C.block;
      ctx.fillRect(s.x0, s.top, s.x1 - s.x0, H - s.top + 2);
      ctx.strokeStyle = C.blockEdge;
      ctx.strokeRect(s.x0 + 0.5, s.top + 0.5, s.x1 - s.x0 - 1, H - s.top + 4);
      ctx.fillStyle = C.blockTop;
      ctx.fillRect(s.x0, s.top, s.x1 - s.x0, 3);
      // Kacheln
      ctx.fillStyle = 'rgba(167,123,243,.08)';
      for (let x = Math.ceil(s.x0 / 20) * 20; x < s.x1 - 4; x += 20) ctx.fillRect(x, s.top + 10, 1, H - s.top);
    }
    for (const f of run.floats) {
      if (!vis(f)) continue;
      ctx.fillStyle = C.float;
      roundRect(f.x0, f.y, f.x1 - f.x0, 8, 3);
      ctx.fill();
      ctx.fillStyle = C.blockTop;
      ctx.fillRect(f.x0 + 2, f.y, f.x1 - f.x0 - 4, 2);
    }
    for (const s of run.spikes) if (vis(s)) spikeRow(s);

    // Münzen (drehen sich)
    const spin = Math.abs(Math.sin(opts.now / 260));
    for (const c of run.coinList) {
      if (c.got || c.x < camX - 10 || c.x > camX + viewW + 10) continue;
      ctx.fillStyle = C.coin;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 1 + 5 * spin, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fillRect(c.x - spin * 2, c.y - 3, 1.5 * spin, 4);
    }

    // Geister
    ctx.font = '600 8px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    for (const g of ghosts) {
      const r = g.run;
      if (r.x < camX - 40 || r.x > camX + viewW + 40) continue;
      const dead = r.status === 'dead';
      fren(r.x, Math.min(r.p.y, H - 4), g.color, { alpha: dead ? 0.22 : 0.4, dead });
      if (opts.labelGhosts) {
        ctx.globalAlpha = dead ? 0.35 : 0.75;
        ctx.fillStyle = C.text;
        ctx.fillText(g.name, r.x + RULES.SIZE / 2, Math.min(r.p.y, H - 4) - RULES.SIZE - 4);
        ctx.globalAlpha = 1;
      }
    }

    // Effekte
    const dt = opts.dt / 1000;
    fx = fx.filter(p => (p.t += dt) < p.life);
    for (const p of fx) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt;
      ctx.globalAlpha = 1 - p.t / p.life;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }
    ctx.globalAlpha = 1;

    // eigene Figur
    if (opts.hidePlayer) { ctx.restore(); return; }
    const dead = run.status === 'dead';
    fren(run.x, Math.min(run.p.y, H + 30), PLAYER_COLORS[0], { sq: opts.squash || 0, dead, blink: opts.blink });

    ctx.restore();
  }

  return { setup, draw, burst, PX, get viewW() { return viewW; } };
})();
