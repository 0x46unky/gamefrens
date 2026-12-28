# Blockfrens – Plan

Fallblock-Puzzle im Browser mit Bestenliste und VS-Modus für mehrere Spieler.
Bauweise wie bei Wrdfrens: statische Seite (GitHub Pages), reines JavaScript ohne Build und
ohne Fremdbibliotheken, Supabase als Backend (nur über RPC-Funktionen), Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | Eigener Name **Blockfrens**, eigene Farben (Wrdfrens-Lila, Türkis, Pink …) | eigenständiges Spiel, kein Nachbau |
| Hosting | GitHub Pages, keine Abhängigkeiten | wie Wrdfrens |
| Spieler | **Dieselbe `players`-Tabelle wie Wrdfrens** (gleicher Supabase-Projekt, gleicher Spieler-Code) | ein Konto für beide Spiele; liegt Blockfrens unter derselben github.io-Adresse, wird der Wrdfrens-Spieler automatisch übernommen |
| Bestenliste | Neue Tabellen mit Präfix `fren_`; Zugriff nur über Funktionen | gleiches Sicherheitskonzept wie Wrdfrens |
| Mehrspieler | **Supabase Realtime (Broadcast)** über einen eigenen kleinen WebSocket-Client (`js/realtime.js`) | kein eigener Server nötig, kostenlos im Free-Tier |
| Geheimnis | Die geheime Spieler-ID wird **nie** über Realtime gesendet; im Raum gilt eine zufällige Sitzungs-ID | Spieler-ID ist das Passwort |

## Phasen
### Phase 1 – Solo-Spiel ✅
- Spielfeld 11×21 (+2 verdeckte Zeilen; bewusst nicht 10×20), 7 Steine, 7er-Beutel-Zufall mit Seed
- Drehen mit Wandverschiebung, Halten, Vorschau (3), Geisterstein, Sperrverzögerung
- Punkte: 1/2/3/4 Reihen = 100/300/500/800 × Level, Kombo-Bonus, Fallpunkte
- Level steigt alle 10 Reihen, Fallgeschwindigkeit steigt
- Steuerung: Tastatur (mit Auto-Wiederholung) und Touch-Tasten
- Pause (P/Esc), automatische Pause beim Wechsel des Tabs

### Phase 2 – Bestenliste ✅ (SQL ausgeführt und getestet)
- `supabase/schema.sql`: `fren_scores`, `fren_matches`, Funktionen `fren_submit_score`,
  `fren_leaderboard`, `fren_my_best`, `fren_record_match`, `fren_vs_leaderboard`, `fren_player`
- Plausibilitätsprüfung auf dem Server (Punkte zu Reihen/Level/Dauer, max. ein Ergebnis je 10 s)
- Warteschlange im Browser, falls offline
- Bestenliste mit Reitern **Solo** (Höchstpunktzahl) und **VS** (Siege)

### Phase 3 – VS-Modus ✅ (Ablauf mit zwei Clients getestet)
- Raum anlegen → 4-stelliger Code + Link (`?raum=ABCD`), andere treten bei (2–8 Spieler)
- Lobby: Spielerliste, Gastgeber (älteste Sitzung) startet; Countdown 3 s
- Alle bekommen denselben Seed → dieselbe Steinfolge (fair)
- Angriff: 2/3/4 Reihen → 1/2/4 Müllreihen an einen zufälligen Gegner, Kombo-Bonus;
  eigene Reihen heben wartenden Müll zuerst auf
- Mini-Spielfelder aller Gegner live (Stand ca. 3×/s)
- Wer oben anstößt oder die Verbindung verliert, scheidet aus; der Letzte gewinnt
- Ergebnis (Platz) wird für angemeldete Spieler gespeichert → VS-Bestenliste

### Phase 4 – Feinschliff (teilweise)
- ✅ Töne (eigene, per WebAudio erzeugt, stumm schaltbar), Aufleuchten abgeräumter Reihen
- ✅ Revanche-Knopf für den Gastgeber, CHANGELOG mit vN wie Wrdfrens
- ⬜ Einstellungen: Tastenbelegung, Auto-Wiederholung (DAS/ARR)
- ⬜ Zuschauen mit großem Feld, Spielerfarben im Raum
- ✅ Veröffentlicht auf GitHub Pages: https://0x46unky.github.io/gamefrens/Blockfrens/

## Offene Punkte / Risiken
- **Schummeln**: Das Spiel läuft im Browser; der Server kann Ergebnisse nur auf Plausibilität
  prüfen. Für eine Freundes-Bestenliste ausreichend.
- **Realtime-Einstellungen**: In Supabase muss Realtime für öffentliche Kanäle erlaubt sein
  (Standard). Falls „Allow public access“ abgeschaltet ist, schlägt der Beitritt fehl.
- **Gleichzeitigkeit**: Kein zentraler Schiedsrichter; jeder Client wertet selbst aus.
  Platzierungen können bei fast gleichzeitigem Ausscheiden minimal abweichen.

## Dateien
```
index.html          Oberfläche
css/style.css       Gestaltung
js/i18n.js          Texte DE/EN
js/engine.js        Spiellogik (ohne DOM)
js/render.js        Zeichnen (Canvas)
js/input.js         Tastatur/Touch mit Auto-Wiederholung
js/online.js        Spieler + Bestenliste (Supabase RPC)
js/sound.js         Töne per WebAudio
js/realtime.js      Minimaler Supabase-Realtime-Client (WebSocket, Broadcast)
js/versus.js        Räume, Lobby, Spielstand der Gegner, Angriffe
js/app.js           Verbindet alles
supabase/schema.sql Datenbank (einmal im SQL-Editor ausführen)
```
