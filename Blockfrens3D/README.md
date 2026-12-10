# Blockfrens3D

3D-Fallblock-Puzzle im Browser: Von oben in einen Schacht schauen, Steine um drei Achsen
drehen und ganze Ebenen füllen. Geschwisterspiel von Blockfrens, gleiche Bauweise
(statische Seite, reines JavaScript, keine Bibliotheken). Deutsch/Englisch, gemeinsame
Bestenliste, Spieler-Code wie bei Wrdfrens und Blockfrens.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Blockfrens3D/ öffnen.

## Einrichtung
`supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen – im selben
Projekt wie Wrdfrens und Blockfrens (nutzt die Tabelle `players` und die Funktion
`register_player`). Ohne diesen Schritt läuft das Spiel, nur die Bestenliste bleibt leer.

## Steuerung
← → ↑ ↓ bewegen · Q/A um X-Achse · W/S um Y-Achse · E/D um Z-Achse (Blickrichtung) drehen ·
Leertaste fallen lassen · Shift schneller · C halten · P/Esc Pause.
Auf Touch-Geräten erscheinen Tasten unter dem Feld.

## Darstellung
Eigene Perspektive auf Canvas 2D (kein WebGL): Der Schacht ist 6 × 6 Felder breit und
14 Ebenen tief. Würfel sind teildurchsichtig mit kräftigen Kanten; der fallende Stein zeigt
auch seine Rückseiten und dreht sich sichtbar in die neue Lage. Liegende Würfel sind nach
Ebene gefärbt, ein Band an den Wänden und die Tiefenanzeige rechts zeigen, wo der Stein gerade ist.

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt). Gäste spielen
nur im Browser. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
