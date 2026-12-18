// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'billard.mute';
  let ctx = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let lastClick = 0;
  let lastCushion = 0;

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

  /** Kurzes, gefiltertes Rauschen. */
  function noise(dur, vol = 0.12, delay = 0, freq = 900, type = 'lowpass') {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t0);
  }

  const vol = v => Math.max(0.004, Math.min(1, v / 400));

  const play = {
    /** Ball trifft Ball: helles Klacken, lauter je schneller. */
    click(v) {
      const now = performance.now();
      if (now - lastClick < 25) return;
      lastClick = now;
      const k = vol(v);
      tone(1800 + Math.random() * 400, 0.03, 'triangle', 0.12 * k);
      noise(0.025, 0.18 * k, 0, 3000, 'highpass');
    },
    cushion(v) {
      const now = performance.now();
      if (now - lastCushion < 40) return;
      lastCushion = now;
      tone(110, 0.09, 'sine', 0.12 * vol(v), 0, 70);
    },
    pot() { tone(260, 0.12, 'sine', 0.08, 0, 120); noise(0.12, 0.05, 0.02, 500); },
    cue: p => { noise(0.04, 0.05 + p * 0.12, 0, 1800, 'bandpass'); tone(520, 0.04, 'triangle', 0.04 + p * 0.04); },
    good: combo => tone(523 * Math.pow(1.06, Math.min(14, combo)), 0.12, 'square', 0.04, 0.05),
    foul() { tone(220, 0.18, 'sawtooth', 0.05, 0, 140); tone(160, 0.25, 'sawtooth', 0.05, 0.16, 90); },
    turn: () => tone(660, 0.1, 'triangle', 0.05, 0, 880),
    tick: () => tone(1000, 0.04, 'square', 0.03),
    rack() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.045, i * 0.09)); },
    out: me => tone(me ? 440 : 360, 0.4, 'sawtooth', me ? 0.06 : 0.035, 0, 90),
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
