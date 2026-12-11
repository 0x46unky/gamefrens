// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'jump.mute';
  let ctx = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';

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

  function tone(freq, dur, type = 'square', vol = 0.05, delay = 0, slideTo = null) {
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

  const play = {
    jump: () => tone(300, 0.12, 'square', 0.04, 0, 620),
    djump: () => tone(480, 0.14, 'triangle', 0.06, 0, 1100),
    land: () => tone(140, 0.05, 'triangle', 0.035, 0, 90),
    coin() { tone(988, 0.05, 'square', 0.035); tone(1319, 0.09, 'square', 0.035, 0.05); },
    die() { tone(420, 0.3, 'sawtooth', 0.05, 0, 70); tone(90, 0.25, 'square', 0.04, 0.05); },
    go: () => tone(660, 0.12, 'square', 0.04, 0, 880),
    meter: () => tone(1568, 0.06, 'triangle', 0.025),
    best() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.045, i * 0.09)); },
    pass: () => tone(784, 0.08, 'triangle', 0.03, 0, 1046),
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
