# Jumpfrens

Endlos-Läufer im Browser: Die Figur läuft von selbst, du springst über Lücken und Stacheln und sammelst Münzen.
Im **Tageslauf** bekommen alle dieselbe Strecke, und die besten Läufe des Tages laufen als Geister mit.
Deutsch/Englisch, gemeinsame Bestenliste, Spieler-Code wie bei den anderen Gamefrens-Spielen.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Jumpfrens/ öffnen.

## Einrichtung
`supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen – im selben Projekt wie die
anderen Spiele (nutzt die Tabelle `players` und `register_player`). Vorher gibt es keine Bestenliste und
nur den eigenen Geist.

## Steuerung
Leertaste, ↑, W, Klick oder Tippen aufs Feld = springen. Länger halten = höher springen,
in der Luft nochmal = Doppelsprung. P/Esc = Pause.

## Wertung
Punkte = Meter + 10 je Münze. Das Tempo steigt mit der Strecke von 65 auf 108 km/h (ab 3000 m).

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt), beim Tageslauf zusätzlich die
Sprungzeitpunkte (daraus laufen die Geister). Kein Tracking, keine Werbung, keine externen Schriften.

Plan und Details: [PLAN.md](PLAN.md).
