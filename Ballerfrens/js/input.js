// Steuerung: links Joystick-Kreis (Ziehen = rollen), rechts Schusstaste und Hüpftaste,
// Wischen auf dem Spielfeld dreht die Kamera. Dazu Tastatur und Maus.
const Input = (() => {
  const DEAD = 0.14;
  const state = { jx: 0, jy: 0, fire: false, camKey: 0 };
  let jumpQueued = false, camDX = 0, camDY = 0;
  let stickTouch = null, fireTouches = new Set(), camTouch = null;
  let stickEl, knobEl, fireEl, jumpEl, fieldEl;
  const keys = new Set();
  let onPause = null;

  // Empfindlichkeit: voller Ausschlag bei FULL / sensitivity des Kreisradius (100 % → 78 %, 200 % → 39 %)
  const FULL = 0.78;
  let sensitivity = 1;
  const fullAt = () => Math.min(1, FULL / sensitivity);

  function stickVector(x, y) {
    const r = stickEl.getBoundingClientRect();
    const rad = r.width / 2;
    // Knopf folgt dem Finger (höchstens bis zum Rand), die Eingabe ist je nach Empfindlichkeit früher voll
    let rx = (x - (r.left + rad)) / rad, ry = (y - (r.top + rad)) / rad;
    const rl = Math.hypot(rx, ry);
    if (rl > 1) { rx /= rl; ry /= rl; }
    let dx = rx / fullAt(), dy = ry / fullAt();
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    // Totzone ohne Sprung: danach steigt der Ausschlag gleichmäßig von 0 bis 1
    if (l < DEAD) { dx = 0; dy = 0; }
    else { const k = (Math.min(1, l) - DEAD) / (1 - DEAD) / Math.min(1, l); dx *= k; dy *= k; }
    // Der Knopf zeigt den wirksamen Ausschlag: am Rand = voll (dann baut sich Schwung auf)
    knobEl.style.transform = `translate(${dx * rad * 0.62}px, ${dy * rad * 0.62}px)`;
    stickEl.classList.toggle('full', Math.hypot(dx, dy) > 0.92);
    state.jx = dx; state.jy = -dy;
  }
  function stickReset() {
    state.jx = 0; state.jy = 0;
    knobEl.style.transform = '';
    stickEl.classList.remove('active', 'full');
  }

  function bindTouch() {
    // Der ganze linke Streifen nimmt den Daumen an (nicht nur der Kreis); gezählt wird ab der Kreismitte
    const stickArea = stickEl.parentElement || stickEl;
    stickArea.addEventListener('touchstart', e => {
      e.preventDefault();
      // Ging ein Touch-Ende verloren (z. B. Systemgeste), hing der Joystick bisher bis zum nächsten Neustart
      if (stickTouch && ![...e.touches].some(t => t.identifier === stickTouch.id)) { stickTouch = null; stickReset(); }
      if (stickTouch) return;
      const t = e.changedTouches[0];
      stickTouch = { id: t.identifier, t0: performance.now(), x0: t.clientX, y0: t.clientY, moved: 0 };
      stickEl.classList.add('active');
      stickVector(t.clientX, t.clientY);
    }, { passive: false });
    const stickMove = e => {
      if (!stickTouch) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== stickTouch.id) continue;
        e.preventDefault();
        stickTouch.moved = Math.max(stickTouch.moved, Math.hypot(t.clientX - stickTouch.x0, t.clientY - stickTouch.y0));
        stickVector(t.clientX, t.clientY);
      }
    };
    const stickEnd = e => {
      if (!stickTouch) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== stickTouch.id) continue;
        stickTouch = null;
        stickReset();
      }
    };
    // Sicherheitsnetz: liegt kein Finger mehr auf dem Bildschirm, ist alles losgelassen (falls ein Ende verloren ging)
    const allUp = e => {
      if (e.touches && e.touches.length) return;
      if (stickTouch) { stickTouch = null; stickReset(); }
      fireTouches.clear(); state.fire = false; fireEl.classList.remove('active'); jumpEl.classList.remove('active');
      camTouch = null;
    };
    window.addEventListener('touchend', allUp);
    window.addEventListener('touchcancel', allUp);
    window.addEventListener('touchmove', stickMove, { passive: false });
    window.addEventListener('touchend', stickEnd);
    window.addEventListener('touchcancel', stickEnd);

    fireEl.addEventListener('touchstart', e => {
      e.preventDefault();
      for (const t of e.changedTouches) fireTouches.add(t.identifier);
      fireEl.classList.add('active');
      state.fire = true;
    }, { passive: false });
    const fireEnd = e => {
      for (const t of e.changedTouches) fireTouches.delete(t.identifier);
      if (!fireTouches.size) { state.fire = false; fireEl.classList.remove('active'); }
    };
    // Hüpfen: eigene Taste unter der Schusstaste (löst beim Antippen aus)
    jumpEl.addEventListener('touchstart', e => {
      e.preventDefault();
      jumpQueued = true;
      jumpEl.classList.add('active');
    }, { passive: false });
    const jumpEnd = e => { if (!e.touches || ![...e.touches].some(t => t.target === jumpEl)) jumpEl.classList.remove('active'); };
    jumpEl.addEventListener('touchend', jumpEnd);
    jumpEl.addEventListener('touchcancel', jumpEnd);

    fireEl.addEventListener('touchend', fireEnd);
    fireEl.addEventListener('touchcancel', fireEnd);

    // Kamera: Wischen auf dem Spielfeld
    fieldEl.addEventListener('touchstart', e => {
      if (camTouch || e.target.closest('.overlay, button')) return;
      const t = e.changedTouches[0];
      camTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
    }, { passive: true });
    fieldEl.addEventListener('touchmove', e => {
      if (!camTouch) return;
      for (const t of e.changedTouches) {
        if (t.identifier !== camTouch.id) continue;
        e.preventDefault();
        camDX += t.clientX - camTouch.x; camDY += t.clientY - camTouch.y;
        camTouch.x = t.clientX; camTouch.y = t.clientY;
      }
    }, { passive: false });
    const camEnd = e => { for (const t of e.changedTouches) if (camTouch && t.identifier === camTouch.id) camTouch = null; };
    fieldEl.addEventListener('touchend', camEnd);
    fieldEl.addEventListener('touchcancel', camEnd);
  }

  function bindMouse() {
    let drag = null;
    fieldEl.addEventListener('mousedown', e => {
      if (e.target.closest('.overlay, button')) return;
      drag = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mousemove', e => {
      if (!drag) return;
      camDX += e.clientX - drag.x; camDY += e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY;
    });
    window.addEventListener('mouseup', () => { drag = null; });
  }

  const MOVE = {
    KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
    KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
  };
  const FIRE = new Set(['KeyJ', 'KeyK', 'KeyF', 'Enter', 'ShiftLeft', 'ShiftRight']);
  function keyState() {
    let x = 0, y = 0, fire = false, cam = 0;
    for (const k of keys) {
      if (MOVE[k]) { x += MOVE[k][0]; y += MOVE[k][1]; }
      if (FIRE.has(k)) fire = true;
      if (k === 'KeyQ') cam += 1;
      if (k === 'KeyE') cam -= 1;
    }
    return { x, y, fire, cam };
  }
  function bindKeys() {
    window.addEventListener('keydown', e => {
      if (e.target.closest && e.target.closest('input')) return;
      if (e.code === 'KeyP' || e.code === 'Escape') { if (onPause) onPause(); return; }
      if (e.code === 'Space') { if (!e.repeat) jumpQueued = true; e.preventDefault(); }
      if (MOVE[e.code] || FIRE.has(e.code) || e.code === 'KeyQ' || e.code === 'KeyE') {
        keys.add(e.code);
        if (e.code.startsWith('Arrow') || e.code === 'Enter') e.preventDefault();
      }
    });
    window.addEventListener('keyup', e => keys.delete(e.code));
    window.addEventListener('blur', () => { keys.clear(); state.fire = false; });
  }

  function init(els, pauseHandler) {
    ({ stickEl, knobEl, fireEl, jumpEl, fieldEl } = els);
    onPause = pauseHandler;
    bindTouch();
    bindMouse();
    bindKeys();
  }

  /** Aktueller Stand: Joystick (jx rechts, jy vor), Feuer, Kamera-Drehung; Sprung und Wischen werden verbraucht. */
  function read() {
    const k = keyState();
    let jx = state.jx + k.x, jy = state.jy + k.y;
    const l = Math.hypot(jx, jy);
    if (l > 1) { jx /= l; jy /= l; }
    const out = { jx, jy, fire: state.fire || k.fire, jump: jumpQueued, camDX, camDY, camKey: k.cam };
    jumpQueued = false; camDX = 0; camDY = 0;
    return out;
  }

  function reset() {
    jumpQueued = false; camDX = 0; camDY = 0; keys.clear();
    state.fire = false; fireTouches.clear(); if (fireEl) fireEl.classList.remove('active');
    stickTouch = null; if (knobEl) stickReset();
  }

  return {
    init, read, reset,
    get sensitivity() { return sensitivity; },
    set sensitivity(v) { sensitivity = Math.max(0.8, Math.min(2.5, v)); },
    /** Anteil des Kreisradius, ab dem der Ausschlag voll ist. */
    get fullAt() { return fullAt(); },
  };
})();
