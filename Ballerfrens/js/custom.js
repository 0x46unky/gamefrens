// Eigene Strecken (Strecken-Editor): Speicherformat, Aufbau mit dem Streckenbaukasten, Speichern im Browser, Teilen per Code.
// Gemeinsam für Spiel (index.html) und Editor (editor/index.html).
// Format einer Strecke: { id: 'u…', name: 'Text', steps: [['plat', 6, 4, 0], ['gap', 2], …] } – Start und Ziel setzt der
// Aufbau selbst. Werte werden beim Aufbau auf die erlaubten Bereiche begrenzt (auch für fremde Codes).
const Custom = (() => {
  const KEY = 'baller.custom', MAX_STEPS = 120, CODE_PREFIX = 'BF1.';

  // Bausteine: Name, Symbol, Werte [Schlüssel, de, en, min, max, Schritt, Standard, Einheit] in der Reihenfolge des Baukastens
  const L = 'Länge', W = 'Breite';
  const SPEC = {
    plat: { de: 'Fläche', en: 'Platform', icon: '▭', p: [['len', L, 'Length', 2, 40, 1, 6, 'm'], ['w', W, 'Width', 1, 12, 0.5, 4, 'm'], ['dy', 'Höhe ±', 'Height ±', -4, 2, 0.1, 0, 'm'], ['tilt', 'Neigung', 'Tilt', -30, 30, 5, 0, 'deg']] },
    gap: { de: 'Lücke', en: 'Gap', icon: '⋯', p: [['d', 'Weite', 'Distance', 0.5, 20, 0.5, 2, 'm']] },
    beam: { de: 'Balken', en: 'Beam', icon: '━', p: [['len', L, 'Length', 2, 30, 1, 8, 'm'], ['w', W, 'Width', 0.6, 3, 0.1, 1.3, 'm'], ['tilt', 'Neigung', 'Tilt', -30, 30, 5, 0, 'deg']] },
    ramp: { de: 'Rampe', en: 'Ramp', icon: '◢', p: [['len', L, 'Length', 3, 30, 1, 8, 'm'], ['dy', 'Höhe ±', 'Height ±', -10, 8, 0.5, 2, 'm'], ['w', W, 'Width', 1, 10, 0.5, 3, 'm'], ['tilt', 'Neigung', 'Tilt', -30, 30, 5, 0, 'deg']] },
    turn: { de: 'Kurve', en: 'Turn', icon: '↱', p: [['side', 'Richtung', 'Direction', -1, 1, 2, 1, 'lr'], ['size', 'Größe', 'Size', 3, 12, 0.5, 6, 'm']] },
    stones: { de: 'Trittsteine', en: 'Stepping stones', icon: '⁘', p: [['n', 'Anzahl', 'Count', 1, 8, 1, 3, ''], ['gap', 'Abstand', 'Spacing', 0.5, 4, 0.1, 1.4, 'm'], ['dy', 'Höhe je Stein', 'Height each', -1, 1, 0.1, 0, 'm'], ['size', 'Größe', 'Size', 1, 4, 0.1, 2.4, 'm'], ['zig', 'Versatz', 'Zigzag', 0, 2, 0.1, 1, 'm']] },
    steps: { de: 'Treppe', en: 'Stairs', icon: '▟', p: [['n', 'Stufen', 'Steps', 1, 6, 1, 3, ''], ['dy', 'Stufenhöhe', 'Step height', 0.3, 1.2, 0.1, 0.9, 'm'], ['len', 'Stufenlänge', 'Step length', 1.5, 5, 0.5, 2.5, 'm'], ['w', W, 'Width', 2, 10, 0.5, 4, 'm']] },
    hurdles: { de: 'Hürden', en: 'Hurdles', icon: '┇', p: [['len', L, 'Length', 6, 24, 1, 14, 'm'], ['n', 'Anzahl', 'Count', 1, 5, 1, 3, ''], ['w', W, 'Width', 2, 10, 0.5, 4, 'm']] },
    posts: { de: 'Pfosten-Slalom', en: 'Post slalom', icon: '⫼', p: [['len', L, 'Length', 6, 24, 1, 14, 'm'], ['n', 'Anzahl', 'Count', 1, 5, 1, 3, ''], ['w', W, 'Width', 3, 10, 0.5, 5, 'm']] },
    pad: { de: 'Sprungfeld', en: 'Jump pad', icon: '⏫', p: [['gap', 'Weite', 'Distance', 2, 10, 0.5, 5, 'm'], ['dy', 'Höhe +', 'Height +', 1, 8, 0.5, 4, 'm'], ['landLen', 'Landefläche', 'Landing', 3, 12, 0.5, 6, 'm'], ['w', W, 'Width', 2, 10, 0.5, 4, 'm']] },
    ferry: { de: 'Fähre', en: 'Ferry', icon: '⇄', p: [['gap', 'Lücke', 'Gap', 6, 20, 0.5, 12, 'm'], ['len', L, 'Length', 2, 5, 0.1, 3, 'm'], ['w', W, 'Width', 2, 6, 0.1, 3.5, 'm'], ['period', 'Takt', 'Period', 3, 12, 0.5, 7, 's']] },
    lift: { de: 'Aufzug', en: 'Lift', icon: '⇕', p: [['dy', 'Höhe ±', 'Height ±', -8, 8, 0.5, 5, 'm'], ['size', 'Größe', 'Size', 2.5, 6, 0.1, 3.5, 'm'], ['period', 'Takt', 'Period', 3, 12, 0.5, 7, 's']] },
    slider: { de: 'Schiebeplatte', en: 'Slider', icon: '⇅', p: [['gap', 'Lücke', 'Gap', 4, 12, 0.5, 6, 'm'], ['len', L, 'Length', 2, 5, 0.1, 3, 'm'], ['w', W, 'Width', 2, 6, 0.1, 3, 'm'], ['side', 'Ausschlag', 'Swing', 1, 4, 0.1, 2, 'm'], ['period', 'Takt', 'Period', 3, 10, 0.5, 5, 's']] },
    diag: { de: 'Schräger Balken', en: 'Diagonal beam', icon: '⟋', p: [['len', L, 'Length', 4, 16, 0.5, 8, 'm'], ['side', 'Versatz', 'Offset', -4, 4, 0.5, 2, 'm'], ['w', W, 'Width', 0.6, 3, 0.1, 1.2, 'm']] },
    shift: { de: 'Versetzen', en: 'Shift', icon: '⇥', p: [['side', 'Seitlich', 'Sideways', -4, 4, 0.1, 1.6, 'm']] },
    gate: { de: 'Tor', en: 'Gate', icon: '◯', p: [] },
    tube: { de: 'Röhre', en: 'Tube', icon: '◎', p: [['len', L, 'Length', 4, 30, 1, 10, 'm'], ['d', 'Durchmesser', 'Diameter', 2.5, 6, 0.5, 3.5, 'm'], ['deg', 'Winkel', 'Angle', -85, 30, 5, 0, 'ang'], ['funnel', 'Trichter', 'Funnel', 0, 1, 1, 0, 'onoff'], ['curve', 'Kurve', 'Curve', -180, 180, 90, 0, 'curve']] },
    halfpipe: { de: 'Halfpipe', en: 'Half-pipe', icon: '◡', p: [['len', L, 'Length', 4, 30, 1, 12, 'm'], ['d', W, 'Width', 3, 12, 0.5, 6, 'm'], ['dy', 'Höhe ±', 'Height ±', -6, 6, 0.5, 0, 'm']] },
    sticky: { de: 'Klebefläche', en: 'Sticky pad', icon: '▩', p: [['len', L, 'Length', 2, 20, 1, 6, 'm'], ['w', W, 'Width', 1, 12, 0.5, 4, 'm'], ['dy', 'Höhe ±', 'Height ±', -4, 2, 0.1, 0, 'm']] },
  };
  const ORDER = ['plat', 'gap', 'beam', 'ramp', 'turn', 'gate', 'tube', 'halfpipe', 'sticky', 'stones', 'steps', 'hurdles', 'posts', 'pad', 'ferry', 'lift', 'slider', 'diag', 'shift'];

  const snap = (v, mn, mx, st) => {
    const x = Math.min(mx, Math.max(mn, Number(v)));
    return Number.isFinite(x) ? Math.round((x - mn) / st) * st + mn : mn;
  };
  const r2 = v => Math.round(v * 100) / 100;

  /** Baustein bereinigen: bekannter Typ, alle Werte in ihrem Bereich (fehlende = Standard). */
  function cleanStep(s) {
    if (!Array.isArray(s) || !SPEC[s[0]]) return null;
    const sp = SPEC[s[0]];
    return [s[0], ...sp.p.map((q, i) => r2(snap(s[i + 1] == null ? q[6] : s[i + 1], q[3], q[4], q[5])))];
  }
  function clean(t) {
    const steps = (Array.isArray(t && t.steps) ? t.steps : []).map(cleanStep).filter(Boolean).slice(0, MAX_STEPS);
    const name = String((t && t.name) || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    const id = t && typeof t.id === 'string' && /^u[a-z0-9]{4,12}$/.test(t.id) ? t.id : newId();
    return { id, name, steps };
  }
  const newId = () => 'u' + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  /** Kleine Prüfsumme der Bausteine: Fassung der Strecke (Geist und Bestzeit gelten je Fassung). */
  function rev(steps) {
    let h = 2166136261;
    for (const ch of JSON.stringify(steps)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return (h >>> 0) % 9000 + 1000;
  }
  const defaultSteps = () => [['plat', 8, 4, 0], ['gate'], ['ramp', 8, 2, 3], ['plat', 6, 4, 0], ['turn', 1, 6], ['gap', 2], ['plat', 8, 4, 0], ['gate']]
    .map(cleanStep);

  /**
   * Strecke aufbauen. Liefert die Karte wie die eingebauten (mode 'race', custom: true, level 'custom') und spans:
   * je Baustein [erster, letzter+1] Index seiner Quader (für die Hervorhebung im Editor).
   */
  function build(raw) {
    const t = clean(raw);
    const c = MAPS.course(0, 10, 0, 'N').start();
    const spans = [];
    for (const s of t.steps) {
      const from = c.boxes.length, a = s.slice(1);
      if (s[0] === 'turn') c.turn(a[0] < 0 ? 'links' : 'rechts', a[1]);
      else if (s[0] === 'plat') c.plat(a[0], a[1], a[2], undefined, a[3]);
      else if (s[0] === 'gate') c.gate();
      else c[s[0]](...a);
      spans.push([from, c.boxes.length]);
    }
    c.finish();
    MAPS.fit(c.boxes);
    const low = Math.min(...c.boxes.map(b => b.c[1] + b.h[1]));
    const name = t.name || 'Eigene Strecke';
    return {
      id: t.id, mode: 'race', custom: true, level: 'custom', rev: rev(t.steps),
      name: { de: name, en: t.name || 'Custom track' },
      boxes: c.boxes, spawns: c.spawns, gates: c.gates, startYaw: c.startYaw, killY: Math.min(-14, low - 14),
      spans, track: t,
    };
  }

  // ---------- Speichern im Browser ----------
  function all() {
    try {
      const a = JSON.parse(localStorage.getItem(KEY));
      return Array.isArray(a) ? a.map(clean) : [];
    } catch (_) { return []; }
  }
  const writeAll = a => localStorage.setItem(KEY, JSON.stringify(a));
  const get = id => all().find(t => t.id === id) || null;
  function save(t) {
    const c = clean(t), a = all(), i = a.findIndex(x => x.id === c.id);
    if (i >= 0) a[i] = c; else a.push(c);
    writeAll(a);
    return c;
  }
  function remove(id) { writeAll(all().filter(t => t.id !== id)); unregister(id); }

  // ---------- In die Kartenliste eintragen (vor dem Testgelände) ----------
  function unregister(id) {
    const i = MAPS.list.findIndex(m => m.custom && m.id === id);
    if (i >= 0) MAPS.list.splice(i, 1);
  }
  function register(t) {
    let d;
    try { d = build(t); } catch (e) { console.warn('Ballerfrens: eigene Strecke defekt', e); return null; }
    unregister(d.id);
    const ti = MAPS.list.findIndex(m => m.test);
    MAPS.list.splice(ti < 0 ? MAPS.list.length : ti, 0, d);
    return d;
  }
  /** Alle gespeicherten Strecken (neu) eintragen (eigene, im Browser; Online-Strecken danach mit syncOnline). */
  function sync() {
    for (const m of MAPS.list.filter(x => x.custom)) unregister(m.id);
    const defs = all().map(register).filter(Boolean);
    for (const d of defs) d.own = true;
    return defs;
  }

  /**
   * Streckenpool online eintragen (Zeilen von baller_track_list, neueste zuerst). Eigene Strecken aus dem Browser behalten
   * ihre Bausteine und bekommen nur die Online-Angaben; fremde werden nur für diese Sitzung eingetragen (remote).
   * online = { rev, author, authorMs, drivers } – Bestenliste und Geister online nur, wenn rev zur Fassung passt (live).
   */
  function syncOnline(rows) {
    for (const m of MAPS.list.filter(x => x.custom && (x.remote || x.guest))) unregister(m.id);
    for (const m of MAPS.list.filter(x => x.custom)) m.online = null;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || typeof r.id !== 'string' || !/^u[a-z0-9]{4,12}$/.test(r.id)) continue;
      const info = { rev: r.rev, author: String(r.author || '?'), authorMs: r.author_ms, drivers: Number(r.drivers) || 0 };
      const mine = MAPS.list.find(m => m.custom && m.own && m.id === r.id);
      if (mine) { mine.online = info; continue; }
      const d = register({ id: r.id, name: r.name, steps: r.steps });
      if (d) { d.remote = true; d.online = info; }
    }
  }
  /** Strecke steht in dieser Fassung online (Bestenliste und Geister gelten). */
  const live = d => !!(d && d.custom && d.online && d.online.rev === d.rev);

  // ---------- Teilen per Code ----------
  function encode(t) {
    const c = clean(t);
    const bytes = new TextEncoder().encode(JSON.stringify({ n: c.name, s: c.steps }));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return CODE_PREFIX + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  /** Code lesen; neue ID (eine geteilte Strecke wird eine eigene Kopie). null bei ungültigem Code. */
  function decode(code) {
    try {
      const m = /BF1\.([A-Za-z0-9_-]+)/.exec(String(code));
      if (!m) return null;
      const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
      const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0))));
      const t = clean({ name: o.n, steps: o.s });
      return t.steps.length ? t : null;
    } catch (_) { return null; }
  }

  return { SPEC, ORDER, MAX_STEPS, clean, cleanStep, newId, defaultSteps, build, all, get, save, remove, register, unregister, sync, syncOnline, live, encode, decode, rev };
})();

if (typeof module !== 'undefined') module.exports = Custom;
