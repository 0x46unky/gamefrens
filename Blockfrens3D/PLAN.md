# Blockfrens3D – Plan

3D-Ableger von Blockfrens: Blick von oben in einen Schacht, Steine aus Würfeln, Drehen um
drei Achsen, volle Ebenen werden abgeräumt.
Bauweise wie Blockfrens/Wrdfrens: statische Seite (GitHub Pages), reines JavaScript ohne Build und
ohne Fremdbibliotheken, später Supabase als Backend (nur über RPC-Funktionen), Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | **Blockfrens3D**, Farben von Blockfrens | eigenständiges Spiel, gleiche Familie |
| 3D-Darstellung | Eigene Perspektive auf **Canvas 2D**, Flächen nach Abstand sortiert (Maleralgorithmus) | keine Bibliothek nötig; bei ≤ 300 Würfeln schnell genug |
| Blick | Kamera mittig über der Öffnung, senkrecht nach unten | „in den Turm hineinschauen“ |
| Würfel | teildurchsichtig, kräftige hellere Kanten; fallender Stein auch mit Rückseiten | Drehung und Form gut erkennbar |
| Farben | fallender Stein in Steinfarbe, liegende Würfel nach Ebene | Höhe im Stapel von oben lesbar |
| Schacht | 6 × 6 × 14 (`COLS`, `ROWS`, `DEPTH` in `js/engine.js`) | gut spielbar, leicht änderbar |
| Steine | 10 eigene: 7 flache (I3, V, I, O, T, S, L) + 3 räumliche (A, B, Y), 10er-Beutel-Zufall mit Seed | Seed für späteren VS-Modus |
| Spieler/Bestenliste | später dieselbe `players`-Tabelle wie Wrdfrens/Blockfrens, eigene Tabellen mit Präfix `fren3d_` | ein Konto für alle Spiele |

## Phasen
### Phase 1 – Solo-Spiel ✅ (erste Fassung)
- Schacht mit Gitter an Wänden und Boden, Rand der Öffnung hervorgehoben
- Bewegen in x/y, Drehen um X/Y/Z in beide Richtungen mit Ausweichpositionen
- Weiche Animation für Bewegen, Fallen und Drehen (150 ms)
- Geisterstein (Kanten an der Landeposition), Band an den Wänden auf Höhe des Steins
- Halten, Vorschau (3, schräg von oben), Tiefenanzeige mit Füllstand je Ebene
- Punkte: 1/2/3/4 Ebenen = 250/700/1400/2500 × Level, Kombo-Bonus, leerer Schacht +2000 × Level, Fallpunkte
- Level steigt alle 5 Ebenen; Fallzeit je Ebene 2 s auf Level 1, je Level × 0,85 (mind. 0,14 s)
- Tastatur und Touch-Tasten, Pause, automatische Pause beim Tab-Wechsel, Töne (von Blockfrens)

### Phase 2 – Bestenliste ✅ (SQL ausgeführt, Funktionen antworten; Eintragen mit echtem Spieler noch testen)
- `supabase/schema.sql`: `fren3d_scores`, Funktionen `fren3d_player`, `fren3d_submit_score`,
  `fren3d_leaderboard`, `fren3d_my_best`
- Plausibilitätsprüfung auf dem Server (Level = 1 + Ebenen/5, Punkte zu Ebenen × Level,
  mind. 0,5 s je Ebene, max. ein Ergebnis je 10 s)
- Spieler-Code gemeinsam mit Wrdfrens/Blockfrens; vorhandener Blockfrens- oder Wrdfrens-Spieler wird
  übernommen, wenn unter derselben Adresse gespielt
- Warteschlange im Browser, falls offline; Bestwert/Spiele je Spieler lokal und vom Server abgeglichen

### Phase 3 – Feinschliff (teilweise)
- ✅ Handy-Layout: Infos als Zeile über dem Feld, Tiefe als Streifen rechts, Feld fast bildschirmbreit
- ✅ Wischen auf dem Feld bewegt den Stein, Doppeltippen lässt ihn fallen
- ⬜ Auf echtem Handy testen (Tastengröße, Wischempfindlichkeit)
- ⬜ Einstellungen: Schachtgröße, Tastenbelegung, leichte Neigung der Kamera
- ⬜ Schattenwurf des Steins auf den Stapel / die Wände als zusätzliche Tiefenhilfe
- ✅ Veröffentlicht auf GitHub Pages: https://0x46unky.github.io/gamefrens/Blockfrens3D/

### Phase 4 – VS-Modus ⬜
- Räume über Supabase Realtime wie bei Blockfrens; Müllebenen statt Müllreihen

## Dateien
```
index.html          Oberfläche
css/style.css       Gestaltung
js/i18n.js          Texte DE/EN
js/engine.js        Spiellogik (ohne DOM)
js/render.js        3D-Zeichnen (Canvas 2D, eigene Perspektive)
js/input.js         Tastatur/Touch mit Auto-Wiederholung
js/sound.js         Töne per WebAudio
js/config.js        Supabase-Projekt und öffentlicher Schlüssel
js/online.js        Spieler + Bestenliste (Supabase RPC)
js/app.js           Verbindet alles
supabase/schema.sql Datenbank (einmal im SQL-Editor ausführen)
```
