// Ludo: Zeichnen und Bedienung. Einheit = ein Feld, das Kreuz ist 11 × 11 groß; darüber liegt der Würfel.
// Das eigene Haus liegt immer unten links.
(() => {
  const G = Games.ludo, PAD = 0.2, TOP = 1.75, STEP = 95, TUMBLE = 520, BACK = 260, IDLE = 500;
  // Bahn ab dem Startfeld oben links (Ecke 0) im Uhrzeigersinn; je 10 Felder weiter beginnt die nächste Ecke
  const TRACK = [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [4, 0], [5, 0]];
  const turn = ([x, y], k) => { for (; k > 0; k--) [x, y] = [10 - y, x]; return [x, y]; };
  const HOME = [[1, 1], [2.3, 1], [1, 2.3], [2.3, 2.3]];
  const PIPS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];
  let anim = null;      // { t0, ms, roll } | { t0, ms, walk, steps }

  /** Ecke, in der Platz p gezeichnet wird (3 = unten links = eigener Platz) */
  const corner = (s, p) => (s.arm[p] - s.arm[V.seat] + 7) % 4;
  function place(k, at, i) {       // Lage in Feldern: k Ecke, at wie in ludo.js, i Figur (für den Platz im Haus)
    const [x, y] = at < 0 ? turn(HOME[i], k) : at < 40 ? turn(TRACK[at % 10], (k + Math.floor(at / 10)) % 4) : turn([at - 39, 5], k);
    return { x: PAD + x + 0.5, y: TOP + PAD + y + 0.5 };
  }
  const spot = (s, p, i, at = s.pos[p][i]) => place(corner(s, p), at, i);

  function die(ctx, x, y, n, color, angle, size) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(size, size);
    ctx.fillStyle = '#f7f3ff'; ctx.strokeStyle = color; ctx.lineWidth = 0.13;
    ctx.beginPath(); ctx.roundRect(-0.5, -0.5, 1, 1, 0.2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1c1230';
    for (const [a, b] of PIPS[n] || []) { ctx.beginPath(); ctx.arc(a * 0.25, b * 0.25, 0.095, 0, 7); ctx.fill(); }
    if (!n) { ctx.font = '700 0.6px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, 0.04); }
    ctx.restore();
  }

  const V = Views.ludo = {
    width: 11 + 2 * PAD, height: 11 + 2 * PAD + TOP, seat: 0,
    defer: true, pace: 420,

    reset() { anim = null; },
    animate(s, m, now) {
      anim = null;
      if (typeof m === 'string') {
        if (m[0] !== 'r' || s.die === null) return 0;
        anim = { t0: now, ms: TUMBLE + (s.idle ? IDLE : 0), roll: true };
      } else {
        const { from, to } = s.moved, steps = from < 0 ? 1 : to - from;
        anim = { t0: now, ms: steps * STEP + (s.hit ? BACK : 60), steps, walk: true };
      }
      return anim.ms;
    },
    sound(m, s, play) {
      if (typeof m === 'number') play.walk(s.moved.from < 0 ? 1 : s.moved.to - s.moved.from, STEP / 1000, !!s.hit);
      else if (m[0] === 'r' && s.die !== null) play.roll();
    },

    draw(ctx, s, ui) {
      const t = anim ? Math.max(0, ui.now - anim.t0) : Infinity;
      if (anim && t >= anim.ms) anim = null;
      const res = !anim && s.result, dieTurn = anim && anim.roll ? s.dieBy : s.turn;
      const box = (p, color, size = 0.86, stroke = '#4a3870') => { ctx.fillStyle = color; ctx.strokeStyle = stroke; ctx.lineWidth = 0.04; ctx.beginPath(); ctx.roundRect(p.x - size / 2, p.y - size / 2, size, size, 0.2); ctx.fill(); ctx.stroke(); };

      ctx.fillStyle = '#2a1c45'; ctx.strokeStyle = '#574384'; ctx.lineWidth = 0.05;
      ctx.beginPath(); ctx.roundRect(0.03, TOP + 0.03, V.width - 0.06, 10.94 + 2 * PAD, 0.5); ctx.fill(); ctx.stroke();
      const owner = [null, null, null, null];
      for (let p = 0; p < s.n; p++) owner[corner(s, p)] = p;
      for (let k = 0; k < 4; k++) {
        const p = owner[k], color = p === null ? '#4a3870' : ui.colors[p], mid = place(k, -1, 0), far = place(k, -1, 3), cx = (mid.x + far.x) / 2, cy = (mid.y + far.y) / 2;
        ctx.fillStyle = '#1d1233'; ctx.strokeStyle = color; ctx.lineWidth = p !== null && p === dieTurn && !res ? 0.16 : 0.07;
        ctx.beginPath(); ctx.roundRect(cx - 1.45, cy - 1.45, 2.9, 2.9, 0.6); ctx.fill(); ctx.stroke();
        for (let i = 0; i < 4 && p !== null; i++) { const q = place(k, -1, i); ctx.fillStyle = '#150d26'; ctx.beginPath(); ctx.arc(q.x, q.y, 0.5, 0, 7); ctx.fill(); }
        for (let a = 0; a < 10; a++) box(place(k, a, 0), a || p === null ? '#1d1233' : color);
        if (p !== null) { const q = place(k, 0, 0); ctx.fillStyle = 'rgba(21,13,38,.55)'; const [dx, dy] = turn([10, 5], k); const ux = dx - 5 > 0 ? 1 : dx - 5 < 0 ? -1 : 0, uy = dy - 5 > 0 ? 1 : dy - 5 < 0 ? -1 : 0; ctx.beginPath(); ctx.moveTo(q.x + ux * 0.22, q.y + uy * 0.22); ctx.lineTo(q.x - ux * 0.15 + uy * 0.2, q.y - uy * 0.15 + ux * 0.2); ctx.lineTo(q.x - ux * 0.15 - uy * 0.2, q.y - uy * 0.15 - ux * 0.2); ctx.fill(); }
        for (let a = 40; a < 44; a++) { ctx.globalAlpha = 0.4; box(place(k, a, 0), color, 0.86, color); ctx.globalAlpha = 1; }
      }

      // Hilfen für den Spieler am Zug
      const can = ui.mine && !anim && s.phase === 'move' ? G.moves(s) : [], h = can.includes(ui.hover) ? ui.hover : null;
      const look = h !== null ? spot(s, s.turn, h, G.target(s, h)) : s.moved ? spot(s, s.moved.seat, s.moved.i) : null;
      if (h !== null) { ctx.strokeStyle = '#2ec4b6'; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.arc(look.x, look.y, 0.45, 0, 7); ctx.stroke(); }
      const list = [];
      s.pos.forEach((own, p) => own.forEach((at, i) => list.push({ p, i, ...spot(s, p, i) })));
      if (anim && anim.walk) {
        const { seat, i, from } = s.moved, k = Math.min(anim.steps, t / STEP), whole = Math.floor(k), part = k - whole;
        const pos = n => spot(s, seat, i, from < 0 ? (n ? 0 : -1) : from + n);
        const a = pos(Math.min(whole, anim.steps)), b = pos(Math.min(whole + 1, anim.steps)), me = list.find(q => q.p === seat && q.i === i);
        me.x = a.x + (b.x - a.x) * part; me.y = a.y + (b.y - a.y) * part - Math.sin(part * Math.PI) * 0.22; me.top = 1;
        if (s.hit) {                                             // der Geschlagene wartet und fliegt dann nach Hause
          const v = list.find(q => q.p === s.hit.seat && q.i === s.hit.i), o = spot(s, v.p, v.i, s.hit.from), f = Math.max(0, Math.min(1, (t - anim.steps * STEP) / BACK));
          v.x = o.x + (v.x - o.x) * f; v.y = o.y + (v.y - o.y) * f; v.sad = true; if (f > 0) v.top = 2;
        }
      }
      list.sort((a, b) => (a.top || 0) - (b.top || 0) || a.y - b.y);
      for (const q of list) {
        const go = q.p === s.turn && can.includes(q.i);
        Stones.draw(ctx, q.x, q.y, 0.42, q.p, ui.colors[q.p], { look, mood: q.sad ? 'sad' : res ? (res.winner === q.p ? 'happy' : 'sad') : 'calm' });
        if (go) { ctx.strokeStyle = q.i === h ? '#ffffff' : '#2ec4b6'; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.arc(q.x, q.y, 0.47, 0, 7); ctx.stroke(); }
      }

      // Würfel
      const rolling = anim && anim.roll && t < TUMBLE, x = V.width / 2, y = TOP / 2, f = rolling ? t / TUMBLE : 1;
      const waiting = ui.mine && !anim && s.phase === 'roll' && !res;
      if (waiting) { ctx.fillStyle = 'rgba(46,196,182,.28)'; ctx.beginPath(); ctx.arc(x, y, 0.86, 0, 7); ctx.fill(); }
      const by = waiting || s.dieBy === null ? s.turn : s.dieBy;
      if (rolling) die(ctx, x - (1 - f) * 3 * (1 - f), y - Math.abs(Math.sin(f * 9)) * 0.25 * (1 - f), 1 + (Math.floor(t / 70) * 5 + s.die) % 6, ui.colors[by], (1 - f) * 9, 1.15);
      else die(ctx, x, y, s.die, ui.colors[by], 0, 1.15);
      return !!anim;
    },

    /** Beim Würfeln zählt das ganze Brett als Knopf, sonst die nächste Figur, die ziehen kann. */
    pick(s, x, y) {
      if (s.phase !== 'move') return 'roll';
      let best = null, bd = 0.95;
      for (const i of G.moves(s)) for (const q of [spot(s, s.turn, i), spot(s, s.turn, i, G.target(s, i))]) { const d = Math.hypot(x - q.x, y - q.y); if (d < bd) { bd = d; best = i; } }
      return best;
    },
    key(s, hover, key) {
      const d = key === 'ArrowLeft' || key === 'ArrowDown' ? -1 : key === 'ArrowRight' || key === 'ArrowUp' ? 1 : 0;
      if (!d || s.phase !== 'move') return undefined;
      const list = G.moves(s), i = list.indexOf(hover);
      return list[(i < 0 ? 0 : i + d + list.length) % list.length];
    },
    release: (s, target) => target,
    enter: s => G.moves(s)[0] ?? null,
    /** Was ohne Nachfrage passiert: mischen und der einzig mögliche Zug */
    auto(s) { if (s.phase === 'mix') return 'roll'; const m = G.moves(s); return s.phase === 'move' && m.length === 1 ? m[0] : null; },
    hint: (s, t) => (s.phase === 'move' ? t('movePiece') : s.tries > 1 ? t('rollTry', { n: s.tries }) : t('rollDie')),
    say: (m, t, s) => (typeof m === 'number' ? t(s.hit ? 'say_hit' : 'say_piece') : m[0] === 'r' && s.die !== null ? t('say_roll', { n: s.die }) : ''),
  };
})();
