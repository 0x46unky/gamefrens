// Gemeinsames für alle Brettspiele: Eine Partie ist nur die Liste der Züge (log), der Stand entsteht durch Nachspielen.
(root => {
  /** Stand nach allen Zügen oder null, wenn ein Zug nicht erlaubt ist. */
  function replay(gameId, log) {
    const g = Object.hasOwn(root.Games, gameId) ? root.Games[gameId] : null;
    if (!g || !Array.isArray(log) || log.length > 2000) return null;
    const s = g.create();
    for (const m of log) if (!g.apply(s, m)) return null;
    return s;
  }

  /** Zugliste, nachdem Spieler seat seinen letzten Zug (und alles danach) zurückgenommen hat; null, wenn er keinen hat. */
  function undoFor(gameId, log, seat) {
    const g = root.Games[gameId], s = g.create();
    let cut = -1, before = -1;
    log.forEach((m, i) => {
      // Mehrere Züge am Stück (Mühle und Wegnehmen) gelten als einer, außer das Spiel sagt single (Reversi: der andere setzt aus)
      if (s.turn === seat && (g.single || before !== seat)) cut = i;
      before = s.turn;
      g.apply(s, m);
    });
    return cut < 0 ? null : log.slice(0, cut);
  }

  root.Core = { replay, undoFor };
})(typeof self !== 'undefined' ? self : globalThis);
