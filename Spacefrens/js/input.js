// Steuerung: Tastatur (gedrückt halten), Touch-Tasten und Drücken aufs Feld.
// Meldet die Eingabe als eine Zahl 0–5 = (Drehen + 1) + 3 × Schub, sobald sie sich ändert.
// Geschossen wird automatisch.
const Input = (() => {
  const LEFT = new Set(['ArrowLeft', 'KeyA']);
  const RIGHT = new Set(['ArrowRight', 'KeyD']);
  const THRUST = new Set(['ArrowUp', 'KeyW', 'Space']);
  const PAUSE = new Set(['KeyP', 'Escape']);

  // Was gerade gedrückt ist: Tastencodes oder Zeiger-IDs
  const held = { L: new Set(), R: new Set(), T: new Set() };
  let handlers = {};
  let current = 1;

  function code() {
    const rot = (held.R.size ? 1 : 0) - (held.L.size ? 1 : 0);
    return rot + 1 + (held.T.size ? 3 : 0);
  }

  function update() {
    const v = code();
    if (v === current) return;
    current = v;
    if (handlers.input) handlers.input(v);
  }

  function release(id) {
    held.L.delete(id);
    held.R.delete(id);
    held.T.delete(id);
    update();
  }

  function reset() {
    held.L.clear();
    held.R.clear();
    held.T.clear();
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
    const key = LEFT.has(e.code) ? 'L' : RIGHT.has(e.code) ? 'R' : THRUST.has(e.code) ? 'T' : null;
    if (!key) return;
    // Leertaste nicht auf einem Knopf auslösen lassen
    e.preventDefault();
    held[key].add(e.code);
    update();
  });
  document.addEventListener('keyup', e => release(e.code));
  window.addEventListener('blur', reset);

  /** Touch-Tasten: Elemente mit data-key="L|R|T" und data-action="pause". */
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

  /** Aufs Feld drücken: linkes Drittel dreht links, rechtes Drittel rechts, Mitte gibt Schub. */
  function bindField(el) {
    const zoneOf = e => {
      const rect = el.getBoundingClientRect();
      const f = (e.clientX - rect.left) / rect.width;
      return f < 1 / 3 ? 'L' : f > 2 / 3 ? 'R' : 'T';
    };
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      held[zoneOf(e)].add('p' + e.pointerId);
      update();
    });
    el.addEventListener('pointermove', e => {
      const id = 'p' + e.pointerId;
      if (!held.L.has(id) && !held.R.has(id) && !held.T.has(id)) return;
      const zone = zoneOf(e);
      if (held[zone].has(id)) return;
      held.L.delete(id);
      held.R.delete(id);
      held.T.delete(id);
      held[zone].add(id);
      update();
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(ev, e => release('p' + e.pointerId));
    }
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  return {
    setHandlers(h) { handlers = h; },
    get code() { return current; },
    bindButtons,
    bindField,
    reset,
  };
})();
