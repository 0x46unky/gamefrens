// Gemeinsames für alle Brettspiele: Eine Partie ist nur die Liste der Züge (log), der Stand entsteht durch Nachspielen.
(root => {
  /** Tischbesetzung für Games[x].create: je Platz bot (0 oder Stärke) und anchor (Würfel-Festlegung, nur online). */
  const setup = (players, seed = '') => ({ seats: players.map(p => ({ bot: p.bot | 0, anchor: p.anchor || null })), seed });

  /** Stand nach allen Zügen oder null, wenn ein Zug nicht erlaubt ist. */
  function replay(gameId, log, table) {
    const g = Object.hasOwn(root.Games, gameId) ? root.Games[gameId] : null;
    if (!g || !Array.isArray(log) || log.length > 6000) return null;
    const s = g.create(table);
    for (const m of log) if (!g.apply(s, m)) return null;
    return s;
  }

  /** Zugliste, nachdem Spieler seat seinen letzten Zug (und alles danach) zurückgenommen hat; null, wenn es nicht geht. */
  function undoFor(gameId, log, seat, table) {
    const g = root.Games[gameId];
    if (g.noUndo) return null;                 // Würfelspiele: was gefallen ist, liegt
    const s = g.create(table);
    let cut = -1, before = -1;
    log.forEach((m, i) => {
      // Mehrere Züge am Stück (Mühle und Wegnehmen) gelten als einer, außer das Spiel sagt single (Reversi: der andere setzt aus)
      const swap = /^[bh]/.test(m);            // Computer springt ein oder geht: kein Zug
      if (!swap && s.turn === seat && (g.single || before !== seat)) cut = i;
      if (!swap) before = s.turn;
      g.apply(s, m);
    });
    return cut < 0 ? null : log.slice(0, cut);
  }

  // ---------- Faire Würfel ----------
  // SHA-256 selbst gerechnet, weil crypto.subtle nur asynchron arbeitet und das Nachspielen sofort fertig sein muss.
  const KS = [], H0 = [];
  for (let n = 2; KS.length < 64; n++) {
    let prime = true;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) prime = false;
    if (!prime) continue;
    const frac = x => ((x - Math.floor(x)) * 2 ** 32) | 0;
    if (H0.length < 8) H0.push(frac(Math.sqrt(n)));
    KS.push(frac(Math.cbrt(n)));
  }
  const W = new Int32Array(64);
  /** SHA-256 eines kurzen ASCII-Textes, gekürzt auf 16 Hex-Zeichen (64 Bit). */
  function hash(text) {
    const len = text.length, blocks = ((len + 8) >> 6) + 1, h = H0.slice();
    for (let b = 0; b < blocks; b++) {
      for (let i = 0; i < 16; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) { const at = b * 64 + i * 4 + k; w = w << 8 | (at < len ? text.charCodeAt(at) & 255 : at === len ? 128 : 0); }
        W[i] = b === blocks - 1 && i === 15 ? len * 8 : w;
      }
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        W[i] = W[i - 16] + W[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0;
      }
      let [a, c1, c2, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = k + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + KS[i] + W[i] | 0;
        const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & c1 ^ a & c2 ^ c1 & c2) | 0;
        k = g; g = f; f = e; e = d + t1 | 0; d = c2; c2 = c1; c1 = a; a = t1 + t2 | 0;
      }
      [a, c1, c2, d, e, f, g, k].forEach((v, i) => { h[i] = h[i] + v | 0; });
    }
    return h.slice(0, 2).map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const randomHex = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
  /**
   * Geheime Kette für die Würfe eines Spielers: jedes Glied ist die Prüfsumme des nächsten. Bekannt gegeben wird vorab nur
   * das letzte (anchor); für den n-ten Wurf deckt er at(n) auf. Aussuchen kann er nichts mehr, und alle können es nachprüfen.
   */
  function chain(length = 2000) {
    const c = [randomHex()];
    while (c.length <= length) c.push(hash(c[c.length - 1]));
    return { anchor: c[length], at: used => c[length - 1 - used] };
  }

  root.Core = { setup, replay, undoFor, hash, randomHex, chain };
})(typeof self !== 'undefined' ? self : globalThis);
