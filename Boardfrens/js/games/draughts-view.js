// Dame: Zeichnen und Bedienung. Einheit = ein Feld. flip dreht das Brett für den Spieler auf Platz 1.
(() => {
  const G = Games.draughts, PAD = 0.15, R = 0.41, MOVE = 230, FADE = 260;
  let sel = null, again = false;       // gewählter Stein; again: nochmal auf den gewählten gedrückt
  let anim = null;                     // { t0, ms }

  const V = Views.draughts = {
    width: 8 + 2 * PAD, height: 8 + 2 * PAD, flip: false,

    reset() { sel = null; anim = null; },
    animate(s, move, now) { sel = null; anim = { t0: now, ms: MOVE + (s.gone.length ? FADE : 0) }; return MOVE; },

    draw(ctx, s, ui) {
      const at = c => (V.flip ? 63 - c : c), xOf = c => PAD + (at(c) & 7) + 0.5, yOf = c => PAD + (at(c) >> 3) + 0.5;
      const t = anim ? Math.max(0, ui.now - anim.t0) : Infinity;
      if (anim && t >= anim.ms) anim = null;
      const res = !anim && s.result;
      ctx.fillStyle = '#3a2860';
      ctx.beginPath(); ctx.roundRect(0, 0, V.width, V.height, 0.22); ctx.fill();
      for (let c = 0; c < 64; c++) { ctx.fillStyle = ((c >> 3) + c) & 1 ? '#1d1233' : '#5a468a'; ctx.fillRect(PAD + (c & 7), PAD + (c >> 3), 1, 1); }
      if (s.last !== null) { ctx.fillStyle = 'rgba(46,196,182,.2)'; for (const c of [s.from, s.last]) ctx.fillRect(xOf(c) - 0.5, yOf(c) - 0.5, 1, 1); }

      const cur = s.chain ?? sel, h = ui.hover, can = ui.mine && !anim ? G.moves(s) : [];
      const target = h !== null && cur !== null && can.includes(cur * 64 + h);
      const look = h !== null && ui.mine ? { x: xOf(h), y: yOf(h) } : s.last !== null ? { x: xOf(s.last), y: yOf(s.last) } : null;
      const stone = (v, x, y, opt) => Stones.draw(ctx, x, y, R, v & 1, ui.colors[v & 1], { look, crown: v > 1, ...opt });
      for (const g of s.gone) if (anim) {                      // geschlagene Steine verschwinden nach dem Zug
        ctx.globalAlpha = t < MOVE ? 1 : 1 - (t - MOVE) / FADE; stone(g.piece, xOf(g.cell), yOf(g.cell), { mood: 'sad' }); ctx.globalAlpha = 1;
      }
      s.board.forEach((v, c) => {
        if (v < 0 || (anim && c === s.last)) return;
        const mood = res && res.winner >= 0 ? (res.winner === (v & 1) ? 'happy' : 'sad') : s.hit.includes(c) ? 'sad' : 'calm';
        stone(v, xOf(c), yOf(c), { mood, dim: s.hit.includes(c) || (res && res.winner >= 0 && res.winner !== (v & 1)) });
      });
      if (anim) { const k = Math.min(1, t / MOVE), e = k * k * (3 - 2 * k); stone(s.board[s.last], xOf(s.from) + (xOf(s.last) - xOf(s.from)) * e, yOf(s.from) + (yOf(s.last) - yOf(s.from)) * e); }

      // Hilfen für den Spieler am Zug
      const ring = (c, w) => { ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(xOf(c), yOf(c), R + 0.03, 0, 7); ctx.stroke(); };
      if (can.length) {
        const from = new Set(can.map(m => m >> 6));
        if (cur !== null) {
          ring(cur, 0.1);
          ctx.fillStyle = '#2ec4b6';
          for (const m of can) if (m >> 6 === cur && (m & 63) !== h) { ctx.beginPath(); ctx.arc(xOf(m & 63), yOf(m & 63), 0.15, 0, 7); ctx.fill(); }
          if (target) { ctx.globalAlpha = 0.6; stone(s.board[cur], xOf(h), yOf(h)); ctx.globalAlpha = 1; }
        } else if (G.mustJump(s)) from.forEach(c => ring(c, 0.06));     // diese Steine müssen schlagen
        if (h !== null && h !== cur && s.chain === null && from.has(h)) ring(h, 0.09);
        else if (h !== null && !target && h !== cur) { ctx.strokeStyle = 'rgba(241,236,250,.35)'; ctx.lineWidth = 0.04; ctx.strokeRect(xOf(h) - 0.46, yOf(h) - 0.46, 0.92, 0.92); }
      }
      return !!anim;
    },

    pick(s, x, y) {
      const c = Math.floor(x - PAD), r = Math.floor(y - PAD);
      return c < 0 || c > 7 || r < 0 || r > 7 ? null : V.flip ? 63 - (r * 8 + c) : r * 8 + c;
    },
    // Stein antippen und Ziel antippen, oder den Stein zum Ziel schieben. Beim Weiterspringen ist der Stein schon gewählt.
    press(s, c) {
      again = false;
      if (s.chain !== null || c === null || s.board[c] < 0 || (s.board[c] & 1) !== s.turn) return;
      again = sel === c;
      sel = c;
    },
    release(s, c) {
      const cur = s.chain ?? sel;
      if (c === null || cur === null) return null;
      if (c === cur) { if (again) sel = null; return null; }
      return cur * 64 + c;
    },
    key(s, hover, key) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!d) return undefined;
      if (hover === null) return s.chain ?? G.moves(s)[0] >> 6;
      const f = V.flip ? -1 : 1;
      return ((hover & 7) + f * d[0] + 8) % 8 + ((hover >> 3) + f * d[1] + 8) % 8 * 8;
    },
    hint: (s, t) => t(s.chain !== null ? 'jumpOn' : G.mustJump(s) ? 'mustJump' : 'moveStone'),
    say: (m, t) => { const n = c => 'abcdefgh'[c & 7] + (8 - (c >> 3)); return t('say_move', { from: n(m >> 6), to: n(m & 63) }); },
  };
})();
