// Reversi: Zeichnen und Bedienung. Einheit = ein Feld; oben steht der Zwischenstand.
(() => {
  const G = Games.reversi;
  const PAD = 0.15, TOP = 0.85, R = 0.41, TURN = 260, STEP = 45;   // STEP: weiter entfernte Steine drehen sich später
  const xOf = c => PAD + (c & 7) + 0.5, yOf = c => TOP + PAD + (c >> 3) + 0.5;
  const dist = (a, b) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)));
  let anim = null;                 // { t0, ms }

  Views.reversi = {
    width: 8 + 2 * PAD, height: 8 + 2 * PAD + TOP,
    instant: true,                 // der Ton gehört zum Setzen, nicht zum Ende der Bewegung

    reset() { anim = null; },
    animate(s, move, now) {
      const ms = TURN + 90 + STEP * Math.max(...s.flipped.map(c => dist(c, move)));
      anim = { t0: now, ms };
      return ms;
    },

    draw(ctx, s, ui) {
      const t = anim ? ui.now - anim.t0 : Infinity;
      if (anim && t >= anim.ms) anim = null;
      const res = !anim && s.result;

      ctx.fillStyle = '#3a2860';
      ctx.beginPath(); ctx.roundRect(0, TOP, this.width, 8 + 2 * PAD, 0.22); ctx.fill();
      for (let c = 0; c < 64; c++) { ctx.fillStyle = ((c >> 3) + c) & 1 ? '#1d1233' : '#24173f'; ctx.fillRect(PAD + (c & 7), TOP + PAD + (c >> 3), 1, 1); }
      ctx.strokeStyle = '#4a3870'; ctx.lineWidth = 0.025;
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) { ctx.moveTo(PAD + i, TOP + PAD); ctx.lineTo(PAD + i, TOP + PAD + 8); ctx.moveTo(PAD, TOP + PAD + i); ctx.lineTo(PAD + 8, TOP + PAD + i); }
      ctx.stroke();

      // Zwischenstand
      ctx.font = '700 0.52px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f1ecfa';
      for (const p of [0, 1]) {
        Stones.draw(ctx, p ? this.width - 0.42 : 0.42, 0.4, 0.33, p, ui.colors[p]);
        ctx.fillStyle = '#f1ecfa'; ctx.textAlign = p ? 'right' : 'left';
        ctx.fillText(G.count(s, p), p ? this.width - 0.92 : 0.92, 0.42);
      }

      const h = ui.hover, can = ui.mine && !anim ? G.moves(s) : [];
      const preview = h !== null && can.includes(h) ? G.flips(s.board, h, s.turn) : [];
      const look = preview.length ? { x: xOf(h), y: yOf(h) } : s.last !== null ? { x: xOf(s.last), y: yOf(s.last) } : null;
      s.board.forEach((p, c) => {
        if (p < 0) return;
        const x = xOf(c), y = yOf(c);
        const mood = res && res.winner >= 0 ? (res.winner === p ? 'happy' : 'sad') : 'calm';
        const opt = { look, mood, last: c === s.last && !res };
        if (anim && c === s.last) { const k = Math.min(1, t / 120); Stones.draw(ctx, x, y, R * (1.35 - 0.35 * k), p, ui.colors[p], opt); return; }
        if (anim && s.flipped.includes(c)) {
          // Umdrehen: erst schmal werden, dann in der neuen Farbe wieder breit
          const k = Math.max(0, Math.min(1, (t - 90 - STEP * (dist(c, s.last) - 1)) / TURN)), side = k < 0.5 ? 1 - p : p;
          ctx.save(); ctx.translate(x, y); ctx.scale(Math.max(0.04, Math.abs(Math.cos(k * Math.PI))), 1);
          Stones.draw(ctx, 0, 0, R * (1 + 0.12 * Math.sin(k * Math.PI)), side, ui.colors[side]);
          ctx.restore();
          return;
        }
        Stones.draw(ctx, x, y, R, p, ui.colors[p], opt);
      });

      // Hilfen für den Spieler am Zug: mögliche Felder, beim Zeigen auch die Steine, die sich drehen
      ctx.fillStyle = '#2ec4b6';
      for (const c of can) if (c !== h) { ctx.beginPath(); ctx.arc(xOf(c), yOf(c), 0.11, 0, 7); ctx.fill(); }
      if (preview.length) {
        ctx.globalAlpha = 0.6; Stones.draw(ctx, xOf(h), yOf(h), R, s.turn, ui.colors[s.turn]); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 0.07;
        for (const c of preview) { ctx.beginPath(); ctx.arc(xOf(c), yOf(c), R + 0.03, 0, 7); ctx.stroke(); }
      } else if (h !== null && ui.mine) { ctx.strokeStyle = 'rgba(241,236,250,.35)'; ctx.lineWidth = 0.04; ctx.strokeRect(PAD + (h & 7) + 0.04, TOP + PAD + (h >> 3) + 0.04, 0.92, 0.92); }
      return !!anim;
    },

    pick(s, x, y) {
      const c = Math.floor(x - PAD), r = Math.floor(y - TOP - PAD);
      return c < 0 || c > 7 || r < 0 || r > 7 ? null : r * 8 + c;
    },
    release: (s, c) => c,
    key(s, hover, key) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!d) return undefined;
      if (hover === null) return G.moves(s)[0] ?? 27;
      return ((hover & 7) + d[0] + 8) % 8 + ((hover >> 3) + d[1] + 8) % 8 * 8;
    },
    say: m => 'abcdefgh'[m & 7] + ((m >> 3) + 1),
  };
})();
