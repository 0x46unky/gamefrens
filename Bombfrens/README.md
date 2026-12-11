# Bombfrens

Bomben-Labyrinth im Browser: Bomben legen, Kisten sprengen, Extras sammeln und die anderen erwischen,
ohne selbst in die Explosion zu geraten. Solo gegen Computer-Gegner (jedes Level einer mehr) oder im
Mehrspieler-Raum mit 2–8 Spielern. Deutsch/Englisch, gemeinsame Bestenliste, Spieler-Code wie bei den
anderen Gamefrens-Spielen.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Bombfrens/ öffnen.

## Einrichtung
`supabase/schema.sql` einmal im Supabase-Dashboard (SQL Editor) ausführen – im selben Projekt wie die
anderen Spiele. Realtime muss öffentliche Kanäle erlauben (Standard).

## Steuerung
Pfeiltasten / WASD laufen · Leertaste (oder Enter, F, K, E) Bombe legen · P/Esc Pause (nur solo).
Auf Touch-Geräten Steuerkreuz und Bombenknopf unter dem Feld.

## Regeln
- Bomben explodieren nach 2,4 s als Kreuz; Flammen stoppen an Mauern und Kisten, andere Bomben gehen mit hoch.
- Aus zerstörten Kisten fallen manchmal Extras: 💣 eine Bombe mehr, 🔥 längere Explosion, ⚡ schneller.
- Nach 2 Minuten wachsen die Wände spiralförmig von außen zu.
- **Mehrspieler:** Wer als Letzter steht, gewinnt die Runde; wer zuerst 3 Runden gewinnt, gewinnt das Spiel.
- **Solo:** Level n hat n Computer-Gegner (höchstens 7), 3 Leben. Kiste 10 Punkte, Gegner 200, Levelbonus
  300 + 100 × Level + bis zu 450 für Tempo.

## Datenschutz
Für Spieler werden nur Name und Ergebnisse gespeichert (Supabase, Frankfurt). In Räumen gehen nur
Name, Steuerbefehle und Spielfeld an die Mitspieler. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und Details: [PLAN.md](PLAN.md).
