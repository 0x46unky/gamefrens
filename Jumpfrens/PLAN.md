# Jumpfrens – Plan

Endlos-Läufer mit Tageslauf und Geistern. Bauweise wie die anderen Spiele: statische Seite (GitHub Pages),
reines JavaScript ohne Build und ohne Fremdbibliotheken, Supabase nur über RPC-Funktionen, Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Spielprinzip | Figur läuft von selbst, **eine** Sprungtaste (halten = höher, in der Luft = Doppelsprung) | Mit einer Hand am Handy spielbar, trotzdem Tiefe durch Haltedauer und Doppelsprung |
| Determinismus | Fester Takt (120 Schritte/s), eigener Zufall (mulberry32), in der Spiellogik nur Grundrechenarten | Gleicher Seed + gleiche Eingaben = gleicher Lauf in jedem Browser – Grundlage für Tageslauf und Geister |
| Tempo | hängt von der **Strecke** ab, nicht von der Zeit | Der Streckenbau weiß so genau, wie schnell man an jeder Stelle ist, und baut nur schaffbare Lücken |
| Geister | Gespeichert werden nur die Tastenwechsel (Schrittnummern); der Browser rechnet die Geister-Läufe selbst nach | Wenige Bytes je Lauf, keine Positionsdaten nötig |
| Tageslauf | Seed aus dem Datum (Zeitzone Berlin), beliebig viele Versuche, der beste zählt | Alle haben dieselbe Strecke; Wiederholen gehört zum Genre |
| Ansicht | Welt ist 270 Einheiten hoch, die Breite passt sich dem Bildschirm an; im Hochformat wird die übrige Höhe Himmel | Die Breite beeinflusst die Spiellogik nicht; Handy-Hochformat bleibt spielbar |

## Regeln (Werte in `js/engine.js`, `RULES`)
- Figur 20 × 20. Schwerkraft 1500, beim Halten (max. 0,2 s, nur im Steigen) 620. Sprung 470, Doppelsprung 420.
- Tempo 180 + 0,004 × Strecke, höchstens 300 Einheiten/s (10 Einheiten = 1 m).
- Kante: noch 10 Schritte nach dem Verlassen normal springen; ein zu früher Druck wird 14 Schritte gemerkt.
- Stufen bis 4 Einheiten nimmt man im Laufen mit; höhere Wände beenden den Lauf.
- Streckenbau: Lückenbreite aus der berechneten Flugbahn (72 %, Doppelsprung-Lücken 62 % und nur nach genug
  Anlauf), Stacheln halten Abstand zu den Plattformenden (0,6 × bzw. 0,75 × Tempo).

## Stand
- ✅ Node-Test: Suchbot (Rückverfolgung) schafft 12 von 12 Strecken 5 Minuten lang bis über das Höchsttempo hinaus
- ✅ Node-Test: 30 Zufallsläufe als Geist nachgespielt – Position, Münzen und Todeszeitpunkt identisch
- ✅ Im Browser getestet (Headless Chrome): Tageslauf mit eigenem Geist, Endlos, Handy-Hochformat mit Touch
- ✅ `supabase/schema.sql` in Supabase ausgeführt; Funktionen erreichbar, Tabelle für den Browser gesperrt

## Ideen
- Weitere Hindernisse (bewegliche Plattformen, fallende Steine)
- Geister-Rennen live mit Freunden in einem Raum
