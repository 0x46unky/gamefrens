// Sequenzer: plant ein Lied Sechzehntel für Sechzehntel auf der Audio-Uhr (etwa 0,3 s im Voraus, damit kurze
// Ruckler des Hauptthreads nicht zu Lücken führen).
// Im Spiel ohne Schlagzeug (das spielt man selbst), im Intro-Video mit. Vor Takt 0 auf Wunsch vier Stockschläge.
const Music = (() => {
  let song = null, bars = null, t0 = 0, step = 0, total = 0, timer = null, out = null, drums = false, running = false;

  function voicing(ch) {
    const tones = ch.iv.length >= 4 ? ch.iv.filter(v => v !== 0) : ch.iv;
    return [...new Set(tones.map(v => { let m = 48 + ch.root + v; while (m < 55) m += 12; while (m > 67) m -= 12; return m; }))].sort((a, b) => a - b);
  }

  /** Fläche am Taktanfang: gleicher Akkord über mehrere Takte wird durchgehalten; ohne Melodie etwas lauter. */
  function playPad(b, t) {
    const same = (x, y) => x && y && x.chord.sym === y.chord.sym && x.sec === y.sec;
    if (!bars[b].pad || same(bars[b - 1], bars[b])) return;
    let n = 1;
    while (same(bars[b], bars[b + n])) n++;
    Sound.voice.pad(out, t, voicing(bars[b].chord), n * 16 * SONGS.stepDur(song), bars[b].lead.length ? 1 : 1.25);
  }

  function playStep(i, t) {
    if (!(i & 15)) playPad(i >> 4, t);
    const bar = bars[i >> 4], s = i & 15, sd = SONGS.stepDur(song), ch = bar.chord;
    if (drums) for (let l = 0; l < 3; l++) { const k = bar.drums[Engine.LANES[l]][s]; if (k !== '.') Sound.drum(out, l, k, t); }
    if (drums && bar.drums.t && bar.drums.t[s] !== '.') Sound.drum(out, 1, bar.drums.t[s], t);
    if (bar.bass) for (const [st, semi, len] of bar.bass) if (st === s) Sound.voice.bass(out, t, 36 + ch.root + semi, len * sd * 0.92);
    if (bar.stab) for (const [st, len] of bar.stab) if (st === s) Sound.voice.stab(out, t, voicing(ch), len * sd * 0.7);
    for (const [, st, semi, len] of bar.lead) if (st === s) Sound.voice.lead(out, t, song.key + semi, len * sd * 0.95);
    if (bar.arp) Sound.voice.arp(out, t, 64 + ch.root + ch.iv[s % ch.iv.length] + (s & 4 ? 12 : 0), sd * 0.8);
  }

  function tick() {
    if (!running) return;
    const c = Sound.ctx();
    while (step < total) {
      const t = t0 + SONGS.stepTime(song, step);
      if (t > c.currentTime + 0.3) break;
      if (t > c.currentTime - 0.05) playStep(step, t);
      step++;
    }
  }

  /** Lied starten. opts: drums (mitspielen), countIn (4 Stockschläge davor), lead (Vorlauf in s).
   *  Liefert die Audio-Zeit von Takt 0 (oder null ohne Audio). */
  function start(s, opts = {}) {
    stop();
    const c = Sound.ctx();
    if (!c) return null;
    song = s; bars = SONGS.bars(s); drums = !!opts.drums;
    out = Sound.bus(0.8);
    const beat = 60 / s.bpm, ci = opts.countIn ? 4 : 0;
    t0 = c.currentTime + (opts.lead ?? 0.2) + ci * beat;
    for (let i = 0; i < ci; i++) Sound.stick(out, t0 - (ci - i) * beat, i ? 0.8 : 1.2);
    step = 0; total = bars.length * 16; running = true;
    tick();
    timer = setInterval(tick, 25);
    return t0;
  }
  function stop() {
    running = false;
    clearInterval(timer); timer = null;
    if (out) {
      const o = out, c = Sound.ctx();
      o.gain.setTargetAtTime(0, c.currentTime, 0.03);
      setTimeout(() => o.disconnect(), 300);
      out = null;
    }
  }

  return {
    start, stop,
    /** Gehörte Liedzeit in s (negativ im Vorlauf). */
    time: () => (song ? Sound.heard() - t0 : 0),
    get t0() { return t0; },
    get running() { return running; },
    get song() { return song; },
  };
})();
