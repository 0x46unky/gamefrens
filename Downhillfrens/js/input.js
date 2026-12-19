// Steuerung. Handy (quer): links ◀ zurücklehnen (am Boden bremsen) und ▶ vorlehnen, rechts Treten (oben) und
// Hüpfen (unten). Gezählt wird, wo der Finger gerade ist – man kann zwischen den Tasten rutschen.
// PC: W/↑ treten, S/↓ bremsen, A/← zurücklehnen, D/→ vorlehnen, Leertaste hüpfen.
const Input = (() => {
  const touches = new Map();   // id -> { pad: 'l' | 'r', x, y }
  const keys = new Set();
  let hopQueued = false, onPause = null;
  let padL, padR, btn = {};

  /** Welche Taste unter dem Finger liegt. */
  function zone(t) {
    if (t.pad === 'l') {
      const r = padL.getBoundingClientRect();
      return t.x < r.left + r.width / 2 ? 'back' : 'fwd';
    }
    const r = padR.getBoundingClientRect();
    return t.y < r.top + r.height / 2 ? 'pedal' : 'hop';
  }
  function showActive() {
    const on = new Set([...touches.values()].map(zone));
    for (const k of Object.keys(btn)) btn[k].classList.toggle('active', on.has(k));
  }

  function bindPad(el, pad) {
    el.addEventListener('touchstart', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const o = { pad, x: t.clientX, y: t.clientY };
        touches.set(t.identifier, o);
        if (zone(o) === 'hop') hopQueued = true;
      }
      showActive();
    }, { passive: false });
  }
  function bindTouch() {
    bindPad(padL, 'l');
    bindPad(padR, 'r');
    window.addEventListener('touchmove', e => {
      let any = false;
      for (const t of e.changedTouches) {
        const o = touches.get(t.identifier);
        if (!o) continue;
        const before = zone(o);
        o.x = t.clientX; o.y = t.clientY;
        if (before !== 'hop' && zone(o) === 'hop') hopQueued = true;
        any = true;
      }
      if (any) { e.preventDefault(); showActive(); }
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) touches.delete(t.identifier);
      if (!e.touches || !e.touches.length) touches.clear();   // Sicherheitsnetz, falls ein Ende verloren ging
      showActive();
    };
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
  }

  const KEYS = {
    KeyW: 'pedal', ArrowUp: 'pedal', KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'back', ArrowLeft: 'back', KeyD: 'fwd', ArrowRight: 'fwd',
  };
  function bindKeys() {
    window.addEventListener('keydown', e => {
      if (e.target.closest && e.target.closest('input')) return;
      if (e.code === 'KeyP' || e.code === 'Escape') { if (onPause) onPause(); return; }
      if (e.code === 'Space') { if (!e.repeat) hopQueued = true; e.preventDefault(); return; }
      if (KEYS[e.code]) { keys.add(KEYS[e.code]); if (e.code.startsWith('Arrow')) e.preventDefault(); }
    });
    window.addEventListener('keyup', e => { if (KEYS[e.code]) keys.delete(KEYS[e.code]); });
    window.addEventListener('blur', () => { keys.clear(); touches.clear(); });
  }

  function init(els, pauseHandler) {
    ({ padL, padR } = els);
    btn = els.buttons;
    onPause = pauseHandler;
    bindTouch();
    bindKeys();
  }

  /** Aktueller Stand für die Engine; der Hüpfer wird verbraucht. */
  function read() {
    const on = new Set(keys);
    for (const t of touches.values()) on.add(zone(t));
    const out = {
      pedal: on.has('pedal'), brake: on.has('brake'),
      lean: (on.has('back') ? 1 : 0) - (on.has('fwd') ? 1 : 0),
      hop: hopQueued,
    };
    hopQueued = false;
    return out;
  }

  function reset() {
    hopQueued = false; keys.clear(); touches.clear();
    for (const k of Object.keys(btn)) btn[k].classList.remove('active');
  }

  return { init, read, reset };
})();
