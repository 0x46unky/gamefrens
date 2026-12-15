// Karten: schwebende Plattformen aus Quadern und Rampen über einem Abgrund.
// Maße in Metern, y zeigt nach oben. Ein Ball hat 0,5 m Radius und springt etwa 1,8 m hoch.
const MAPS = (() => {
  const C = {
    center: '#8f80c4', north: '#5fb3a6', east: '#c48fb8', south: '#d0a865', west: '#7d9fd6',
    tower: '#a9bd6a', ramp: '#a99bd8', stone: '#e08a7a', wall: '#6b5b9e', pad: '#ffd84a',
  };

  /** Flache Plattform: Mitte (cx, cz), Oberkante top, halbe Breite hx/hz. */
  const plat = (cx, top, cz, hx, hz, col, thick = 1.2) =>
    ({ c: [cx, top - thick / 2, cz], h: [hx, thick / 2, hz], yaw: 0, pitch: 0, col });

  /** Quader von Unterkante bis Oberkante (Mauer, Podest). */
  const block = (cx, bottom, top, cz, hx, hz, col) =>
    ({ c: [cx, (top + bottom) / 2, cz], h: [hx, (top - bottom) / 2, hz], yaw: 0, pitch: 0, col });

  /** Rampe: Oberseite läuft von a nach b (je [x, y, z]), Breite w. */
  function ramp(a, b, w, col, thick = 0.6) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const flat = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, flat);
    const len = Math.hypot(flat, dy);
    // Oberseite durch die Mitte von a–b: Mitte um halbe Dicke entlang der gekippten Normale absenken
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const n = [-sy * sp, cp, -cy * sp];
    const t = thick / 2;
    return {
      c: [(a[0] + b[0]) / 2 - n[0] * t, (a[1] + b[1]) / 2 - n[1] * t, (a[2] + b[2]) / 2 - n[2] * t],
      h: [w / 2, t, len / 2 + 0.3], yaw, pitch, col,
    };
  }

  /** Sprungfeld: flache Scheibe auf einer Fläche (top), schleudert Bälle nach oben. */
  const pad = (cx, top, cz) => ({ ...block(cx, top - 0.2, top + 0.12, cz, 0.9, 0.9, C.pad), pad: true });

  const park = {
    id: 'park', mode: 'battle',
    name: { de: 'Wolkenpark', en: 'Cloud park' },
    boxes: [
      // Mitte mit Podest und zwei niedrigen Deckungsmauern
      plat(0, 0, 0, 7, 7, C.center, 1.6),
      block(0, 0, 1.1, 0, 2, 2, C.wall),
      block(-4.2, 0, 1.0, -1.5, 0.3, 1.6, C.wall),
      block(4.2, 0, 1.0, 1.5, 0.3, 1.6, C.wall),
      pad(0, 0, 5.4),
      // Osten: Brücke zur Insel, Sprungfeld hinauf zum Turm
      plat(10, 0, 0, 3.2, 1.0, C.ramp, 0.6),
      plat(17, 0, 0, 4, 4, C.east, 1.4),
      pad(17, 0, -2.4),
      plat(17, 6, -10.5, 2.6, 2.6, C.tower, 1.0),
      ramp([15, 6, -12], [4.2, 3, -17.5], 1.5, C.ramp),
      // Westen: Trittsteine, Insel, Treppe aus schwebenden Blöcken nach Nordwest
      plat(-9.2, 0.4, 0.6, 0.75, 0.75, C.stone, 0.8),
      plat(-12.4, 0.8, -0.4, 0.75, 0.75, C.stone, 0.8),
      plat(-18, 1.2, 0, 4, 4, C.west, 1.4),
      plat(-18, 2.3, -6, 1.1, 1.0, C.stone, 0.8),
      plat(-16.8, 3.4, -9.1, 1.1, 1.0, C.stone, 0.8),
      plat(-17, 4.5, -15, 3, 3, C.tower, 1.0),
      ramp([-14.2, 4.5, -15.5], [-4.2, 3, -17], 1.6, C.ramp),
      // Norden: Rampe von der Mitte hinauf, Insel mit Mauer
      ramp([0, 0, -6.8], [0, 3, -14.2], 3, C.ramp),
      plat(0, 3, -18, 4, 4, C.north, 1.4),
      block(0, 3, 4.1, -20.5, 2.2, 0.3, C.wall),
      // Süden: hoch über das Sprungfeld, lange Rampe hinunter zur Ostinsel
      plat(0, 3, 18, 4, 4, C.south, 1.4),
      block(-2, 3, 4.2, 18, 0.3, 1.5, C.wall),
      ramp([4.2, 3, 16.5], [14.2, 0, 3.6], 2, C.ramp),
      // Südwest: kleine Aussichtsplattform, von der Südinsel und der Westinsel erreichbar
      plat(-11, 1.8, 15, 2.2, 2.2, C.stone, 0.8),
      plat(-15.5, 1.5, 8, 1.0, 1.0, C.stone, 0.8),
    ],
    // Startpunkte (Mittelpunkt des Balls)
    spawns: [
      [-4.5, 0.6, -4.5], [4.5, 0.6, 4.5], [4.5, 0.6, -4.5], [-4.5, 0.6, 4.5],
      [17, 0.6, 2], [-18, 1.8, 2], [0, 3.6, -16.5], [0, 3.6, 19.5],
    ],
    killY: -18,
  };

  // ---------- Kampf: Kraterring ----------
  // Acht Plattformen im Kreis (abwechselnd hoch/tief) mit schmalen Brücken, vier Rampen hinab zur Mittelinsel,
  // von dort ein Sprungfeld hinauf zur Aussichtsplattform.
  const crater = (() => {
    const R = 14, boxes = [], spawns = [];
    const pos = (k, r) => [Math.sin(k * Math.PI / 4) * r, Math.cos(k * Math.PI / 4) * r];
    const top = k => (k % 2 ? 1.2 : 0);
    const cols = [C.north, C.east, C.south, C.west];
    for (let k = 0; k < 8; k++) {
      const [x, z] = pos(k, R);
      boxes.push({ ...plat(x, top(k), z, 3.4, 3.4, cols[k % 4]), yaw: k * Math.PI / 4 });
      spawns.push([x, top(k) + 0.6, z]);
      if (k % 2) {
        // kleine Deckung auf den hohen Plattformen
        const [bx, bz] = pos(k, R + 1.8);
        boxes.push({ ...block(bx, top(k), top(k) + 1, bz, 1.4, 0.3, C.wall), yaw: k * Math.PI / 4 });
      }
      // Brücke zur nächsten Plattform
      const k2 = (k + 1) % 8;
      const a = pos(k + 0.32, R), b = pos(k + 0.68, R);
      boxes.push(ramp([a[0], top(k), a[1]], [b[0], top(k2), b[1]], 1.6, C.ramp));
      // Rampen zur Mitte von den tiefen Plattformen
      if (k % 2 === 0) {
        const o = pos(k, R - 3.2), i = pos(k, 3.6);
        boxes.push(ramp([o[0], 0, o[1]], [i[0], -1, i[1]], 2.2, C.ramp));
      }
    }
    boxes.push(plat(0, -1, 0, 4, 4, C.center, 1.6));
    boxes.push(pad(2.3, -1, 2.3));
    boxes.push(plat(-2, 5, -2, 2.5, 2.5, C.tower, 1.0));
    return {
      id: 'crater', mode: 'battle',
      name: { de: 'Kraterring', en: 'Crater ring' },
      boxes, spawns, killY: -18,
    };
  })();

  /** Tor (Checkpoint) über einer Fläche: Mitte des Rings, Blickrichtung (yaw) und Neustartpunkt. */
  const gate = (x, top, z, yaw, r = 2.4) => ({ p: [x, top + 1.7, z], yaw, r, spawn: [x, top + 0.6, z] });

  // ---------- Rennen: Himmelspfad ----------
  // Lange, gerade Strecke nach Norden: Brücke, Trittsteine, Rampe, Balken, Sprungfeld, Lücken, Zielrampe.
  const skypath = {
    id: 'skypath', mode: 'race',
    name: { de: 'Himmelspfad', en: 'Sky path' },
    boxes: [
      plat(0, 0, 0, 5, 4, C.center, 1.6),
      plat(0, 0, -9, 2, 5, C.ramp, 0.6),
      plat(0, 0, -18, 4, 4, C.north, 1.4),
      block(-1.8, 0, 1, -16.5, 2.2, 0.3, C.wall),
      block(1.8, 0, 1, -19.5, 2.2, 0.3, C.wall),
      plat(-1.5, 0.6, -25, 1.2, 1.2, C.stone, 0.8),
      plat(0.5, 1.2, -28.7, 1.2, 1.2, C.stone, 0.8),
      plat(-1, 1.8, -32.4, 1.2, 1.2, C.stone, 0.8),
      plat(0, 2.4, -37.5, 4, 3, C.east, 1.4),
      ramp([4, 2.4, -38], [12, 0, -38], 3, C.ramp),
      plat(15, 0, -38, 3, 4, C.south, 1.4),
      plat(15, 0, -48, 0.7, 6, C.stone, 0.6),
      plat(15, 0, -58, 3.5, 4, C.west, 1.4),
      pad(15, 0, -60.5),
      plat(15, 6, -70, 3, 3, C.tower, 1.0),
      ramp([12.2, 6, -70], [2, 3, -70], 2.5, C.ramp),
      plat(-1, 3, -70, 3, 3, C.north, 1.2),
      plat(-1, 3, -77.5, 2, 2, C.stone, 0.8),
      plat(-1, 4, -83.5, 2, 2, C.stone, 0.8),
      ramp([-1, 4, -85.3], [-1, 6, -93.2], 3, C.ramp),
      plat(-1, 6, -97, 4, 4, C.south, 1.4),
    ],
    spawns: [-1.6, -0.55, 0.55, 1.6].flatMap(x => [[x, 0.6, 1], [x, 0.6, 2.5]]),
    startYaw: Math.PI,
    gates: [
      gate(0, 0, -18, Math.PI),
      gate(0, 2.4, -37.5, Math.PI),
      gate(15, 0, -56.5, Math.PI),
      gate(-1, 3, -70, Math.PI),
      gate(-1, 6, -98, Math.PI, 2.8),
    ],
    killY: -14,
  };

  // ---------- Rennen: Turmlauf ----------
  // Zwei Runden spiralförmig um einen Turm hinauf, jeder Sprung 0,8 m höher; oben auf dem Turm ist das Ziel.
  const tower = (() => {
    const boxes = [], R = 8, STEP = Math.PI / 6, DY = 0.8, N = 24;
    const cols = [C.north, C.east, C.south, C.west, C.stone, C.tower];
    const at = i => [Math.sin(i * STEP) * R, Math.cos(i * STEP) * R];
    const tangent = i => Math.atan2(Math.cos(i * STEP), -Math.sin(i * STEP));
    boxes.push(plat(0, 0, 8.5, 3, 2.5, C.center, 1.4));
    const gates = [];
    for (let i = 1; i <= N; i++) {
      const [x, z] = at(i);
      const big = i % 6 === 0;
      boxes.push({ ...plat(x, i * DY, z, big ? 1.9 : 1.3, big ? 1.9 : 1.3, cols[Math.floor(i / 2) % cols.length], 0.8), yaw: i * STEP });
      if (big && i < N) gates.push(gate(x, i * DY, z, tangent(i)));
    }
    const topY = N * DY + 0.8;
    boxes.push(block(0, -8, topY, 0, 3.6, 3.6, C.wall));
    const [lx, lz] = at(N);
    boxes.push(ramp([lx, N * DY, lz - 1.2], [0, topY, 3.2], 2.4, C.ramp));
    gates.push(gate(0, topY, 0, Math.PI, 2.8));
    return {
      id: 'tower', mode: 'race',
      name: { de: 'Turmlauf', en: 'Tower run' },
      boxes,
      spawns: [-2, -0.7, 0.7, 2].flatMap(x => [[x, 0.6, 7.6], [x, 0.6, 9.6]]),
      gates, killY: -14, startYaw: Math.PI / 2 + 0.35,
    };
  })();

  // ---------- Kampf: Säulenwald ----------
  // Vier Felder mit Spalten dazwischen (vier schmale Brücken), Säulen in drei Höhen als Deckung,
  // zwei Sprungfelder hinauf zum Hochsitz über der Mitte.
  const pillars = (() => {
    const boxes = [];
    const cols = [C.north, C.east, C.south, C.west];
    let q = 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        boxes.push(plat(sx * 8.5, 0, sz * 8.5, 7.5, 7.5, cols[q++], 1.6));
        // Säulen: niedrig (überspringbar), mittel, hoch (nur Deckung)
        boxes.push(block(sx * 5, 0, 1.0, sz * 5, 0.8, 0.8, C.stone));
        boxes.push(block(sx * 12, 0, 1.6, sz * 5.5, 1, 1, C.wall));
        boxes.push(block(sx * 6, 0, 3.2, sz * 12, 1.2, 1.2, C.tower));
        boxes.push(block(sx * 12.5, 0, 1.0, sz * 12.5, 0.8, 0.8, C.stone));
        boxes.push(block(sx * 9.5, 0, 0.8, sz * 9, 0.3, 1.6, C.wall));
      }
    }
    // Brücken über die Spalten
    for (const s of [-1, 1]) {
      boxes.push(plat(0, 0, s * 8.5, 1.4, 1.6, C.ramp, 0.6));
      boxes.push(plat(s * 8.5, 0, 0, 1.6, 1.4, C.ramp, 0.6));
    }
    boxes.push(pad(3.6, 0, 3.6), pad(-3.6, 0, -3.6));
    boxes.push(plat(0, 4.5, 0, 2, 2, C.center, 0.8));
    return {
      id: 'pillars', mode: 'battle',
      name: { de: 'Säulenwald', en: 'Pillar forest' },
      boxes,
      spawns: [[8.5, 0.6, 2.5], [-8.5, 0.6, -2.5], [2.5, 0.6, -8.5], [-2.5, 0.6, 8.5],
        [14.5, 0.6, -9], [-14.5, 0.6, 9], [9, 0.6, 14.5], [-9, 0.6, -14.5]],
      killY: -18,
    };
  })();

  // ---------- Kampf: Inselreich ----------
  // Mittelinsel und ein Ring aus sechs Inseln, nur über Trittsteine verbunden – jeder Weg ist ein Sprung.
  const islands = (() => {
    const boxes = [], spawns = [];
    const cols = [C.north, C.east, C.south, C.west, C.tower, C.stone];
    const R = 12;
    const at = (k, r) => [Math.sin(k * Math.PI / 3) * r, Math.cos(k * Math.PI / 3) * r];
    const top = k => (k % 2 ? 0.8 : 0);
    boxes.push(plat(0, 0, 0, 4, 4, C.center, 1.6));
    boxes.push(block(0, 0, 1.2, 0, 1.2, 1.2, C.wall));
    for (let k = 0; k < 6; k++) {
      const [x, z] = at(k, R);
      boxes.push({ ...plat(x, top(k), z, 2.6, 2.6, cols[k], 1.2), yaw: k * Math.PI / 3 });
      spawns.push([x, top(k) + 0.6, z]);
      // Stein zwischen Mitte und Insel
      const [sx, sz] = at(k, 6.8);
      boxes.push(plat(sx, top(k) / 2, sz, 0.9, 0.9, C.ramp, 0.8));
      // zwei Steine zur Nachbarinsel
      const [x2, z2] = at(k + 1, R);
      for (const f of [1 / 3, 2 / 3]) {
        boxes.push(plat(x + (x2 - x) * f, top(k) + (top(k + 1) - top(k)) * f, z + (z2 - z) * f, 0.9, 0.9, C.stone, 0.8));
      }
    }
    boxes.push(pad(-2.8, 0, 2.8));
    boxes.push(plat(-3.5, 5, -3.5, 1.8, 1.8, C.tower, 0.8));
    spawns.push([2.5, 0.6, 2.5], [-2.5, 0.6, -2.5]);
    return {
      id: 'islands', mode: 'battle',
      name: { de: 'Inselreich', en: 'Island realm' },
      boxes, spawns, killY: -18,
    };
  })();

  // ---------- Rennen: Zickzack ----------
  // Zwei Rampen im Zickzack hinauf, Brücke mit drei Mauerhürden (drüberhüpfen), Abstieg über Steine,
  // Sprungfeld über die große Lücke, Treppe hinauf ins Ziel.
  const zigzag = {
    id: 'zigzag', mode: 'race',
    name: { de: 'Zickzack', en: 'Zigzag' },
    boxes: [
      plat(0, 0, 0, 4, 3, C.center, 1.6),
      ramp([2, 0, -2.6], [8, 2, -10.5], 3, C.ramp),
      plat(9, 2, -12, 2.5, 2.5, C.east, 1.2),
      ramp([7.5, 2, -13.5], [-3, 4, -20], 3, C.ramp),
      plat(-5, 4, -21, 2.5, 2.5, C.north, 1.2),
      plat(-5, 4, -32, 2.1, 8.5, C.ramp, 0.6),
      block(-5, 4, 4.7, -27, 2.1, 0.25, C.wall),
      block(-5, 4, 4.7, -32, 2.1, 0.25, C.wall),
      block(-5, 4, 4.7, -37, 2.1, 0.25, C.wall),
      plat(-5, 4, -44, 3, 3, C.west, 1.2),
      plat(0, 3, -46, 1.2, 1.2, C.stone, 0.8),
      plat(3.5, 2, -48, 1.2, 1.2, C.stone, 0.8),
      plat(7, 1, -50, 1.2, 1.2, C.stone, 0.8),
      plat(12, 0, -52, 3, 3, C.south, 1.4),
      pad(12, 0, -54),
      plat(12, 4, -63, 3, 3, C.tower, 1.0),
      plat(7.5, 5, -68, 1.5, 1.5, C.stone, 0.8),
      plat(4.5, 6, -70, 1.5, 1.5, C.stone, 0.8),
      plat(1.5, 7, -72.5, 1.5, 1.5, C.stone, 0.8),
      plat(-2.5, 7, -76, 3, 3, C.south, 1.2),
    ],
    spawns: [-1.6, -0.55, 0.55, 1.6].flatMap(x => [[x, 0.6, 0.6], [x, 0.6, 2]]),
    startYaw: Math.PI * 0.85,
    gates: [
      gate(-5, 4, -21, Math.PI),
      gate(-5, 4, -44, Math.PI),
      gate(12, 4, -63, Math.PI),
      gate(-2.5, 7, -77, Math.PI, 2.8),
    ],
    killY: -14,
  };

  // ---------- Rennen: Wellenbahn ----------
  // Achterbahn aus Rampen auf und ab, Lücken an Kuppen und Tälern – wer Schwung mitnimmt, ist schneller.
  const waves = {
    id: 'waves', mode: 'race',
    name: { de: 'Wellenbahn', en: 'Wave track' },
    boxes: [
      plat(0, 0, 0, 3, 3, C.center, 1.6),
      ramp([0, 0, -2.8], [0, 2.5, -11.2], 4, C.ramp),
      plat(0, 2.5, -13, 2, 2, C.north, 1.0),
      ramp([0, 2.5, -14.8], [0, 0, -23.2], 4, C.ramp),
      plat(0, 0, -25, 2, 2, C.east, 1.0),
      plat(0, 0, -31, 2, 2, C.stone, 1.0),
      ramp([0, 0, -32.8], [0, 3, -41.2], 4, C.ramp),
      plat(0, 3, -43, 2, 2, C.tower, 1.0),
      plat(0, 1.5, -49, 2, 2, C.stone, 1.0),
      ramp([0, 1.5, -50.8], [0, 0, -57.2], 4, C.ramp),
      plat(0, 0, -60, 3, 3, C.south, 1.4),
      ramp([2.8, 0, -60], [11.2, 2.5, -60], 4, C.ramp),
      plat(13, 2.5, -60, 2, 2, C.north, 1.0),
      ramp([14.8, 2.5, -60], [23.2, 0, -60], 4, C.ramp),
      plat(26, 0, -60, 3, 3, C.west, 1.4),
      plat(26, 0, -68, 2, 4, C.stone, 1.0),
      plat(26, 0, -77.5, 2, 3, C.stone, 1.0),
      plat(26, 0, -85, 2, 2.5, C.stone, 1.0),
      ramp([26, 0, -87.3], [26, 4, -96.8], 4, C.ramp),
      plat(26, 4, -100.5, 3.5, 3.5, C.south, 1.4),
    ],
    spawns: [-1.6, -0.55, 0.55, 1.6].flatMap(x => [[x, 0.6, 0.6], [x, 0.6, 2]]),
    startYaw: Math.PI,
    gates: [
      gate(0, 3, -43, Math.PI),
      gate(26, 0, -60, Math.PI / 2),
      gate(26, 0, -85, Math.PI),
      gate(26, 4, -101.5, Math.PI, 2.8),
    ],
    killY: -14,
  };

  const list = [park, crater, pillars, islands, skypath, tower, zigzag, waves];
  return { list, byId: id => list.find(m => m.id === id) || park, forMode: mode => list.filter(m => m.mode === mode) };
})();

if (typeof module !== 'undefined') module.exports = MAPS;
