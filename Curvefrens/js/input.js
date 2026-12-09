// Lenken: Tastatur (gedrückt halten), Touch-Tasten und Drücken auf die linke/rechte Feldhälfte.
// Meldet den Lenkwert -1 (links), 0 (geradeaus), 1 (rechts), sobald er sich ändert.
const Input = (() => {
  const LEFT = new Set(['ArrowLeft', 'KeyA']);
  const RIGHT = new Set(['ArrowRight', 'KeyD']);
  const PAUSE = new Set(['KeyP', 'Escape']);

  // Was gerade gedrückt ist: Tastencodes oder Zeiger-IDs
  const held = { L: new Set(), R: new Set() };
  let handlers = {};
  let current = 0;

  function update() {
    const v = (held.R.size ? 1 : 0) - (held.L.size ? 1 : 0);
    if (v === current) return;
    current = v;
    if (handlers.steer) handlers.steer(v);
  }

  function release(id) {
    held.L.delete(id);
    held.R.delete(id);
    update();
  }

  function reset() {
    held.L.clear();
    held.R.clear();
    update();
  }

  function isTyping(e) {
    const el = e.target;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  document.addEventListener('keydown', e => {
    if (isTyping(e) || document.querySelector('dialog[open]')) return;
    if (PAUSE.has(e.code)) {
      e.preventDefault();
      if (!e.repeat && handlers.pause) handlers.pause();
      return;
    }
    const side = LEFT.has(e.code) ? 'L' : RIGHT.has(e.code) ? 'R' : null;
    if (!side) return;
    e.preventDefault();
    held[side].add(e.code);
    update();
  });
  document.addEventListener('keyup', e => release(e.code));
  window.addEventListener('blur', reset);

  /** Touch-Tasten: Elemente mit data-steer="L|R" und data-action="pause". */
  function bindButtons(root) {
    root.querySelectorAll('[data-steer]').forEach(btn => {
      const side = btn.dataset.steer;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        held[side].add('p' + e.pointerId);
        update();
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        btn.addEventListener(ev, e => release('p' + e.pointerId));
      }
      btn.addEventListener('contextmenu', e => e.preventDefault());
    });
    root.querySelectorAll('[data-action="pause"]').forEach(btn => {
      btn.addEventListener('pointerdown', e => { e.preventDefault(); if (handlers.pause) handlers.pause(); });
    });
  }

  /** Auf das Feld drücken: linke Hälfte lenkt links, rechte Hälfte rechts (Finger darf wandern). */
  function bindField(el) {
    const sideOf = e => {
      const rect = el.getBoundingClientRect();
      return e.clientX < rect.left + rect.width / 2 ? 'L' : 'R';
    };
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      held[sideOf(e)].add('p' + e.pointerId);
      update();
    });
    el.addEventListener('pointermove', e => {
      const id = 'p' + e.pointerId;
      if (!held.L.has(id) && !held.R.has(id)) return;
      const side = sideOf(e);
      const other = side === 'L' ? 'R' : 'L';
      if (held[side].has(id)) return;
      held[other].delete(id);
      held[side].add(id);
      update();
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(ev, e => release('p' + e.pointerId));
    }
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  return {
    setHandlers(h) { handlers = h; },
    get steer() { return current; },
    bindButtons,
    bindField,
    reset,
  };
})();
