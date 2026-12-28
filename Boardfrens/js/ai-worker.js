// Computergegner rechnen hier, damit die Seite dabei flüssig bleibt.
importScripts(...['games/four.js', 'games/mill.js', 'games/reversi.js', 'games/draughts.js', 'games/chess.js', 'core.js'].map(f => f + self.location.search));
onmessage = e => {
  const { id, game, log, level } = e.data;
  postMessage({ id, move: Games[game].think(Core.replay(game, log), level) });
};
