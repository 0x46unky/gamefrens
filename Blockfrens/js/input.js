// Tastatur und Touch-Tasten. Links/Rechts wiederholen sich beim Gedrückthalten
// (erst nach DAS ms, dann alle ARR ms).
const Input = (() => {
  const DAS = 150;
  const ARR = 40;

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowDown: 'soft', KeyS: 'soft',
    Space: 'hard',
    ArrowUp: 'cw', KeyX: 'cw', KeyW: 'cw',
    KeyZ: 'ccw', KeyY: 'ccw', ControlLeft: 'ccw', ControlRight: 'ccw',
    KeyC: 'hold', ShiftLeft: 'hold', ShiftRight: 'hold',
    KeyP: 'pause', Escape: 'pause',
  };

  let handlers = {};
  let enabled = false;
  const held = new Set();      // gedrückte Aktionen (Tastatur und Touch)
  let dir = null;              // 'left' | 'right' – zuletzt gedrückte Richtung
  let dirTimer = 0;
  let dirRepeating = false;

  function press(action) {
    if (held.has(action)) return;
    held.add(action);
    if (!enabled && action !== 'pause') return;
    switch (action) {
      case 'left':
      case 'right':
        dir = action; dirTimer = 0; dirRepeating = false;
        handlers.move && handlers.move(action === 'left' ? -1 : 1);
        break;
      case 'soft': handlers.soft && handlers.soft(true); break;
      case 'hard': handlers.hard && handlers.hard(); break;
      case 'cw': handlers.rotate && handlers.rotate(1); break;
      case 'ccw': handlers.rotate && handlers.rotate(-1); break;
      case 'hold': handlers.hold && handlers.hold(); break;
      case 'pause': handlers.pause && handlers.pause(); break;
    }
  }

  function release(action) {
    held.delete(action);
    if (action === 'soft' && handlers.soft) handlers.soft(false);
    if (action === dir) {
      const other = action === 'left' ? 'right' : 'left';
      dir = held.has(other) ? other : null;
      dirTimer = 0; dirRepeating = false;
    }
  }

  /** Auto-Wiederholung, jedes Bild aufrufen. */
  function update(dt) {
    if (!enabled || !dir) return;
    dirTimer += dt;
    const step = dirRepeating ? ARR : DAS;
    while (dirTimer >= step && dir) {
      dirTimer -= dirRepeating ? ARR : DAS;
      dirRepeating = true;
      if (!handlers.move(dir === 'left' ? -1 : 1)) { dirTimer = 0; break; }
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

  return {
    setHandlers(h) { handlers = h; },
    enable(on) {
      enabled = on;
      if (!on) { dir = null; held.delete('soft'); if (handlers.soft) handlers.soft(false); }
    },
    update,
    bindTouch,
  };
})();
