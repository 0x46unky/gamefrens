// Computergegner rechnen hier, damit die Seite dabei flüssig bleibt.
importScripts('games/four.js' + self.location.search, 'games/mill.js' + self.location.search, 'core.js' + self.location.search);
onmessage = e => {
  const { id, game, log, level } = e.data;
  postMessage({ id, move: Games[game].think(Core.replay(game, log), level) });
};
