// Brett auf dem Canvas: Größe, Zeiger, Tastatur, Bewegungen. Was darauf zu sehen ist, weiß nur Views[spiel].
const Views = {};

/** Spielsteine mit Augen, von allen Spielen nutzbar. Die Seiten unterscheiden sich auch ohne Farbe (Ring, Punkte, Striche, Bögen). */
const Stones = {
  draw(ctx, x, y, r, side, color, { look = null, mood = 'calm', dim = false, last = false, crown = false } = {}) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(r, r);
    if (dim) ctx.globalAlpha = 0.45;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(21,13,38,.38)';
    ctx.fillStyle = 'rgba(21,13,38,.38)';
    ctx.lineWidth = 0.09;
    if (side === 0) { ctx.beginPath(); ctx.arc(0, 0, 0.8, 0, 7); ctx.stroke(); }
    else if (side === 2) for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + 0.39; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.7, Math.sin(a) * 0.7); ctx.lineTo(Math.cos(a) * 0.92, Math.sin(a) * 0.92); ctx.stroke(); }
    else if (side === 3) for (const a of [0.35, 1.92, 3.49, 5.06]) { ctx.beginPath(); ctx.arc(0, 0, 0.8, a, a + 0.87); ctx.stroke(); }
    else for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; ctx.beginPath(); ctx.arc(Math.cos(a) * 0.82, Math.sin(a) * 0.82, 0.075, 0, 7); ctx.fill(); }
    // Augen schauen zum letzten Zug oder zum Stein in der Hand
    let dx = 0, dy = 0;
    if (look) { const lx = look.x - x, ly = look.y - y, d = Math.hypot(lx, ly); if (d > 0.01) { dx = lx / d * 0.1; dy = ly / d * 0.1; } }
    for (const e of [-0.27, 0.27]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(e, -0.12, 0.23, 0, 7); ctx.fill();
      ctx.fillStyle = '#150d26';
      ctx.beginPath(); ctx.arc(e + dx, -0.12 + dy, 0.115, 0, 7); ctx.fill();
    }
    if (mood !== 'calm') {
      ctx.strokeStyle = '#150d26'; ctx.lineWidth = 0.09; ctx.lineCap = 'round';
      ctx.beginPath();
      if (mood === 'happy') ctx.arc(0, 0.2, 0.3, 0.3, Math.PI - 0.3); else ctx.arc(0, 0.62, 0.24, Math.PI + 0.5, -0.5);
      ctx.stroke();
    }
    if (last) { ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.arc(0, 0, 0.93, 0, 7); ctx.stroke(); }
    if (crown) {
      ctx.fillStyle = '#f4b942'; ctx.strokeStyle = '#150d26'; ctx.lineWidth = 0.07; ctx.lineJoin = 'round';
      ctx.beginPath();
      [[-0.5, -0.42], [-0.6, -0.98], [-0.27, -0.72], [0, -1.08], [0.27, -0.72], [0.6, -0.98], [0.5, -0.42]].forEach(([a, b]) => ctx.lineTo(a, b));
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  },
};

const Board = (() => {
  const canvas = document.getElementById('board');
  const ctx = canvas.getContext('2d');
  let view = null, state = null, colors = [], canMove = () => false, onMove = () => {};
  let hover = null, scale = 1, queued = false, pressed = false;

  function redraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(now => {
      queued = false;
      if (!view || !state) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const mine = canMove();
      if (view.draw(ctx, state, { now, hover: mine ? hover : null, mine, colors })) redraw();
    });
  }

  function resize(w, h) {
    if (!view) return;
    const s = Math.max(20, Math.min(w / view.width, h / view.height)), dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.style.width = Math.floor(s * view.width) + 'px';
    canvas.style.height = Math.floor(s * view.height) + 'px';
    canvas.width = Math.floor(s * view.width * dpr);
    canvas.height = Math.floor(s * view.height * dpr);
    scale = canvas.width / view.width;
    redraw();
  }

  const pick = e => {
    const r = canvas.getBoundingClientRect(), k = view.width / r.width;
    return view.pick(state, (e.clientX - r.left) * k, (e.clientY - r.top) * k);
  };
  const setHover = h => { if (h !== hover) { hover = h; redraw(); } };
  // Was gezeigt wird (target), ist nicht immer schon ein Zug: Spiele mit Auswahl haben press und release.
  const press = target => { if (view.press && canMove()) { view.press(state, target); redraw(); } };
  const release = target => { if (canMove()) { commit(view.release ? view.release(state, target) : target); redraw(); } };
  const commit = m => { if (m !== null && canMove() && Games[view.id].legal(state, m)) onMove(m); };

  // Drücken zeigt den Zug, Schieben ändert ihn, Loslassen führt ihn aus, neben dem Brett loslassen bricht ab
  canvas.addEventListener('pointerdown', e => {
    if (!view || e.button) return;
    pressed = canMove();
    canvas.setPointerCapture(e.pointerId);
    const target = pick(e);
    setHover(target);
    if (pressed) press(target);
  });
  canvas.addEventListener('pointermove', e => { if (view && (pressed || e.pointerType === 'mouse')) setHover(pick(e)); });
  canvas.addEventListener('pointerup', e => {
    if (!view) return;
    const m = pick(e), go = pressed;
    pressed = false;
    if (e.pointerType !== 'mouse') setHover(null);
    if (go) release(m);
  });
  canvas.addEventListener('pointercancel', () => { pressed = false; setHover(null); });
  canvas.addEventListener('pointerleave', () => { if (!pressed) setHover(null); });
  document.addEventListener('keydown', e => {
    if (!view || !state || !canMove() || e.ctrlKey || e.altKey || e.metaKey) return;
    if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if ((e.key === 'Enter' || e.key === ' ' || (e.key === 'ArrowDown' && !view.release)) && e.target.tagName !== 'BUTTON') {
      // Mit enter: eine noch vom vorigen Zug gemerkte Figur gilt nicht mehr, wenn sie jetzt nicht ziehen darf
      const at = view.enter && (hover === null || !Games[view.id].legal(state, hover)) ? view.enter(state) : hover;
      if (at !== null && !e.repeat) { press(at); release(at); e.preventDefault(); }
      return;
    }
    const h = view.key(state, hover, e.key);
    if (h !== undefined) { setHover(h); e.preventDefault(); }
  });

  return {
    /** Neue Partie. opts: { colors, canMove(), onMove(zug), flip: Brett aus Sicht von Platz 1, seat: eigener Platz } */
    open(gameId, s, opts) {
      view = Views[gameId];
      view.id = gameId;
      view.flip = !!opts.flip;
      view.seat = Math.max(0, opts.seat | 0);
      view.reset();
      state = s;
      hover = null;
      pressed = false;
      ({ colors, canMove, onMove } = opts);
      redraw();
    },
    /** Neuer Stand; mit move wird dieser Zug bewegt gezeigt. Gibt die Dauer in ms zurück. */
    show(s, move = null) {
      state = s;
      if (move === null) view.reset();
      const ms = move === null ? 0 : view.animate(s, move, performance.now());
      redraw();
      return ms;
    },
    close() { view = state = null; },
    resize, redraw,
  };
})();
