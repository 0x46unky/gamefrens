// Geist der eigenen Bestzeit im Solo-Rennen: aufzeichnen, im Browser speichern, abspielen.
// Datenformat (v1) – so soll es später auch an Supabase gehen:
//   { v: 1, map, time (s), dt (s), gates: [s …], p: [x, y, z, blick, raus, …] }
//   Positionen in Zentimetern, Blickrichtung in Hundertstel-Bogenmaß (ganze Zahlen), raus = 1 nach Absturz.
const Ghost = (() => {
  const VERSION = 1;
  const DT = 0.1;              // 10 Proben je Sekunde
  const STRIDE = 5;
  const KEY = map => `baller.ghost.${map}`;

  /** Neue Aufzeichnung für eine Strecke. */
  function recorder(map) {
    return { map, next: 0, p: [], gates: [] };
  }

  /** Stand des Balls zur Spielzeit t mitschreiben (fehlende Proben bis t werden mit diesem Stand aufgefüllt). */
  function record(rec, ball, t) {
    while (rec.next <= t + 1e-6) {
      rec.p.push(Math.round(ball.p[0] * 100), Math.round(ball.p[1] * 100), Math.round(ball.p[2] * 100),
        Math.round(ball.face * 100), ball.out > 0 ? 1 : 0);
      rec.next += DT;
    }
  }

  /** Fertige Fahrt als speicherbare Daten. */
  function finish(rec, time) {
    return { v: VERSION, map: rec.map, time: Math.round(time * 1000) / 1000, dt: DT, gates: rec.gates.map(x => Math.round(x * 1000) / 1000), p: rec.p };
  }

  function valid(d) {
    return d && d.v === VERSION && typeof d.time === 'number' && Array.isArray(d.p) && d.p.length >= STRIDE * 2 &&
      d.p.length % STRIDE === 0 && Array.isArray(d.gates);
  }

  function load(map) {
    try {
      const d = JSON.parse(localStorage.getItem(KEY(map)));
      return valid(d) ? d : null;
    } catch (_) { return null; }
  }
  function save(data) {
    try { localStorage.setItem(KEY(data.map), JSON.stringify(data)); return true; } catch (_) { return false; }
  }
  function clear(map) { localStorage.removeItem(KEY(map)); }

  /** Stand des Geists zur Zeit t: { p, v, face, out, done } (zwischen den Proben weich verbunden). */
  function sample(d, t) {
    const n = d.p.length / STRIDE;
    const f = Math.max(0, t) / d.dt;
    const i = Math.min(n - 1, Math.floor(f));
    const j = Math.min(n - 1, i + 1);
    const k = Math.min(1, f - i);
    const a = i * STRIDE, b = j * STRIDE;
    const P = d.p;
    // Sprung (Neustart nach Absturz): nicht über die Karte gleiten
    const jump = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]) > 300;
    const kk = jump ? 0 : k;
    const p = [0, 1, 2].map(c => (P[a + c] + (P[b + c] - P[a + c]) * kk) / 100);
    const v = jump ? [0, 0, 0] : [0, 1, 2].map(c => (P[b + c] - P[a + c]) / 100 / d.dt);
    let df = (P[b + 3] - P[a + 3]) / 100;
    df = Math.atan2(Math.sin(df), Math.cos(df));
    return { p, v, face: P[a + 3] / 100 + df * kk, out: P[a + 4] === 1, done: t >= d.time };
  }

  return { recorder, record, finish, load, save, clear, sample, valid, DT };
})();

if (typeof module !== 'undefined') module.exports = Ghost;
