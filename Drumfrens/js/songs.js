// Lieder als Daten: Akkorde, Bass, Clavinet-Stabs, Melodie und Schlagzeugmuster je Abschnitt.
// Raster: 16 Sechzehntel je Takt, Swing verschiebt jede zweite Sechzehntel nach hinten.
// Schlagzeug-Zeichen – Spur h (Hi-Hat): x zu, o offen, c Becken · Spur s (Snare): x Schlag, g Ghost-Note,
// t/m/f Tom hoch/mittel/Stand-Tom · Spur k (Bassdrum): x · Zeile t (freiwillig): Toms zusätzlich zur Snare.
// Lieder mit lanes: 5 haben eigene Spuren für Tom (t, m) und Stand-Tom (f); sonst liegen Toms auf der Snare-Spur.
// Abschnitt: fill = Fill im letzten Takt (true = Muster F, sonst Mustername) · mid = Fill in jedem 4. Takt dazwischen.
// Bass: [Sechzehntel, Halbton über Akkordgrundton, Länge] · Stabs: [Sechzehntel, Länge] ·
// Die Fläche steigt in jedem Lied nach dem Abschnitt 'break' ein und bleibt bis zum Schluss.
// Melodie: 4-Takt-Phrase [Takt, Sechzehntel, Halbton über Grundton des Lieds, Länge].
const SONGS = (() => {
  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const QUAL = {
    '': [0, 4, 7], m: [0, 3, 7], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m9: [0, 3, 7, 10, 14],
    '9': [0, 4, 7, 10, 14], '7#9': [0, 4, 7, 10, 15], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9],
  };
  /** 'F#m9' → { root: 6, iv: [0, 3, 7, 10, 14] } */
  function chord(sym) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(sym);
    if (!m || !QUAL[m[3]]) throw new Error('Akkord? ' + sym);
    return { root: (NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12, iv: QUAL[m[3]], sym };
  }

  const END = { h: 'c...............', s: 'x...............', k: 'x...............' };

  const LIST = [
    {
      id: 'spotlight', title: { de: 'Rampenlicht', en: 'Spotlight' }, style: { de: 'Titelmusik', en: 'Title theme' },
      bpm: 108, swing: 0.08, key: 64, intro: true,
      drums: {
        I: { h: 'x.x.x.x.x.x.x.x.', s: '................', k: '................' },
        A: { h: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', k: 'x.....x...x.....' },
        B: { h: 'x.x.x.x.x.x.x.o.', s: '....x..g.g..x..g', k: 'x.....x..xx.....' },
        F: { h: 'x.x.x.x.........', s: '....x...ttmmffff', k: 'x.....x.........' },
        C: { h: 'c.....c.....x.x.', s: '......x.....x.x.', k: 'x.....x...x.....' },
      },
      bass: {
        a: [[0, 0, 3], [3, 12, 1], [6, 0, 1], [7, 10, 1], [8, 12, 2], [10, 7, 1], [11, 10, 1], [12, 0, 2], [14, 12, 1], [15, 10, 1]],
        b: [[0, 0, 4], [6, 0, 3], [10, 0, 2], [12, 7, 1], [14, 10, 2]],
      },
      stabs: { a: [[2, 1], [6, 1], [7, 1], [10, 1], [14, 1]], b: [[0, 4], [6, 2], [10, 2]] },
      lead: {
        a: [[0, 0, 7, 2], [0, 2, 10, 2], [0, 4, 12, 3], [0, 7, 10, 1], [0, 8, 7, 2], [0, 12, 5, 2], [0, 14, 7, 2],
          [1, 0, 3, 4], [1, 6, 5, 2], [1, 8, 3, 2], [1, 10, 0, 4],
          [2, 0, 7, 1], [2, 2, 7, 1], [2, 3, 10, 2], [2, 6, 12, 2], [2, 8, 15, 4], [2, 12, 14, 2], [2, 14, 12, 2],
          [3, 0, 10, 6], [3, 8, 7, 2], [3, 10, 5, 2], [3, 12, 3, 2], [3, 14, 2, 2]],
        b: [[0, 0, 12, 2], [0, 2, 15, 2], [0, 4, 17, 2], [0, 6, 15, 1], [0, 7, 12, 1], [0, 8, 10, 4], [0, 12, 12, 4],
          [1, 0, 7, 2], [1, 3, 10, 3], [1, 6, 12, 2], [1, 8, 10, 2], [1, 10, 7, 6],
          [2, 0, 12, 2], [2, 2, 15, 2], [2, 4, 19, 4], [2, 8, 17, 2], [2, 10, 15, 2], [2, 12, 17, 4],
          [3, 0, 15, 4], [3, 4, 12, 4], [3, 8, 10, 2], [3, 10, 7, 2], [3, 12, 12, 4]],
      },
      sections: [
        { name: 'intro', bars: 2, ch: ['Em9'], dr: 'I' },
        { name: 'groove', bars: 4, ch: ['Em9', 'A9'], dr: 'A', bass: 'a', stab: 'a' },
        { name: 'theme', bars: 8, ch: ['Em9', 'A9', 'Em9', 'A9', 'Cmaj7', 'B7#9', 'Em9', 'A9'], dr: 'B', bass: 'a', stab: 'a', lead: 'a', fill: true },
        { name: 'break', bars: 2, ch: ['Cmaj7', 'B7#9'], dr: 'C', bass: 'b', stab: 'b', fill: true },
        { name: 'theme2', bars: 8, ch: ['Em9', 'A9', 'Em9', 'A9', 'Cmaj7', 'B7#9', 'Em9', 'A9'], dr: 'B', bass: 'a', stab: 'a', lead: 'b', arp: true, fill: true },
        { name: 'end', bars: 1, ch: ['Em9'], dr: 'E', bass: 'end', stab: 'end' },
      ],
    },
    {
      id: 'pocket', title: { de: 'Pixel Pocket', en: 'Pixel Pocket' }, style: { de: 'Swing-Funk', en: 'Swing funk' },
      bpm: 96, swing: 0.16, key: 62,
      drums: {
        I: { h: 'x.x.x.x.x.x.x.x.', s: '................', k: 'x.......x.......' },
        A: { h: 'x.x.x.x.x.x.x.x.', s: '....x..g....x...', k: 'x..x......x.....' },
        B: { h: 'x.xxx.x.x.xxx.o.', s: '....x..g.g..x..g', k: 'x..x...xx.x.....' },
        F: { h: 'x.x.x.x.........', s: '....x.g.tt.mm.ff', k: 'x...........x...' },
        C: { h: 'c.......c.......', s: '...x..x....x..x.', k: 'x.....x.x.....x.' },
      },
      bass: {
        a: [[0, 0, 2], [2, 12, 1], [3, 0, 1], [6, 10, 1], [7, 12, 1], [8, 0, 2], [10, 0, 1], [11, 3, 1], [12, 5, 2], [14, 7, 1], [15, 10, 1]],
        c: [[0, 0, 3], [4, 12, 1], [6, 0, 2], [8, 7, 2], [10, 12, 1], [12, 0, 2], [14, 10, 2]],
        b: [[3, 0, 2], [6, 0, 2], [11, 12, 2], [14, 0, 2]],
      },
      stabs: { a: [[2, 1], [5, 1], [10, 1], [13, 1]], c: [[0, 2], [6, 2], [12, 1], [14, 1]], b: [[3, 2], [6, 2], [11, 2], [14, 2]] },
      lead: {
        a: [[0, 0, 12, 3], [0, 3, 10, 1], [0, 4, 7, 2], [0, 6, 5, 2], [0, 8, 7, 4], [0, 12, 3, 2], [0, 14, 5, 2],
          [1, 0, 7, 6], [1, 8, 10, 2], [1, 10, 12, 2], [1, 12, 14, 4],
          [2, 0, 15, 2], [2, 2, 14, 2], [2, 4, 12, 2], [2, 6, 10, 2], [2, 8, 12, 3], [2, 11, 10, 1], [2, 12, 7, 4],
          [3, 0, 9, 4], [3, 4, 7, 2], [3, 6, 5, 2], [3, 8, 2, 4], [3, 12, 0, 4]],
        b: [[0, 2, 7, 1], [0, 3, 10, 1], [0, 4, 12, 2], [0, 7, 12, 1], [0, 8, 15, 2], [0, 10, 12, 2], [0, 12, 10, 4],
          [1, 0, 12, 2], [1, 2, 10, 2], [1, 4, 7, 4], [1, 10, 5, 2], [1, 12, 7, 4],
          [2, 2, 7, 1], [2, 3, 10, 1], [2, 4, 12, 2], [2, 7, 14, 1], [2, 8, 17, 2], [2, 10, 15, 2], [2, 12, 14, 4],
          [3, 0, 12, 8], [3, 8, 10, 2], [3, 10, 7, 2], [3, 12, 5, 2], [3, 14, 3, 2]],
      },
      sections: [
        { name: 'intro', bars: 2, ch: ['Dm9', 'G9'], dr: 'I', bass: 'a' },
        { name: 'verse', bars: 8, ch: ['Dm9', 'G9'], dr: 'A', bass: 'a', stab: 'a', fill: true },
        { name: 'chorus', bars: 8, ch: ['Bbmaj7', 'A7#9', 'Dm9', 'G9'], dr: 'B', bass: 'c', stab: 'c', lead: 'a', fill: true },
        { name: 'break', bars: 4, ch: ['Bbmaj7', 'A7#9'], dr: 'C', bass: 'b', stab: 'b', fill: true },
        { name: 'verse2', bars: 8, ch: ['Dm9', 'G9'], dr: 'A', bass: 'a', stab: 'a', lead: 'b', fill: true },
        { name: 'chorus2', bars: 8, ch: ['Bbmaj7', 'A7#9', 'Dm9', 'G9'], dr: 'B', bass: 'c', stab: 'c', lead: 'a', arp: true, fill: true },
        { name: 'end', bars: 1, ch: ['Dm9'], dr: 'E', bass: 'end', stab: 'end' },
      ],
    },
    {
      id: 'strut', title: { de: 'Cartridge Strut', en: 'Cartridge Strut' }, style: { de: 'Sechzehntel-Funk', en: '16th-note funk' },
      bpm: 102, swing: 0, key: 69,
      drums: {
        I: { h: 'xxxxxxxxxxxxxxxx', s: '................', k: '................' },
        A: { h: 'xxxxxxxxxxxxxxxx', s: '....x.......x...', k: 'x.x.......x..x..' },
        B: { h: 'xxxxxxoxxxxxxxox', s: '....x..g.g..x...', k: 'x.x....x..x.....' },
        F: { h: 'xxxxxxxx........', s: '....x...tmtmffff', k: 'x.x.....x.......' },
        C: { h: '................', s: '..g.x.g...g.x...', k: 'x.....x..x......' },
      },
      bass: {
        a: [[0, 0, 1], [1, 0, 1], [3, 12, 1], [4, 0, 1], [6, 7, 1], [7, 10, 1], [8, 0, 2], [10, 12, 1], [11, 0, 1], [13, 10, 1], [14, 7, 1], [15, 3, 1]],
        b: [[0, 0, 1], [2, 12, 1], [3, 0, 1], [5, 3, 1], [6, 5, 1], [7, 6, 1], [8, 7, 2], [10, 12, 1], [12, 10, 1], [13, 7, 1], [14, 5, 1], [15, 3, 1]],
      },
      stabs: { a: [[0, 1], [3, 1], [6, 1], [8, 1], [11, 1], [14, 1]] },
      lead: {
        a: [[0, 0, 7, 2], [0, 2, 10, 2], [0, 4, 12, 2], [0, 6, 10, 1], [0, 7, 12, 1], [0, 8, 15, 4], [0, 12, 12, 2], [0, 14, 10, 2],
          [1, 0, 12, 4], [1, 4, 7, 4], [1, 8, 10, 2], [1, 10, 7, 2], [1, 12, 5, 4],
          [2, 0, 3, 2], [2, 2, 5, 2], [2, 4, 7, 2], [2, 6, 10, 2], [2, 8, 12, 2], [2, 10, 15, 2], [2, 12, 17, 4],
          [3, 0, 15, 3], [3, 3, 12, 3], [3, 6, 10, 2], [3, 8, 7, 8]],
        b: [[0, 0, 12, 1], [0, 1, 12, 1], [0, 2, 15, 2], [0, 6, 12, 2], [0, 8, 10, 2], [0, 10, 7, 2], [0, 12, 10, 4],
          [1, 0, 7, 8], [1, 10, 5, 2], [1, 12, 3, 2], [1, 14, 5, 2],
          [2, 0, 7, 2], [2, 3, 7, 1], [2, 4, 10, 2], [2, 6, 12, 2], [2, 8, 10, 4], [2, 12, 7, 4],
          [3, 0, 5, 4], [3, 4, 3, 4], [3, 8, 0, 8]],
      },
      sections: [
        { name: 'intro', bars: 2, ch: ['Am9'], dr: 'I', bass: 'a' },
        { name: 'verse', bars: 8, ch: ['Am9', 'D9'], dr: 'A', bass: 'a', stab: 'a', fill: true },
        { name: 'chorus', bars: 8, ch: ['Fmaj7', 'E7#9', 'Am9', 'Am9'], dr: 'B', bass: 'a', stab: 'a', lead: 'a', fill: true },
        { name: 'break', bars: 4, ch: ['Am9'], dr: 'C', bass: 'b', fill: true },
        { name: 'verse2', bars: 4, ch: ['Am9', 'D9'], dr: 'A', bass: 'a', stab: 'a', lead: 'b', fill: true },
        { name: 'chorus2', bars: 8, ch: ['Fmaj7', 'E7#9', 'Am9', 'Am9'], dr: 'B', bass: 'a', stab: 'a', lead: 'a', arp: true, fill: true },
        { name: 'end', bars: 1, ch: ['Am9'], dr: 'E', bass: 'end', stab: 'end' },
      ],
    },
    {
      id: 'disco', title: { de: 'Disco Bitwise', en: 'Disco Bitwise' }, style: { de: 'Disco', en: 'Disco' },
      bpm: 116, swing: 0, key: 66, lanes: 5, rev: 2,
      drums: {
        I: { h: '..o...o...o...o.', s: '................', k: 'x...x...x...x...' },
        A: { h: 'x.o.x.o.x.o.x.o.', s: '....x.......x...', k: 'x...x...x...x...' },
        B: { h: 'xxoxxxoxxxoxxxox', s: '....x.......x..g', k: 'x...x...x...x...' },
        C: { h: '..o...o...o...o.', s: '..........x.x.x.', t: 't..m..f.........', k: 'x.....x...x.....' },
        D: { h: 'x.o.x.o.x.o.x.o.', s: '....x.......x...', t: '..t....t..m...f.', k: 'x...x...x...x...' },
        K: { h: 'xxoxxxoxxxoxxxox', s: '....x.......x..g', t: '..t....m..f...f.', k: 'x...x...x...x...' },
        M: { h: 'x.o.x.o.x.o.....', s: '....x.......t.mf', k: 'x...x...x...x...' },
        N: { h: 'x.o.x.o.........', s: '....x...t.t.f.f.', k: 'x...x...x...x...' },
        F: { h: 'x.o.x.o.........', s: '....x...xxttmmff', k: 'x...x...x...x...' },
        G: { h: 'x.o.............', s: '....ttm.f.fxttff', k: 'x...x...x...x...' },
        H: { h: '................', s: 'x.xxttttmmmmffff', k: 'x...x...x...x...' },
      },
      bass: {
        a: [[0, 0, 1], [2, 12, 1], [4, 0, 1], [6, 12, 1], [8, 0, 1], [10, 12, 1], [12, 0, 1], [14, 12, 1], [15, 10, 1]],
        b: [[0, 0, 4], [6, 0, 2], [10, 7, 2], [14, 10, 2]],
      },
      stabs: { a: [[2, 1], [6, 1], [9, 1], [10, 1], [14, 1]], b: [[0, 3], [6, 2], [10, 2]] },
      lead: {
        a: [[0, 0, 7, 2], [0, 2, 9, 2], [0, 4, 10, 2], [0, 6, 12, 4], [0, 10, 10, 2], [0, 12, 9, 2], [0, 14, 7, 2],
          [1, 0, 5, 4], [1, 4, 3, 2], [1, 6, 5, 2], [1, 8, 7, 8],
          [2, 0, 12, 2], [2, 2, 14, 2], [2, 4, 15, 4], [2, 8, 14, 2], [2, 10, 12, 2], [2, 12, 10, 4],
          [3, 0, 12, 6], [3, 6, 10, 2], [3, 8, 9, 2], [3, 10, 7, 2], [3, 12, 3, 4]],
        b: [[0, 0, 19, 1], [0, 2, 19, 1], [0, 4, 17, 2], [0, 6, 15, 2], [0, 8, 14, 2], [0, 10, 15, 2], [0, 12, 12, 4],
          [1, 0, 10, 2], [1, 2, 12, 2], [1, 4, 14, 4], [1, 8, 12, 8],
          [2, 0, 19, 1], [2, 2, 19, 1], [2, 4, 22, 2], [2, 6, 19, 2], [2, 8, 17, 2], [2, 10, 19, 2], [2, 12, 15, 4],
          [3, 0, 14, 4], [3, 4, 12, 4], [3, 8, 10, 4], [3, 12, 7, 4]],
      },
      sections: [
        { name: 'intro', bars: 2, ch: ['F#m9', 'B9'], dr: 'I', bass: 'a' },
        { name: 'verse', bars: 8, ch: ['F#m9', 'B9'], dr: 'A', bass: 'a', stab: 'a', mid: 'M', fill: 'F' },
        { name: 'chorus', bars: 8, ch: ['Dmaj7', 'C#7#9', 'F#m9', 'B9'], dr: 'B', bass: 'a', stab: 'a', lead: 'a', mid: 'N', fill: 'G' },
        { name: 'break', bars: 4, ch: ['Dmaj7', 'C#7#9'], dr: 'C', bass: 'b', stab: 'b', fill: 'H' },
        { name: 'verse2', bars: 8, ch: ['F#m9', 'B9'], dr: 'D', bass: 'a', stab: 'a', lead: 'b', mid: 'M', fill: 'G' },
        { name: 'chorus2', bars: 8, ch: ['Dmaj7', 'C#7#9', 'F#m9', 'B9'], dr: 'K', bass: 'a', stab: 'a', lead: 'a', arp: true, mid: 'N', fill: 'H' },
        { name: 'end', bars: 1, ch: ['F#m9'], dr: 'E', bass: 'end', stab: 'end' },
      ],
    },
    {
      id: 'breakdown', title: { de: "MO's Breakdown", en: "MO's Breakdown" }, style: { de: 'Ghost-Notes & Breaks', en: 'Ghost notes & breaks' },
      bpm: 110, swing: 0.1, key: 67, lanes: 5, rev: 2,
      drums: {
        I: { h: 'x.x.x.x.x.x.x.x.', s: '..g...g...g...g.', k: 'x.........x.....' },
        A: { h: 'x.xxx.x.x.xxx.x.', s: '....x..g.g.gx...', k: 'x.x....x..x..x..' },
        B: { h: 'x.x.x.o.x.x.x.o.', s: '.g..x..g.g..x.gg', k: 'x.x...x...xx....' },
        C: { h: 'c.....c.....c...', s: '...g..x..g..x.gx', t: '........t.m...f.', k: 'x..x..x...x.....' },
        D: { h: 'x.xxx.x.x.xxx.x.', s: '....x..g.g.gx...', t: '..t.......m...f.', k: 'x.x....x..x..x..' },
        K: { h: 'x.x.x.o.x.x.x.o.', s: '.g..x..g.g..x.gg', t: '..t...m....f....', k: 'x.x...x...xx....' },
        M: { h: 'x.xxx.x.x.......', s: '....x..g.gtt.mff', k: 'x.x....x..x.....' },
        N: { h: 'x.x.x.o.........', s: '.g..x..gt.mmf.ff', k: 'x.x...x...x.....' },
        F: { h: 'x.x.x.x.........', s: '.g..x.gxttmmfxff', k: 'x.x.....x...x...' },
        G: { h: 'x...............', s: '..xtx.tmx.mfx.ff', k: 'x....x...x...x..' },
        H: { h: '................', s: 'xgttxgmmxgfftmff', k: 'x...x...x...x...' },
      },
      bass: {
        a: [[0, 0, 2], [3, 0, 1], [4, 12, 1], [6, 10, 1], [7, 0, 1], [9, 3, 1], [10, 5, 1], [11, 6, 1], [12, 7, 2], [14, 12, 1], [15, 10, 1]],
        b: [[0, 0, 2], [3, 0, 2], [6, 0, 2], [10, 12, 1], [12, 0, 2]],
      },
      stabs: { a: [[1, 1], [4, 1], [7, 1], [9, 1], [12, 1], [15, 1]], b: [[0, 2], [3, 2], [6, 3], [12, 2]] },
      lead: {
        a: [[0, 0, 10, 2], [0, 2, 12, 2], [0, 4, 15, 3], [0, 7, 12, 1], [0, 8, 10, 2], [0, 10, 7, 2], [0, 12, 10, 4],
          [1, 0, 9, 2], [1, 2, 7, 2], [1, 4, 5, 4], [1, 8, 7, 4], [1, 12, 2, 4],
          [2, 0, 3, 2], [2, 2, 5, 2], [2, 4, 7, 2], [2, 6, 10, 2], [2, 8, 12, 2], [2, 10, 15, 2], [2, 12, 17, 2], [2, 14, 15, 2],
          [3, 0, 14, 8], [3, 8, 12, 2], [3, 10, 10, 2], [3, 12, 12, 4]],
        b: [[0, 0, 7, 1], [0, 1, 10, 1], [0, 2, 12, 4], [0, 6, 10, 2], [0, 8, 7, 4], [0, 12, 5, 2], [0, 14, 3, 2],
          [1, 0, 5, 8], [1, 8, 0, 2], [1, 10, 3, 2], [1, 12, 5, 4],
          [2, 0, 7, 1], [2, 1, 10, 1], [2, 2, 12, 4], [2, 6, 15, 2], [2, 8, 17, 4], [2, 12, 19, 4],
          [3, 0, 17, 4], [3, 4, 15, 4], [3, 8, 12, 8]],
      },
      sections: [
        { name: 'intro', bars: 2, ch: ['Gm7', 'C9'], dr: 'I', bass: 'a' },
        { name: 'verse', bars: 8, ch: ['Gm7', 'C9'], dr: 'A', bass: 'a', stab: 'a', mid: 'M', fill: 'F' },
        { name: 'chorus', bars: 8, ch: ['Ebmaj7', 'D7#9', 'Gm7', 'C9'], dr: 'B', bass: 'a', stab: 'a', lead: 'a', mid: 'N', fill: 'G' },
        { name: 'break', bars: 4, ch: ['Ebmaj7', 'D7#9'], dr: 'C', bass: 'b', stab: 'b', fill: 'H' },
        { name: 'verse2', bars: 8, ch: ['Gm7', 'C9'], dr: 'D', bass: 'a', stab: 'a', lead: 'b', mid: 'M', fill: 'G' },
        { name: 'chorus2', bars: 8, ch: ['Ebmaj7', 'D7#9', 'Gm7', 'C9'], dr: 'K', bass: 'a', stab: 'a', lead: 'a', arp: true, mid: 'N', fill: 'H' },
        { name: 'end', bars: 1, ch: ['Gm7'], dr: 'E', bass: 'end', stab: 'end' },
      ],
    },
  ];

  // Muster prüfen (16 Zeichen, erlaubte Zeichen)
  const OK = { h: /^[.xoc]{16}$/, s: /^[.xgtmf]{16}$/, k: /^[.x]{16}$/, t: /^[.tmf]{16}$/ };
  for (const s of LIST) for (const [n, p] of Object.entries(s.drums)) for (const l of 'hskt') {
    if (l === 't' && !p.t) continue;
    if (!OK[l].test(p[l])) throw new Error(`Muster ${s.id}.${n}.${l}: ${p[l]}`);
  }

  const cache = new Map();
  /** Alle Takte eines Lieds mit Akkord, Schlagzeug (inkl. Fill und Becken am Abschnittsanfang), Bass, Stabs, Melodie. */
  function bars(song) {
    if (cache.has(song)) return cache.get(song);
    const out = [], brk = song.sections.findIndex(s => s.name === 'break');
    song.sections.forEach((sec, si) => {
      for (let b = 0; b < sec.bars; b++) {
        const last = b === sec.bars - 1;
        const fill = last ? sec.fill : b % 4 === 3 && sec.mid;
        let dr = sec.dr === 'E' ? END : song.drums[fill ? (fill === true ? 'F' : fill) : sec.dr];
        if ((b === 0 ? si > 0 : sec.mid && b % 4 === 0) && sec.dr !== 'E' && sec.dr !== 'I' && dr.h[0] !== 'c') dr = { ...dr, h: 'c' + dr.h.slice(1) };
        const ch = chord(sec.ch[b % sec.ch.length]);
        const lead = sec.lead ? song.lead[sec.lead].filter(n => n[0] === b % 4) : [];
        out.push({
          sec: si, name: sec.name, bar: b, chord: ch, drums: dr,
          bass: sec.bass === 'end' ? [[0, 0, 12]] : sec.bass ? song.bass[sec.bass] : null,
          stab: sec.stab === 'end' ? [[0, 12]] : sec.stab ? song.stabs[sec.stab] : null,
          lead, arp: !!sec.arp, pad: brk >= 0 && si > brk, end: sec.dr === 'E',
        });
      }
    });
    cache.set(song, out);
    return out;
  }
  const stepDur = song => 60 / song.bpm / 4;
  /** Zeit der i-ten Sechzehntel ab Liedbeginn (mit Swing). */
  const stepTime = (song, i) => i * stepDur(song) + (i % 2 ? song.swing * stepDur(song) : 0);
  /** Gesamtlänge in Sekunden (bis zum Ende des letzten Takts). */
  const length = song => bars(song).length * 16 * stepDur(song);
  const get = id => LIST.find(s => s.id === id) || LIST[0];

  return { LIST, get, bars, chord, stepDur, stepTime, length };
})();
if (typeof module !== 'undefined') module.exports = SONGS;
