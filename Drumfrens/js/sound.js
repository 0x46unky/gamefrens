// Alle Klänge per WebAudio (keine Audiodateien): Schlagzeug, Slap-Bass, Clavinet-Stabs, Lead, Arpeggio, Klick.
// Wege: Musik (Lied ohne Schlagzeug) und Schlagzeug (eigene Schläge) → Kompressor → Ausgang. Stumm wird gespeichert.
// Last: Schlagzeugklänge werden nach dem Start einmal vorab berechnet (OfflineAudioContext) und dann nur noch als
// Puffer abgespielt – ein Knoten je Schlag statt bis zu zehn. Auf Touch-Geräten größerer Audiopuffer gegen Knacksen.
// Zeit: heard() schätzt die Audio-Zeit, die gerade aus dem Lautsprecher kommt (getOutputTimestamp), atPerf()
// rechnet einen Zeitstempel von performance.now() (z. B. eines Tastendrucks) in diese Zeit um.
const Sound = (() => {
  const MUTE_KEY = 'drum.mute';
  let ctx = null, master = null, noiseBuf = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  const waves = {};

  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const mobile = matchMedia('(pointer: coarse)').matches;
      try { ctx = new AC({ latencyHint: mobile ? 'balanced' : 'interactive' }); } catch (_) { ctx = new AC(); }
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.9;
      // Sanfte Begrenzung dahinter: bis 0,6 unverändert, darüber weich gegen 0,98 – sonst übersteuern laute Schläge (Knacksen)
      const pre = ctx.createGain(), lim = ctx.createWaveShaper(), N = 2049, curve = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1) * 2 - 1) * 2, ax = Math.abs(x);
        curve[i] = ax <= 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((ax - 0.6) / 0.38));
      }
      lim.curve = curve; pre.gain.value = 0.5;
      master.connect(comp).connect(pre).connect(lim).connect(ctx.destination);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      prerender();
    }
    if (ctx.state === 'suspended' && !pausedByGame) ctx.resume();
    return ctx;
  }
  let pausedByGame = false;

  /** Neuer Teil-Ausgang (z. B. für ein Lied – trennen beendet alle schon geplanten Töne). */
  function bus(vol = 1) {
    const c = getCtx();
    if (!c) return null;
    const g = c.createGain();
    g.gain.value = vol;
    g.connect(master);
    return g;
  }

  function pulseWave(duty) {
    if (waves[duty]) return waves[duty];
    const n = 32, re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 1; i < n; i++) re[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * duty);
    return (waves[duty] = ctx.createPeriodicWave(re, im));
  }
  const freq = m => 440 * Math.pow(2, (m - 69) / 12);

  function env(g, t, vol, a, hold, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    if (hold > 0) g.gain.setValueAtTime(vol, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + Math.max(0, hold) + rel);
  }
  function noise(out, t, dur, vol, type, f, q = 0.7, f2 = null) {
    const a = out.context, s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
    s.buffer = noiseBuf; s.loop = true;
    fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function osc(out, t, type, f0, f1, dur, vol, a = 0.002) {
    const o = out.context.createOscillator(), g = out.context.createGain();
    if (type.startsWith('pulse')) o.setPeriodicWave(pulseWave(+type.slice(5) || 0.5)); else o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    env(g, t, vol, a, 0, dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + a + dur + 0.03);
    return o;
  }

  // ---------- Schlagzeug ----------
  const drums = {
    kick(out, t, v = 1) {
      osc(out, t, 'sine', 155, 42, 0.3, 0.95 * v);
      osc(out, t, 'triangle', 600, 120, 0.025, 0.25 * v);
      noise(out, t, 0.012, 0.25 * v, 'lowpass', 3000);
    },
    snare(out, t, v = 1) {
      noise(out, t, 0.18, 0.55 * v, 'bandpass', 2400, 0.6);
      noise(out, t, 0.09, 0.3 * v, 'highpass', 5000);
      osc(out, t, 'triangle', 230, 175, 0.09, 0.45 * v);
    },
    ghost(out, t) { drums.snare(out, t, 0.3); },
    hat(out, t, v = 1) { noise(out, t, 0.045, 0.3 * v, 'highpass', 7800, 0.8); },
    open(out, t, v = 1) { noise(out, t, 0.32, 0.22 * v, 'highpass', 7000, 0.8); noise(out, t, 0.2, 0.08 * v, 'bandpass', 10000, 2); },
    crash(out, t, v = 1) {
      noise(out, t, 1.3, 0.3 * v, 'highpass', 4500, 0.6);
      noise(out, t, 0.5, 0.18 * v, 'bandpass', 3200, 1.5, 2200);
      for (const f of [523, 787, 1210]) osc(out, t, 'square', f, f, 0.25, 0.012 * v);
    },
    tom(out, t, f, v = 1) {
      osc(out, t, 'sine', f * 1.5, f, 0.32, 0.8 * v);
      noise(out, t, 0.05, 0.15 * v, 'bandpass', f * 6, 1);
    },
    stick(out, t, v = 1) { osc(out, t, 'square', 1900, 1900, 0.025, 0.12 * v); noise(out, t, 0.02, 0.2 * v, 'bandpass', 3500, 3); },
  };
  // ---------- Vorab berechnete Schläge ----------
  const SAMPLES = {
    hat: [0.07, o => drums.hat(o, 0)], open: [0.36, o => drums.open(o, 0)], crash: [1.36, o => drums.crash(o, 0)],
    snare: [0.22, o => drums.snare(o, 0)], ghost: [0.22, o => drums.ghost(o, 0)], kick: [0.36, o => drums.kick(o, 0)],
    tomt: [0.38, o => drums.tom(o, 0, 210)], tomm: [0.38, o => drums.tom(o, 0, 160)], tomf: [0.38, o => drums.tom(o, 0, 105)],
    stick: [0.06, o => drums.stick(o, 0)],
  };
  const buf = {};
  function prerender() {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return;
    prerenderSaw(OAC, PAD_HZ, 0, b => { padBuf = b; });
    prerenderSaw(OAC, LEAD_HZ, 12, b => { leadBuf = b; });
    for (const [name, [dur, fn]] of Object.entries(SAMPLES)) {
      try {
        const oc = new OAC(1, Math.ceil(dur * ctx.sampleRate), ctx.sampleRate);
        fn(oc.destination);
        const done = b => { buf[name] = b; };
        const p = oc.startRendering();
        if (p && p.then) p.then(done, () => {}); else oc.oncomplete = e => done(e.renderedBuffer);
      } catch (_) { /* dann eben live */ }
    }
  }
  // Flächenklang: ein 2 s langer, nahtlos laufender Stereo-Ton (je Seite zwei leicht verstimmte Sägezähne). Alle
  // Frequenzen haben in 2 s ganze Schwingungen, deshalb knackt die Schleife nicht. Tonhöhe über playbackRate.
  const PAD_HZ = 220, PAD_LEN = 2;
  // Der Lead nutzt denselben Aufbau eine Oktave höher und mit nur 12 Obertönen (warm, kein Aliasing bei hohen Tönen).
  const LEAD_HZ = 440;
  let padBuf = null, leadBuf = null;
  function prerenderSaw(OAC, hz, harmonics, done) {
    try {
      const oc = new OAC(2, PAD_LEN * ctx.sampleRate, ctx.sampleRate), mg = oc.createChannelMerger(2);
      mg.connect(oc.destination);
      [[-1, 0.5], [-0.5, 1]].forEach((det, side) => {
        for (const d of det) {
          const o = oc.createOscillator(), g = oc.createGain();
          if (harmonics) {
            const re = new Float32Array(harmonics + 1), im = new Float32Array(harmonics + 1);
            for (let k = 1; k <= harmonics; k++) im[k] = 1 / k;
            o.setPeriodicWave(oc.createPeriodicWave(re, im));
          } else o.type = 'sawtooth';
          o.frequency.value = hz + d; g.gain.value = 0.5;
          o.connect(g).connect(mg, 0, side); o.start(0);
        }
      });
      const p = oc.startRendering();
      if (p && p.then) p.then(done, () => {}); else oc.oncomplete = e => done(e.renderedBuffer);
    } catch (_) { /* dann eben live */ }
  }
  /** Schlag als Puffer (falls fertig), sonst live erzeugen. */
  function hit(out, name, t, live, vol = 1) {
    const b = buf[name];
    if (!b) { live(); return; }
    const s = out.context.createBufferSource();
    s.buffer = b;
    if (vol !== 1) { const g = out.context.createGain(); g.gain.value = vol; s.connect(g).connect(out); } else s.connect(out);
    s.start(t);
  }

  /** Klang zu einem Notenzeichen ('x' auf Spur 0 = Hi-Hat zu …). */
  function drum(out, lane, kind, t) {
    if (lane === 0) {
      const n = kind === 'o' ? 'open' : kind === 'c' ? 'crash' : 'hat';
      hit(out, n, t, () => drums[n](out, t));
    } else if (lane === 1) {
      const n = kind === 'g' ? 'ghost' : kind === 't' ? 'tomt' : kind === 'm' ? 'tomm' : kind === 'f' ? 'tomf' : 'snare';
      hit(out, n, t, () => drumLive(out, lane, kind, t));
    } else hit(out, 'kick', t, () => drums.kick(out, t));
  }
  function stick(out, t, v) { hit(out, 'stick', t, () => drums.stick(out, t, v), v); }
  function drumLive(out, lane, kind, t) {
    if (lane === 0) (kind === 'o' ? drums.open : kind === 'c' ? drums.crash : drums.hat)(out, t);
    else if (lane === 1) {
      if (kind === 'g') drums.ghost(out, t);
      else if (kind === 't') drums.tom(out, t, 210);
      else if (kind === 'm') drums.tom(out, t, 160);
      else if (kind === 'f') drums.tom(out, t, 105);
      else drums.snare(out, t);
    } else drums.kick(out, t);
  }

  // ---------- Stimmen ----------
  // Leichte Verzerrung für den Lead: ein gemeinsamer Knoten je Lied-Ausgang (nicht je Ton, spart Rechenzeit)
  const LEAD_DRIVE = 3, LEAD_POST = 0.175;
  const leadIns = new WeakMap();
  function leadIn(out) {
    let pre = leadIns.get(out);
    if (!pre) {
      const sh = ctx.createWaveShaper(), post = ctx.createGain(), N = 1025, curve = new Float32Array(N);
      for (let i = 0; i < N; i++) curve[i] = Math.tanh(2.2 * (i / (N - 1) * 2 - 1)) / Math.tanh(2.2);
      sh.curve = curve; sh.oversample = '2x';
      pre = ctx.createGain(); pre.gain.value = LEAD_DRIVE; post.gain.value = LEAD_POST;
      pre.connect(sh).connect(post).connect(out);
      leadIns.set(out, pre);
    }
    return pre;
  }
  const LEAD_VOL = 0.15;
  const PAD_VOL = 0.085;   // je Ton
  const voice = {
    /** Slap-Bass: Rechteck durch einen Tiefpass, der schnell zugeht; Oktav-Pops (hohe Töne) heller. */
    bass(out, t, midi, dur) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.setPeriodicWave(pulseWave(0.25));
      o.frequency.setValueAtTime(freq(midi), t);
      const pop = midi >= 48;
      f.type = 'lowpass'; f.Q.value = 7;
      f.frequency.setValueAtTime(pop ? 3200 : 2000, t);
      f.frequency.exponentialRampToValueAtTime(pop ? 700 : 320, t + 0.12);
      env(g, t, pop ? 0.32 : 0.42, 0.004, Math.max(0, dur - 0.06), 0.06);
      o.connect(f).connect(g).connect(out);
      o.start(t); o.stop(t + dur + 0.1);
    },
    /** Clavinet-Stab: kurzer Pulswellen-Akkord (alle Töne durch einen gemeinsamen Filter). */
    stab(out, t, midis, dur) {
      const f = ctx.createBiquadFilter(), g = ctx.createGain();
      f.type = 'bandpass'; f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.1); f.Q.value = 1.2;
      env(g, t, 0.07, 0.003, Math.max(0, dur - 0.08), 0.07);
      f.connect(g).connect(out);
      for (const m of midis) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(pulseWave(0.125));
        o.frequency.value = freq(m);
        o.connect(f);
        o.start(t); o.stop(t + dur + 0.1);
      }
    },
    /** Lead: warm, aber kernig – leicht verstimmte Sägezähne plus Pulswelle durch einen Tiefpass mit etwas Resonanz, der
     *  beim Anschlag schnell aufreißt und wieder schließt; kurzer Ausklang, lange Töne mit sanftem Vibrato. */
    lead(out, t, midi, dur) {
      const hz = freq(midi), g = ctx.createGain(), f = ctx.createBiquadFilter(), pul = ctx.createOscillator(), rel = 0.1;
      const end = t + dur + rel + 0.05;
      let o, pitch, base;
      if (leadBuf) {
        o = ctx.createBufferSource(); o.buffer = leadBuf; o.loop = true; pitch = o.playbackRate; base = hz / LEAD_HZ;
      } else { o = ctx.createOscillator(); o.type = 'sawtooth'; pitch = o.frequency; base = hz; }
      pitch.value = base;
      pul.setPeriodicWave(pulseWave(0.3)); pul.frequency.value = hz;
      f.type = 'lowpass'; f.Q.value = 4;
      f.frequency.setValueAtTime(hz * 3, t);
      f.frequency.linearRampToValueAtTime(Math.min(6500, hz * 9), t + 0.012);
      f.frequency.setTargetAtTime(Math.min(3800, hz * 3.6), t + 0.02, 0.09);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(LEAD_VOL, t + 0.005);
      g.gain.setTargetAtTime(LEAD_VOL * 0.65, t + 0.015, 0.08);
      g.gain.setTargetAtTime(0, t + Math.max(0.05, dur - 0.03), rel / 4);
      if (dur > 0.3) {
        const lfo = ctx.createOscillator(), lg = ctx.createGain();
        lfo.frequency.value = 5;
        lg.gain.setValueAtTime(0, t + 0.15); lg.gain.linearRampToValueAtTime(base * 0.006, t + 0.4);
        lfo.connect(lg).connect(pitch); lfo.start(t); lfo.stop(end);
      }
      o.connect(f); pul.connect(f); f.connect(g).connect(leadIn(out));
      o.start(t); pul.start(t); o.stop(end); pul.stop(end);
    },
    /** Fläche: gehaltener Akkord, weich ein- und ausgeblendet, Filter öffnet sich langsam und schließt wieder. */
    pad(out, t, midis, dur, vol = 1) {
      const f = ctx.createBiquadFilter(), g = ctx.createGain(), v = PAD_VOL * vol, rel = 0.35;
      f.type = 'lowpass'; f.Q.value = 1.5;
      f.frequency.setValueAtTime(900, t);
      f.frequency.linearRampToValueAtTime(2600, t + dur * 0.55); f.frequency.linearRampToValueAtTime(1200, t + dur + rel);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.12);
      g.gain.setValueAtTime(v, t + Math.max(0.13, dur - 0.05)); g.gain.linearRampToValueAtTime(0, t + dur + rel);
      f.connect(g).connect(out);
      midis.forEach((m, i) => {
        let o;
        if (padBuf) {
          o = ctx.createBufferSource(); o.buffer = padBuf; o.loop = true;
          o.playbackRate.value = freq(m) / PAD_HZ;
          o.start(t, i * 0.37);   // versetzt, damit die Schwebungen nicht gleich laufen
        } else { o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq(m); o.start(t); }
        o.connect(f); o.stop(t + dur + rel + 0.05);
      });
    },
    arp(out, t, midi, dur) { osc(out, t, 'pulse0.125', freq(midi), 0, dur, 0.03); },
  };

  // ---------- Zeit ----------
  /** Audio-Zeit, die gerade zu hören ist. */
  function heard() {
    if (!ctx) return 0;
    if (ctx.getOutputTimestamp) {
      const ts = ctx.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) return ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
    }
    return ctx.currentTime - (ctx.baseLatency || 0) - (ctx.outputLatency || 0);
  }
  /** Zeitpunkt (performance.now-Skala, z. B. event.timeStamp) als gehörte Audio-Zeit. */
  function atPerf(ms) {
    if (!ctx) return 0;
    if (ctx.getOutputTimestamp) {
      const ts = ctx.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) return ts.contextTime + (ms - ts.performanceTime) / 1000;
    }
    return heard() - (performance.now() - ms) / 1000;
  }

  /** Eigener Schlag: sofort hörbar. */
  let drumBus = null;
  function play(lane, kind) {
    const c = getCtx();
    if (!c || muted) return;
    if (!drumBus) drumBus = bus(0.95);
    drum(drumBus, lane, kind, c.currentTime);
  }

  return {
    ctx: getCtx, bus, drums, drum, stick, voice, heard, atPerf, play,
    unlock: getCtx,
    /** Für die Pause: die ganze Audio-Uhr anhalten. */
    async suspend() { pausedByGame = true; if (ctx && ctx.state === 'running') await ctx.suspend(); },
    async resume() { pausedByGame = false; if (ctx && ctx.state !== 'running') await ctx.resume(); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02);
      else getCtx();
      return muted;
    },
  };
})();
