// Käsekästchen: Zeichnen und Bedienung. Einheit = ein Kästchen; oben steht der Zwischenstand.
(() => {
  const G = Games.boxes, PAD = 0.32, TOP = 0.72, DRAW = 150, POP = 240;
  /** Anfang und Richtung der Linie m */
  const line = m => (m < G.ACROSS ? { x: PAD + m % G.W, y: TOP + PAD + Math.floor(m / G.W), dx: 1, dy: 0 }
    : { x: PAD + (m - G.ACROSS) % (G.W + 1), y: TOP + PAD + Math.floor((m - G.ACROSS) / (G.W + 1)), dx: 0, dy: 1 });
  const mid = m => { const l = line(m); return { x: l.x + l.dx / 2, y: l.y + l.dy / 2 }; };
  const box = b => ({ x: PAD + b % G.W, y: TOP + PAD + Math.floor(b / G.W) });
  // Löcher im Käse, je Kästchen anders gedreht
  const HOLES = [[0.17, 0.2, 0.085], [0.83, 0.3, 0.06], [0.76, 0.84, 0.095], [0.2, 0.78, 0.055]];
  let anim = null;                 // { t0, ms }

  Views.boxes = {
    width: G.W + 2 * PAD, height: G.H + 2 * PAD + TOP,
    pace: 420,

    reset() { anim = null; },
    animate(s, m, now) { if (typeof m === 'string') return 0; anim = { t0: now, ms: DRAW + (s.closed.length ? POP : 0) }; return anim.ms; },
    sound(m, s, play) { if (typeof m === 'string') return; play.line(); if (s.closed.length) play.box(s.closed.length, DRAW / 1000); },

    draw(ctx, s, ui) {
      const t = anim ? Math.max(0, ui.now - anim.t0) : Infinity;
      if (anim && t >= anim.ms) anim = null;
      const res = !anim && s.result;
      const h = ui.mine && ui.hover !== null && G.legal(s, ui.hover) ? ui.hover : null;
      const stroke = (m, color, width, k = 1) => { const l = line(m); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(l.x + l.dx * k, l.y + l.dy * k); ctx.stroke(); };

      ctx.fillStyle = '#150d26'; ctx.strokeStyle = '#4a3870'; ctx.lineWidth = 0.03;
      ctx.beginPath(); ctx.roundRect(0.02, TOP + 0.02, this.width - 0.04, G.H + 2 * PAD - 0.04, 0.2); ctx.fill(); ctx.stroke();

      // Zwischenstand
      ctx.font = '700 0.42px system-ui, sans-serif'; ctx.textBaseline = 'middle';
      for (let p = 0; p < s.n; p++) {
        const right = s.n === 2 && p === 1, x = right ? this.width - 0.32 : 0.32 + p * this.width / s.n;
        Stones.draw(ctx, x, 0.34, 0.26, p, ui.colors[p]);
        ctx.fillStyle = '#f1ecfa'; ctx.textAlign = right ? 'right' : 'left';
        ctx.fillText(G.count(s, p), x + (right ? -0.4 : 0.4), 0.36);
      }

      // Geschlossene Kästchen
      const at = h ?? s.last, look = at === null ? null : mid(at);
      s.boxes.forEach((p, b) => {
        if (p < 0) return;
        const k = anim && s.closed.includes(b) ? Math.max(0, Math.min(1, (t - DRAW) / POP)) : 1, { x, y } = box(b);
        if (!k) return;
        ctx.save();
        ctx.translate(x + 0.5, y + 0.5); ctx.scale(k, k);
        ctx.globalAlpha = 0.34; ctx.fillStyle = ui.colors[p]; ctx.fillRect(-0.5, -0.5, 1, 1); ctx.globalAlpha = 1;
        ctx.rotate(b * 7 % 4 * Math.PI / 2);
        ctx.fillStyle = 'rgba(21,13,38,.5)';
        for (const [a, c, r] of HOLES) { ctx.beginPath(); ctx.arc(a - 0.5, c - 0.5, r, 0, 7); ctx.fill(); }
        ctx.restore();
        Stones.draw(ctx, x + 0.5, y + 0.5, 0.28 * k * (1 + 0.35 * Math.sin(k * Math.PI)), p, ui.colors[p], { look, mood: res ? (res.winner === p || (res.top && res.top.includes(p)) ? 'happy' : 'sad') : 'calm' });
      });
      // Vorschau: diese Kästchen würden geschlossen
      if (h !== null) { ctx.fillStyle = 'rgba(46,196,182,.25)'; for (const b of G.closes(s, h)) { const { x, y } = box(b); ctx.fillRect(x, y, 1, 1); } }

      ctx.lineCap = 'round';
      for (let m = 0; m < s.lines.length; m++) if (s.lines[m] < 0) stroke(m, 'rgba(167,123,243,.16)', 0.035);
      s.lines.forEach((p, m) => { if (p >= 0 && m !== s.last) stroke(m, ui.colors[p], 0.11); });
      if (s.last !== null) {
        const k = anim ? Math.min(1, t / DRAW) : 1, p = s.lines[s.last];
        if (!res) stroke(s.last, '#ffffff', 0.19, k);
        stroke(s.last, ui.colors[p], 0.11, k);
      }
      if (h !== null) { ctx.globalAlpha = 0.65; stroke(h, ui.colors[s.turn], 0.13); ctx.globalAlpha = 1; }
      ctx.fillStyle = '#e6dcf7';
      for (let r = 0; r <= G.H; r++) for (let c = 0; c <= G.W; c++) { ctx.beginPath(); ctx.arc(PAD + c, TOP + PAD + r, 0.085, 0, 7); ctx.fill(); }
      return !!anim;
    },

    /** Nächste freie Linie. Genau in der Mitte eines Kästchens ist unklar, welche gemeint ist: dann keine. */
    pick(s, x, y) {
      let best = null, bd = 0.44;
      for (const m of G.moves(s)) {
        const l = line(m), k = Math.max(0, Math.min(1, (x - l.x) * l.dx + (y - l.y) * l.dy)), d = Math.hypot(x - l.x - l.dx * k, y - l.y - l.dy * k);
        if (d < bd) { bd = d; best = m; }
      }
      return best;
    },
    release: (s, m) => m,
    /** Pfeiltasten springen zur nächsten freien Linie in dieser Richtung. */
    key(s, hover, key) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key], list = G.moves(s);
      if (!d) return undefined;
      if (hover === null) return list[0] ?? null;
      const o = mid(hover);
      let best = hover, bd = Infinity;
      for (const m of list) {
        const p = mid(m), ahead = (p.x - o.x) * d[0] + (p.y - o.y) * d[1], aside = Math.abs((p.x - o.x) * d[1] + (p.y - o.y) * d[0]);
        if (ahead > 0.1 && ahead + 2 * aside < bd) { bd = ahead + 2 * aside; best = m; }
      }
      return best;
    },
    hint: (s, t) => t(s.closed.length ? 'lineAgain' : 'drawLine'),
    say(m, t, s) {
      if (typeof m === 'string') return '';
      const flat = m < G.ACROSS, k = flat ? m : m - G.ACROSS, n = flat ? G.W : G.W + 1;
      return t(flat ? 'say_across' : 'say_down', { r: Math.floor(k / n) + 1, c: k % n + 1 }) + (s.closed.length ? ', ' + t('say_box', { n: s.closed.length }) : '');
    },
  };
})();
