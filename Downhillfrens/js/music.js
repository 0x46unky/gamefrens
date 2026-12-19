// Chiptune, komplett per WebAudio erzeugt: Pulswellen-Melodie, schnelles Arpeggio, Dreieck-Bass, Rausch-Schlagzeug.
// Jede Landschaft hat Tonart, Tempo, Akkordfolge und Schlagzeug für sich; die Melodie folgt den Akkorden.
// Ablauf: Anlauf (Bass + Schlagzeug), Arpeggio dazu, Melodie A, Melodie B, Break – dann wieder ab Melodie A.
const Music = (() => {
  const KEY = 'downhill.music';
  let enabled = localStorage.getItem(KEY) !== '0';
  let ctx = null, bus = null, timer = null, song = null, step = 0, nextT = 0, startT = 0, running = false, paused = false;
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

  // ---------- Grußvideo: „Happy Birthday“ als Chiptune-Walzer (3/4, 12 Sechzehntel je Takt) ----------
  // 4 Takte Anlauf, dann das Lied dreimal (beim dritten Mal einen Ganzton höher); danach wieder ab Takt 4.
  const HB = [   // [Sechzehntel, Halbton über C, Länge]
    [[8, 7, 3], [11, 7, 1]],
    [[0, 9, 4], [4, 7, 4], [8, 12, 4]],
    [[0, 11, 8], [8, 7, 3], [11, 7, 1]],
    [[0, 9, 4], [4, 7, 4], [8, 14, 4]],
    [[0, 12, 8], [8, 7, 3], [11, 7, 1]],
    [[0, 19, 4], [4, 16, 4], [8, 12, 4]],
    [[0, 11, 4], [4, 9, 4], [8, 17, 3], [11, 17, 1]],
    [[0, 16, 4], [4, 12, 4], [8, 14, 4]],
    [[0, 12, 12]],
  ];
  const HB_CH = [7, 0, 7, 7, 0, 0, 5, 7, 0];      // Akkord (Grundton über C) je Takt
  const INTRO_CH = [0, 9, 5, 7];
  const DEMO = { bpm: 150, steps: 12, introBars: 4, songBars: 9, rounds: 3 };
  DEMO.bars = DEMO.introBars + DEMO.songBars * DEMO.rounds;
  /** Länge eines Durchgangs in Sekunden (Anlauf, Schleife) – für das Bild des Grußvideos. */
  const demoTiming = () => { const bar = 60 / DEMO.bpm / 4 * DEMO.steps; return { bar, intro: bar * DEMO.introBars, loop: bar * DEMO.songBars * DEMO.rounds }; };

  function playDemo(i, t) {
    const sd = 60 / DEMO.bpm / 4, s = i % DEMO.steps;
    let bar = Math.floor(i / DEMO.steps);
    if (bar >= DEMO.bars) bar = DEMO.introBars + (bar - DEMO.introBars) % (DEMO.bars - DEMO.introBars);
    const intro = bar < DEMO.introBars, k = bar - DEMO.introBars, round = intro ? -1 : Math.floor(k / DEMO.songBars);
    const sb = intro ? -1 : k % DEMO.songBars, key = 60 + (round === 2 ? 2 : 0);
    const ch = intro ? INTRO_CH[bar] : HB_CH[sb], minor = intro && bar === 1;
    const third = minor ? 3 : 4;
    // Schlagzeug: Walzer (Kick auf 1, Snare auf 2 und 3), Hi-Hats in Achteln, ab Runde 2 in Sechzehnteln
    if (s === 0) kick(t);
    if ((s === 4 || s === 8) && !intro) noise(t, 0.1, 0.16, 'bandpass', 1900);
    if (s % (round >= 1 ? 1 : 2) === 0) noise(t, 0.03, 0.04, 'highpass', 7500);
    if (sb === 8 && s >= 6 && s % 2 === 0) noise(t, 0.08, 0.14, 'bandpass', 1500);   // Wirbel vor der Wiederholung
    // Bass: Grundton – Quinte – Quinte
    if (s === 0) note(key - 24 + ch, t, sd * 3.5, 'triangle', 0.18);
    if (s === 4 || s === 8) note(key - 12 + ch + 7, t, sd * 1.5, 'triangle', 0.12);
    // Arpeggio
    const arp = [0, third, 7, 12][s % 4];
    note(key + ch + arp, t, sd * 0.9, 'pulse', intro ? 0.045 : 0.026, 0.125);
    // Melodie
    if (!intro) for (const [st, m, len] of HB[sb]) if (st === s) {
      note(key + m, t, sd * len * 0.95, 'pulse', 0.075, round === 1 ? 0.5 : 0.25);
      note(key + m + 12, t + sd * 0.5, sd * len * 0.6, 'pulse', 0.018, 0.5);
    }
  }

  /** Einen Sechzehntel-Schritt planen. */
  function play(i, t) {
    if (song.demo) { playDemo(i, t); return; }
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

  /** Musik starten; trackId 'demo' = Grußvideo (spielt auch, wenn die Spielmusik aus ist – nur Stumm gilt). */
  function start(trackId) {
    stop();
    const demo = trackId === 'demo';
    if (!enabled && !demo) return;
    ctx = Sound.ctx(); bus = Sound.musicOut();
    if (!ctx) return;
    song = demo ? { demo: true, bpm: DEMO.bpm } : SONGS[trackId] || SONGS.forest;
    step = 0; nextT = ctx.currentTime + 0.05; startT = nextT; running = true; paused = false;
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
    if (!on) { nextT = ctx.currentTime + 0.05; startT = nextT - step * 60 / song.bpm / 4; }
  }
  /** Schlussakkord im Ziel. */
  function finish() {
    if (!running || song.demo) return;
    stop();
    const t = ctx.currentTime + 0.05, sc = song.scale, r = song.root + 12;
    [0, 2, 4, 7].forEach((d, i) => note(r + deg(sc, d), t + i * 0.09, 0.9 - i * 0.09, 'pulse', 0.06, song.duty));
    note(r - 24, t, 0.9, 'triangle', 0.18);
    noise(t, 0.6, 0.08, 'highpass', 6000);
  }

  return {
    start, stop, pause, finish, demoTiming,
    /** Sekunden seit dem ersten Ton (null, wenn keine Musik läuft) – hält das Grußvideo im Takt. */
    elapsed: () => (running && ctx ? ctx.currentTime - startT : null),
    get enabled() { return enabled; },
    set enabled(v) { enabled = !!v; localStorage.setItem(KEY, enabled ? '1' : '0'); if (!enabled) stop(); },
    get running() { return running; },
  };
})();
