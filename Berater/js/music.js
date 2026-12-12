// Synthwave-Soundtrack, komplett mit WebAudio erzeugt (keine Audiodateien).
// 120 BPM, 42 Takte = 84 Sekunden. Takt 0 beginnt bei Demo-Zeit 0.
const Music = (() => {
  'use strict';
  const BPM = 120, BEAT = 60 / BPM, S16 = BEAT / 4, BARS = 42, MASTER = 0.6;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // Am – F – C – G
  const PROG = [
    { root: 45, chord: [57, 60, 64] },
    { root: 41, chord: [53, 57, 60] },
    { root: 48, chord: [55, 60, 64] },
    { root: 43, chord: [55, 59, 62] },
  ];
  const ARP = [0, 1, 2, 3, 4, 3, 2, 1];
  const BASS = [0, 0, 12, 0, 0, 12, 0, 12];
  // [Sechzehntel, MIDI-Note, Länge in Sechzehnteln]
  const LEAD_A = [
    [[0, 76, 4], [4, 74, 2], [6, 72, 2], [8, 69, 6], [14, 72, 2]],
    [[0, 72, 4], [4, 69, 2], [6, 72, 2], [8, 77, 6], [14, 76, 2]],
    [[0, 76, 4], [4, 79, 4], [8, 76, 2], [10, 74, 2], [12, 72, 4]],
    [[0, 74, 6], [6, 71, 2], [8, 74, 4], [12, 67, 2], [14, 71, 2]],
  ];
  const LEAD_B = [
    [[0, 81, 6], [6, 79, 2], [8, 76, 4], [12, 74, 2], [14, 76, 2]],
    [[0, 77, 6], [6, 76, 2], [8, 72, 4], [12, 74, 4]],
    [[0, 76, 4], [4, 72, 2], [6, 76, 2], [8, 79, 6], [14, 76, 2]],
    [[0, 74, 4], [4, 76, 4], [8, 71, 4], [12, 74, 4]],
  ];

  let ac = null, master, comp, dest, send, noise, t0 = 0, step = 0, timer = 0;

  function build() {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.2;
    master = ac.createGain(); master.gain.value = MASTER;
    // Sanfter Begrenzer hinter dem Kompressor: Spitzen werden weich gerundet statt hart abgeschnitten (Knistern)
    const trim = ac.createGain(); trim.gain.value = 0.8;
    const clip = ac.createWaveShaper(), curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / (curve.length - 1)) * 4 - 2) / Math.tanh(2) * 0.95;
    clip.curve = curve; clip.oversample = '4x';
    master.connect(comp); comp.connect(trim); trim.connect(clip); clip.connect(ac.destination);
    dest = ac.createMediaStreamDestination(); clip.connect(dest);

    // Echo (punktierte Achtel) für Arpeggio und Lead
    const delay = ac.createDelay(1); delay.delayTime.value = BEAT * 0.75;
    const fb = ac.createGain(); fb.gain.value = 0.36;
    const damp = ac.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2400;
    const wet = ac.createGain(); wet.gain.value = 0.45;
    send = ac.createGain();
    send.connect(delay); delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(master);

    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  const gainAt = (t, v) => { const g = ac.createGain(); g.gain.setValueAtTime(v, t); return g; };
  function noiseSrc(t, dur) {
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); return s;
  }
  function filt(type, f, q = 1) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }

  function kick(t, v = 1) {
    const o = ac.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    const g = gainAt(t, v); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.45);
  }
  function snare(t, v = 1) {
    const n = noiseSrc(t, 0.25), hp = filt('highpass', 1400);
    const g = gainAt(t, 0.42 * v); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    n.connect(hp); hp.connect(g); g.connect(master);
    const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.1);
    const g2 = gainAt(t, 0.32 * v); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g2); g2.connect(master); o.start(t); o.stop(t + 0.15);
  }
  function hat(t, v = 1, open = false) {
    const len = open ? 0.22 : 0.045;
    const n = noiseSrc(t, len), hp = filt('highpass', 7500);
    const g = gainAt(t, 0.12 * v); g.gain.exponentialRampToValueAtTime(0.001, t + len);
    n.connect(hp); hp.connect(g); g.connect(master);
  }
  function crash(t, v = 1) {
    const n = noiseSrc(t, 2), hp = filt('highpass', 3500);
    const g = gainAt(t, 0.22 * v); g.gain.exponentialRampToValueAtTime(0.001, t + 1.9);
    n.connect(hp); hp.connect(g); g.connect(master); g.connect(send);
  }
  function riser(t, dur) {
    const n = noiseSrc(t, dur), bp = filt('bandpass', 300, 5);
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
    const g = gainAt(t, 0.0001); g.gain.linearRampToValueAtTime(0.32, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    n.connect(bp); bp.connect(g); g.connect(master);
  }
  function bass(t, m, dur) {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
    const s = ac.createOscillator(); s.type = 'square'; s.frequency.value = mtof(m - 12);
    const lp = filt('lowpass', 1800, 6);
    lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(380, t + 0.16);
    const g = gainAt(t, 0); g.gain.linearRampToValueAtTime(0.26, t + 0.004); g.gain.setValueAtTime(0.26, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    const gs = gainAt(t, 0.35);
    o.connect(lp); s.connect(gs); gs.connect(lp); lp.connect(g); g.connect(master);
    o.start(t); s.start(t); o.stop(t + dur + 0.02); s.stop(t + dur + 0.02);
  }
  function arp(t, m, cut) {
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = mtof(m);
    const lp = filt('lowpass', cut, 4);
    const g = gainAt(t, 0.0001); g.gain.exponentialRampToValueAtTime(0.055, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(lp); lp.connect(g); g.connect(master);
    const sg = ac.createGain(); sg.gain.value = 0.5; g.connect(sg); sg.connect(send);
    o.start(t); o.stop(t + 0.18);
  }
  function lead(t, m, dur) {
    const lfo = ac.createOscillator(); lfo.frequency.value = 5.5;
    const lg = ac.createGain(); lg.gain.value = 9; lfo.connect(lg);
    const lp = filt('lowpass', 2800, 2);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.085, t + 0.02);
    g.gain.setValueAtTime(0.075, t + Math.max(0.03, dur - 0.05)); g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
    for (const det of [-8, 8]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      lg.connect(o.detune); o.connect(lp); o.start(t); o.stop(t + dur + 0.15);
    }
    lfo.start(t); lfo.stop(t + dur + 0.15);
    lp.connect(g); g.connect(master);
    const sg = ac.createGain(); sg.gain.value = 0.6; g.connect(sg); sg.connect(send);
  }
  function pad(t, notes, dur) {
    const lp = filt('lowpass', 1100, 1);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.5);
    g.gain.setValueAtTime(1, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    lp.connect(g); g.connect(master);
    for (const n of notes) for (const det of [-12, 12]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
      const og = ac.createGain(); og.gain.value = 0.022; o.connect(og); og.connect(lp);
      o.start(t); o.stop(t + dur + 0.7);
    }
  }

  function leadBar(bar) {
    if (bar >= 12 && bar <= 15) return LEAD_A[bar - 12];
    if (bar >= 16 && bar <= 19) return LEAD_B[bar - 16];
    if (bar >= 20 && bar <= 22) return LEAD_A[bar - 20];
    if (bar >= 27 && bar <= 30) return LEAD_A[bar - 27];
    if (bar >= 31 && bar <= 34) return LEAD_B[bar - 31];
    if (bar >= 35 && bar <= 38) return LEAD_B[bar - 35];
    if (bar === 39) return LEAD_A[3];
    if (bar === 40) return [[0, 81, 24]];
    return null;
  }

  function sched(s, t) {
    const bar = s >> 4, st = s & 15, P = PROG[bar % 4];
    const groove = (bar >= 4 && bar <= 22) || (bar >= 27 && bar <= 38);
    const beat = (bar >= 8 && bar <= 22) || (bar >= 27 && bar <= 38);
    const full = (bar >= 12 && bar <= 22) || (bar >= 27 && bar <= 38);

    if (st === 0 && bar < 40) pad(t, P.chord, BEAT * 4);
    if (st === 0 && bar === 40) { pad(t, [57, 60, 64, 69], BEAT * 8); bass(t, 33, BEAT * 7); crash(t, 1.2); kick(t, 1.2); }

    if (bar < 40) {
      let cut = 2900;
      if (bar < 4) cut = 300 + ((bar * 16 + st) / 64) * 2600;
      else if (bar >= 23 && bar <= 26) cut = 500 + (((bar - 23) * 16 + st) / 64) * 4200;
      const tones = [P.chord[0], P.chord[1], P.chord[2], P.chord[0] + 12, P.chord[1] + 12];
      arp(t, tones[ARP[st % 8]], cut);
    }
    if (groove && st % 2 === 0) bass(t, P.root + BASS[st / 2], S16 * 1.8);
    if (beat && st % 4 === 0) kick(t);
    if (groove && st % 4 === 2) hat(t, 1, true);
    if (full && st % 2 === 1) hat(t, 0.6);
    if (full && (st === 4 || st === 12)) snare(t);
    if (bar === 22 && st >= 8 && st % 2 === 0) snare(t, 0.5 + (st - 8) / 14);
    if (bar === 26) { if (st % 2 === 0 || st >= 8) snare(t, 0.3 + st / 22); }
    if (st === 0 && [4, 8, 12, 27, 35].includes(bar)) crash(t);
    if (st === 0 && bar === 6) riser(t, BEAT * 8);
    if (st === 0 && bar === 10) riser(t, BEAT * 8);
    if (st === 0 && bar === 23) riser(t, BEAT * 16);

    const L = leadBar(bar);
    if (L) for (const n of L) if (n[0] === st) lead(t, n[1], n[2] * S16);
  }

  function pump() {
    while (step < BARS * 16 && t0 + step * S16 < ac.currentTime + 0.5) {
      sched(step, t0 + step * S16);
      step++;
    }
  }

  return {
    DURATION: BARS * 16 * S16,
    // Startet die Musik; gibt die AudioContext-Zeit von Demo-Sekunde 0 zurück
    start() {
      if (!ac) build();
      if (ac.state === 'suspended') ac.resume();
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setValueAtTime(MASTER, ac.currentTime);
      t0 = ac.currentTime + 0.15; step = 0;
      clearInterval(timer); timer = setInterval(pump, 25); pump();
      return t0;
    },
    now() { return ac ? ac.currentTime : 0; },
    stop() {
      clearInterval(timer);
      if (!ac) return;
      const n = ac.currentTime;
      master.gain.cancelScheduledValues(n);
      master.gain.setValueAtTime(master.gain.value, n);
      master.gain.linearRampToValueAtTime(0, n + 0.25);
      // neuer Kontext beim nächsten Start: geplante Noten verstummen sicher
      const old = ac; ac = null; setTimeout(() => old.close(), 400);
    },
    stream() { return dest ? dest.stream : null; },
  };
})();
