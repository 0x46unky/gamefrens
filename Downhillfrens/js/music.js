// Chiptune, komplett per WebAudio erzeugt: Pulswellen-Melodie, schnelles Arpeggio, Dreieck-Bass, Rausch-Schlagzeug.
// Jede Landschaft hat Tonart, Tempo, Akkordfolge und Schlagzeug für sich; die Melodie folgt den Akkorden.
// Ablauf: Anlauf (Bass + Schlagzeug), Arpeggio dazu, Melodie A, Melodie B, Break – dann wieder ab Melodie A.
const Music = (() => {
  const KEY = 'downhill.music';
  let enabled = localStorage.getItem(KEY) !== '0';
  let ctx = null, bus = null, timer = null, song = null, step = 0, nextT = 0, running = false, paused = false;
  const waves = {};

  const MINOR = [0, 2, 3, 5, 7, 8, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11], DORIAN = [0, 2, 3, 5, 7, 9, 10], PHRYG = [0, 1, 3, 5, 7, 8, 10];
  const SONGS = {
    forest: { bpm: 138, root: 57, scale: MINOR, prog: [0, 5, 2, 6], duty: 0.25, drums: 'rock' },
    alm: { bpm: 146, root: 62, scale: MAJOR, prog: [0, 4, 5, 3], duty: 0.5, drums: 'rock' },
    canyon: { bpm: 126, root: 52, scale: PHRYG, prog: [0, 1, 0, 6], duty: 0.25, drums: 'half' },
    glacier: { bpm: 154, root: 59, scale: DORIAN, prog: [0, 3, 6, 4], duty: 0.125, drums: 'rock' },
    volcano: { bpm: 172, root: 52, scale: MINOR, prog: [0, 5, 6, 4], duty: 0.25, drums: 'fast' },
  };
  // Melodie je Takt: [Sechzehntel, Stufe über dem Akkordgrundton (7 = Oktave), Länge in Sechzehnteln]
  const MEL_A = [
    [[0, 4, 2], [2, 4, 2], [4, 2, 2], [6, 4, 2], [8, 5, 3], [11, 4, 1], [12, 2, 4]],
    [[0, 0, 2], [2, 2, 2], [4, 4, 4], [8, 7, 2], [10, 6, 2], [12, 4, 4]],
    [[0, 4, 2], [2, 5, 2], [4, 7, 2], [6, 5, 2], [8, 4, 2], [10, 2, 2], [12, 4, 2], [14, 5, 2]],
    [[0, 7, 6], [6, 6, 2], [8, 4, 4], [12, 2, 2], [14, 1, 2]],
  ];
  const MEL_B = [
    [[0, 7, 1], [1, 7, 1], [2, 9, 2], [4, 7, 2], [6, 4, 2], [8, 7, 4], [12, 9, 2], [14, 11, 2]],
    [[0, 9, 4], [4, 7, 2], [6, 9, 2], [8, 11, 4], [12, 9, 4]],
    [[0, 7, 2], [2, 4, 2], [4, 7, 2], [6, 9, 2], [8, 7, 2], [10, 4, 2], [12, 2, 2], [14, 4, 2]],
    [[0, 4, 8], [8, 7, 4], [12, 6, 2], [14, 7, 2]],
  ];
  const BASS = [[0, 0], [2, 0], [4, 7], [6, 0], [8, 0], [10, 7], [12, 0], [14, 4]];
  const ARP = [0, 2, 4, 7];
  const DRUMS = {
    rock: { k: [0, 8, 10], s: [4, 12], h: [0, 2, 4, 6, 8, 10, 12, 14], o: [14] },
    half: { k: [0, 6, 10], s: [8], h: [0, 2, 3, 4, 6, 8, 10, 11, 12, 14], o: [] },
    fast: { k: [0, 4, 8, 12], s: [4, 12], h: [...Array(16).keys()], o: [6, 14] },
  };
  // Abschnitte: Takte 0–3 Anlauf, 4–7 Arpeggio, 8–15 Melodie A, 16–23 Melodie B, 24–27 Break; dann ab Takt 8
  const LOOP_FROM = 8, LOOP_LEN = 28;

  function pulseWave(duty) {
    if (waves[duty]) return waves[duty];
    const n = 32, re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 1; i < n; i++) re[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty);
    return (waves[duty] = ctx.createPeriodicWave(re, im));
  }
  const freq = m => 440 * Math.pow(2, (m - 69) / 12);
  const deg = (sc, d) => sc[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);

  function note(midi, t, dur, type, vol, duty) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    if (type === 'pulse') o.setPeriodicWave(pulseWave(duty)); else o.type = type;
    o.frequency.value = freq(midi);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + Math.max(0.01, dur - 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  }
  let noiseBuf = null;
  function noise(t, dur, vol, ftype, f) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; fl.type = ftype; fl.frequency.value = f;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(bus);
    s.start(t); s.stop(t + dur + 0.02);
  }
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.18);
  }

  /** Einen Sechzehntel-Schritt planen. */
  function play(i, t) {
    const sd = 60 / song.bpm / 4, bar = i >> 4, s = i & 15;
    const b = bar < LOOP_LEN ? bar : LOOP_FROM + (bar - LOOP_FROM) % (LOOP_LEN - LOOP_FROM);
    const chord = song.prog[b % 4], sc = song.scale, r = song.root;
    const brk = b >= 24;
    // Schlagzeug (im Break nur Hi-Hat, im letzten Takt davor ein Wirbel)
    const D = DRUMS[song.drums];
    if (!brk || b === 27) {
      if (D.k.includes(s)) kick(t);
      if (D.s.includes(s) || (b % 8 === 7 && s >= 12)) { noise(t, 0.12, 0.22, 'bandpass', 1800); note(r - 12 + 7, t, 0.05, 'triangle', 0.08); }
    }
    if (D.h.includes(s)) noise(t, D.o.includes(s) ? 0.12 : 0.035, D.o.includes(s) ? 0.07 : 0.05, 'highpass', 7000);
    // Bass
    for (const [st, rel] of BASS) if (st === s) note(r - 12 + deg(sc, chord) + (rel === 7 ? 12 : rel === 4 ? deg(sc, chord + 4) - deg(sc, chord) : 0), t, sd * 1.8, 'triangle', 0.17);
    // Arpeggio ab Takt 4
    if (b >= 4) note(r + 12 + deg(sc, chord + ARP[s % 4]), t, sd * 0.9, 'pulse', brk ? 0.05 : 0.032, 0.125);
    // Melodie
    if (b >= 8 && b < 24) {
      const mel = (b < 16 ? MEL_A : MEL_B)[b % 4];
      for (const [st, rel, len] of mel) if (st === s) {
        const m = r + 12 + deg(sc, chord + rel);
        note(m, t, sd * len * 0.95, 'pulse', 0.07, song.duty);
        note(m + 12, t + sd * 0.5, sd * len * 0.6, 'pulse', 0.015, 0.5);   // leises Echo eine Oktave höher
      }
    }
  }

  function tick() {
    if (!running || paused) return;
    const sd = 60 / song.bpm / 4;
    while (nextT < ctx.currentTime + 0.15) { play(step, nextT); nextT += sd; step++; }
  }

  function start(trackId) {
    stop();
    if (!enabled) return;
    ctx = Sound.ctx(); bus = Sound.musicOut();
    if (!ctx) return;
    song = SONGS[trackId] || SONGS.forest;
    step = 0; nextT = ctx.currentTime + 0.05; running = true; paused = false;
    bus.gain.cancelScheduledValues(ctx.currentTime);
    bus.gain.setValueAtTime(Sound.musicLevel(), ctx.currentTime);
    tick();
    timer = setInterval(tick, 30);
  }
  function stop() {
    running = false;
    clearInterval(timer); timer = null;
  }
  function pause(on) {
    if (!running || on === paused) return;
    paused = on;
    if (!on) nextT = ctx.currentTime + 0.05;
  }
  /** Schlussakkord im Ziel. */
  function finish() {
    if (!running) return;
    stop();
    const t = ctx.currentTime + 0.05, sc = song.scale, r = song.root + 12;
    [0, 2, 4, 7].forEach((d, i) => note(r + deg(sc, d), t + i * 0.09, 0.9 - i * 0.09, 'pulse', 0.06, song.duty));
    note(r - 24, t, 0.9, 'triangle', 0.18);
    noise(t, 0.6, 0.08, 'highpass', 6000);
  }

  return {
    start, stop, pause, finish,
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; localStorage.setItem(KEY, enabled ? '1' : '0'); if (!enabled) stop(); },
    get running() { return running; },
  };
})();
