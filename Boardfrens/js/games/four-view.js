// Vier in einer Reihe: Zeichnen und Bedienung. Einheit = ein Feld; oben ist eine Reihe Platz für den Stein in der Hand.
(() => {
  const G = Games.four, { W, H } = G;
  const PAD = 0.14, R = 0.4, FALL = 60;        // Rand, Steinradius, Fallbeschleunigung (Felder/s²)
  const xOf = cell => PAD + (cell % W) + 0.5;
  const yOf = cell => 1 + PAD + (H - 1 - Math.floor(cell / W)) + 0.5;
  const fallTime = cell => Math.sqrt(2 * (yOf(cell) - 0.5) / FALL) * 1000;

  let falling = new Map();   // Feld -> Startzeit
  let holes = null;

  function board(ctx) {
    if (!holes) {
      holes = new Path2D();
      holes.roundRect(0, 1, W + 2 * PAD, H + 2 * PAD, 0.3);
      for (let c = 0; c < W * H; c++) { holes.moveTo(xOf(c) + R, yOf(c)); holes.arc(xOf(c), yOf(c), R, 0, 7); }
    }
    ctx.fillStyle = '#3a2860';
    ctx.fill(holes, 'evenodd');
    ctx.strokeStyle = '#574384';
    ctx.lineWidth = 0.035;
    ctx.stroke(holes);
  }

  Views.four = {
    width: W + 2 * PAD, height: H + 1 + 2 * PAD,

    reset() { falling = new Map(); },
    /** Neuer Zug: Fallbewegung starten. Gibt zurück, nach wie vielen ms der Stein liegt. */
    animate(state, move, now) { falling.set(state.last, now); return fallTime(state.last); },

    /** ui: { now, hover: Spalte | null, mine: am Zug, colors }. true, solange sich etwas bewegt. */
    draw(ctx, s, ui) {
      let moving = false;
      const res = s.result, landed = !falling.has(s.last);
      ctx.fillStyle = '#150d26';
      ctx.beginPath();
      ctx.roundRect(0.05, 1.05, this.width - 0.1, H + 2 * PAD - 0.1, 0.28);
      ctx.fill();
      const showHover = ui.hover !== null && G.legal(s, ui.hover);
      if (showHover) {
        ctx.fillStyle = 'rgba(167,123,243,.14)';
        ctx.fillRect(PAD + ui.hover, 1 + PAD, 1, H);
      }
      const look = showHover ? { x: xOf(ui.hover), y: 0.5 } : s.last !== null ? { x: xOf(s.last), y: yOf(s.last) } : null;
      s.board.forEach((p, cell) => {
        if (p < 0) return;
        const x = xOf(cell);
        let y = yOf(cell);
        const t0 = falling.get(cell);
        if (t0 !== undefined) {
          const t = Math.max(0, ui.now - t0) / 1000, tf = fallTime(cell) / 1000, up = 0.17;
          if (t < tf) y = 0.5 + FALL / 2 * t * t;
          else if (t < tf + up) y -= 0.035 * (y - 0.5) * Math.sin((t - tf) / up * Math.PI);
          else falling.delete(cell);
          moving = true;
        }
        const winner = landed && res && res.cells.includes(cell);
        Stones.draw(ctx, x, y, R + 0.02, p, ui.colors[p], {
          look, mood: !landed || !res ? 'calm' : res.winner < 0 ? 'calm' : res.winner === p ? 'happy' : 'sad',
          dim: landed && res && res.winner >= 0 && !winner, last: cell === s.last && !res,
        });
      });
      board(ctx);
      if (landed && res && res.cells.length) {   // Gewinnreihe umranden
        ctx.strokeStyle = '#f1ecfa';
        ctx.lineWidth = 0.07;
        for (const c of res.cells) { ctx.beginPath(); ctx.arc(xOf(c), yOf(c), R + 0.01, 0, 7); ctx.stroke(); }
      }
      if (showHover) Stones.draw(ctx, xOf(ui.hover), 0.5, R + 0.02, s.turn, ui.colors[s.turn], { look: { x: xOf(ui.hover), y: 9 }, mood: 'calm' });
      return moving;
    },

    /** Punkt (in Feldern) -> Zug oder null */
    pick(s, x, y) {
      if (y < 0 || y > this.height || x < 0 || x > this.width) return null;
      return Math.max(0, Math.min(W - 1, Math.floor(x - PAD)));
    },
    /** Tastatur: neue Auswahl. Ziffern wählen direkt. */
    key(s, hover, key) {
      if (/^[1-7]$/.test(key)) return key - 1;
      const d = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      if (!d) return undefined;
      let c = hover === null ? 3 - d : hover;
      for (let i = 0; i < W; i++) { c = (c + d + W) % W; if (G.legal(s, c)) return c; }
      return hover;
    },
    /** Zug als Text (für Vorleseprogramme) */
    say: (m, t) => t('column', { n: m + 1 }),
  };
})();
