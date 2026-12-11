// Eingabe: eine Sprungtaste (Leertaste/↑/W, Maus oder Finger aufs Feld), gedrückt halten = höher.
const Input = (() => {
  const JUMP_KEYS = new Set(['Space', 'ArrowUp', 'KeyW']);
  const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
  let handlers = {};
  let enabled = false;
  const down = new Set();          // gedrückte Tasten/Finger – Sprung endet, wenn alle los sind

  function isTyping(e) {
    const el = e.target;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  function press(src) {
    const first = down.size === 0;
    down.add(src);
    if (first && enabled && handlers.press) handlers.press();
  }
  function release(src) {
    if (!down.delete(src)) return;
    if (down.size === 0 && handlers.release) handlers.release();
  }

  document.addEventListener('keydown', e => {
    if (isTyping(e) || document.querySelector('dialog[open]')) return;
    if (PAUSE_KEYS.has(e.code)) { e.preventDefault(); if (!e.repeat && handlers.pause) handlers.pause(); return; }
    if (!JUMP_KEYS.has(e.code) || !enabled) return;
    e.preventDefault();
    if (e.repeat) return;
    press('k' + e.code);
  });
  document.addEventListener('keyup', e => { if (JUMP_KEYS.has(e.code)) release('k' + e.code); });
  window.addEventListener('blur', () => { for (const s of [...down]) release(s); });

  /** Feld (und Touch-Taste) als Sprungfläche. */
  function bindPad(el) {
    el.addEventListener('pointerdown', e => {
      if (!enabled) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
      press('p' + e.pointerId);
    });
    const up = e => release('p' + e.pointerId);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  return {
    setHandlers(h) { handlers = h; },
    enable(on) {
      enabled = on;
      if (!on) down.clear();
    },
    bindPad,
  };
})();
