// Eigene, per WebAudio erzeugte Töne (keine Audiodateien): Hüpfer, Landung, Sturz, Kontrollpunkt, Ziel, Countdown
// und ein Rollgeräusch (gefiltertes Rauschen), das mit dem Tempo lauter und heller wird. Stumm wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'downhill.mute';
  let ctx = null, out = null, roll = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  const last = {};

  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC({ latencyHint: 'playback' }); } catch (_) { ctx = new AC(); }
      out = ctx.createDynamicsCompressor();
      out.threshold.value = -6; out.ratio.value = 12;
      out.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const ensure = () => (muted ? null : getCtx());
  function limit(name, ms) {
    const now = performance.now();
    if (now - (last[name] || 0) < ms) return false;
    last[name] = now;
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.06, delay = 0, slideTo = null) {
    const c = ensure();
    if (!c) return;
    vol = Math.max(0.0002, vol);   // exponentielle Rampe verträgt keine 0
    const t0 = c.currentTime + delay, osc = c.createOscillator(), gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(out);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol, freq) {
    const c = ensure();
    if (!c) return;
    const len = Math.round(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
    src.connect(f).connect(g).connect(out);
    src.start();
  }

  /** Dauerrauschen fürs Rollen (wird über setRoll laut/leise gestellt). */
  function ensureRoll() {
    const c = ensure();
    if (!c || roll) return roll;
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = b * 0.96 + (Math.random() * 2 - 1) * 0.04; d[i] = b * 6; }
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; src.loop = true;
    f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0;
    src.connect(f).connect(g).connect(out);
    src.start();
    roll = { f, g };
    return roll;
  }

  const play = {
    hop() { tone(300, 0.12, 'triangle', 0.05, 0, 520); },
    land(v) { if (limit('land', 120)) { noise(0.18, Math.min(0.5, 0.08 + v * 0.03), 500); tone(110, 0.12, 'sine', Math.min(0.12, v * 0.012), 0, 60); } },
    crash() { noise(0.5, 0.5, 1200); tone(400, 0.5, 'sawtooth', 0.04, 0, 70); },
    cp() { [784, 1175].forEach((f, i) => tone(f, 0.14, 'triangle', 0.06, i * 0.07)); },
    finish() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.16, 'square', 0.04, i * 0.08)); },
    count: (go = false) => tone(go ? 880 : 440, go ? 0.35 : 0.12, 'square', 0.05),
    best() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.2, 'triangle', 0.06, 0.5 + i * 0.1)); },
  };

  /** Rollgeräusch: Tempo in m/s, am Boden ja/nein, Bremsen. */
  function setRoll(speed, ground, braking) {
    if (!ctx || muted) { if (roll) roll.g.gain.value = 0; return; }
    const r = ensureRoll();
    if (!r) return;
    const t = ctx.currentTime, v = ground ? Math.min(1, speed / 22) : 0;
    r.g.gain.setTargetAtTime(v * (braking ? 0.5 : 0.3), t, 0.05);
    r.f.frequency.setTargetAtTime(220 + v * 900 + (braking ? 1400 : 0), t, 0.05);
  }

  return {
    play, setRoll,
    unlock: ensure,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      if (!muted) ensure();
      else if (roll) roll.g.gain.value = 0;
      return muted;
    },
  };
})();
