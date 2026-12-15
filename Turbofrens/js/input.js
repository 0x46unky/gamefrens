// Steuerung.
// - Neigung: Schwerkraft in der Bildschirmebene (aus deviceorientation beta/gamma, ersatzweise aus devicemotion
//   accelerationIncludingGravity; umgerechnet auf die aktuelle Bildschirmdrehung). Funktioniert wie ein Lenkrad
//   (Gerät vor sich, drehen) und auch flach gehalten (kippen).
//   Voller Einschlag bei TILT_FULL Grad (v3: 15°, vorher 24°).
// - Knöpfe über dem Spielfeld: Gas (rechts unten), Bremse (links unten). Doppeltipp auf Gas oder ins Bild = Boost.
// - Ohne Neigungssensor auf Touch: linke/rechte Bildhälfte (oberhalb der Knöpfe) halten = lenken.
// - Tastatur: ← → / A D lenken, ↑ / W Gas, ↓ / S bremsen, Leertaste / Umschalt Boost.
const Input = (() => {
  const TILT_FULL = 15, DEAD = 1;   // bei Empfindlichkeit 1; der Regler teilt TILT_FULL
  const keys = new Set();
  const touches = new Map();         // pointerId -> zone ('gas' | 'brake' | 'left' | 'right' | 'tap')
  let tiltSteer = 0, tiltSeen = false, tiltOn = false, orientOk = false;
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

  // Schwerkraft (nach unten) im Gerätesystem (x rechts, y oben) → Lenkwert
  function applyGravity(gx, gy) {
    const th = screenAngle() * Math.PI / 180;
    // ins Bildschirmsystem drehen
    const sx = gx * Math.cos(th) - gy * Math.sin(th);
    const deg = Math.asin(Math.max(-1, Math.min(1, sx))) * 180 / Math.PI;
    let v = Math.abs(deg) < DEAD ? 0 : (deg - Math.sign(deg) * DEAD) / (TILT_FULL / sensitivity - DEAD);
    tiltSteer = Math.max(-1, Math.min(1, v));
  }

  function onOrient(e) {
    if (e.beta == null || e.gamma == null) return;
    orientOk = true; tiltSeen = true;
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180;
    applyGravity(Math.cos(b) * Math.sin(g), -Math.sin(b));
  }

  // Ersatz, wenn deviceorientation keine Winkel liefert (z. B. Android-Geräte ohne Gyroskop/Drehvektor-Sensor,
  // etwa Fairphone 3): Schwerkraft direkt aus dem Beschleunigungssensor. accelerationIncludingGravity zeigt
  // nach oben (Gegenkraft), daher Vorzeichen umdrehen; leicht geglättet gegen Rütteln.
  let mgx = 0, mgy = 0, mInit = false;
  function onMotion(e) {
    if (orientOk) return;
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null) return;
    const z = a.z == null ? 0 : a.z;
    const n = Math.hypot(a.x, a.y, z);
    if (!(n > 1)) return;
    const gx = -a.x / n, gy = -a.y / n;
    if (!mInit) { mgx = gx; mgy = gy; mInit = true; }
    else { mgx += (gx - mgx) * 0.35; mgy += (gy - mgy) * 0.35; }
    tiltSeen = true;
    applyGravity(mgx, mgy);
  }

  /** Neigung einschalten. Muss auf iOS aus einer Nutzeraktion heraus aufgerufen werden. true = Sensor liefert Werte. */
  async function enableTilt() {
    const hasOrient = typeof DeviceOrientationEvent !== 'undefined';
    const hasMotion = typeof DeviceMotionEvent !== 'undefined';
    if (!hasOrient && !hasMotion) return false;
    // Erlaubnis anfragen, wo der Browser das anbietet (iOS, neuere Chrome-Versionen auch auf Android). Nur ein klares
    // „denied“ bricht ab; Chrome antwortet sonst auch „prompt“ – dann trotzdem lauschen und schauen, ob Werte kommen.
    const ask = async E => {
      if (typeof E === 'undefined' || typeof E.requestPermission !== 'function') return 'granted';
      try { return await E.requestPermission(); } catch (_) { return 'error'; }
    };
    const [ro, rm] = await Promise.all([ask(window.DeviceOrientationEvent), ask(window.DeviceMotionEvent)]);
    if (ro === 'denied' && rm === 'denied') return false;
    if (!tiltOn) {
      if (hasOrient) window.addEventListener('deviceorientation', onOrient);
      if (hasMotion) window.addEventListener('devicemotion', onMotion);
      tiltOn = true;
    }
    // Manche Geräte liefern die ersten Werte erst nach einer Weile: bis 1,5 s warten, sobald Werte da sind weiter
    for (let i = 0; i < 15 && !tiltSeen; i++) await new Promise(r => setTimeout(r, 100));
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
