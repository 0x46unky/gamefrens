# Curvefrens

Linienspiel im Browser: Deine Linie zieht ununterbrochen eine Spur, du lenkst nur nach links oder rechts.
Wände und alle Linien (auch die eigene) sind tödlich, aber ab und zu entsteht eine Lücke, durch die man
schlüpfen kann. Solo zählt, wie lange du überlebst. Im Mehrspieler-Modus teilen sich 2–8 Spieler ein Feld,
und wer zuletzt übrig ist, gewinnt. Deutsch/Englisch, gemeinsame Bestenliste, Spieler-Code wie bei
Wrdfrens, Blockfrens und Snekfrens.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Curvefrens/ öffnen
(direkt per `file://` funktionieren Bestenliste und Mehrspieler nicht zuverlässig).
Test: `node test/net.test.js` (Mehrspieler mit Laufzeit und Schwankung).

## Einrichtung
1. `supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen,
   im selben Projekt wie Wrdfrens/Blockfrens/Snekfrens (nutzt die Tabelle `players` und `register_player`).
2. Realtime muss öffentliche Kanäle erlauben (Standard).

## Steuerung
← → oder A / D gedrückt halten zum Lenken · P/Esc Pause (nur solo). Auf Touch-Geräten die linke oder
rechte Hälfte des Feldes gedrückt halten oder die Tasten unter dem Feld nutzen.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet.
Nach 3 s Countdown (Startrichtung wird angezeigt, Lenken geht schon) fahren alle los. Wer gegen eine
Wand oder Linie fährt, scheidet aus; seine Spur bleibt liegen. Das Tempo steigt alle 20 s.
Der Browser des Gastgebers rechnet die Runde. Verlässt er den Raum, wird sie abgebrochen.

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt). In Räumen gehen nur
Name, Lenkbefehle und Spielfeld an die Mitspieler; die geheime Spieler-ID verlässt das Gerät nur
Richtung Datenbank. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
