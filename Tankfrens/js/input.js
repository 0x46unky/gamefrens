// Steuerung: Tastatur (gedrückt halten) und Touch-Tasten.
// Meldet die Eingabe als eine Zahl 0–17 = (Drehen + 1) + 3 × (Fahren + 1) + 9 × Feuer, sobald sie sich ändert.
const Input = (() => {
  const KEYS = {
    L: new Set(['ArrowLeft', 'KeyA']),
    R: new Set(['ArrowRight', 'KeyD']),
    F: new Set(['ArrowUp', 'KeyW']),
    B: new Set(['ArrowDown', 'KeyS']),
    X: new Set(['Space', 'Enter', 'KeyF', 'KeyK']),
  };
  const PAUSE = new Set(['KeyP', 'Escape']);

  // Was gerade gedrückt ist: Tastencodes oder Zeiger-IDs
  const held = { L: new Set(), R: new Set(), F: new Set(), B: new Set(), X: new Set() };
  let handlers = {};
  let current = IDLE_INPUT;

  function code() {
    const rot = (held.R.size ? 1 : 0) - (held.L.size ? 1 : 0);
    const move = (held.F.size ? 1 : 0) - (held.B.size ? 1 : 0);
    return rot + 1 + 3 * (move + 1) + (held.X.size ? 9 : 0);
  }

  function update() {
    const v = code();
    if (v === current) return;
    current = v;
    if (handlers.input) handlers.input(v);
  }

  function release(id) {
    for (const k in held) held[k].delete(id);
    update();
  }

  function reset() {
    for (const k in held) held[k].clear();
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
    const key = Object.keys(KEYS).find(k => KEYS[k].has(e.code));
    if (!key) return;
    // Leertaste/Enter nicht auf einem Knopf auslösen lassen, Pfeile nicht scrollen
    e.preventDefault();
    held[key].add(e.code);
    update();
  });
  document.addEventListener('keyup', e => release(e.code));
  window.addEventListener('blur', reset);

  /** Touch-Tasten: Elemente mit data-key="L|R|F|B|X" und data-action="pause". */
  function bindButtons(root) {
    root.querySelectorAll('[data-key]').forEach(btn => {
      const key = btn.dataset.key;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        held[key].add('p' + e.pointerId);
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

  return {
    setHandlers(h) { handlers = h; },
    get code() { return current; },
    bindButtons,
    reset,
  };
})();
