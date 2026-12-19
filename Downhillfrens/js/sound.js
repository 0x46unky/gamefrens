// Eigene, per WebAudio erzeugte Töne (keine Audiodateien): Hüpfer, Landung, Sturz, Kontrollpunkt, Ziel, Countdown
// und ein Rollgeräusch (gefiltertes Rauschen), das mit dem Tempo lauter und heller wird. Stumm wird gespeichert.
const Sound = (() => {
  const MUTE_KEY = 'downhill.mute';
  const MUSIC_GAIN = 0.55;   // Musik unter den Spielgeräuschen
  let ctx = null, out = null, roll = null, music = null;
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
      music = ctx.createGain();
      music.gain.value = muted ? 0 : MUSIC_GAIN;
      music.connect(out);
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

  /** Ton mit Gleiten und Vibrato (Frequenz-Modulation). */
  function wobble(f0, f1, dur, type, vol, t0, rate, depth) {
    const c = ensure();
    if (!c) return;
    const osc = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    lfo.frequency.value = rate; lg.gain.setValueAtTime(depth, t0); lg.gain.linearRampToValueAtTime(depth * 0.3, t0 + dur);
    lfo.connect(lg).connect(osc.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(out);
    osc.start(t0); lfo.start(t0); osc.stop(t0 + dur + 0.05); lfo.stop(t0 + dur + 0.05);
  }
  /** Metallisches Scheppern: kurzes Rauschen durch einen Bandpass. */
  function clank(vol) {
    const c = ensure();
    if (!c) return;
    const len = Math.round(c.sampleRate * 0.09), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 3500; f.Q.value = 6; g.gain.value = vol;
    src.connect(f).connect(g).connect(out);
    src.start();
    tone(700 + Math.random() * 900, 0.08, 'square', vol * 0.04);
  }
  /** Fahrradklingel. */
  function bell(t0) {
    const c = ensure();
    if (!c) return;
    for (const [f, v] of [[2300, 0.05], [3460, 0.025], [5100, 0.012]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      o.connect(g).connect(out);
      o.start(t0); o.stop(t0 + 0.55);
    }
  }

  /** Schrei „Aaaaah!“: Sägezahn mit Vibrato durch drei Formantfilter (Vokal a → o), Tonhöhe hoch und wieder runter. */
  function scream(t0) {
    const c = ensure();
    if (!c) return;
    const dur = 0.85 + Math.random() * 0.2, base = 290 + Math.random() * 90;
    const src = c.createOscillator(), env = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    src.type = 'sawtooth';
    const f = src.frequency;
    f.setValueAtTime(base * 0.85, t0);
    f.exponentialRampToValueAtTime(base * 1.75, t0 + 0.1);
    f.linearRampToValueAtTime(base * 1.6, t0 + dur * 0.55);
    f.exponentialRampToValueAtTime(base * 0.75, t0 + dur);
    lfo.frequency.value = 6.5 + Math.random() * 2; lg.gain.value = base * 0.07;
    lfo.connect(lg).connect(f);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.exponentialRampToValueAtTime(1, t0 + 0.04);
    env.gain.setValueAtTime(1, t0 + dur * 0.6);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(env);
    for (const [f1, f2, q, v] of [[850, 600, 6, 0.9], [1250, 950, 8, 0.55], [2800, 2600, 10, 0.25]]) {
      const bp = c.createBiquadFilter(), g = c.createGain();
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f1, t0); bp.frequency.linearRampToValueAtTime(f2, t0 + dur);
      g.gain.value = v;
      env.connect(bp).connect(g).connect(out);
    }
    src.start(t0); lfo.start(t0); src.stop(t0 + dur + 0.05); lfo.stop(t0 + dur + 0.05);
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
    /** Sturz wie im Zeichentrick: Schrei, Pfeife nach unten, Boing, Scheppern der Teile, zum Schluss die Fahrradklingel. */
    crash() {
      const c = ensure();
      if (!c) return;
      const t0 = c.currentTime;
      scream(t0);
      // Lotusflöte abwärts mit Vibrato (leiser, damit der Schrei durchkommt)
      wobble(1500, 260, 0.6, 'sine', 0.035, t0 + 0.15, 9, 45);
      // Boing
      wobble(150, 120, 0.55, 'triangle', 0.13, t0 + 0.08, 16, 70);
      // Scheppern
      for (let i = 0; i < 7; i++) setTimeout(() => clank(0.5 + Math.random() * 0.5), 60 + i * 55 + Math.random() * 40);
      // Klingel: ding-ding
      [1.0, 1.18].forEach(d => { bell(t0 + d); });
    },
    /** Ein Teil schlägt auf. */
    clonk(v, kind) {
      if (!limit('clonk', 70)) return;
      if (kind === 'head') tone(520 + Math.random() * 80, 0.12, 'triangle', Math.min(0.07, 0.02 + v * 0.006), 0, 380);
      else if (kind === 'wheel') tone(260, 0.1, 'square', Math.min(0.04, 0.01 + v * 0.004), 0, 180);
      else clank(Math.min(0.6, 0.15 + v * 0.05));
    },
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
    ctx: getCtx,
    musicOut: () => (getCtx(), music),
    musicLevel: () => (muted ? 0 : MUSIC_GAIN),
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      if (!muted) ensure();
      else if (roll) roll.g.gain.value = 0;
      if (music) music.gain.setTargetAtTime(muted ? 0 : MUSIC_GAIN, ctx.currentTime, 0.02);
      return muted;
    },
  };
})();
