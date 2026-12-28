// Schach: Zeichnen und Bedienung. Einheit = ein Feld. flip dreht das Brett für den Spieler auf Platz 1.
(() => {
  const G = Games.chess, PAD = 0.15, MOVE = 230, CHOICE = [5, 2, 4, 3];   // Auswahl bei der Umwandlung
  let sel = null, again = false, promo = null;   // promo: { from, to }, solange die neue Figur gewählt wird
  let anim = null;

  // Figuren als eigene Umrisse (Kasten -50…50), eyes = Mitte der Augen
  const BASE = 'M-30 43 L-30 36 Q-30 28 -22 28 L22 28 Q30 28 30 36 L30 43 Z ';
  const ball = (x, y, r) => `M${x - r} ${y} A${r} ${r} 0 1 1 ${x + r} ${y} A${r} ${r} 0 1 1 ${x - r} ${y} Z `;
  const SHAPE = [null,
    { d: BASE + 'M-20 30 Q-10 16 -10 4 L10 4 Q10 16 20 30 Z ' + ball(0, -10, 20), eyes: [0, -11] },
    { d: BASE + 'M-21 30 Q-20 14 -5 3 Q-12 4 -19 10 L-32 3 Q-32 -8 -23 -18 Q-18 -31 -7 -35 L-5 -46 L5 -37 Q30 -28 24 30 Z', eyes: [-3, -19] },
    { d: BASE + 'M-20 30 Q-12 17 -12 9 Q-23 0 -21 -13 Q-17 -29 0 -40 Q17 -29 21 -13 Q23 0 12 9 Q12 17 20 30 Z ' + ball(0, -42, 5), eyes: [0, -9], line: 'M5 -33 L-3 -23' },
    { d: BASE + 'M-23 30 L-19 -13 L-27 -19 L-27 -41 L-15 -41 L-15 -33 L-6 -33 L-6 -41 L6 -41 L6 -33 L15 -33 L15 -41 L27 -41 L27 -19 L19 -13 L23 30 Z', eyes: [0, -10] },
    { d: BASE + 'M-23 30 Q-17 12 -21 -8 L-35 -31 L-17 -19 L-12 -39 L0 -21 L12 -39 L17 -19 L35 -31 L21 -8 Q17 12 23 30 Z ' + ball(-35, -33, 4.5) + ball(-12, -41, 4.5) + ball(12, -41, 4.5) + ball(35, -33, 4.5), eyes: [0, -5] },
    { d: BASE + 'M-23 30 Q-17 15 -22 3 Q-36 -21 -15 -25 Q-5 -26 0 -18 Q5 -26 15 -25 Q36 -21 22 3 Q17 15 23 30 Z M-3.5 -18 L-3.5 -32 L-10 -32 L-10 -39 L-3.5 -39 L-3.5 -47 L3.5 -47 L3.5 -39 L10 -39 L10 -32 L3.5 -32 L3.5 -18 Z', eyes: [0, -7] },
  ].map(s => s && { path: new Path2D(s.d), eyes: s.eyes, line: s.line && new Path2D(s.line) });

  function piece(ctx, v, x, y, colors, { look = null, mood = 'calm', alpha = 1, size = 1 } = {}) {
    const s = SHAPE[v & 7], side = v >> 3, k = 0.0098 * size;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y); ctx.scale(k, k);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0c0618'; ctx.lineWidth = 6; ctx.stroke(s.path);
    ctx.fillStyle = colors[side]; ctx.fill(s.path);
    // Kennzeichen am Fuß: durchgezogen oder gepunktet, damit die Seiten auch ohne Farbe unterscheidbar sind
    ctx.strokeStyle = 'rgba(21,13,38,.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.setLineDash(side ? [0.1, 8] : []);
    ctx.beginPath(); ctx.moveTo(-23, 36); ctx.lineTo(23, 36); ctx.stroke(); ctx.setLineDash([]);
    if (s.line) { ctx.lineWidth = 3.5; ctx.stroke(s.line); }
    const [ex, ey] = s.eyes;
    let dx = 0, dy = 0;
    if (look) { const lx = look.x - x, ly = look.y - y, d = Math.hypot(lx, ly); if (d > 0.01) { dx = lx / d * 3; dy = ly / d * 3; } }
    for (const e of [-7.5, 7.5]) {
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + e, ey, 6.8, 0, 7); ctx.fill();
      ctx.fillStyle = '#150d26'; ctx.beginPath(); ctx.arc(ex + e + dx, ey + dy, 3.5, 0, 7); ctx.fill();
    }
    if (mood !== 'calm') {
      ctx.strokeStyle = '#150d26'; ctx.lineWidth = 3; ctx.beginPath();
      if (mood === 'happy') ctx.arc(ex, ey + 6, 7.5, 0.4, Math.PI - 0.4); else ctx.arc(ex, ey + 16.5, 6, Math.PI + 0.5, -0.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  const at = c => (V.flip ? 63 - c : c), xOf = c => PAD + (at(c) & 7) + 0.5, yOf = c => PAD + (at(c) >> 3) + 0.5;
  /** Felder der Umwandlungs-Auswahl: vom Zielfeld aus in das Brett hinein */
  const choiceCell = i => promo.to + (promo.to < 8 ? 8 : -8) * i;

  const V = Views.chess = {
    width: 8 + 2 * PAD, height: 8 + 2 * PAD, flip: false,

    reset() { sel = promo = anim = null; },
    animate(s, move, now) { sel = promo = null; anim = { t0: now }; return MOVE; },

    draw(ctx, s, ui) {
      if (!ui.mine) promo = null;
      const t = anim ? Math.max(0, (ui.now - anim.t0) / MOVE) : 1;
      if (t >= 1) anim = null;
      const res = !anim && s.result, e = t * t * (3 - 2 * t);
      const cell = (c, color) => { ctx.fillStyle = color; ctx.fillRect(xOf(c) - 0.5, yOf(c) - 0.5, 1, 1); };
      ctx.fillStyle = '#3a2860';
      ctx.beginPath(); ctx.roundRect(0, 0, V.width, V.height, 0.22); ctx.fill();
      for (let c = 0; c < 64; c++) cell(c, ((c >> 3) + c) & 1 ? '#3b2a63' : '#7a66ab');
      if (s.last !== null) { cell(s.from, 'rgba(46,196,182,.38)'); cell(s.last, 'rgba(46,196,182,.38)'); }
      const king = s.board.indexOf(6 + s.turn * 8);
      if (s.check && !anim) cell(king, 'rgba(255,70,90,.75)');
      ctx.font = '600 0.2px system-ui, sans-serif'; ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < 8; i++) {      // Beschriftung am Rand
        const low = V.flip ? 7 - i : 56 + i, side = V.flip ? i * 8 + 7 : i * 8;
        ctx.fillStyle = '#d9cdf2'; ctx.textAlign = 'right'; ctx.fillText('abcdefgh'[low & 7], xOf(low) + 0.46, yOf(low) + 0.45);
        ctx.textAlign = 'left'; ctx.fillText(8 - (side >> 3), xOf(side) - 0.46, yOf(side) - 0.3);
      }

      const h = ui.hover, can = ui.mine && !anim ? G.moves(s) : [];
      const targets = sel === null || promo ? [] : [...new Set(can.filter(m => (m & 63) === sel).map(m => m >> 6 & 63))];
      const look = h !== null && ui.mine ? { x: xOf(h), y: yOf(h) } : s.last !== null ? { x: xOf(s.last), y: yOf(s.last) } : null;
      if (sel !== null) cell(sel, 'rgba(123,211,137,.45)');
      const moods = v => ({ look, mood: res && res.winner >= 0 ? (res.winner === v >> 3 ? 'happy' : 'sad') : 'calm', alpha: res && res.winner >= 0 && res.winner !== v >> 3 && (v & 7) !== 6 ? 0.45 : 1 });
      if (anim && s.gone) piece(ctx, s.gone.piece, xOf(s.gone.cell), yOf(s.gone.cell), ui.colors, { look, mood: 'sad', alpha: 1 - e });
      const moving = c => anim && (c === s.last || (s.rook && c === s.rook.to));
      s.board.forEach((v, c) => { if (v && !moving(c)) piece(ctx, v, xOf(c), yOf(c), ui.colors, moods(v)); });
      if (anim) for (const [a, c] of s.rook ? [[s.rook.from, s.rook.to], [s.from, s.last]] : [[s.from, s.last]]) piece(ctx, s.board[c], xOf(a) + (xOf(c) - xOf(a)) * e, yOf(a) + (yOf(c) - yOf(a)) * e, ui.colors, { look });

      // Hilfen für den Spieler am Zug
      for (const c of targets) {
        if (c === h) { ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 0.08; ctx.strokeRect(xOf(c) - 0.46, yOf(c) - 0.46, 0.92, 0.92); if (!s.board[c]) piece(ctx, s.board[sel], xOf(c), yOf(c), ui.colors, { alpha: 0.55 }); }
        else if (s.board[c]) { ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.arc(xOf(c), yOf(c), 0.45, 0, 7); ctx.stroke(); }
        else { ctx.fillStyle = '#2ec4b6'; ctx.beginPath(); ctx.arc(xOf(c), yOf(c), 0.14, 0, 7); ctx.fill(); }
      }
      if (h !== null && can.length && !targets.includes(h) && h !== sel && !promo) { ctx.strokeStyle = can.some(m => (m & 63) === h) ? '#2ec4b6' : 'rgba(241,236,250,.35)'; ctx.lineWidth = 0.05; ctx.strokeRect(xOf(h) - 0.47, yOf(h) - 0.47, 0.94, 0.94); }
      if (promo) {
        ctx.fillStyle = 'rgba(12,6,24,.72)'; ctx.fillRect(PAD, PAD, 8, 8);
        CHOICE.forEach((q, i) => { const c = choiceCell(i); cell(c, c === h ? '#7bd389' : '#f1ecfa'); piece(ctx, q + s.turn * 8, xOf(c), yOf(c), ui.colors); });
      }
      return !!anim;
    },

    pick(s, x, y) {
      const c = Math.floor(x - PAD), r = Math.floor(y - PAD);
      return c < 0 || c > 7 || r < 0 || r > 7 ? null : at(r * 8 + c);
    },
    // Figur antippen und Ziel antippen, oder die Figur zum Ziel schieben
    press(s, c) {
      again = false;
      if (promo || c === null || !s.board[c] || s.board[c] >> 3 !== s.turn) return;
      again = sel === c;
      sel = c;
    },
    release(s, c) {
      if (promo) {
        const i = [0, 1, 2, 3].findIndex(k => choiceCell(k) === c), { from, to } = promo;
        promo = sel = null;                     // daneben tippen bricht ab
        return i < 0 ? null : from + to * 64 + CHOICE[i] * 4096;
      }
      if (c === null || sel === null) return null;
      if (c === sel) { if (again) sel = null; return null; }
      const m = sel + c * 64;
      if (G.legal(s, m + 5 * 4096)) { promo = { from: sel, to: c }; return null; }
      return m;
    },
    key(s, hover, key) {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
      if (!d) return undefined;
      if (hover === null) return V.flip ? 12 : 52;
      const f = V.flip ? -1 : 1;
      return ((hover & 7) + f * d[0] + 8) % 8 + ((hover >> 3) + f * d[1] + 8) % 8 * 8;
    },
    hint: (s, t) => (s.check ? t('inCheck') : ''),
    say: (m, t) => { const n = c => 'abcdefgh'[c & 7] + (8 - (c >> 3)); return t('say_move', { from: n(m & 63), to: n(m >> 6 & 63) }); },
  };
})();
