// Tastatur und Touch-Tasten. Bewegen wiederholt sich beim Gedrückthalten
// (erst nach DAS ms, dann alle ARR ms).
const Input = (() => {
  const DAS = 170;
  const ARR = 60;

  const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const ROTS = {
    'x+': ['x', 1], 'x-': ['x', -1],
    'y+': ['y', 1], 'y-': ['y', -1],
    'z+': ['z', 1], 'z-': ['z', -1],
  };

  const KEYMAP = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    Space: 'hard',
    ShiftLeft: 'soft', ShiftRight: 'soft',
    KeyQ: 'x+', KeyA: 'x-',
    KeyW: 'y+', KeyS: 'y-',
    KeyE: 'z+', KeyD: 'z-',
    KeyC: 'hold',
    KeyP: 'pause', Escape: 'pause',
  };

  let handlers = {};
  let enabled = false;
  const held = new Set();
  let dirs = [];               // gedrückte Richtungen, zuletzt gedrückte zuletzt
  let dirTimer = 0;
  let dirRepeating = false;

  const currentDir = () => dirs[dirs.length - 1] || null;
  const moveDir = d => handlers.move ? handlers.move(...DIRS[d]) : false;

  function press(action) {
    if (held.has(action)) return;
    held.add(action);
    if (!enabled && action !== 'pause') return;
    if (DIRS[action]) {
      dirs = dirs.filter(d => d !== action).concat(action);
      dirTimer = 0; dirRepeating = false;
      moveDir(action);
    } else if (ROTS[action]) {
      handlers.rotate && handlers.rotate(...ROTS[action]);
    } else if (action === 'soft') handlers.soft && handlers.soft(true);
    else if (action === 'hard') handlers.hard && handlers.hard();
    else if (action === 'hold') handlers.hold && handlers.hold();
    else if (action === 'pause') handlers.pause && handlers.pause();
  }

  function release(action) {
    held.delete(action);
    if (action === 'soft' && handlers.soft) handlers.soft(false);
    if (DIRS[action]) {
      const wasCurrent = currentDir() === action;
      dirs = dirs.filter(d => d !== action);
      if (wasCurrent) { dirTimer = 0; dirRepeating = false; }
    }
  }

  /** Auto-Wiederholung, jedes Bild aufrufen. */
  function update(dt) {
    const dir = currentDir();
    if (!enabled || !dir) return;
    dirTimer += dt;
    while (dirTimer >= (dirRepeating ? ARR : DAS)) {
      dirTimer -= dirRepeating ? ARR : DAS;
      dirRepeating = true;
      if (!moveDir(dir)) { dirTimer = 0; break; }
    }
  }

  function isTyping(e) {
    const el = e.target;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  document.addEventListener('keydown', e => {
    if (isTyping(e) || document.querySelector('dialog[open]')) return;
    const action = KEYMAP[e.code];
    if (!action) return;
    e.preventDefault();
    if (e.repeat) return;
    press(action);
  });
  document.addEventListener('keyup', e => {
    const action = KEYMAP[e.code];
    if (action) release(action);
  });
  window.addEventListener('blur', () => [...held].forEach(release));

  /** Touch-Tasten: Elemente mit data-action. */
  function bindTouch(root) {
    root.querySelectorAll('[data-action]').forEach(btn => {
      const action = btn.dataset.action;
      btn.addEventListener('pointerdown', e => { e.preventDefault(); btn.setPointerCapture(e.pointerId); press(action); });
      const up = () => release(action);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('contextmenu', e => e.preventDefault());
    });
  }

  /**
   * Wischen auf dem Spielfeld: Stein folgt dem Finger feldweise (stepPx() Pixel je Feld),
   * Doppeltippen lässt ihn fallen.
   */
  function bindDrag(el, stepPx) {
    let start = null;
    let moved = false;
    let lastTap = 0;
    el.addEventListener('pointerdown', e => {
      if (!enabled || e.pointerType === 'mouse') return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      moved = false;
    });
    el.addEventListener('pointermove', e => {
      if (!start || e.pointerId !== start.id || !enabled) return;
      const step = stepPx();
      for (const [axis, dx, dy] of [['x', 1, 0], ['y', 0, 1]]) {
        let d = e[axis === 'x' ? 'clientX' : 'clientY'] - start[axis];
        while (Math.abs(d) >= step) {
          const s = Math.sign(d);
          if (handlers.move) handlers.move(dx * s, dy * s);
          start[axis] += s * step;
          d -= s * step;
          moved = true;
        }
      }
    });
    const end = e => {
      if (!start || e.pointerId !== start.id) return;
      start = null;
      if (moved || !enabled) return;
      const now = performance.now();
      if (now - lastTap < 300) { lastTap = 0; handlers.hard && handlers.hard(); }
      else lastTap = now;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => { start = null; });
  }

  return {
    setHandlers(h) { handlers = h; },
    bindDrag,
    enable(on) {
      enabled = on;
      if (!on) { dirs = []; held.delete('soft'); if (handlers.soft) handlers.soft(false); }
    },
    update,
    bindTouch,
  };
})();
