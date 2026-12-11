// Steuerung: Tastatur (gedrückt halten) und Touch-Tasten.
// Meldet die Eingabe als Zahl 0–9 = Richtung (0 keine, 1 ↑, 2 →, 3 ↓, 4 ←) + 5 × Bombe, sobald sie sich ändert.
// Bei mehreren gedrückten Richtungen gilt die zuletzt gedrückte.
const Input = (() => {
  const DIR_KEYS = {
    ArrowUp: 1, KeyW: 1, ArrowRight: 2, KeyD: 2, ArrowDown: 3, KeyS: 3, ArrowLeft: 4, KeyA: 4,
  };
  const BOMB_KEYS = new Set(['Space', 'Enter', 'KeyF', 'KeyK', 'KeyE']);
  const PAUSE = new Set(['KeyP', 'Escape']);

  const dirs = [];                 // [{ src, dir }] in Drückreihenfolge
  const bombs = new Set();
  let handlers = {};
  let current = IDLE_INPUT;

  function code() {
    const dir = dirs.length ? dirs[dirs.length - 1].dir : 0;
    return dir + (bombs.size ? 5 : 0);
  }

  function update() {
    const v = code();
    if (v === current) return;
    current = v;
    if (handlers.input) handlers.input(v);
  }

  function release(src) {
    const i = dirs.findIndex(d => d.src === src);
    if (i >= 0) dirs.splice(i, 1);
    bombs.delete(src);
    update();
  }

  function reset() {
    dirs.length = 0;
    bombs.clear();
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
    if (DIR_KEYS[e.code]) {
      e.preventDefault();
      if (!dirs.some(d => d.src === e.code)) dirs.push({ src: e.code, dir: DIR_KEYS[e.code] });
      update();
    } else if (BOMB_KEYS.has(e.code)) {
      // nicht auf einem fokussierten Knopf auslösen
      if (!handlers.active || !handlers.active()) return;
      e.preventDefault();
      bombs.add(e.code);
      update();
    }
  });
  document.addEventListener('keyup', e => release(e.code));
  window.addEventListener('blur', reset);

  /** Touch-Tasten: data-dir="1–4", data-key="bomb", data-action="pause". */
  function bindButtons(root) {
    root.querySelectorAll('[data-dir], [data-key="bomb"]').forEach(btn => {
      const tag = btn.dataset.dir || 'bomb';
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        try { btn.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
        const src = `p${e.pointerId}:${tag}`;   // je Taste eigen: verspätetes Loslassen einer anderen Taste stört nicht
        if (btn.dataset.dir) {
          for (const d of dirs.filter(d => d.src.startsWith(`p${e.pointerId}:`))) release(d.src);
          dirs.push({ src, dir: Number(btn.dataset.dir) });
        } else {
          bombs.add(src);
        }
        update();
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        btn.addEventListener(ev, e => release(`p${e.pointerId}:${tag}`));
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
