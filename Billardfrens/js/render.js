// Zeichnen: Tisch, Bälle mit Augen, Queue und Hilfslinien. Welt in cm (siehe TABLE), hochkant um 90° gedreht.
const Render = (() => {
  const FELT = '#150d26';
  const RAIL = '#2a1c45';
  const RAIL_EDGE = '#4a3870';
  const CUSHION = '#3a2861';
  const LINE = 'rgba(167, 123, 243, .16)';
  const particles = [];

  /** Ansicht: s = CSS-Pixel je cm, rot = hochkant gedreht. */
  function size(view) {
    const { w: W, h: H, rail } = TABLE;
    const ww = W + 2 * rail, hh = H + 2 * rail;
    return view.rot ? { w: hh * view.s, h: ww * view.s } : { w: ww * view.s, h: hh * view.s };
  }

  /** Welt -> CSS-Pixel. */
  function toScreen(view, x, y) {
    const { w: W, rail } = TABLE;
    return view.rot
      ? { x: (y + rail) * view.s, y: (W - x + rail) * view.s }
      : { x: (x + rail) * view.s, y: (y + rail) * view.s };
  }

  /** CSS-Pixel -> Welt. */
  function toWorld(view, px, py) {
    const { w: W, rail } = TABLE;
    return view.rot
      ? { x: W + rail - py / view.s, y: px / view.s - rail }
      : { x: px / view.s - rail, y: py / view.s - rail };
  }

  function setTransform(ctx, view, dpr) {
    const { w: W, rail } = TABLE;
    const s = view.s * dpr;
    if (view.rot) ctx.setTransform(0, -s, s, 0, rail * s, (W + rail) * s);
    else ctx.setTransform(s, 0, 0, s, rail * s, rail * s);
  }

  function resize(canvas, view) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const sz = size(view);
    const pw = Math.round(sz.w * dpr), ph = Math.round(sz.h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    canvas.style.width = sz.w + 'px';
    canvas.style.height = sz.h + 'px';
    return dpr;
  }

  function burst(x, y, color, n = 14, speed = 40) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, color });
    }
  }

  function drawTable(ctx) {
    const { w: W, h: H, rail, corner: c, side: sd } = TABLE;
    // Rahmen
    ctx.fillStyle = RAIL;
    ctx.beginPath();
    ctx.roundRect(-rail, -rail, W + 2 * rail, H + 2 * rail, 6);
    ctx.fill();
    ctx.strokeStyle = RAIL_EDGE;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    // Tuch
    ctx.fillStyle = FELT;
    ctx.fillRect(-3, -3, W + 6, H + 6);
    // dezentes Rautenmuster
    ctx.strokeStyle = 'rgba(167, 123, 243, .05)';
    ctx.lineWidth = 0.4;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    ctx.beginPath();
    for (let k = -H; k < W; k += 16) {
      ctx.moveTo(k, 0); ctx.lineTo(k + H, H);
      ctx.moveTo(k + H, 0); ctx.lineTo(k, H);
    }
    ctx.stroke();
    ctx.restore();
    // Banden (Gummi) als Streifen entlang der Strecken
    ctx.fillStyle = CUSHION;
    const band = 2.6;
    const strip = (x0, y0, x1, y1, ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1 + ox, y1 + oy); ctx.lineTo(x0 + ox, y0 + oy);
      ctx.closePath(); ctx.fill();
    };
    const m = W / 2;
    strip(c, 0, m - sd, 0, 0, -band); strip(m + sd, 0, W - c, 0, 0, -band);
    strip(c, H, m - sd, H, 0, band); strip(m + sd, H, W - c, H, 0, band);
    strip(0, c, 0, H - c, -band, 0); strip(W, c, W, H - c, band, 0);
    // Löcher
    for (const p of POCKETS) {
      ctx.fillStyle = '#07030f';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = RAIL_EDGE;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    // Rauten auf dem Rahmen
    ctx.fillStyle = 'rgba(167, 123, 243, .35)';
    for (let i = 1; i < 8; i++) {
      if (i === 4) continue;
      const x = (W / 8) * i;
      ctx.beginPath(); ctx.arc(x, -rail / 2 - 1, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x, H + rail / 2 + 1, 0.9, 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 1; i < 4; i++) {
      const y = (H / 4) * i;
      ctx.beginPath(); ctx.arc(-rail / 2 - 1, y, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(W + rail / 2 + 1, y, 0.9, 0, Math.PI * 2); ctx.fill();
    }
    // Kopflinie und Fußpunkt
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 0.35;
    ctx.setLineDash([2, 2]);
    ctx.beginPath(); ctx.moveTo(TABLE.kitchen, 0); ctx.lineTo(TABLE.kitchen, H); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = LINE;
    ctx.beginPath(); ctx.arc(TABLE.foot, H / 2, 0.7, 0, Math.PI * 2); ctx.fill();
  }

  const ballColor = (game, b) => ballHex(b);

  function drawBall(ctx, game, b, i, now) {
    const R = TABLE.r;
    const color = ballColor(game, b);
    // Schatten
    ctx.fillStyle = 'rgba(0, 0, 0, .35)';
    ctx.beginPath(); ctx.arc(b.x + 0.5, b.y + 0.7, R, 0, Math.PI * 2); ctx.fill();
    // Körper
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, Math.PI * 2); ctx.fill();
    if (b.k === 8) {
      // Schwarze: heller Rand, damit sie auf dem dunklen Tuch sichtbar bleibt
      ctx.strokeStyle = 'rgba(167, 123, 243, .7)';
      ctx.lineWidth = 0.35;
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, .28)';
    ctx.beginPath(); ctx.arc(b.x - R * 0.35, b.y - R * 0.38, R * 0.38, 0, Math.PI * 2); ctx.fill();
    if (i === 0) return;
    // Augen: schauen in Laufrichtung, sonst zur Weißen
    const cue = game.balls[0];
    let lx = b.vx, ly = b.vy;
    if (lx === 0 && ly === 0) { lx = cue.x - b.x; ly = cue.y - b.y; }
    const ll = Math.sqrt(lx * lx + ly * ly) || 1;
    lx /= ll; ly /= ll;
    const neutral = b.c < 0;
    // blinzeln (jeder Ball zu seiner Zeit)
    const blink = ((now / 1000 + i * 0.77) % 4.3) < 0.12;
    // Gesicht schaut in Blickrichtung: Augen nach vorn versetzt, quer dazu nebeneinander
    const px = -ly, py = lx;
    for (const side of [-1, 1]) {
      const ex = b.x + lx * R * 0.3 + side * px * R * 0.4, ey = b.y + ly * R * 0.3 + side * py * R * 0.4;
      if (neutral || blink) {
        ctx.strokeStyle = '#1c1230';
        ctx.lineWidth = 0.35;
        ctx.beginPath(); ctx.moveTo(ex - px * R * 0.22, ey - py * R * 0.22); ctx.lineTo(ex + px * R * 0.22, ey + py * R * 0.22); ctx.stroke();
        continue;
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(ex, ey, R * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1c1230';
      ctx.beginPath(); ctx.arc(ex + lx * R * 0.13, ey + ly * R * 0.13, R * 0.15, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawAim(ctx, game, aim, mine) {
    const cue = game.balls[0];
    const R = TABLE.r;
    const { dx, dy } = aim;
    const p = aim.p || 0;
    // Hilfslinie
    const hit = castAim(game.balls, cue.x, cue.y, dx, dy);
    ctx.strokeStyle = mine ? 'rgba(241, 236, 250, .55)' : 'rgba(241, 236, 250, .3)';
    ctx.lineWidth = 0.35;
    ctx.setLineDash([1.6, 1.6]);
    ctx.beginPath(); ctx.moveTo(cue.x + dx * R, cue.y + dy * R); ctx.lineTo(hit.gx, hit.gy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(hit.gx, hit.gy, R, 0, Math.PI * 2); ctx.stroke();
    if (hit.hit > 0) {
      const t = game.balls[hit.hit];
      let nx = t.x - hit.gx, ny = t.y - hit.gy;
      const nl = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= nl; ny /= nl;
      const cut = dx * nx + dy * ny;
      ctx.strokeStyle = 'rgba(46, 196, 182, .8)';
      ctx.lineWidth = 0.45;
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + nx * 28 * cut, t.y + ny * 28 * cut); ctx.stroke();
      // Weiße danach (Abprall senkrecht dazu)
      const tx = dx - cut * nx, ty = dy - cut * ny;
      ctx.strokeStyle = 'rgba(241, 236, 250, .25)';
      ctx.beginPath(); ctx.moveTo(hit.gx, hit.gy); ctx.lineTo(hit.gx + tx * 16, hit.gy + ty * 16); ctx.stroke();
    }
    // Queue
    const back = R + 1.5 + p * 18;
    const len = 110;
    const x0 = cue.x - dx * back, y0 = cue.y - dy * back;
    const x1 = cue.x - dx * (back + len), y1 = cue.y - dy * (back + len);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#a99bc4';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x0 - dx * 6, y0 - dy * 6); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = '#e6dcf7';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 - dx * 6, y0 - dy * 6); ctx.stroke();
    ctx.strokeStyle = '#2ec4b6';
    ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 - dx * 0.8, y0 - dy * 0.8); ctx.stroke();
    ctx.lineCap = 'butt';
  }

  function drawHand(ctx, game, now) {
    const { h: H, r: R } = TABLE;
    if (game.hand === 'kitchen') {
      ctx.fillStyle = 'rgba(123, 211, 137, .06)';
      ctx.fillRect(0, 0, TABLE.kitchen, H);
    }
    const cue = game.balls[0];
    const pulse = 1 + 0.15 * Math.sin(now / 200);
    ctx.strokeStyle = 'rgba(123, 211, 137, .8)';
    ctx.lineWidth = 0.4;
    ctx.setLineDash([1.2, 1.2]);
    ctx.beginPath(); ctx.arc(cue.x, cue.y, R * 1.9 * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  /**
   * opts: { aim: {dx, dy, p} | null, mine (eigener Zug), hand (Weiße legen erlaubt), now, label }
   */
  function draw(canvas, game, view, opts = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = resize(canvas, view);
    const now = opts.now || performance.now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setTransform(ctx, view, dpr);
    drawTable(ctx);
    if (!game) return;
    if (opts.hand && game.phase === 'aim') drawHand(ctx, game, now);
    if (opts.aim && game.phase === 'aim' && game.balls[0].on) drawAim(ctx, game, opts.aim, opts.mine);
    game.balls.forEach((b, i) => { if (b.on) drawBall(ctx, game, b, i, now); });
    // Funken
    const dt = opts.dt || 0.016;
    for (let i = particles.length - 1; i >= 0; i--) {
      const q = particles[i];
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.life -= dt * 1.6;
      if (q.life <= 0) { particles.splice(i, 1); continue; }
      ctx.globalAlpha = q.life;
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(q.x, q.y, 0.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  return { draw, size, toScreen, toWorld, burst };
})();
