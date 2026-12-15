// Synthwave-Musik, komplett mit WebAudio erzeugt (keine Audiodateien). Stimmen wie im Berater-3D-Demo
// (Kick, Snare, Hi-Hat, Crash, Riser, Bass, Arpeggio, Lead, Pad, Echo), hier als Endlosschleife:
// - Rennen: startet bei „LOS!“, jede Strecke mit eigener Tonart und eigenem Tempo. Ablauf: 4 Takte Anlauf, dann
//   40 Takte im Kreis (Groove → Lead A → Breakdown mit Riser → Lead B/A). Letzte Runde: ab dem nächsten Takt
//   alles voll. Ziel: Schlussakkord, dann aus.
// - Menü: ruhige Variante ohne Schlagzeug, beginnt nach der ersten Berührung/Taste (Browser-Vorgabe).
// Läuft über den Musik-Ausgang von Sound, damit der Ton-Knopf auch die Musik stummschaltet.
const Music = (() => {
  'use strict';
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // Am – F – C – G (wird je Strecke transponiert)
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
  // je Strecke (Reihenfolge wie Tracks.DEFS): Halbtöne Versatz und Tempo
  const KEYS = [0, -3, 2, -5, 3, -2, 5, -4];
  const BPMS = [124, 120, 128, 132, 126, 122, 130, 136];
  const RACE_VOL = 0.42, MENU_VOL = 0.5;

  let enabled = localStorage.getItem('turbo.music') !== '0';
  let ac = null, noise = null;
  let bus = null, master = null, send = null;   // je Abspielvorgang neu, alte Busse werden abgeblendet und gelöst
  let song = null;      // { kind: 'race'|'menu', key, S16, step, t0, intense, intenseFrom, end, vol }
  let timer = 0, paused = false, wantMenu = false;

  function ctx() {
    if (ac) return true;
    if (!Sound.ensure()) return false;
    ac = Sound.ctx();
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  // Ausgangskette wie im Demo: Kompressor, weicher Begrenzer; dazu Echo (punktierte Achtel)
  function newBus(vol, beat) {
    dropBus(0.05);
    bus = ac.createGain(); bus.gain.value = vol;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.2;
    master = ac.createGain(); master.gain.value = 0.6;
    const trim = ac.createGain(); trim.gain.value = 0.8;
    const clip = ac.createWaveShaper(), curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / (curve.length - 1)) * 4 - 2) / Math.tanh(2) * 0.95;
    clip.curve = curve; clip.oversample = 'none';   // bei unseren Pegeln fast linear; 4x kostete viel Rechenzeit
    master.connect(comp); comp.connect(trim); trim.connect(clip); clip.connect(bus); bus.connect(Sound.musicOut());

    const delay = ac.createDelay(1); delay.delayTime.value = beat * 0.75;
    const fb = ac.createGain(); fb.gain.value = 0.36;
    const damp = ac.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2400;
    const wet = ac.createGain(); wet.gain.value = 0.45;
    send = ac.createGain();
    send.connect(delay); delay.connect(damp); damp.connect(fb); fb.connect(delay); damp.connect(wet); wet.connect(master);
  }

  // alten Bus ausblenden und lösen: schon geplante Noten verstummen sicher
  function dropBus(fade) {
    if (!bus) return;
    const b = bus, n = ac.currentTime;
    b.gain.cancelScheduledValues(n);
    b.gain.setValueAtTime(b.gain.value, n);
    b.gain.linearRampToValueAtTime(0, n + fade);
    setTimeout(() => { try { b.disconnect(); } catch (_) { /* egal */ } }, fade * 1000 + 1200);
    bus = null;
  }

  // ---------- Stimmen (wie Berater/js/music.js) ----------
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
  function bass(t, m, dur, v = 1) {
    const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
    const s = ac.createOscillator(); s.type = 'square'; s.frequency.value = mtof(m - 12);
    const lp = filt('lowpass', 1800, 6);
    lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(380, t + 0.16);
    const g = gainAt(t, 0); g.gain.linearRampToValueAtTime(0.26 * v, t + 0.004); g.gain.setValueAtTime(0.26 * v, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur);
    const gs = gainAt(t, 0.35);
    o.connect(lp); s.connect(gs); gs.connect(lp); lp.connect(g); g.connect(master);
    o.start(t); s.start(t); o.stop(t + dur + 0.02); s.stop(t + dur + 0.02);
  }
  function arp(t, m, cut, v = 1) {
    const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = mtof(m);
    const lp = filt('lowpass', cut, 4);
    const g = gainAt(t, 0.0001); g.gain.exponentialRampToValueAtTime(0.055 * v, t + 0.003); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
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
  function pad(t, notes, dur, v = 1) {
    const lp = filt('lowpass', 1100, 1);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.5);
    g.gain.setValueAtTime(v, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur + 0.6);
    lp.connect(g); g.connect(master);
    for (const n of notes) for (const det of [-12, 12]) {
      const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = det;
      const og = ac.createGain(); og.gain.value = 0.022; o.connect(og); og.connect(lp);
      o.start(t); o.stop(t + dur + 0.7);
    }
  }

  // ---------- Rennen ----------
  // Takt → Teil im Kreis (nach 4 Takten Anlauf, 40 Takte lang; jeder Teil beginnt mit dem Grundakkord)
  function racePart(bar) {
    if (bar < 4) return { part: 'intro', c: bar };
    const c = (bar - 4) % 40;
    if (c < 8) return { part: 'groove', c };
    if (c < 16) return { part: 'leadA', c };
    if (c < 24) return { part: 'break', c };
    return { part: c < 32 ? 'leadB' : 'leadA2', c };
  }

  function schedRace(s, t) {
    const S = song, k = S.key, bar = s >> 4, st = s & 15, P = PROG[bar % 4];
    const S16 = S.S16, BEAT = S16 * 4;

    // Schluss: großer Akkord auf dem nächsten Taktanfang, danach Ende
    if (S.end != null && s >= S.end) {
      if (s === S.end) {
        pad(t, [57 + k, 60 + k, 64 + k, 69 + k], BEAT * 6); bass(t, 33 + k, BEAT * 5); crash(t, 1.2); kick(t, 1.2);
      }
      return s < S.end + 16 * 3;
    }

    const intense = S.intense && s >= S.intenseFrom;
    let { part, c } = racePart(bar);
    if (intense) part = ((bar - (S.intenseFrom >> 4)) >> 2) % 2 ? 'leadA2' : 'leadB';

    if (st === 0) pad(t, P.chord.map(n => n + k), BEAT * 4, part === 'break' ? 1.2 : 0.8);

    let cut = 2900;
    if (part === 'intro') cut = 600 + ((bar * 16 + st) / 64) * 2300;
    else if (part === 'break') cut = 500 + (((c - 16) * 16 + st) / 128) * 3600;
    else if (intense) cut = 3600;
    const tones = [P.chord[0], P.chord[1], P.chord[2], P.chord[0] + 12, P.chord[1] + 12].map(n => n + k + (intense && bar % 2 ? 12 : 0));
    arp(t, tones[ARP[st % 8]], cut, intense && bar % 2 ? 0.8 : 1);

    const drums = part !== 'break' || c >= 22;
    const full = part !== 'intro' && part !== 'break' && (part !== 'groove' || c >= 4 || intense);
    if (st % 2 === 0) bass(t, P.root + k + BASS[st / 2], S16 * 1.8, part === 'break' ? 0.7 : 1);
    if (drums && part !== 'break' && st % 4 === 0) kick(t);
    if ((part !== 'intro' || bar >= 2) && st % 4 === 2) hat(t, part === 'break' ? 0.6 : 1, true);
    if (full && st % 2 === 1) hat(t, 0.6);
    if (intense && st % 2 === 0 && st % 4 !== 2) hat(t, 0.35);
    if (full && (st === 4 || st === 12)) snare(t);
    if (part === 'break' && c >= 22) { if (st % 2 === 0 || c === 23) snare(t, 0.3 + ((c - 22) * 16 + st) / 40); }
    if (st === 0 && ((part === 'leadB' && c === 24) || (part === 'groove' && c === 0))) crash(t);
    if (part === 'intro' && bar === 3 && st >= 8 && st % 2 === 0) snare(t, 0.4 + (st - 8) / 14);
    if (st === 0 && part === 'break' && c === 20) riser(t, BEAT * 8);
    if (S.crashAt === s) crash(t, 1.1);

    const L = part === 'leadA' ? LEAD_A[bar % 4] : part === 'leadB' ? LEAD_B[bar % 4] : part === 'leadA2' ? LEAD_A[bar % 4] : null;
    if (L) for (const n of L) if (n[0] === st) lead(t, n[1] + k, n[2] * S16);
    return true;
  }

  // ---------- Menü ----------
  function schedMenu(s, t) {
    const S16 = song.S16, BEAT = S16 * 4, bar = s >> 4, st = s & 15, P = PROG[bar % 4], c = bar % 16;
    if (st === 0) pad(t, P.chord, BEAT * 4, 1.1);
    if (st % 2 === 0) {
      const cut = 1000 + 900 * (1 - Math.cos((bar * 16 + st) / 256 * Math.PI * 2)) / 2;
      const tones = [P.chord[0], P.chord[1], P.chord[2], P.chord[0] + 12, P.chord[1] + 12];
      arp(t, tones[ARP[(st / 2) % 8]], cut, 0.8);
    }
    if (c >= 4 && (st === 0 || st === 8)) bass(t, P.root, BEAT * 1.7, 0.8);
    if (c >= 8 && c < 15 && st % 8 === 4) hat(t, 0.35, true);
    return true;
  }

  // ---------- Ablauf ----------
  function pump() {
    if (!song || paused || !ac) return;
    const S = song, now = ac.currentTime;
    // nach Hänger (Strecke laden, Tab im Hintergrund) verpasste Noten auslassen statt verspätet mit hartem Einsatz
    // nachzuholen (das knackt)
    while (S.t0 + S.step * S.S16 < now + 0.005) S.step++;
    while (S.t0 + S.step * S.S16 < now + 0.5) {
      const go = S.kind === 'race' ? schedRace(S.step, S.t0 + S.step * S.S16) : schedMenu(S.step, S.t0 + S.step * S.S16);
      if (!go) { const fade = S.S16 * 16; dropBus(fade); song = null; clearInterval(timer); return; }
      S.step++;
    }
  }

  function play(kind, opts = {}) {
    stop(0.4);
    if (!enabled || !ctx()) return;
    const bpm = kind === 'race' ? BPMS[opts.track % BPMS.length] || 124 : 100;
    const S16 = 60 / bpm / 4;
    newBus(kind === 'race' ? RACE_VOL : MENU_VOL, S16 * 4);
    if (kind === 'menu') { bus.gain.setValueAtTime(0, ac.currentTime); bus.gain.linearRampToValueAtTime(MENU_VOL, ac.currentTime + 2); }
    song = { kind, key: kind === 'race' ? KEYS[opts.track % KEYS.length] || 0 : 0, S16, step: 0, t0: ac.currentTime + 0.05, intense: false, intenseFrom: 0, end: null, crashAt: -1 };
    paused = false;
    clearInterval(timer); timer = setInterval(pump, 25); pump();
  }

  function stop(fade = 0.4) {
    clearInterval(timer);
    song = null; paused = false; wantMenu = false;
    if (ac) dropBus(fade);
  }

  const nextBar = () => ((song.step >> 4) + 1) << 4;

  // Menümusik erst nach einer Nutzeraktion (sonst blockiert der Browser den Ton)
  // Auf dem Handy gibt erst das Loslassen (pointerup/touchend/click) den Ton frei, nicht schon pointerdown (könnte
  // ja ein Wischen werden). Darum bei jeder dieser Aktionen den Ton wecken, solange er noch gesperrt ist.
  function unlock() {
    if (ac && ac.state !== 'running') Sound.ensure();
    if (wantMenu && !song) { wantMenu = false; play('menu'); }
  }
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(ev, unlock, true);

  return {
    /** Rennmusik ab jetzt (bei „LOS!“). track = Index in Tracks.DEFS. */
    race(track) { play('race', { track }); },
    /** Menümusik (sofern Ton schon freigegeben, sonst nach der nächsten Berührung). */
    menu() {
      if (song && song.kind === 'menu') return;
      stop(0.6);
      if (!enabled) return;
      if (ac && ac.state === 'running') play('menu'); else wantMenu = true;
    },
    /** Letzte Runde: ab dem nächsten Takt volle Besetzung. */
    final() {
      if (!song || song.kind !== 'race' || song.intense) return;
      song.intense = true; song.intenseFrom = nextBar(); song.crashAt = song.intenseFrom;
    },
    /** Ziel (oder ausgeschieden): Schlussakkord auf dem nächsten Takt, dann aus. */
    finish() {
      if (!song || song.kind !== 'race' || song.end != null) return;
      song.end = song.step % 16 < 4 ? song.step + (4 - song.step % 4) % 4 : nextBar();
    },
    pause(p) {
      if (!song || !ac || p === paused) return;
      paused = p;
      if (p) {
        dropBus(0.15);
      } else {
        newBus(song.kind === 'race' ? RACE_VOL : MENU_VOL, song.S16 * 4);
        song.step = ((song.step >> 4) + (song.step & 15 ? 1 : 0)) << 4;   // am Taktanfang weiter
        song.t0 = ac.currentTime + 0.1 - song.step * song.S16;
        pump();
      }
    },
    stop,
    get enabled() { return enabled; },
    set enabled(v) {
      enabled = !!v;
      localStorage.setItem('turbo.music', enabled ? '1' : '0');
      if (!enabled) stop(0.3);
    },
  };
})();
