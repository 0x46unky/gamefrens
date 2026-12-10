# Tankfrens – Plan

Panzer mit abprallenden Geschossen im Labyrinth, mit Bestenliste und Mehrspieler für 2–8 Spieler.
Bauweise wie Spacefrens: statische Seite (GitHub Pages), reines JavaScript ohne Build und ohne
Fremdbibliotheken, Supabase als Backend (nur über RPC-Funktionen), Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | Eigener Name **Tankfrens**, eigene Grafik (Panzer mit Ketten in Spielerfarben, Labyrinth im Farbschema), eigene Töne und Texte | Das Spielprinzip ist frei; Name, Grafik und Aufmachung bekannter Spiele dieser Art werden nicht übernommen |
| Labyrinth | Tiefensuche, danach fallen 30 % der Innenwände weg | Ohne Schleifen gäbe es nur Sackgassen; so gibt es Ausweichwege und Winkel für Abpraller |
| Steuerung | Drehen, vor/zurück, **eine** Feuertaste (gedrückt halten) | einfache Steuerung, auf Touch-Geräten mit Tasten bedienbar |
| Solo-Wertung | **Punkte** (dazu Level und Dauer für die Plausibilitätsprüfung) | eine Zahl für die Bestenliste; endlose Level statt „Zeit bis zum Sieg“, damit es Wiederspielwert hat |
| Computer-Panzer | Breitensuche zum Spieler, Zielfehler und Schussrate je Level; Schüsse über Bande nur, wenn eine Vorausberechnung trifft | fühlt sich klug an, ohne unfair zu sein |
| Mehrspieler | **Gastgeber rechnet**; Mitspieler rechnen Geschosse samt Abprallen im (gleichen) Labyrinth weiter | Labyrinth aus Seed + Runde, daher muss es nicht übertragen werden |
| Übertragung | Stand alle 5 Schritte (10/s), Ereignisse doppelt (verlorenes Paket schadet nicht) | wie Spacefrens |
| Treffer auf Mitspieler | erlaubt (anders als bei Spacefrens) | Kern des Spiels; Geschosse sind mit 165 Einheiten/s langsam genug, dass ~100 ms Verzögerung kaum zählen |

## Regeln (Werte in `js/engine.js`, `RULES`)
- Zelle 56 Einheiten, Wand 5. Panzer Radius 9, vorwärts 80/s, rückwärts 55/s, Drehen 3,2 rad/s.
- Feuer: höchstens alle 300 ms, höchstens 5 Geschosse gleichzeitig; 165 Einheiten/s, 7 s Flugzeit.
  Das eigene Geschoss trifft den Schützen erst nach 160 ms.
- Labyrinth (Zellen): solo 10×7 (hochkant 7×10); Mehrspieler 2: 8×6, 3: 9×6, 4: 10×7, 5: 11×7, 6–7: 12×8, 8: 13×9.
- **Solo:** Level n: 1 + n Gegner (max. 7). Gegner: Pause zwischen Schüssen 1,5 s → 0,6 s, 1 → 3 Geschosse,
  Zielfehler 0,3 → 0,06 rad (Level 1 → 7). 3 Leben, nach Treffer 1,5 s Pause, dann 2 s Schutzschild.
- **Mehrspieler:** 3 Minuten; Runde endet 1,2 s nachdem nur noch einer übrig ist (oder nach 60 s), 2 s Pause.

## Mehrspieler-Ablauf
1. Raum anlegen → 4-stelliger Code + Link (`?raum=ABCD`); Gastgeber = älteste Sitzung.
2. `start` (Gastgeber → alle): Spiel, Seed, Spielerliste (max. 8; weitere schauen zu). 3 s Countdown.
3. `steer` (Mitspieler → Gastgeber): Eingabe 0–17 = (Drehen + 1) + 3 × (Fahren + 1) + 9 × Feuer.
4. `tick` (Gastgeber → alle, alle 5 Schritte): `r` Runde, `k` Panzer, `b` Geschosse (neue mit Stand nach dem
   ersten Schritt und Geburtsschritt), `x` entfernte Geschosse, `e` Ereignisse, im letzten Paket `p` die Plätze.

## Stand
- ✅ Node-Test (Spiellogik): keine Panzer/Geschosse in Wänden; Mitspieler mit 40–160 ms und 3 % Paketverlust:
  Ereignisse und Plätze identisch mit dem Gastgeber, Geschosse im Mittel 0,04 Einheiten daneben
- ✅ Im Browser getestet (Headless Chrome): Solo bis Spielende, Handy-Hochformat, Mehrspieler mit zwei Tabs über
  Supabase Realtime; keine Konsolenfehler
- ⬜ `supabase/schema.sql` in Supabase ausführen (vorher keine Bestenliste)
- ⬜ Mehrspieler mit mehreren echten Geräten testen
- ⬜ Spielwerte nach echten Runden abstimmen (Gegnerstärke, Rundenlänge)

## Ideen für später
- Extras im Labyrinth (z. B. kurz schnelleres Feuer, ein Schild)
- Eigenen Panzer beim Mitspieler sofort vorausberechnen (Steuern fühlt sich direkter an)
- Steuerung per Ziehen auf dem Feld (Panzer dreht in die Richtung und fährt)

## Dateien
```
index.html          Oberfläche
css/style.css       Gestaltung
js/config.js        Supabase-Projekt und öffentlicher Schlüssel
js/i18n.js          Texte DE/EN
js/engine.js        Spiellogik (ohne DOM): Labyrinth, Abpraller, Computer-Panzer, Übertragung
js/render.js        Zeichnen (Canvas, Labyrinth auf eigener Ebene, Funken)
js/input.js         Tastatur und Touch-Tasten
js/online.js        Spieler + Bestenliste (Supabase RPC)
js/sound.js         Töne per WebAudio
js/realtime.js      Minimaler Supabase-Realtime-Client (WebSocket, Broadcast)
js/versus.js        Räume, Lobby, Gastgeber/Mitspieler-Nachrichten
js/app.js           Verbindet alles
supabase/schema.sql Datenbank (einmal im SQL-Editor ausführen)
```
