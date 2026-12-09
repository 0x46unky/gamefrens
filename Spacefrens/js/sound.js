// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'space.mute';
  let ctx = null;
  let noiseBuf = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let lastBoom = 0;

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

  /** Gefiltertes Rauschen (Zerbersten). */
  function noise(dur, vol, cutoff) {
    const c = ensure();
    if (!c) return;
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t0 = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t0);
    filter.frequency.exponentialRampToValueAtTime(80, t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  const play = {
    /** Brocken zerbricht; size 2 groß … 0 klein. Viele gleichzeitig werden zusammengefasst. */
    boom(size = 1) {
      const now = performance.now();
      if (now - lastBoom < 45) return;
      lastBoom = now;
      noise(0.18 + size * 0.12, 0.05 + size * 0.025, 1400 - size * 350);
    },
    crash() { noise(0.6, 0.12, 2200); tone(300, 0.45, 'sawtooth', 0.04, 0, 45); },
    otherCrash: () => noise(0.3, 0.05, 900),
    wave() { [330, 440, 554].forEach((f, i) => tone(f, 0.16, 'triangle', 0.05, i * 0.09)); },
    life() { [660, 880, 1320].forEach((f, i) => tone(f, 0.12, 'square', 0.035, i * 0.07)); },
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
