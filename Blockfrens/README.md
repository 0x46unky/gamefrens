# Blockfrens

Fallblock-Puzzle im Browser: Steine stapeln, Reihen abräumen, im VS-Modus Gegner mit
Müllreihen eindecken. Deutsch/Englisch, gemeinsame Bestenliste, Spieler-Code wie bei Wrdfrens.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Blockfrens/ öffnen
(direkt per `file://` funktionieren Bestenliste und VS nicht zuverlässig).

## Einrichtung
1. `supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen –
   im selben Projekt wie Wrdfrens (nutzt dessen Tabelle `players`).
2. Realtime muss öffentliche Kanäle erlauben (Standard).

## Steuerung
← → bewegen · ↓ schneller · Leertaste fallen lassen · ↑/X drehen · Z zurückdrehen ·
C/Shift halten · P/Esc Pause. Auf Touch-Geräten erscheinen Tasten unter dem Feld.

## VS-Modus
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet.
2/3/4 Reihen schicken 1/2/4 Müllreihen an einen zufälligen Gegner; Kombos und ein leeres
Feld geben Bonus. Wer oben anstößt, scheidet aus – der Letzte gewinnt.

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt). In VS-Räumen
gehen nur Name und Spielfeld an die Mitspieler; die geheime Spieler-ID verlässt das Gerät nur
Richtung Datenbank. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
