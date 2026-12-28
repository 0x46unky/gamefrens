// Mühle: Zeichnen und Bedienung. Einheit = Abstand der Linien; oben liegen die Steine, die noch gesetzt werden.
(() => {
  const G = Games.mill, { N, NEAR } = G;
  const X = [0, 3, 6, 1, 3, 5, 2, 3, 4, 0, 1, 2, 4, 5, 6, 2, 3, 4, 1, 3, 5, 0, 3, 6];
  const Y = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6];
  const PAD = 0.62, TOP = 0.75, R = 0.42, MOVE = 220, TAKE = 320;
  const xOf = c => PAD + X[c], yOf = c => TOP + PAD + Y[c];
  const NAME = Array.from({ length: N }, (_, c) => 'abcdefg'[X[c]] + (7 - Y[c]));  // übliche Bezeichnung a1–g7

  let sel = null, again = false;      // gewählter Stein; again: er war schon gewählt und wurde nochmal gedrückt
  let anim = null;                    // { kind: 'place' | 'move' | 'take', t0, ms }

  Views.mill = {
    width: 6 + 2 * PAD, height: 6 + 2 * PAD + TOP,

    reset() { sel = null; anim = null; },
    animate(s, move, now) {
      sel = null;
      const kind = move >= 1000 ? 'take' : move >= 100 ? 'move' : 'place';
      anim = { kind, t0: now, ms: kind === 'take' ? TAKE : MOVE };
      return kind === 'take' ? 0 : MOVE;
    },

    draw(ctx, s, ui) {
      let k = 1;                      // Fortschritt der Bewegung 0…1
      if (anim) { k = Math.max(0, Math.min(1, (ui.now - anim.t0) / anim.ms)); if (k >= 1) anim = null; }
      const ease = k * k * (3 - 2 * k), kind = anim && anim.kind, res = !anim && s.result;

      // Brett
      ctx.fillStyle = '#150d26'; ctx.strokeStyle = '#574384'; ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.roundRect(0.03, TOP + 0.03, 5.94 + 2 * PAD, 5.94 + 2 * PAD, 0.3); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#8468b8'; ctx.lineWidth = 0.055; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let a = 0; a < N; a++) for (const b of NEAR[a]) if (b > a) { ctx.moveTo(xOf(a), yOf(a)); ctx.lineTo(xOf(b), yOf(b)); }
      ctx.stroke();
      ctx.fillStyle = '#8468b8';
      for (let c = 0; c < N; c++) { ctx.beginPath(); ctx.arc(xOf(c), yOf(c), 0.11, 0, 7); ctx.fill(); }

      // Vorrat
      for (const p of [0, 1]) for (let i = 0; i < s.hand[p]; i++) {
        const x = 0.35 + i * 0.32;
        Stones.draw(ctx, p ? this.width - x : x, 0.36, 0.29, p, ui.colors[p]);
      }

      const at = c => (kind === 'move' && c === s.last ? { x: xOf(s.from) + (xOf(c) - xOf(s.from)) * ease, y: yOf(s.from) + (yOf(c) - yOf(s.from)) * ease } : { x: xOf(c), y: yOf(c) });
      const options = ui.mine && !anim ? G.moves(s) : [];
      const ring = (c, color, w = 0.07, r = R + 0.06) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(xOf(c), yOf(c), r, 0, 7); ctx.stroke(); };
      const target = c => { ctx.fillStyle = '#2ec4b6'; ctx.beginPath(); ctx.arc(xOf(c), yOf(c), 0.17, 0, 7); ctx.fill(); };

      // Woher der letzte Stein kam
      if (s.from !== null && s.board[s.from] < 0) ring(s.from, 'rgba(241,236,250,.35)', 0.04, 0.22);
      const look = ui.hover !== null && ui.mine ? { x: xOf(ui.hover), y: yOf(ui.hover) } : s.last !== null ? { x: xOf(s.last), y: yOf(s.last) } : null;
      const stone = (c, p, x, y, r, opt) => Stones.draw(ctx, x, y, r, p, ui.colors[p], { look, ...opt });
      s.board.forEach((p, c) => {
        if (p < 0 || (c === s.last && anim)) return;
        const mood = res && res.winner >= 0 ? (res.winner === p ? 'happy' : 'sad') : s.mill.includes(c) && s.take ? 'happy' : 'calm';
        stone(c, p, xOf(c), yOf(c), R, { mood, dim: res && res.winner >= 0 && res.winner !== p, last: c === s.last && !res });
      });
      if (anim && s.last !== null && s.board[s.last] >= 0) {     // der bewegte Stein liegt obenauf
        const q = at(s.last);
        stone(s.last, s.board[s.last], q.x, q.y, kind === 'place' ? R * (1.5 - 0.5 * ease) : R, { last: true });
      }
      if (kind === 'take') { ctx.globalAlpha = 1 - ease; stone(s.gone.cell, s.gone.side, xOf(s.gone.cell), yOf(s.gone.cell), R * (1 + 0.5 * ease), { mood: 'sad' }); ctx.globalAlpha = 1; }
      if (s.take && !anim) for (const c of s.mill) ring(c, '#f1ecfa');

      // Hilfen für den Spieler am Zug
      if (s.take) for (const m of options) ring(m - 1000, '#2ec4b6', m - 1000 === ui.hover ? 0.13 : 0.07);
      else if (options.length && options[0] >= 100) {
        if (sel !== null) {
          ring(sel, '#2ec4b6', 0.1);
          for (const m of options) if (Math.floor((m - 100) / N) === sel) target((m - 100) % N);
        }
      }
      const h = ui.hover;
      if (h !== null && options.length && !s.take) {
        const free = s.board[h] < 0;
        if (free && G.legal(s, s.hand[s.turn] ? h : sel === null ? -1 : 100 + sel * N + h)) { ctx.globalAlpha = 0.6; stone(h, s.turn, xOf(h), yOf(h), R); ctx.globalAlpha = 1; }
        else if (options.some(m => m >= 100 && Math.floor((m - 100) / N) === h)) ring(h, '#2ec4b6', 0.06);
        else ring(h, 'rgba(241,236,250,.3)', 0.04);
      }
      return !!anim;
    },

    /** Zeiger -> nächster Punkt, wenn er nah genug ist */
    pick(s, x, y) {
      let best = null, bd = 0.6;
      for (let c = 0; c < N; c++) { const d = Math.hypot(x - xOf(c), y - yOf(c)); if (d < bd) { bd = d; best = c; } }
      return best;
    },
    // Ziehen geht auf zwei Arten: Stein antippen und Ziel antippen, oder den Stein zum Ziel schieben
    press(s, c) {
      again = false;
      if (s.take || s.hand[s.turn] || c === null || s.board[c] !== s.turn) return;
      again = sel === c;
      sel = c;
    },
    release(s, c) {
      if (c === null) return null;
      if (s.take) return 1000 + c;
      if (s.hand[s.turn]) return c;
      if (c === sel) { if (again) sel = null; return null; }
      return sel === null ? null : 100 + sel * N + c;
    },
    /** Pfeiltasten: zum nächsten Punkt in dieser Richtung */
    key(s, hover, key) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!d) return undefined;
      if (hover === null) return s.last === null ? 4 : s.last;
      let best = hover, bd = Infinity;
      for (let c = 0; c < N; c++) {
        const dx = X[c] - X[hover], dy = Y[c] - Y[hover], along = dx * d[0] + dy * d[1], off = Math.abs(dx * d[1]) + Math.abs(dy * d[0]);
        if (along > 0 && along + 2.5 * off < bd) { bd = along + 2.5 * off; best = c; }
      }
      return best;
    },
    hint: (s, t) => t(s.take ? 'takeStone' : s.hand[s.turn] ? 'placeStone' : s.board.filter(p => p === s.turn).length === 3 ? 'flyStone' : 'moveStone'),
    say: (m, t) => (m >= 1000 ? t('say_take', { at: NAME[m - 1000] }) : m >= 100 ? t('say_move', { from: NAME[Math.floor((m - 100) / N)], to: NAME[(m - 100) % N] }) : NAME[m]),
  };
})();
