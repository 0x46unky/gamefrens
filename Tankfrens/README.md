# Tankfrens

Panzer im Labyrinth: Die Geschosse prallen an den Wänden ab und treffen jeden, auch den eigenen Panzer.
Solo räumst du Level für Level Computer-Panzer ab, die einer Wegsuche folgen und auch über Bande schießen.
Im Mehrspieler-Modus fahren 2–8 Spieler kurze Runden in immer neuen Labyrinthen. Deutsch/Englisch, gemeinsame
Bestenliste, ein Spieler-Code für alle Gamefrens-Spiele.

**Spielen:** https://0x46unky.github.io/gamefrens/Tankfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Tankfrens/ öffnen
(direkt per `file://` funktionieren Bestenliste und Mehrspieler nicht zuverlässig).

## Einrichtung
1. `supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen,
   im selben Projekt wie die anderen Spiele (nutzt die Tabelle `players` und `register_player`).
2. Realtime muss öffentliche Kanäle erlauben (Standard).

## Steuerung
← → oder A / D drehen · ↑ ↓ oder W / S vor und zurück · Leertaste (auch Enter, F, K) schießen, gedrückt halten
für Dauerfeuer · P/Esc Pause (nur solo). Auf Touch-Geräten die Tasten unter dem Feld.

## Regeln
- **Solo:** Level n hat 1 + n Computer-Panzer (höchstens 7), die mit jedem Level schneller schießen und genauer
  zielen. 100 Punkte je Treffer, für ein geschafftes Level 50 × n plus 10 Punkte für jede Sekunde unter 60 s
  und ein Extraleben (höchstens 5). 3 Leben. Im Hochformat auf dem Handy liegt das Labyrinth hochkant.
- **Mehrspieler:** 3 Minuten, Runde um Runde in neuen Labyrinthen. 1 Punkt je Treffer auf einen anderen
  Panzer, 1 Punkt, wer als Letzter übrig ist. Wer getroffen wird, ist in der nächsten Runde wieder dabei.
  Platz: Punkte, dann Treffer, dann wer seltener getroffen wurde.
- Höchstens 5 eigene Geschosse gleichzeitig; ein Geschoss fliegt 7 s.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet.
Der Browser des Gastgebers rechnet das Spiel. Verlässt er den Raum, wird es abgebrochen.

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt). In Räumen gehen nur
Name, Steuerbefehle und Spielfeld an die Mitspieler; die geheime Spieler-ID verlässt das Gerät nur
Richtung Datenbank. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
