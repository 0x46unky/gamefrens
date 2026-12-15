// Töne per WebAudio: Triebwerk (Tonhöhe nach Tempo), Boost, Leitplanke, Rempler, Countdown, Runde.
// Die Musik (music.js) hat einen eigenen Ausgang am Kompressor vorbei; der Ton-Knopf schaltet beides stumm.
const Sound = (() => {
  const MUSIC_GAIN = 0.74;   // gleicher Pegel wie vorher durch den Kompressor
  const ENGINE_VOL = 0.55;   // Triebwerk leiser, damit die Musik vorn liegt (v22)
  let ac = null, master = null, music = null, eng = null, muted = localStorage.getItem('turbo.muted') === '1';

  function ensure() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    // Größerer Audiopuffer als der Standard (10 ms): Auf schwächeren Handys kam der Audio-Thread neben der Grafik
    // sonst nicht immer hinterher, und die Musik knisterte. Ein paar Millisekunden mehr Verzögerung stören hier nicht.
    try { ac = new AC({ latencyHint: 'playback' }); } catch (_) { ac = new AC(); }
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.5;
    const comp = ac.createDynamicsCompressor();
    master.connect(comp); comp.connect(ac.destination);
    // Musik am Kompressor vorbei (hat ihren eigenen), sonst wird sie doppelt verdichtet
    music = ac.createGain();
    music.gain.value = muted ? 0 : MUSIC_GAIN;
    music.connect(ac.destination);
    return true;
  }

  function engineOn() {
    if (!ensure() || eng) return;
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o1.type = 'sawtooth'; o2.type = 'square';
    o1.frequency.value = 60; o2.frequency.value = 60.7;
    f.type = 'lowpass'; f.frequency.value = 500; f.Q.value = 4;
    g.gain.value = 0;
    const g2 = ac.createGain(); g2.gain.value = 0.35;
    o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(master);
    o1.start(); o2.start();
    eng = { o1, o2, f, g };
  }

  function engine(speed, boost, on) {
    if (!eng) return;
    const t = ac.currentTime, k = Math.min(1.6, speed / 620);
    eng.o1.frequency.setTargetAtTime(48 + k * 95 + (boost ? 30 : 0), t, 0.05);
    eng.o2.frequency.setTargetAtTime(48.6 + k * 95 * 1.5 + (boost ? 40 : 0), t, 0.05);
    eng.f.frequency.setTargetAtTime(300 + k * 1300 + (boost ? 900 : 0), t, 0.08);
    eng.g.gain.setTargetAtTime(on ? (0.09 + k * 0.05) * ENGINE_VOL : 0, t, 0.1);
  }

  function engineOff() {
    if (!eng) return;
    const e = eng; eng = null;
    e.g.gain.setTargetAtTime(0, ac.currentTime, 0.05);
    setTimeout(() => { try { e.o1.stop(); e.o2.stop(); } catch (_) { /* egal */ } }, 300);
  }

  function tone(freq, dur, type = 'square', vol = 0.15, slide = 0) {
    if (!ensure()) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, vol, freq, q = 1, sweep = 0) {
    if (!ensure()) return;
    const t = ac.currentTime, len = Math.ceil(ac.sampleRate * dur);
    const b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq + sweep, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t);
  }

  const fx = {
    count: () => tone(440, 0.18, 'square', 0.12),
    go: () => tone(880, 0.45, 'square', 0.14),
    boost: () => { noise(0.7, 0.35, 400, 0.8, 2600); tone(180, 0.5, 'sawtooth', 0.06, 400); },
    dash: () => { noise(0.4, 0.25, 900, 1.2, 2000); tone(520, 0.25, 'triangle', 0.08, 500); },
    wall: p => { noise(0.25, Math.min(0.5, 0.1 + p / 600), 700, 0.7); tone(90, 0.15, 'square', 0.06, -40); },
    bump: () => { noise(0.12, 0.25, 300, 1); },
    lap: () => { tone(660, 0.12, 'square', 0.1); setTimeout(() => tone(990, 0.2, 'square', 0.1), 120); },
    final: () => { [660, 880, 1100].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'square', 0.1), i * 120)); },
    finish: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.25, 'triangle', 0.14), i * 140)); },
    retire: () => { noise(1.2, 0.5, 200, 0.5, -150); tone(200, 1, 'sawtooth', 0.1, -170); },
    low: () => tone(1200, 0.08, 'square', 0.06),
    jump: () => { tone(300, 0.35, 'triangle', 0.1, 500); noise(0.3, 0.15, 1500, 1, 1500); },
    land: () => { noise(0.15, 0.3, 250, 0.8); tone(80, 0.12, 'square', 0.08, -30); },
    fall: () => { tone(700, 1.2, 'sawtooth', 0.08, -620); noise(1.2, 0.2, 600, 0.6, -450); },
    mine: () => { noise(0.6, 0.6, 180, 0.5, -100); tone(120, 0.4, 'square', 0.12, -80); },
  };

  return {
    ensure, engineOn, engine, engineOff, ...fx,
    ctx: () => ac,
    musicOut: () => music,
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem('turbo.muted', muted ? '1' : '0');
      if (master) master.gain.value = muted ? 0 : 0.5;
      if (music) music.gain.value = muted ? 0 : MUSIC_GAIN;
      return muted;
    },
  };
})();
