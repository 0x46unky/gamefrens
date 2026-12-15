// Steuerung.
// - Neigung: Schwerkraft in der Bildschirmebene (aus deviceorientation beta/gamma, ersatzweise aus devicemotion
//   accelerationIncludingGravity; umgerechnet auf die aktuelle Bildschirmdrehung). Funktioniert wie ein Lenkrad
//   (Gerät vor sich, drehen) und auch flach gehalten (kippen).
//   Voller Einschlag bei TILT_FULL Grad (v3: 15°, vorher 24°).
// - Knöpfe über dem Spielfeld: Gas (rechts unten), Bremse (bei Neigung links unten, bei Touch rechts über Gas).
//   Doppeltipp auf Gas oder ins Bild = Boost.
// - Touch (Standard auf Handys, auch Ersatz ohne Neigungssensor): Joystick links, nur links/rechts, stufenlos.
//   Antippen irgendwo im linken unteren Bereich greift ihn; der Ausschlag zählt ab der Mitte des Joysticks.
// - Tastatur: ← → / A D lenken, ↑ / W Gas, ↓ / S bremsen, Leertaste / Umschalt Boost.
const Input = (() => {
  const TILT_FULL = 15, DEAD = 1;   // bei Empfindlichkeit 1; der Regler teilt TILT_FULL
  const keys = new Set();
  const touches = new Map();         // pointerId -> zone ('gas' | 'brake' | 'stick' | 'tap')
  const STICK_DEAD = 0.08;           // tote Zone in der Mitte des Joysticks
  let stickVal = 0, stickEl = null;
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
  window.addEventListener('blur', () => { keys.clear(); touches.clear(); setStick(0); });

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
  /** Joystick: Ausschlag aus der waagrechten Fingerposition (−1 … 1) und Knopf mitbewegen. */
  function moveStick(clientX) {
    const track = stickEl && stickEl.querySelector('.stick-track');
    if (!track) return;
    const r = track.getBoundingClientRect(), knob = track.querySelector('.stick-knob');
    const range = Math.max(10, (r.width - knob.offsetWidth) / 2);
    const u = Math.max(-1, Math.min(1, (clientX - (r.left + r.width / 2)) / range));
    setStick(Math.abs(u) < STICK_DEAD ? 0 : (u - Math.sign(u) * STICK_DEAD) / (1 - STICK_DEAD), u * range);
  }
  function setStick(v, px = 0) {
    stickVal = v;
    if (!stickEl) return;
    const knob = stickEl.querySelector('.stick-knob');
    if (knob) knob.style.transform = `translate(calc(-50% + ${px}px), -50%)`;
    stickEl.classList.toggle('down', px !== 0 || [...touches.values()].includes('stick'));
  }

  function bind(el) {
    target = el;
    stickEl = el.querySelector('[data-pad="stick"]');
    el.addEventListener('pointerdown', e => {
      if (!(handlers.active && handlers.active())) return;
      const pad = e.target.closest && e.target.closest('[data-pad]');
      if (!pad && e.pointerType === 'mouse' && mode === 'keys') return;
      if (!pad && e.target.closest && e.target.closest('button')) return;   // z. B. Pause
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
      const zone = pad ? pad.dataset.pad : 'tap';
      if (zone === 'stick' && mode !== 'touch') return;
      touches.set(e.pointerId, zone);
      if (zone === 'stick') moveStick(e.clientX);
      else if (pad) pad.classList.add('down');
      if (zone === 'gas' || zone === 'tap') {
        const now = performance.now();
        if (now - lastTap < 320) { boostReq = true; lastTap = 0; } else lastTap = now;
      }
    });
    el.addEventListener('pointermove', e => {
      if (touches.get(e.pointerId) === 'stick') { e.preventDefault(); moveStick(e.clientX); }
    });
    const up = e => {
      const z = touches.get(e.pointerId);
      touches.delete(e.pointerId);
      if (z === 'stick' && ![...touches.values()].includes('stick')) setStick(0);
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
    }
    if (mode === 'touch' && steer === 0) steer = stickVal;
    if (mode === 'tilt' && steer === 0) steer = tiltSteer;
    const boost = boostReq;
    boostReq = false;
    return { steer: Math.max(-1, Math.min(1, steer)), brake, gas: gas && !brake, boost };
  }

  function reset() {
    keys.clear(); touches.clear(); boostReq = false; setStick(0);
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
