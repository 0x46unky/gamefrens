// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'board.mute';
  let ctx = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';

  /** Audio erst nach einer Nutzeraktion starten (Browser-Vorgabe). */
  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type = 'triangle', vol = 0.1, delay = 0, slideTo = null) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay, osc = c.createOscillator(), gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const play = {
    /** Stein trifft auf Holz (delay in s: Fallzeit) */
    stone(delay = 0) { tone(520, 0.05, 'triangle', 0.22, delay, 180); tone(170, 0.09, 'sine', 0.2, delay, 90); },
    /** Würfel klackert über den Tisch */
    roll() { [0, 0.07, 0.15, 0.25, 0.38].forEach((d, i) => tone(900 - i * 90, 0.03, 'triangle', 0.16 - i * 0.015, d, 300)); },
    /** Figur geht n Felder und schlägt vielleicht jemanden */
    walk(n, step, hit) { for (let i = 1; i <= n; i++) tone(420 + i * 25, 0.04, 'triangle', 0.13, i * step, 200); if (hit) tone(240, 0.3, 'sawtooth', 0.07, n * step, 70); },
    /** Linie mit dem Stift */
    line() { tone(300, 0.12, 'triangle', 0.13, 0, 620); },
    /** n Kästchen geschlossen */
    box(n, delay = 0) { for (let i = 0; i < n; i++) { tone(620 + i * 160, 0.09, 'triangle', 0.13, delay + i * 0.09); tone(930 + i * 240, 0.13, 'sine', 0.08, delay + 0.05 + i * 0.09); } },
    turn() { tone(660, 0.09, 'sine', 0.06); },
    ask() { tone(523, 0.1, 'sine', 0.08); tone(784, 0.14, 'sine', 0.08, 0.1); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, 'triangle', 0.1, i * 0.11)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.24, 'triangle', 0.09, i * 0.15)); },
    draw() { [440, 440].forEach((f, i) => tone(f, 0.15, 'triangle', 0.08, i * 0.18)); },
  };

  return {
    play, unlock: ensure,
    toggle() { muted = !muted; localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); if (muted && ctx) ctx.suspend(); },
    get muted() { return muted; },
  };
})();
