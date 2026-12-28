// Ablauf der Messung und Punkte.
const Bench = (() => {
  const T = typeof Tests !== 'undefined' ? Tests : require('./tests.js');
  const WARM = 250, WINDOW = 1000, MIN_RUNS = 5, PAUSE = 120;

  /** Zeit je Durchgang (ms) aus den Einzelzeiten: unteres Viertel, damit kurze Störungen durch andere Programme nicht zählen. */
  function typical(times) {
    const s = times.slice().sort((a, b) => a - b);
    return Math.max(0.1, s[Math.floor((s.length - 1) / 4)]);
  }
  /** Mehrere Kerne: Durchgänge je Millisekunde aller Worker zusammen, als Zeit je Durchgang. */
  function combined(results) {
    return 1 / results.reduce((sum, r) => sum + r.times.length / Math.max(0.1, r.total), 0);
  }
  /** Referenz = 1000 Punkte; halbe Zeit = doppelte Punkte. */
  const points = (test, ms) => test.ref / ms * 1000;
  /** Geometrisches Mittel: jede Aufgabe zählt gleich viel, egal wie lang sie dauert. */
  const mean = list => Math.exp(list.reduce((s, x) => s + Math.log(x), 0) / list.length);

  /** Gesamtergebnis aus den Zeiten { id: { single, multi } }. */
  function score(ms) {
    const of = (mode, kind) => mean(T.LIST.filter(t => !kind || t.kind === kind).map(t => points(t, ms[t.id][mode])));
    const single = Math.round(of('single')), multi = Math.round(of('multi'));
    return {
      single, multi, total: Math.round(Math.sqrt(single * multi)),
      int: Math.round(of('single', 'int')), float: Math.round(of('single', 'float')),
    };
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /**
   * Startet einen Lauf. onStep({ id, mode, state: 'run' | 'done', ms, points, step, steps }) meldet den Fortschritt.
   * Liefert { done: Promise mit Ergebnis, cancel(grund) }.
   */
  function start({ threads, url, onStep }) {
    const workers = [];
    let fail;
    const stopped = new Promise((_, rej) => { fail = rej; });
    const ask = (w, msg) => new Promise((res, rej) => {
      w.onmessage = e => (e.data.error ? rej(new Error(e.data.error)) : res(e.data));
      w.onerror = e => { e.preventDefault(); rej(new Error(e.message || 'worker')); };
      w.postMessage(msg);
    });

    async function measure(test, group) {
      await Promise.all(group.map(w => ask(w, { cmd: 'prepare', id: test.id, warm: WARM })));
      await sleep(PAUSE);
      return Promise.all(group.map(w => ask(w, { cmd: 'go', ms: WINDOW, min: group.length > 1 ? 2 : MIN_RUNS })));
    }

    async function all() {
      const ms = {}, steps = T.LIST.length * 2;
      let step = 0;
      for (const mode of ['single', 'multi']) {
        while (workers.length < (mode === 'single' ? 1 : threads)) workers.push(new Worker(url));
        for (const test of T.LIST) {
          onStep({ id: test.id, mode, state: 'run', step, steps });
          const r = await measure(test, workers);
          const t = mode === 'single' ? typical(r[0].times) : combined(r);
          (ms[test.id] = ms[test.id] || {})[mode] = t;
          onStep({ id: test.id, mode, state: 'done', ms: t, points: points(test, t), step: ++step, steps });
        }
      }
      return { ms, threads, rev: T.REV, ...score(ms) };
    }

    const done = Promise.race([all(), stopped]).finally(() => workers.forEach(w => w.terminate()));
    return { done, cancel: reason => fail(new Error(reason)) };
  }

  return { start, score, points, typical, combined, mean };
})();
if (typeof module !== 'undefined') module.exports = Bench;
