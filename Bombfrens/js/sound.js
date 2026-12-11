// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'bomb.mute';
  let ctx = null;
  let noiseBuf = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  let lastFire = 0;
  let lastBounce = 0;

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

  /** Gefiltertes Rauschen (Explosion). */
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
    filter.frequency.exponentialRampToValueAtTime(60, t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  /** Kurzes Rauschen (Explosion). */
  function noise(dur, vol = 0.12, delay = 0, lowpass = 900) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpass, t0);
    filter.frequency.exponentialRampToValueAtTime(80, t0 + dur);
    const gain = c.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t0);
  }

  const play = {
    place: mine => tone(mine ? 220 : 180, 0.08, 'triangle', mine ? 0.06 : 0.03, 0, mine ? 150 : 120),
    boom(mine) { noise(0.45, mine ? 0.16 : 0.1); tone(90, 0.3, 'sine', 0.08, 0, 40); },
    pick() { tone(660, 0.06, 'square', 0.04); tone(990, 0.08, 'square', 0.04, 0.06); tone(1320, 0.1, 'triangle', 0.04, 0.12); },
    die: me => tone(me ? 520 : 400, 0.4, 'sawtooth', me ? 0.06 : 0.035, 0, 70),
    shrink() { tone(140, 0.25, 'square', 0.04); tone(130, 0.25, 'square', 0.04, 0.3); },
    count: (last = false) => tone(last ? 880 : 440, last ? 0.25 : 0.12, 'square', 0.05),
    round: () => tone(587, 0.18, 'triangle', 0.05, 0, 880),
    clear() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 'square', 0.045, i * 0.09)); },
    roundWin() { [659, 784, 988].forEach((f, i) => tone(f, 0.14, 'square', 0.05, i * 0.1)); },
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
