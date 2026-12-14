// Steuerung.
// - Neigung: Schwerkraft in der Bildschirmebene (aus deviceorientation beta/gamma, umgerechnet auf die aktuelle
//   Bildschirmdrehung). Funktioniert wie ein Lenkrad (Gerät vor sich, drehen) und auch flach gehalten (kippen).
//   Voller Einschlag bei TILT_FULL Grad (v3: 15°, vorher 24°).
// - Knöpfe über dem Spielfeld: Gas (rechts unten), Bremse (links unten). Doppeltipp auf Gas oder ins Bild = Boost.
// - Ohne Neigungssensor auf Touch: linke/rechte Bildhälfte (oberhalb der Knöpfe) halten = lenken.
// - Tastatur: ← → / A D lenken, ↑ / W Gas, ↓ / S bremsen, Leertaste / Umschalt Boost.
const Input = (() => {
  const TILT_FULL = 15, DEAD = 1;   // bei Empfindlichkeit 1; der Regler teilt TILT_FULL
  const keys = new Set();
  const touches = new Map();         // pointerId -> zone ('gas' | 'brake' | 'left' | 'right' | 'tap')
  let tiltSteer = 0, tiltSeen = false, tiltOn = false;
  let boostReq = false, lastTap = 0;
  let mode = 'keys';                 // 'tilt' | 'touch' | 'keys'
  let handlers = {};
  let target = null;
  let sensitivity = 1;

  const isTyping = e => {
    const el = e.target;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  };

  document.addEventListener('keydown', e => {
    if (isTyping(e) || document.querySelector('dialog[open]')) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat && handlers.pause) handlers.pause(); return; }
    const game = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'ShiftLeft', 'ShiftRight'];
    if (!game.includes(e.code) || !(handlers.active && handlers.active())) return;
    e.preventDefault();
    if (!e.repeat && ['Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) boostReq = true;
    keys.add(e.code);
  });
  document.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); touches.clear(); });

  // ---------- Neigung ----------
  function screenAngle() {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }

  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    tiltSeen = true;
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
    // Schwerkraft (nach unten) im Gerätesystem: x rechts, y oben, z aus dem Bildschirm
    const gx = Math.cos(b) * Math.sin(g), gy = -Math.sin(b);
    const th = screenAngle() * Math.PI / 180;
    // ins Bildschirmsystem drehen
    const sx = gx * Math.cos(th) - gy * Math.sin(th);
    const deg = Math.asin(Math.max(-1, Math.min(1, sx))) * 180 / Math.PI;
    let v = Math.abs(deg) < DEAD ? 0 : (deg - Math.sign(deg) * DEAD) / (TILT_FULL / sensitivity - DEAD);
    tiltSteer = Math.max(-1, Math.min(1, v));
  }

  /** Neigung einschalten. Muss auf iOS aus einer Nutzeraktion heraus aufgerufen werden. true = Sensor liefert Werte. */
  async function enableTilt() {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      }
    } catch (_) { return false; }
    if (!tiltOn) { window.addEventListener('deviceorientation', onOrient); tiltOn = true; }
    if (tiltSeen) return true;
    await new Promise(r => setTimeout(r, 700));
    return tiltSeen;
  }

  const hasTouch = () => 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  // ---------- Touch ----------
  function bind(el) {
    target = el;
    el.addEventListener('pointerdown', e => {
      if (!(handlers.active && handlers.active())) return;
      const pad = e.target.closest && e.target.closest('[data-pad]');
      if (!pad && e.pointerType === 'mouse' && mode === 'keys') return;
      if (!pad && e.target.closest && e.target.closest('button')) return;   // z. B. Pause
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
      let zone = pad ? pad.dataset.pad : 'tap';
      if (!pad && mode === 'touch') {
        const r = el.getBoundingClientRect(), u = (e.clientX - r.left) / r.width;
        zone = u < 0.5 ? 'left' : 'right';
      }
      touches.set(e.pointerId, zone);
      if (pad) pad.classList.add('down');
      if (zone === 'gas' || zone === 'tap') {
        const now = performance.now();
        if (now - lastTap < 320) { boostReq = true; lastTap = 0; } else lastTap = now;
      }
    });
    const up = e => {
      const z = touches.get(e.pointerId);
      touches.delete(e.pointerId);
      if (z === 'gas' || z === 'brake') {
        if (![...touches.values()].includes(z)) el.querySelectorAll(`[data-pad="${z}"]`).forEach(b => b.classList.remove('down'));
      }
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  /** Aktuelle Eingabe { steer, brake, boost } – boost nur einmal je Anforderung. */
  function read() {
    let steer = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) steer -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) steer += 1;
    let brake = keys.has('ArrowDown') || keys.has('KeyS');
    let gas = keys.has('ArrowUp') || keys.has('KeyW');
    for (const z of touches.values()) {
      if (z === 'brake') brake = true;
      else if (z === 'gas') gas = true;
      else if (z === 'left') steer -= 1;
      else if (z === 'right') steer += 1;
    }
    if (mode === 'tilt' && steer === 0) steer = tiltSteer;
    const boost = boostReq;
    boostReq = false;
    return { steer: Math.max(-1, Math.min(1, steer)), brake, gas: gas && !brake, boost };
  }

  function reset() {
    keys.clear(); touches.clear(); boostReq = false;
    if (target) target.querySelectorAll('[data-pad]').forEach(b => b.classList.remove('down'));
  }

  return {
    enableTilt, bind, read, reset, hasTouch,
    setHandlers(h) { handlers = h; },
    setMode(m) { mode = m; },
    get mode() { return mode; },
    get tilt() { return tiltSteer; },
    set sensitivity(v) { sensitivity = v; },
    TILT_FULL,
  };
})();
