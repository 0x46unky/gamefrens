// Spiellogik ohne Bild und Ton: Notenliste je Stufe, Treffer bewerten, Punkte, Serie, Multiplikator, Groove.
// Zeiten in Sekunden ab Liedbeginn (Takt 0, Sechzehntel 0).
const Engine = (() => {
  const SONGS_ = typeof SONGS !== 'undefined' ? SONGS : require('./songs.js');
  const LANES = ['h', 's', 'k'];                     // 0 Hi-Hat (links), 1 Snare (Mitte), 2 Bassdrum (rechts)
  const TOM = { t: 3, m: 3, f: 4 };                  // in Liedern mit 5 Spuren: 3 Tom (halblinks), 4 Stand-Tom (halbrechts)
  const laneCount = song => song.lanes || 3;
  const WIN = { perfect: 0.045, good: 0.09, ok: 0.135 };
  const PTS = { perfect: 100, good: 70, ok: 40 };
  const ACC = { perfect: 1, good: 0.7, ok: 0.4, miss: 0 };
  const DIFFS = ['easy', 'medium', 'hard'];

  /** Notenliste: [{t, lane, kind, step}] nach Zeit. easy = nur Viertel, medium = Achtel ohne Ghost-Notes, hard = alles. */
  function buildChart(song, diff = 'hard') {
    const notes = [], five = laneCount(song) === 5;
    const add = (lane, kind, i) => notes.push({ t: SONGS_.stepTime(song, i), lane, kind, step: i });
    SONGS_.bars(song).forEach((bar, b) => {
      for (let s = 0; s < 16; s++) {
        if (diff === 'easy' && s % 4) continue;
        if (diff === 'medium' && s % 2) continue;
        LANES.forEach((l, lane) => {
          const kind = bar.drums[l][s];
          if (kind === '.') return;
          if (kind === 'g' && diff !== 'hard') return;
          add(five && lane === 1 && TOM[kind] || lane, kind, b * 16 + s);
        });
        const tom = bar.drums.t && bar.drums.t[s];
        if (tom && tom !== '.') add(five ? TOM[tom] : 1, tom, b * 16 + s);
      }
    });
    if (diff === 'easy') {   // höchstens zwei Noten zugleich
      const byStep = new Map();
      for (const n of notes) (byStep.get(n.step) || byStep.set(n.step, []).get(n.step)).push(n);
      for (const g of byStep.values()) if (g.length === 3) g[0].drop = true;   // Hi-Hat weg, wenn Snare + Bassdrum
      return notes.filter(n => !n.drop);
    }
    return notes;
  }

  const multFor = combo => Math.min(4, 1 + Math.floor(combo / 8));

  function create(song, diff = 'hard') {
    const chart = buildChart(song, diff).map(n => ({ ...n, res: null, dt: 0 }));
    const lanes = Array.from({ length: laneCount(song) }, () => []);
    for (const n of chart) lanes[n.lane].push(n);
    return {
      song, diff, chart, lanes, ptr: lanes.map(() => 0),
      score: 0, combo: 0, maxCombo: 0, mult: 1, groove: 0.5,
      counts: { perfect: 0, good: 0, ok: 0, miss: 0, extra: 0 },
      judged: 0, accSum: 0, done: false,
      end: (chart.length ? chart[chart.length - 1].t : 0) + 1.2,
      events: [],
    };
  }

  function judgeOf(adt) { return adt <= WIN.perfect ? 'perfect' : adt <= WIN.good ? 'good' : 'ok'; }

  function score(g, n, res) {
    n.res = res;
    g.judged++;
    g.counts[res]++;
    g.accSum += ACC[res];
    if (res === 'miss') {
      g.combo = 0;
      g.groove = Math.max(0, g.groove - 0.06);
    } else {
      g.combo++;
      g.maxCombo = Math.max(g.maxCombo, g.combo);
      g.score += PTS[res] * multFor(g.combo);
      g.groove = Math.min(1, g.groove + (res === 'perfect' ? 0.025 : res === 'good' ? 0.018 : 0.01));
    }
    g.mult = multFor(g.combo);
  }

  /** Schlag auf Spur lane zur Liedzeit t. Liefert das Ereignis (auch in g.events). */
  function hit(g, lane, t) {
    const L = g.lanes[lane];
    let best = null;
    for (let i = g.ptr[lane]; i < L.length; i++) {
      const n = L[i];
      if (n.t > t + WIN.ok) break;
      if (n.res) continue;
      if (Math.abs(n.t - t) <= WIN.ok && (!best || Math.abs(n.t - t) < Math.abs(best.t - t))) best = n;
    }
    let ev;
    if (best) {
      best.dt = t - best.t;
      score(g, best, judgeOf(Math.abs(best.dt)));
      ev = { type: 'hit', lane, judge: best.res, dt: best.dt, note: best, t };
    } else {
      g.counts.extra++;
      g.combo = 0; g.mult = 1;
      g.groove = Math.max(0, g.groove - 0.03);
      ev = { type: 'extra', lane, t };
    }
    advance(g, lane);
    g.events.push(ev);
    return ev;
  }

  function advance(g, lane) {
    const L = g.lanes[lane];
    while (g.ptr[lane] < L.length && L[g.ptr[lane]].res) g.ptr[lane]++;
  }

  /** Zeit fortschreiben: verpasste Noten werden „Daneben“. */
  function update(g, t) {
    for (let lane = 0; lane < g.lanes.length; lane++) {
      const L = g.lanes[lane];
      for (let i = g.ptr[lane]; i < L.length; i++) {
        const n = L[i];
        if (n.t + WIN.ok >= t) break;
        if (!n.res) { score(g, n, 'miss'); g.events.push({ type: 'miss', lane, note: n, t }); }
      }
      advance(g, lane);
    }
    if (!g.done && t >= g.end && g.judged === g.chart.length) g.done = true;
  }

  /** Ergebnis: Trefferquote (0–1), Note, Sterne. */
  function result(g) {
    const n = g.chart.length || 1, acc = g.accSum / n;
    const grade = acc >= 0.95 ? 'S' : acc >= 0.85 ? 'A' : acc >= 0.7 ? 'B' : acc >= 0.55 ? 'C' : 'D';
    const stars = acc >= 0.95 ? 5 : acc >= 0.85 ? 4 : acc >= 0.7 ? 3 : acc >= 0.55 ? 2 : 1;
    return { score: g.score, acc, grade, stars, maxCombo: g.maxCombo, counts: { ...g.counts }, notes: g.chart.length, full: g.counts.miss === 0 && g.counts.extra === 0 };
  }

  /** Höchstmögliche Punktzahl (alles perfekt, durchgehende Serie). */
  function maxScore(song, diff) {
    const n = buildChart(song, diff).length;
    let s = 0;
    for (let c = 1; c <= n; c++) s += PTS.perfect * multFor(c);
    return s;
  }

  return { LANES, laneCount, WIN, PTS, DIFFS, buildChart, create, hit, update, result, multFor, maxScore };
})();
if (typeof module !== 'undefined') module.exports = Engine;
