# Spacefrens

Weltraum-Arena im Browser: Du steuerst ein kleines Schiff mit Trägheit, es schießt von selbst. Große Brocken
zerfallen in kleinere, bis nichts mehr übrig ist – dann kommt die nächste, schnellere Welle. Die Ränder sind
offen. Solo zählen die Punkte. Im Mehrspieler-Modus fliegen 2–8 Spieler gemeinsam gegen die Brocken, jeder
sammelt eigene Punkte. Deutsch/Englisch, gemeinsame Bestenliste, Spieler-Code wie bei Wrdfrens, Blockfrens,
Snekfrens und Curvefrens.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Spacefrens/ öffnen
(direkt per `file://` funktionieren Bestenliste und Mehrspieler nicht zuverlässig).
Test: `node test/net.test.js` (Mehrspieler mit Laufzeit und Schwankung).

## Einrichtung
1. `supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen,
   im selben Projekt wie die anderen Spiele (nutzt die Tabelle `players` und `register_player`).
2. Realtime muss öffentliche Kanäle erlauben (Standard).

## Steuerung
← → oder A / D drehen · ↑ / W / Leertaste Schub · geschossen wird automatisch · P/Esc Pause (nur solo).
Auf Touch-Geräten die Tasten unter dem Feld nutzen (links drehen, rechts Schub) oder aufs Feld drücken:
linkes Drittel dreht links, rechtes Drittel rechts, Mitte gibt Schub.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet.
Alle fliegen gemeinsam gegen die Brocken, Schüsse treffen nur Brocken. Jeder hat 3 Leben; die Runde endet
nach 3 Minuten oder wenn niemand mehr Leben hat. Wer die meisten Punkte hat, gewinnt.
Der Browser des Gastgebers rechnet die Runde. Verlässt er den Raum, wird sie abgebrochen.

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt). In Räumen gehen nur
Name, Steuerbefehle und Spielfeld an die Mitspieler; die geheime Spieler-ID verlässt das Gerät nur
Richtung Datenbank. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
