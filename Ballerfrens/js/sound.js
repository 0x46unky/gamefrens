// Eigene, per WebAudio erzeugte Töne (keine Audiodateien). Stumm schalten wird gespeichert.
// Die Musik (music.js) hat einen eigenen Ausgang; der Ton-Knopf schaltet beides stumm.
const Sound = (() => {
  const MUTE_KEY = 'baller.mute';
  const MUSIC_GAIN = 0.6;   // Musik unter den Spielgeräuschen
  let ctx = null, music = null, out = null;
  let muted = localStorage.getItem(MUTE_KEY) === '1';
  const last = {};

  /** Audio-Kontext (auch wenn stumm, damit die Musik weiterläuft und beim Einschalten sofort da ist). */
  function getCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      // Größerer Audiopuffer als der Standard (~10 ms), wie in Turbofrens: Neben der 3D-Grafik kam der Audio-Thread
      // auf Handys sonst nicht immer hinterher, und es knisterte. Ein paar Millisekunden Verzögerung stören nicht.
      try { ctx = new AC({ latencyHint: 'playback' }); } catch (_) { ctx = new AC(); }
      // Begrenzer am Ausgang: viele Töne gleichzeitig plus Musik übersteuern sonst (hartes Abschneiden knackt)
      out = ctx.createDynamicsCompressor();
      out.threshold.value = -3; out.knee.value = 0; out.ratio.value = 20; out.attack.value = 0.002; out.release.value = 0.12;
      out.connect(ctx.destination);
      music = ctx.createGain();
      music.gain.value = muted ? 0 : MUSIC_GAIN;
      music.connect(out);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function ensure() {
    if (muted) return null;
    return getCtx();
  }

  /** Höchstens ein Ton dieser Art alle ms Millisekunden. */
  function limit(name, ms) {
    const now = performance.now();
    if (now - (last[name] || 0) < ms) return false;
    last[name] = now;
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.06, delay = 0, slideTo = null) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(out);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const play = {
    shot(own) { if (limit(own ? 'shotMe' : 'shot', own ? 30 : 70)) tone(own ? 900 : 760, 0.08, 'triangle', own ? 0.05 : 0.018, 0, 380); },
    hit(own, mine) {
      if (!limit('hit', 40)) return;
      if (own) tone(220, 0.22, 'sine', 0.12, 0, 110);            // ich werde getroffen
      else tone(mine ? 520 : 420, 0.14, 'sine', mine ? 0.09 : 0.035, 0, mine ? 260 : 210);
    },
    jump(own) { if (own) tone(330, 0.12, 'sine', 0.05, 0, 620); },
    pad(own) { tone(200, 0.35, 'sine', own ? 0.09 : 0.03, 0, 900); },
    land(s) { if (limit('land', 80)) tone(140, 0.08, 'sine', Math.min(0.08, s * 0.006)); },
    bump() { if (limit('bump', 80)) tone(300, 0.07, 'square', 0.025, 0, 180); },
    shield() { if (limit('shield', 80)) tone(1400, 0.06, 'triangle', 0.025); },
    fall(own) { tone(own ? 700 : 600, own ? 0.9 : 0.6, 'sine', own ? 0.08 : 0.03, 0, 90); },
    ko() { [660, 880, 1100].forEach((f, i) => tone(f, 0.1, 'square', 0.035, i * 0.06)); },
    gate() { [660, 990].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, i * 0.06)); },
    finish() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.15, 'square', 0.045, i * 0.08)); },
    count: (last_ = false) => tone(last_ ? 880 : 440, last_ ? 0.3 : 0.12, 'square', 0.05),
    over() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.045, i * 0.1)); },
  };

  return {
    play,
    unlock: ensure,
    ctx: getCtx,
    musicOut: () => (getCtx(), music),
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      if (!muted) ensure();
      if (music) music.gain.setTargetAtTime(muted ? 0 : MUSIC_GAIN, ctx.currentTime, 0.02);
      return muted;
    },
  };
})();
