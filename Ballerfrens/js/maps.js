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
    id: 'park',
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

  return { park, list: [park], byId: id => [park].find(m => m.id === id) || park };
})();

if (typeof module !== 'undefined') module.exports = MAPS;
