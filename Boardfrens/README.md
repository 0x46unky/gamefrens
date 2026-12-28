# Boardfrens

Sammlung klassischer, gemeinfreier Brettspiele. Teil von [Gamefrens](../README.md); Versionen in [CHANGELOG.md](CHANGELOG.md).

| Spiel | Stand |
|---|---|
| Vier in einer Reihe | fertig |
| Mühle, Reversi, Dame, Schach, Ludo | geplant, in dieser Reihenfolge |

Namen: Spielregeln sind frei, manche Namen sind Marken. Deshalb „Vier in einer Reihe“ statt „4 gewinnt“, „Reversi“ statt
„Othello“, „Ludo“ statt „Mensch ärgere Dich nicht“. Bretter, Steine und Regeltexte sind eigene Entwürfe.

| Datei | Inhalt |
|---|---|
| `js/games/<spiel>.js` | Regeln und Computergegner; läuft im Browser, im Worker und in Node |
| `js/games/<spiel>-view.js` | Zeichnen, Zeiger und Tastatur für dieses Spiel |
| `js/core.js` | Partie nachspielen, Zug zurücknehmen (für alle Spiele) |
| `js/board.js` | Canvas, Eingabe, Spielsteine mit Augen |
| `js/ai-worker.js` | Computergegner im Hintergrund |
| `js/versus.js`, `js/realtime.js` | Online-Raum über Supabase Realtime (Broadcast, keine eigenen Tabellen) |
| `js/online.js` | gemeinsamer Gamefrens-Spieler |
| `js/app.js` | Menü, Lobby, Ablauf |

## Neues Spiel hinzufügen
Eine Partie ist nur eine **Liste von Zügen**; der Stand entsteht durch Nachspielen. Ein Zug ist eine Zahl oder ein Text.

1. `js/games/x.js`: `Games.x = { id, seats, create, legal, moves, apply, think }`. Der Stand braucht `turn` (Platz am Zug)
   und `result` (`null` oder `{ winner }`, `-1` = unentschieden).
2. `js/games/x-view.js`: `Views.x = { width, height, reset, animate, draw, pick, key, say }`.
3. Beide Dateien in `index.html` eintragen, die Regeln zusätzlich in `js/ai-worker.js`.
4. Texte `g_x`, `d_x`, `r_x` in `js/i18n.js`, Test in `test/`.

Test: `node test/four.test.js` (mit einer Zahl dahinter zusätzlich so viele Partien Schwer gegen Mittel).
