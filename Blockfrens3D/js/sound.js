// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'fren3d.mute';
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

  /** Ein Ton: Frequenz (Hz), Dauer (s), Wellenform, Lautstärke, Startverzögerung, Zielfrequenz. */
  function tone(freq, dur, type = 'square', vol = 0.06, delay = 0, slideTo = null) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // Pentatonik in C, damit Folgen immer harmonisch klingen
  const SCALE = [523, 587, 659, 784, 880, 1047, 1175, 1319];

  const play = {
    move: () => tone(220, 0.03, 'triangle', 0.03),
    rotate: () => tone(330, 0.05, 'triangle', 0.04),
    hold: () => tone(392, 0.08, 'sine', 0.05, 0, 523),
    lock: () => tone(110, 0.08, 'sine', 0.09),
    hard: () => tone(160, 0.1, 'square', 0.05, 0, 70),
    clear(lines, combo = 0) {
      const base = Math.min(combo, 3);
      for (let i = 0; i < lines; i++) tone(SCALE[base + i], 0.12, 'square', 0.05, i * 0.06);
      if (lines === 4) tone(SCALE[base + 4], 0.3, 'triangle', 0.06, 0.25);
    },
    garbage: () => tone(90, 0.25, 'sawtooth', 0.05, 0, 55),
    attack: () => tone(660, 0.12, 'sawtooth', 0.04, 0, 1320),
    count: (last = false) => tone(last ? 880 : 440, last ? 0.25 : 0.12, 'square', 0.05),
    over() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.22, 'triangle', 0.07, i * 0.16)); },
    win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.05, i * 0.11)); },
  };

  return {
    play,
    unlock: ensure,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      if (!muted) ensure();
      return muted;
    },
  };
})();
