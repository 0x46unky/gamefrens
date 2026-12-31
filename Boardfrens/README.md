# Boardfrens

Sammlung klassischer, gemeinfreier Brettspiele. Teil von [Gamefrens](../README.md); Versionen in [CHANGELOG.md](CHANGELOG.md).

| Spiel | Stand |
|---|---|
| Vier in einer Reihe | fertig |
| Mühle | fertig |
| Reversi | fertig |
| Dame | fertig, deutsche Regeln: Schlagzwang mit freier Wahl, Steine schlagen nur vorwärts, Dame springt beliebig weit und setzt direkt dahinter auf |
| Schach | fertig, alle offiziellen Regeln; dreifache Wiederholung und 50 Züge beenden die Partie von selbst |
| Ludo | fertig, 2–4 Spieler, freie Plätze spielt der Computer |
| Käsekästchen | fertig, 2–4 Spieler, 5 × 5 Kästchen; zu zweit nie unentschieden, sonst ist ein geteilter Sieg möglich |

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
| `../shared/matches.js` | Online-Ergebnisse für die globale Bestenliste melden (auch Ballerfrens und Turbofrens) |
| `js/app.js` | Menü, Lobby, Ablauf |

## Würfeln ohne Schummeln
Online legt sich jeder vorab auf eine geheime Zahlenkette fest (`Core.chain`, veröffentlicht wird nur die Prüfsumme des Endes) und
deckt je Wurf ein Glied auf. Der Würfel entsteht aus allen aufgedeckten Gliedern. So kann niemand seine Zahl aussuchen, und jedes
Gerät prüft jeden Wurf nach. Einschränkung: Seine eigenen Würfe unmittelbar nacheinander (nach einer 6) könnte jemand mit
technischem Aufwand vorher ausrechnen, ändern kann er sie nicht.

## Neues Spiel hinzufügen
Eine Partie ist nur eine **Liste von Zügen**; der Stand entsteht durch Nachspielen. Ein Zug ist eine Zahl oder ein Text.

1. `js/games/x.js`: `Games.x = { id, seats, create, legal, moves, apply, think }`. Der Stand braucht `turn` (Platz am Zug)
   und `result` (`null` oder `{ winner }`, `-1` = unentschieden).
2. `js/games/x-view.js`: `Views.x = { width, height, reset, animate, draw, pick, key, say }`. Wählt man erst
   einen Stein und dann das Ziel, kommen `press` und `release` dazu (siehe `mill-view.js`), für Hinweise in der Statuszeile `hint`.
   `flip` ist gesetzt, wenn das Brett aus Sicht von Platz 1 gezeigt werden soll.
   Darf eine Seite mehrmals handeln (Mühle: Stein wegnehmen), bleibt `turn` einfach gleich; muss
   der andere aussetzen (Reversi), zusätzlich `passed` = sein Platz und `single: true`, damit die Rücknahme Züge einzeln zählt.
3. Beide Dateien in `index.html` eintragen, die Regeln zusätzlich in `js/ai-worker.js`.
   Spiele für mehr als zwei oder mit Würfel: `seats` > 2, `create(table)` mit der Tischbesetzung, `noUndo`; Vorlage ist `ludo.js`,
   ohne Würfel `boxes.js`. Teilen sich mehrere die Spitze: `{ winner: -1, top: [Plätze] }`.
4. Texte `g_x`, `d_x`, `r_x` in `js/i18n.js`, Test in `test/`.

Tests: `node test/four.test.js`, `node test/mill.test.js`, `node test/reversi.test.js`, `node test/draughts.test.js`, `node test/chess.test.js`, `node test/ludo.test.js`, `node test/boxes.test.js` (alle außer Ludo mit einer Zahl dahinter zusätzlich so viele Partien Schwer gegen Mittel).
