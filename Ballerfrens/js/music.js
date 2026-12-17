// Chiptune-Musik, komplett mit WebAudio erzeugt (keine Audiodateien): Pulswellen (12,5 / 25 / 50 %), Dreieck-Bass
// und Rauschen fürs Schlagzeug, dazu ein leises Echo. Aufbau wie Turbofrens/js/music.js:
// - Rennen: ruhig und entspannt (Lo-Fi, leicht geswingt, ~84–92 BPM), Dur-Septakkorde.
// - Arena: tanzbarer Chip-Funk (~112–122 BPM), durchgehende Kick, Klatscher, versetzte Akkord-Stiche, Oktav-Bass.
// - Sehr schwere Strecken (v50): treibender Chip-Rock in Moll (~136–146 BPM), Oktav-Achtelbass, Rock-Beat, heldenhafte Melodie.
// - Extrem-Strecken (v50): „Endgegner“ (~168–178 BPM), Moll mit phrygischem ♭II und E7, Breakbeat, rollender Bass.
// Beides beginnt bei „LOS!“, jede Karte mit eigener Tonart und eigenem Tempo. Ablauf: 4 Takte Anlauf, dann 40 Takte
// im Kreis. Arena: in den letzten 15 Sekunden ab dem nächsten Takt volle Besetzung. Ende: Schlussakkord, dann aus.
// Läuft über den Musik-Ausgang von Sound, damit der Ton-Knopf auch die Musik stummschaltet.
const Music = (() => {
  'use strict';
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const KEY = 'baller.music';

  // ---------- Rennen: Akkorde (8 Takte), Bass, Melodien ----------
  // r = Basston, c = Akkordtöne
  const RACE_PROG = [
    { r: 41, c: [53, 57, 60, 64] },   // Fmaj7
    { r: 40, c: [52, 55, 59, 62] },   // Em7
    { r: 38, c: [50, 53, 57, 60] },   // Dm7
    { r: 36, c: [48, 52, 55, 59] },   // Cmaj7
    { r: 41, c: [53, 57, 60, 64] },   // Fmaj7
    { r: 43, c: [55, 59, 62, 64] },   // G6
    { r: 40, c: [52, 55, 59, 62] },   // Em7
    { r: 45, c: [57, 60, 64, 67] },   // Am7
  ];
  const RACE_ARP = [0, 1, 2, 3, 1, 2, 3, 2];                       // Achtel
  const RACE_BASS = [[0, 0, 6], [6, 0, 2], [8, 7, 4], [14, 12, 2]];  // [Sechzehntel, Versatz, Länge]
  // [Sechzehntel, MIDI-Note, Länge in Sechzehnteln]
  const RACE_A = [
    [[0, 72, 6], [6, 69, 2], [8, 72, 4], [12, 74, 4]],
    [[0, 76, 8], [8, 74, 4], [12, 71, 4]],
    [[0, 72, 6], [6, 69, 2], [8, 65, 8]],
    [[0, 67, 12], [12, 64, 4]],
    [[0, 72, 4], [4, 76, 4], [8, 79, 6], [14, 77, 2]],
    [[0, 76, 8], [8, 74, 8]],
    [[0, 71, 4], [4, 74, 4], [8, 76, 4], [12, 79, 4]],
    [[0, 76, 12], [12, 72, 4]],
  ];
  const RACE_B = [
    [[0, 81, 4], [4, 79, 4], [8, 76, 8]],
    [[0, 79, 4], [4, 76, 4], [8, 74, 8]],
    [[0, 77, 6], [6, 76, 2], [8, 74, 4], [12, 72, 4]],
    [[0, 71, 8], [8, 67, 8]],
    [[0, 72, 4], [4, 74, 4], [8, 76, 4], [12, 77, 4]],
    [[0, 79, 12], [12, 77, 4]],
    [[0, 76, 6], [6, 74, 2], [8, 71, 8]],
    [[0, 69, 16]],
  ];

  // ---------- Arena ----------
  const ARENA_PROG = [
    { r: 33, c: [57, 60, 64, 67] },   // Am7
    { r: 33, c: [57, 60, 64, 67] },   // Am7
    { r: 38, c: [54, 57, 60, 64] },   // D9 (ohne Grundton)
    { r: 38, c: [54, 57, 60, 64] },   // D9
    { r: 41, c: [53, 57, 60, 64] },   // Fmaj7
    { r: 43, c: [55, 59, 62, 64] },   // G6
    { r: 33, c: [57, 60, 64, 67] },   // Am7
    { r: 40, c: [56, 59, 62, 64] },   // E7
  ];
  const ARENA_BASS = [[0, 0, 2], [3, 12, 1], [6, 0, 1], [7, 12, 1], [8, 0, 2], [10, 12, 1], [11, 0, 1], [14, 7, 1], [15, 12, 1]];
  const ARENA_STAB = [[3, 1], [6, 2], [11, 1], [14, 2]];
  const HOOK = [
    [[0, 76, 2], [2, 79, 2], [4, 81, 3], [8, 79, 1], [9, 76, 2], [12, 74, 2], [14, 76, 2]],
    [[0, 72, 3], [3, 74, 3], [6, 76, 4], [12, 69, 4]],
    [[0, 78, 2], [2, 81, 2], [4, 78, 2], [6, 76, 2], [8, 74, 4], [12, 72, 2], [14, 74, 2]],
    [[0, 69, 6], [8, 72, 2], [10, 74, 2], [12, 76, 4]],
    [[0, 77, 3], [3, 76, 3], [6, 72, 2], [8, 76, 4], [12, 72, 4]],
    [[0, 74, 3], [3, 79, 3], [6, 76, 2], [8, 74, 8]],
    [[0, 76, 2], [2, 79, 2], [4, 81, 2], [6, 84, 4], [10, 81, 2], [12, 79, 4]],
    [[0, 80, 4], [4, 76, 4], [8, 74, 4], [12, 71, 4]],
  ];

  // ---------- Sehr schwer und Extrem: schnelle Stücke mit gemeinsamem Ablauf (schedDrive) ----------
  // prog: 8 Takte (r = Basston, c = Akkordtöne), bass: [Sechzehntel, Versatz, Länge], lead: Melodie je Takt,
  // kicks/snares/ghosts: Schlagzeug je Sechzehntel, hats: Abstand der geschlossenen Hi-Hats (1 = Sechzehntel, 2 = Achtel)
  const DRIVE = {
    hard: {
      prog: [
        { r: 40, c: [52, 55, 59, 64] },   // Em
        { r: 36, c: [48, 52, 55, 60] },   // C
        { r: 43, c: [55, 59, 62, 67] },   // G
        { r: 38, c: [50, 54, 57, 62] },   // D
        { r: 40, c: [52, 55, 59, 64] },   // Em
        { r: 36, c: [48, 52, 55, 60] },   // C
        { r: 38, c: [50, 54, 57, 62] },   // D
        { r: 35, c: [51, 54, 57, 59] },   // B7
      ],
      bass: [[0, 0, 2], [2, 12, 2], [4, 0, 2], [6, 12, 2], [8, 0, 2], [10, 12, 2], [12, 0, 2], [14, 7, 2]],
      lead: [
        [[0, 76, 4], [4, 79, 2], [6, 78, 2], [8, 76, 4], [12, 71, 4]],
        [[0, 72, 6], [6, 76, 2], [8, 79, 4], [12, 76, 4]],
        [[0, 74, 4], [4, 71, 2], [6, 74, 2], [8, 79, 6], [14, 78, 2]],
        [[0, 78, 8], [8, 74, 4], [12, 69, 4]],
        [[0, 76, 2], [2, 79, 2], [4, 83, 4], [8, 81, 2], [10, 79, 2], [12, 78, 4]],
        [[0, 79, 4], [4, 76, 4], [8, 72, 4], [12, 76, 4]],
        [[0, 74, 4], [4, 78, 4], [8, 81, 4], [12, 78, 4]],
        [[0, 75, 8], [8, 78, 4], [12, 71, 4]],
      ],
      arp: [0, 1, 2, 3, 2, 1, 2, 3],
      kicks: [0, 8, 10], snares: [4, 12], ghosts: [], hats: 2,
      leadDuty: 0.5, leadVol: 0.06, keys: [0, 2, -2, 3, -3, 1], bpms: [138, 142, 136, 144, 140, 146], end: [52, 59, 64, 67, 71, 76],
    },
    extreme: {
      prog: [
        { r: 33, c: [57, 60, 64, 69] },   // Am
        { r: 34, c: [58, 62, 65, 70] },   // B♭ (phrygisch)
        { r: 33, c: [57, 60, 64, 69] },   // Am
        { r: 31, c: [55, 59, 62, 67] },   // G
        { r: 29, c: [53, 57, 60, 65] },   // F
        { r: 28, c: [56, 59, 62, 64] },   // E7
        { r: 33, c: [57, 60, 64, 69] },   // Am
        { r: 28, c: [56, 59, 62, 64] },   // E7
      ],
      bass: [[0, 0, 1], [2, 12, 1], [3, 0, 1], [4, 0, 1], [6, 12, 1], [8, 0, 1], [10, 12, 1], [11, 0, 1], [12, 7, 1], [14, 12, 1], [15, 0, 1]],
      lead: [
        [[0, 81, 2], [2, 80, 2], [4, 81, 2], [6, 84, 2], [8, 81, 4], [12, 76, 4]],
        [[0, 82, 3], [3, 81, 3], [6, 77, 2], [8, 74, 4], [12, 77, 4]],
        [[0, 76, 2], [2, 77, 2], [4, 76, 2], [6, 72, 2], [8, 69, 8]],
        [[0, 71, 2], [2, 74, 2], [4, 79, 4], [8, 77, 2], [10, 76, 2], [12, 74, 4]],
        [[0, 72, 4], [4, 77, 4], [8, 81, 4], [12, 84, 4]],
        [[0, 83, 6], [6, 80, 2], [8, 76, 4], [12, 74, 4]],
        [[0, 72, 2], [2, 76, 2], [4, 81, 2], [6, 84, 2], [8, 88, 4], [12, 84, 4]],
        [[0, 83, 4], [4, 80, 4], [8, 76, 2], [10, 74, 2], [12, 71, 4]],
      ],
      arp: [0, 2, 1, 3, 2, 0, 3, 1],
      kicks: [0, 10], snares: [4, 12], ghosts: [7, 15], hats: 1, bassUp: 12,
      leadDuty: 0.25, leadVol: 0.058, keys: [0, -2, 3, 1, -3, 2], bpms: [170, 174, 168, 176, 172, 178], end: [45, 57, 60, 64, 69, 76],
    },
  };

  // je Karte (Reihenfolge wie MAPS.forMode): Halbtöne Versatz und Tempo
  const RACE_KEYS = [0, 2, -3, 3, -2, 5, -4, 1, -5, 4, -1, 2, -3, 0, 3, -2, 4, -4, 1, -1];
  const RACE_BPMS = [86, 88, 84, 90, 87, 92, 85, 89, 86, 91, 84, 88, 90, 87, 89, 85, 92, 86, 90, 88];
  const ARENA_KEYS = [0, 3, -2, 5, -4, 2];
  const ARENA_BPMS = [116, 120, 112, 118, 122, 114];
  const VOL = { race: 0.5, battle: 0.42, hard: 0.44, extreme: 0.42 };

  let enabled = localStorage.getItem(KEY) !== '0';
  let ac = null, noise = null;
  const waves = {};
  let bus = null, master = null, send = null;
  let song = null;   // { kind, key, S16, swing, step, t0, intense, intenseFrom, end }
  let timer = 0, paused = false;

  function ctx() {
    if (ac) return true;
    ac = Sound.ctx();
    if (!ac) return false;
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // Pulswelle mit Tastverhältnis duty (Fourier-Reihe, 32 Obertöne)
  function pulseWave(duty) {
    if (waves[duty]) return waves[duty];
    const N = 32, re = new Float32Array(N), im = new Float32Array(N);
    for (let n = 1; n < N; n++) {
      re[n] = (2 / (n * Math.PI)) * Math.sin(2 * Math.PI * n * duty);
      im[n] = (2 / (n * Math.PI)) * (1 - Math.cos(2 * Math.PI * n * duty));
    }
    return (waves[duty] = ac.createPeriodicWave(re, im));
  }

  function newBus(vol, beat) {
    dropBus(0.05);
    bus = ac.createGain(); bus.gain.value = vol;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.25;
    master = ac.createGain(); master.gain.value = 0.7;
    master.connect(comp); comp.connect(bus); bus.connect(Sound.musicOut());
    // Echo (punktierte Achtel), gedämpft
    const delay = ac.createDelay(1.5); delay.delayTime.value = beat * 0.75;
    const fb = ac.createGain(); fb.gain.value = 0.32;
    const damp = ac.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2200;
    const wet = ac.createGain(); wet.gain.value = 0.4;
    send = ac.createGain();
    send.connect(delay); delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(master);
  }

  function dropBus(fade) {
    if (!bus) return;
    const b = bus, n = ac.currentTime;
    b.gain.cancelScheduledValues(n);
    b.gain.setValueAtTime(b.gain.value, n);
    b.gain.linearRampToValueAtTime(0, n + fade);
    setTimeout(() => { try { b.disconnect(); } catch (_) { /* egal */ } }, fade * 1000 + 1500);
    bus = null;
  }

  // ---------- Stimmen ----------
  function noiseSrc(t, dur) {
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); return s;
  }
  function filt(type, f, q = 1) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  function env(t, a, v, hold, rel) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
    if (hold > a) g.gain.setValueAtTime(v, t + hold);
    g.gain.linearRampToValueAtTime(0, t + Math.max(hold, a) + rel);
    return g;
  }

  /** Pulston (Chip-Stimme); echo = Anteil ins Echo, vib = Vibrato in Cent (setzt verzögert ein). */
  function pulse(t, m, dur, v, duty = 0.25, echo = 0, vib = 0, rel = 0.04) {
    const o = ac.createOscillator(); o.setPeriodicWave(pulseWave(duty)); o.frequency.value = mtof(m);
    const g = env(t, 0.004, v, dur, rel);
    o.connect(g); g.connect(master);
    if (echo) { const s = ac.createGain(); s.gain.value = echo; g.connect(s); s.connect(send); }
    if (vib && dur > 0.25) {
      const l = ac.createOscillator(); l.frequency.value = 5.2;
      const lg = ac.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(0, t + 0.18); lg.gain.linearRampToValueAtTime(vib, t + 0.4);
      l.connect(lg); lg.connect(o.detune); l.start(t); l.stop(t + dur + rel + 0.05);
    }
    o.start(t); o.stop(t + dur + rel + 0.05);
  }
  /** kurzer Zupfton, klingt aus (Arpeggio, Akkord-Stiche) */
  function blip(t, m, v, duty, decay, echo = 0) {
    const o = ac.createOscillator(); o.setPeriodicWave(pulseWave(duty)); o.frequency.value = mtof(m);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    o.connect(g); g.connect(master);
    if (echo) { const s = ac.createGain(); s.gain.value = echo; g.connect(s); s.connect(send); }
    o.start(t); o.stop(t + decay + 0.02);
  }
  function tri(t, m, dur, v) {
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(m);
    const g = env(t, 0.005, v, dur * 0.85, dur * 0.15 + 0.02);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.06);
  }
  function kick(t, v = 1) {
    const o = ac.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.1);
    const g = ac.createGain(); g.gain.setValueAtTime(0.55 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.25);
  }
  function snare(t, v = 1) {
    const n = noiseSrc(t, 0.16), bp = filt('bandpass', 2200, 0.8);
    const g = ac.createGain(); g.gain.setValueAtTime(0.3 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    n.connect(bp); bp.connect(g); g.connect(master);
  }
  function clap(t, v = 1) {
    const n = noiseSrc(t, 0.2), bp = filt('bandpass', 1500, 1.2);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    for (const d of [0, 0.011, 0.022]) { g.gain.setValueAtTime(0.32 * v, t + d); g.gain.exponentialRampToValueAtTime(0.03, t + d + 0.009); }
    g.gain.setValueAtTime(0.28 * v, t + 0.033); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(bp); bp.connect(g); g.connect(master);
    const s = ac.createGain(); s.gain.value = 0.25; g.connect(s); s.connect(send);
  }
  function hat(t, v = 1, open = false) {
    const len = open ? 0.16 : 0.035;
    const n = noiseSrc(t, len), hp = filt('highpass', 8000);
    const g = ac.createGain(); g.gain.setValueAtTime(0.09 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(hp); hp.connect(g); g.connect(master);
  }
  /** Rauschfahne nach oben vor dem Wiedereinsatz */
  function sweep(t, dur) {
    const n = noiseSrc(t, dur), bp = filt('bandpass', 400, 4);
    bp.frequency.setValueAtTime(400, t); bp.frequency.exponentialRampToValueAtTime(6000, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.04);
    n.connect(bp); bp.connect(g); g.connect(master);
  }

  // ---------- Rennen (ruhig) ----------
  // Takt → Teil (nach 4 Takten Anlauf 40 Takte im Kreis)
  function racePart(bar) {
    if (bar < 4) return { part: 'intro', c: bar };
    const c = (bar - 4) % 40;
    return { part: c < 8 ? 'groove' : c < 16 ? 'a' : c < 24 ? 'b' : c < 32 ? 'break' : 'a2', c };
  }

  function schedRace(s, t) {
    const S = song, k = S.key, bar = s >> 4, st = s & 15, S16 = S.S16, BAR = S16 * 16;
    if (S.end != null && s >= S.end) {
      if (s === S.end) {
        [60, 64, 67, 71, 74, 79].forEach((n, i) => blip(t + i * S16, n + k, 0.05, 0.125, 1.6, 0.5));
        tri(t, 36 + k, BAR * 1.5, 0.35); pulse(t + S16 * 6, 76 + k, BAR, 0.05, 0.25, 0.4, 16, 0.6);
      }
      return s < S.end + 32;
    }
    const { part, c } = racePart(bar);
    const P = RACE_PROG[bar % 8], tones = P.c.map(n => n + k);

    if (st % 2 === 0) blip(t, tones[RACE_ARP[(st / 2) % 8]] + 12, part === 'break' ? 0.04 : 0.05, 0.125, 0.4, 0.5);
    if (part === 'a2' && st % 4 === 3) blip(t, tones[(st >> 2) % 4] + 24, 0.022, 0.125, 0.25, 0.6);
    if (st === 0 && (part === 'b' || part === 'break')) for (const n of tones) tri(t, n, BAR * 0.95, part === 'break' ? 0.06 : 0.04);
    for (const [at, off, len] of RACE_BASS) if (at === st && (part !== 'intro' || bar >= 2 || at === 0)) tri(t, P.r + k + off, len * S16, 0.32);

    const drums = part !== 'intro' && part !== 'break';
    if (drums && (st === 0 || st === 10)) kick(t, 0.8);
    if (drums && (st === 4 || st === 12)) snare(t, 0.45);
    if ((drums || (part === 'break' && c >= 30) || (part === 'intro' && bar >= 2)) && st % 2 === 0) hat(t, st % 4 === 0 ? 0.35 : 0.55);
    if (drums && st === 14 && bar % 2) hat(t, 0.4, true);
    if (part === 'break' && c === 30 && st === 0) sweep(t, BAR * 2);

    const L = part === 'a' || part === 'a2' ? RACE_A[bar % 8] : part === 'b' ? RACE_B[bar % 8] : null;
    if (L) for (const n of L) if (n[0] === st) pulse(t, n[1] + k, n[2] * S16 * 0.92, 0.065, 0.25, 0.35, 18, 0.08);
    return true;
  }

  // ---------- Arena (tanzbar) ----------
  function arenaPart(bar) {
    if (bar < 4) return { part: 'intro', c: bar };
    const c = (bar - 4) % 40;
    return { part: c < 8 ? 'groove' : c < 16 ? 'hook' : c < 24 ? 'break' : c < 32 ? 'hook2' : 'groove2', c };
  }

  function schedArena(s, t) {
    const S = song, k = S.key, bar = s >> 4, st = s & 15, S16 = S.S16, BAR = S16 * 16;
    if (S.end != null && s >= S.end) {
      if (s === S.end) {
        kick(t, 1.1); clap(t, 0.8);
        [57, 60, 64, 67, 71].forEach(n => blip(t, n + k, 0.04, 0.25, 1.4, 0.5));
        tri(t, 33 + k, BAR, 0.4); pulse(t, 81 + k, BAR * 0.8, 0.05, 0.5, 0.4, 14, 0.5);
      }
      return s < S.end + 24;
    }
    const intense = S.intense && s >= S.intenseFrom;
    let { part, c } = arenaPart(bar);
    if (intense) part = ((bar - (S.intenseFrom >> 4)) >> 3) % 2 ? 'hook' : 'hook2';
    const P = ARENA_PROG[bar % 8], tones = P.c.map(n => n + k);
    const brk = part === 'break';

    // Schlagzeug
    if (!brk && st % 4 === 0 && (part !== 'intro' || st === 0 || bar >= 1)) kick(t);
    if (brk && c === 23 && st >= 8) snare(t, 0.25 + (st - 8) * 0.08);
    if (brk && c === 23 && st === 15) kick(t, 0.9);
    if ((!brk || c >= 20) && part !== 'intro' && (st === 4 || st === 12)) clap(t, brk ? 0.6 : 1);
    if (part === 'intro' && bar === 3 && st >= 8 && st % 2 === 0) snare(t, 0.3 + (st - 8) * 0.06);
    if (!brk && (part !== 'intro' || bar >= 1) && st % 4 === 2) hat(t, 0.8, true);
    if (!brk && part !== 'intro' && st % 2 === 1) hat(t, 0.45);
    if (intense && st % 2 === 0 && st % 4 !== 2) hat(t, 0.3);
    if (brk && c === 22 && st === 0) sweep(t, BAR * 2);

    // Bass (Dreieck + dünne Pulsstimme eine Oktave höher)
    if (part !== 'intro' || bar >= 2) {
      for (const [at, off, len] of ARENA_BASS) {
        if (at !== st || (brk && at !== 0 && at !== 8)) continue;
        const n = P.r + k + off;
        tri(t, n, len * S16 * (brk ? 4 : 1), 0.36);
        pulse(t, n + 12, len * S16 * 0.8, 0.028, 0.25);
      }
    }
    // Akkord-Stiche
    if (part !== 'intro') for (const [at, len] of ARENA_STAB) if (at === st) for (const n of tones) blip(t, n, 0.026, 0.25, len === 1 ? 0.12 : 0.22, 0.3);
    // Arpeggio im Break, leise Gegenstimme im zweiten Groove, Glitzern bei voller Besetzung
    if (brk || part === 'groove2' || intense) {
      const arpN = [tones[0], tones[1], tones[2], tones[3], tones[2], tones[1]][st % 6] + 12;
      blip(t, arpN, brk ? 0.035 : 0.018, 0.125, 0.1, brk ? 0.4 : 0.2);
    }
    // Melodie
    if (part === 'hook' || part === 'hook2') {
      for (const n of HOOK[bar % 8]) {
        if (n[0] !== st) continue;
        pulse(t, n[1] + k, n[2] * S16 * 0.9, 0.055, 0.5, 0.3, 12, 0.05);
        if (part === 'hook2') pulse(t, n[1] + k + 12, n[2] * S16 * 0.9, 0.02, 0.125, 0.3, 12, 0.05);
      }
    }
    return true;
  }

  // ---------- Sehr schwer / Extrem (schnell) ----------
  // 4 Takte Anlauf, dann 40 Takte im Kreis: Groove (8), Melodie (8), Break (8, nur Bass-Halbe und Arpeggio, am Ende
  // Rauschfahne und Wirbel), Melodie mit Oberstimme (8), Groove mit Gegenstimme (8)
  function drivePart(bar) {
    if (bar < 4) return { part: 'intro', c: bar };
    const c = (bar - 4) % 40;
    return { part: c < 8 ? 'groove' : c < 16 ? 'lead' : c < 24 ? 'break' : c < 32 ? 'lead2' : 'groove2', c };
  }

  function schedDrive(s, t) {
    const S = song, D = DRIVE[S.kind], k = S.key, bar = s >> 4, st = s & 15, S16 = S.S16, BAR = S16 * 16;
    if (S.end != null && s >= S.end) {
      if (s === S.end) {
        kick(t, 1.1); snare(t, 0.7); hat(t, 0.9, true);
        D.end.forEach((n, i) => blip(t + i * S16 * 0.5, n + k, 0.045, 0.25, 1.4, 0.5));
        tri(t, D.prog[0].r + k, BAR * 1.2, 0.4); pulse(t, D.end[D.end.length - 1] + k + 12, BAR * 0.9, 0.05, D.leadDuty, 0.4, 16, 0.5);
      }
      return s < S.end + 24;
    }
    const { part, c } = drivePart(bar);
    const P = D.prog[bar % 8], tones = P.c.map(n => n + k);
    const brk = part === 'break', intro = part === 'intro', lead = part === 'lead' || part === 'lead2';

    // Schlagzeug
    if (intro) {
      if (bar >= 2 && st % 4 === 0) kick(t, 0.9);
      if (bar >= 1 && st % 2 === 0) hat(t, st % 4 === 0 ? 0.5 : 0.35);
      if (bar === 3 && st >= 8) snare(t, 0.25 + (st - 8) * 0.07);
    } else if (brk) {
      if (st === 0 && c % 2 === 0) kick(t, 0.8);
      if (c >= 20 && (st === 4 || st === 12)) snare(t, 0.45);
      if (c === 23 && st >= 8) snare(t, 0.25 + (st - 8) * 0.08);
      if (st % 4 === 2) hat(t, 0.4);
      if (c === 22 && st === 0) sweep(t, BAR * 2);
    } else {
      if (D.kicks.includes(st) || (part !== 'groove' && st === 6 && bar % 2)) kick(t);
      if (D.snares.includes(st)) snare(t, 0.6);
      if (D.ghosts.includes(st)) snare(t, 0.2);
      if (st % D.hats === 0) hat(t, st % 4 === 0 ? 0.6 : 0.38);
      if (st === 14 && bar % 2) hat(t, 0.6, true);
      if (st === 0 && bar % 8 === 0) hat(t, 0.9, true);
    }
    // Bass: Dreieck + dünne Pulsstimme eine Oktave höher; im Break nur ganze Halbe
    if (!intro || bar >= 2) {
      for (const [at, off, len] of D.bass) {
        if (at !== st || (brk && at % 8)) continue;
        const n = P.r + k + off + (D.bassUp || 0);
        tri(t, n, len * S16 * (brk ? 7 : 0.9), 0.34);
        pulse(t, n + 12, len * S16 * (brk ? 6 : 0.7), 0.022, 0.125);
      }
    }
    // Arpeggio (Sechzehntel) im Groove und Break, Powerakkord-Stiche unter der Melodie
    if (part === 'groove' || part === 'groove2' || brk) {
      blip(t, tones[D.arp[st % 8]] + 12, brk ? 0.04 : 0.028, 0.125, 0.09, brk ? 0.45 : 0.25);
    }
    if (lead && (st === 0 || st === 8 || (st === 14 && S.kind === 'extreme'))) for (const n of tones.slice(0, 3)) blip(t, n, 0.024, 0.5, 0.16, 0.2);
    if (part === 'groove2' && st % 4 === 3) blip(t, tones[(st >> 2) % 4] + 24, 0.02, 0.25, 0.12, 0.5);
    // Melodie (im zweiten Durchgang mit Oberstimme eine Oktave höher)
    if (lead) {
      for (const n of D.lead[bar % 8]) {
        if (n[0] !== st) continue;
        pulse(t, n[1] + k, n[2] * S16 * 0.9, D.leadVol, D.leadDuty, 0.3, 14, 0.04);
        if (part === 'lead2') pulse(t, n[1] + k + 12, n[2] * S16 * 0.9, 0.018, 0.125, 0.3, 14, 0.04);
      }
    }
    return true;
  }

  // ---------- Ablauf ----------
  const stepTime = (S, s) => S.t0 + s * S.S16 + (s & 1 ? S.swing * S.S16 : 0);

  function pump() {
    if (!song || paused || !ac) return;
    const S = song, now = ac.currentTime;
    // nach Hänger verpasste Noten auslassen statt verspätet nachzuholen (das knackt)
    while (stepTime(S, S.step) < now + 0.005) S.step++;
    while (stepTime(S, S.step) < now + 0.5) {
      const go = S.kind === 'race' ? schedRace(S.step, stepTime(S, S.step)) : S.kind === 'battle' ? schedArena(S.step, stepTime(S, S.step))
        : schedDrive(S.step, stepTime(S, S.step));
      if (!go) { dropBus(S.S16 * 8); song = null; clearInterval(timer); return; }
      S.step++;
    }
  }

  function play(kind, idx) {
    stop(0.3);
    if (!enabled || !ctx()) return;
    const race = kind === 'race', D = DRIVE[kind];
    const keys = D ? D.keys : race ? RACE_KEYS : ARENA_KEYS, bpms = D ? D.bpms : race ? RACE_BPMS : ARENA_BPMS;
    const i = Math.max(0, idx | 0);
    const S16 = 60 / bpms[i % bpms.length] / 4;
    newBus(VOL[kind], S16 * 4);
    song = { kind, idx: i, key: keys[i % keys.length], S16, swing: race ? 0.18 : D ? 0 : 0.06, step: 0, t0: ac.currentTime + 0.05, intense: false, intenseFrom: 0, end: null };
    paused = false;
    clearInterval(timer); timer = setInterval(pump, 25); pump();
  }

  function stop(fade = 0.4) {
    clearInterval(timer);
    song = null; paused = false;
    if (ac) dropBus(fade);
  }

  const nextBar = () => ((song.step >> 4) + 1) << 4;

  return {
    /**
     * Musik ab jetzt (bei „LOS!“). kind = 'race' | 'battle' | 'hard' (sehr schwere Strecke) | 'extreme' (Extrem-Strecke),
     * idx = Index der Karte in ihrer Gruppe (wählt Tonart und Tempo).
     */
    start(kind, idx) {
      const k = DRIVE[kind] || kind === 'race' ? kind : 'battle';
      if (this.has(k, idx)) return;   // läuft schon (Neustart derselben Karte): einfach weiterspielen
      play(k, idx);
    },
    /** Läuft gerade die Musik dieser Karte (und noch nicht im Schlussakkord)? */
    has(kind, idx) { return !!song && song.kind === kind && song.idx === Math.max(0, idx | 0) && song.end == null; },
    /** Arena: ab dem nächsten Takt volle Besetzung (Schlussphase). */
    final() {
      if (!song || song.kind !== 'battle' || song.intense || song.end != null) return;
      song.intense = true; song.intenseFrom = nextBar();
    },
    /** Ziel oder Spielende: Schlussakkord auf dem nächsten Schlag (am Taktanfang) bzw. Takt, dann aus. */
    finish() {
      if (!song || song.end != null) return;
      song.end = song.step % 16 < 4 ? song.step + (4 - song.step % 4) % 4 : nextBar();
    },
    pause(p) {
      p = !!p;
      if (!song || !ac || p === paused) return;
      paused = p;
      if (p) dropBus(0.15);
      else {
        newBus(VOL[song.kind], song.S16 * 4);
        song.step = ((song.step >> 4) + (song.step & 15 ? 1 : 0)) << 4;   // am Taktanfang weiter
        song.t0 = ac.currentTime + 0.1 - song.step * song.S16;
        pump();
      }
    },
    stop,
    get playing() { return !!song; },
    get enabled() { return enabled; },
    set enabled(v) {
      enabled = !!v;
      localStorage.setItem(KEY, enabled ? '1' : '0');
      if (!enabled) stop(0.3);
    },
  };
})();
