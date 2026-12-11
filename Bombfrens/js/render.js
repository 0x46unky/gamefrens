// Zeichnen des Spielfelds (Canvas). Koordinaten: CELL Einheiten je Feld, scale Bildpunkte je Einheit.
const Render = (() => {
  const C = {
    field: '#150d26',
    check: 'rgba(167,123,243,.045)',
    wall: '#574384', wallTop: '#6c56a3', wallDark: '#33245a',
    crate: '#3d2b63', crateEdge: '#7a62b3', crateLine: 'rgba(21,13,38,.55)',
    bomb: '#0d0718', bombShine: 'rgba(241,236,250,.35)',
    fuse: '#f4b942',
    flameOuter: '#f08a4b', flameInner: '#f4b942', flameCore: '#fff3c4',
    text: '#f1ecfa',
  };
  const POWER_STYLE = { 1: '#e8577e', 2: '#f08a4b', 3: '#2ec4b6' };
  let particles = [];

  function burst(x, y, color, n = 12, speed = 80) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.3 + Math.random() * 0.35, c: color });
    }
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function powerIcon(ctx, kind, cx, cy, now) {
    const pulse = 1 + Math.sin(now / 220) * 0.06;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#2a1c45';
    rr(ctx, -12, -12, 24, 24, 6);
    ctx.fill();
    ctx.strokeStyle = POWER_STYLE[kind];
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = POWER_STYLE[kind];
    if (kind === 1) {                       // + Bombe
      ctx.beginPath(); ctx.arc(-1, 2, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(2, -7, 2, 5);
      ctx.fillStyle = C.text;
      ctx.fillRect(5, -9, 5, 1.6); ctx.fillRect(6.7, -10.7, 1.6, 5);
    } else if (kind === 2) {                // Reichweite: Flamme
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.quadraticCurveTo(8, -1, 5, 5);
      ctx.quadraticCurveTo(0, 10, -5, 5);
      ctx.quadraticCurveTo(-8, -1, 0, -9);
      ctx.fill();
      ctx.fillStyle = C.flameInner;
      ctx.beginPath(); ctx.arc(0, 3, 3, 0, Math.PI * 2); ctx.fill();
    } else {                                // Tempo: Blitz
      ctx.beginPath();
      ctx.moveTo(2, -10); ctx.lineTo(-6, 1); ctx.lineTo(-1, 1); ctx.lineTo(-3, 10); ctx.lineTo(6, -2); ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function fren(ctx, a, color, now, label) {
    const cx = a.x * CELL, cy = a.y * CELL;
    const bob = Math.sin(now / 120 + a.color) * (a.moving ? 1.2 : 0.4);
    const s = 24;
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    ctx.beginPath(); ctx.ellipse(cx, cy + 11, 10, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    rr(ctx, cx - s / 2, cy - s / 2 - 2 + bob, s, s, 8);
    ctx.fill();
    // Augen in Blickrichtung
    const [fx, fy] = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]][a.face || 3];
    const ex = cx + fx * 3.5, ey = cy - 4 + bob + fy * 2.5;
    ctx.fillStyle = '#fff';
    for (const ox of [-4.5, 4.5]) { ctx.beginPath(); ctx.ellipse(ex + ox, ey, 3.2, 3.8, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#150d26';
    for (const ox of [-4.5, 4.5]) { ctx.beginPath(); ctx.arc(ex + ox + fx * 1.3, ey + fy * 1.3, 1.7, 0, Math.PI * 2); ctx.fill(); }
    if (label) {
      ctx.font = '700 10px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(21,13,38,.85)';
      ctx.strokeText(label, cx, cy - 18 + bob);
      ctx.fillStyle = C.text;
      ctx.fillText(label, cx, cy - 18 + bob);
    }
  }

  let lastNow = 0;

  /**
   * @param opts { me: id|null, label: Text über der eigenen Figur, names: Namen über allen, now }
   */
  function field(canvas, g, scale, opts) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(g.w * scale), H = Math.round(g.h * scale);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
    }
    const ctx = canvas.getContext('2d');
    const now = opts.now;
    const dt = Math.min(0.1, (now - (lastNow || now)) / 1000);
    lastNow = now;
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
    ctx.fillStyle = C.field;
    ctx.fillRect(0, 0, g.w, g.h);

    // Boden (Schachbrett), Mauern, Kisten
    for (let y = 0; y < g.rows; y++) {
      for (let x = 0; x < g.cols; x++) {
        const i = y * g.cols + x;
        const t = g.grid[i];
        const px = x * CELL, py = y * CELL;
        if (t === TILE.FLOOR) {
          if ((x + y) % 2 === 0) { ctx.fillStyle = C.check; ctx.fillRect(px, py, CELL, CELL); }
        } else if (t === TILE.WALL) {
          ctx.fillStyle = C.wallDark;
          rr(ctx, px + 1, py + 1, CELL - 2, CELL - 2, 4); ctx.fill();
          ctx.fillStyle = C.wall;
          rr(ctx, px + 1, py + 1, CELL - 2, CELL - 6, 4); ctx.fill();
          ctx.fillStyle = C.wallTop;
          ctx.fillRect(px + 5, py + 4, CELL - 10, 2);
        } else {
          // Kiste (BURN: brennt gerade)
          ctx.fillStyle = C.crate;
          rr(ctx, px + 3, py + 3, CELL - 6, CELL - 6, 3); ctx.fill();
          ctx.strokeStyle = C.crateEdge;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.strokeStyle = C.crateLine;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px + 7, py + 7); ctx.lineTo(px + CELL - 7, py + CELL - 7);
          ctx.moveTo(px + CELL - 7, py + 7); ctx.lineTo(px + 7, py + CELL - 7);
          ctx.stroke();
        }
      }
    }

    // Extras
    for (let i = 0; i < g.power.length; i++) {
      const p = g.power[i];
      if (!p || g.grid[i] !== TILE.FLOOR) continue;
      const x = i % g.cols, y = (i - x) / g.cols;
      powerIcon(ctx, p, x * CELL + CELL / 2, y * CELL + CELL / 2, now);
    }

    // Bomben (pulsieren schneller, je kürzer die Zündschnur)
    for (const b of g.bombs) {
      const cx = b.x * CELL + CELL / 2, cy = b.y * CELL + CELL / 2 + 1;
      const urgency = 1 - Math.max(0, Math.min(1, b.t / RULES.fuseMs));
      const pulse = 1 + Math.sin(now / (130 - 80 * urgency)) * (0.06 + 0.06 * urgency);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath(); ctx.ellipse(0, 10, 10, 3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.bomb;
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = BOMB_COLORS[b.owner] || C.text;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = C.bombShine;
      ctx.beginPath(); ctx.arc(-4, -4, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#a99bc4';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(5, -8); ctx.quadraticCurveTo(9, -13, 12, -11); ctx.stroke();
      ctx.fillStyle = (Math.floor(now / 90) % 2) ? C.fuse : C.flameCore;
      ctx.beginPath(); ctx.arc(12, -11, 2.4 + Math.random(), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Flammen
    for (let i = 0; i < g.flame.length; i++) {
      const f = g.flame[i];
      if (f <= 0) continue;
      const x = i % g.cols, y = (i - x) / g.cols;
      const k = Math.max(0, Math.min(1, f / RULES.flameMs));
      const shrink = (1 - k) * 6;
      const px = x * CELL, py = y * CELL;
      ctx.globalAlpha = 0.35 + 0.65 * k;
      ctx.fillStyle = C.flameOuter;
      rr(ctx, px + 1 + shrink / 2, py + 1 + shrink / 2, CELL - 2 - shrink, CELL - 2 - shrink, 8); ctx.fill();
      ctx.fillStyle = C.flameInner;
      rr(ctx, px + 6 + shrink / 2, py + 6 + shrink / 2, CELL - 12 - shrink, CELL - 12 - shrink, 6); ctx.fill();
      ctx.fillStyle = C.flameCore;
      ctx.beginPath(); ctx.arc(px + CELL / 2, py + CELL / 2, 4 * k + 1, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Figuren (von oben nach unten, damit sich Überlappungen richtig decken)
    const order = g.actors.filter(a => a.alive).sort((a, b) => a.y - b.y);
    for (const a of order) {
      const isMe = opts.me && a.id === opts.me;
      const label = isMe ? opts.label : (opts.names ? a.name : '');
      fren(ctx, a, BOMB_COLORS[a.color], now, label);
    }

    // Funken
    particles = particles.filter(p => (p.t += dt) < p.life);
    for (const p of particles) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.92; p.vy *= 0.92;
      ctx.globalAlpha = 1 - p.t / p.life;
      ctx.fillStyle = p.c;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }

  return { field, burst };
})();
