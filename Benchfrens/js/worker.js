// Rechnet die Aufgaben abseits der Oberfläche. Jeder Worker beschäftigt einen Kern.
importScripts('tests.js' + self.location.search);

let task = null, run = null;
const now = () => performance.now();

/** Einmal rechnen und die Prüfsumme kontrollieren. */
function once() {
  const t = now(), sum = run(), ms = now() - t;
  if (sum !== task.expect) throw new Error('checksum ' + task.id);
  return ms;
}

self.onmessage = e => {
  const m = e.data;
  try {
    if (m.cmd === 'prepare') {
      // Daten anlegen und warmlaufen, damit der Browser den Code vorher in Maschinencode übersetzt (zählt nicht)
      run = null;
      task = Tests.LIST.find(t => t.id === m.id);
      run = task.setup();
      const t0 = now();
      let n = 0;
      do { once(); n++; } while (n < 2 || now() - t0 < m.warm);
      postMessage({ ready: true });
    } else if (m.cmd === 'go') {
      const times = [], t0 = now();
      do times.push(once()); while (times.length < m.min || now() - t0 < m.ms);
      postMessage({ times, total: now() - t0 });
    }
  } catch (err) {
    postMessage({ error: String(err && err.message || err) });
  }
};
