// Computergegner rechnen hier, damit die Seite dabei flüssig bleibt.
importScripts(...['games/four.js', 'games/mill.js', 'games/reversi.js', 'games/draughts.js', 'games/chess.js', 'games/ludo.js', 'games/boxes.js', 'core.js'].map(f => f + self.location.search));
onmessage = e => {
  const { id, game, log, level, table } = e.data;
  postMessage({ id, move: Games[game].think(Core.replay(game, log, table), level) });
};
