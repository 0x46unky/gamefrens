# Ballerfrens – Plan

Bunte Bälle mit Augen rollen durch eine Parkour-Arena aus schwebenden Plattformen und schießen sich mit
kleinen Kugeln gegenseitig herunter. Bauweise wie die anderen Gamefrens: statische Seite (GitHub Pages),
reines JavaScript ohne Build und ohne Fremdbibliotheken, Deutsch/Englisch. Neu: echtes 3D per WebGL
(die anderen Spiele zeichnen mit Canvas 2D).

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Darstellung | WebGL 1 mit eigenem, kleinem Renderer: einfarbige Quader mit hellen Kanten, Kugeln mit Licht, Nebel | „klare Strukturen ohne aufwändige Oberflächen“; Kanten machen Höhen und Abstände lesbar |
| Kamera | Dritte Person hinter dem Ball, dreht sich beim Rollen langsam in Fahrtrichtung; Wischen auf dem Feld (Maus ziehen, Q/E) dreht sie von Hand | Am Handy gibt es nur Joystick und Schusstaste – die Kamera muss von selbst mitgehen |
| Bälle | Kugel in Spielerfarbe, nur zwei Augen, die in Blickrichtung (= Schussrichtung) schauen und blinzeln | gewünscht; die Augen zeigen zugleich, wohin man schießt |
| Treffer | Kein Lebensbalken: jeder Treffer erhöht den **Wumms** (%) und stößt den Ball weg, je höher der Wumms, desto weiter. Wer von der Karte fällt, ist raus und kommt nach 1,5 s wieder | passt zur Parkour-Karte über dem Abgrund; einfache Regel, spannende Momente an Kanten |
| Wertung | +1 für jeden Ball, den man herunterschießt (letzter Treffer innerhalb 6 s), −1 für eigenen Absturz | eine Zahl, auch für eine spätere Bestenliste |
| Zielen | Schuss in Blickrichtung; liegt ein Gegner in einem Kegel von ±20° und freier Sicht, zielt der Schuss auf ihn (mit Vorhalt) | am Handy gibt es keinen Zielstick |
| Steuerung Handy | Querformat. Links ein Kreis als Joystick (bewegt relativ zur Kamera), kurzes Tippen auf den Kreis = Hüpfen. Mitte Spielfeld, rechts nur die Schusstaste (gedrückt halten = Dauerfeuer) | gewünscht |
| Steuerung PC | WASD/Pfeile rollen, Leertaste hüpfen, J/K/Enter oder linke Maustaste schießen, Q/E oder Maus ziehen dreht die Kamera, P/Esc Pause | |
| Physik | Kugel gegen gedrehte Quader (OBB), feste Schrittweite 1/120 s, Schwerkraft 22 m/s², Sprung 9 m/s (≈ 1,8 m hoch), Sprungfelder 17 m/s | einfache, stabile Rechnung ohne Bibliothek; Spiellogik ohne DOM (für Mehrspieler und Node-Tests) |
| Computer-Bälle | Wegenetz wird aus der Karte erzeugt (Punkte auf begehbaren Flächen, Kanten zum Rollen, Springen, Sprungfeld), A* zum Ziel, schießen mit Zielfehler | fühlt sich nach Absicht an, ohne dass die Karte von Hand beschriftet werden muss |

## Regeln (Werte in `js/engine.js`, `RULES`)
- Ball Radius 0,5 m, Beschleunigung 26 m/s² am Boden, 9 in der Luft, Höchsttempo am Boden ≈ 8,5 m/s.
- Schuss: höchstens alle 0,32 s, Kugel 30 m/s, leichte Schwerkraft, fliegt höchstens 1,4 s.
- Treffer: Wumms +11 %, Stoß 4 m/s + 0,1 × Wumms (dazu etwas nach oben), 0,25 s weniger Kontrolle.
- Absturz unter y = −18: raus, Neustart nach 1,5 s an einem freien Startpunkt, 2 s geschützt, Wumms auf 0.
- **Solo:** 3 Minuten gegen 1–5 Computer-Bälle (Stärke wählbar).

## Schritte
1. ✅ Plan, Ordner, Eintrag im Hauptmenü
2. ✅ Spiellogik: Karte aus Quadern und Rampen, Kugelphysik, Sprungfelder, Schüsse, Wumms, Absturz/Neustart
3. ✅ WebGL-Renderer: Karte mit Kanten, Bälle mit Augen, Schatten, Schüsse, Treffer-Wölkchen, Abgrund mit Raster
4. ✅ Steuerung: Joystick + Tippen zum Hüpfen links, Schusstaste rechts, Kamera wischen; Tastatur/Maus
5. ✅ Computer-Bälle (Wegenetz + A*), Solo-Runde mit Countdown, Ergebnis, Bestwert im Browser
6. ⬜ Mehrspieler 2–8 wie Tankfrens/Turbofrens: Raum-Code, Gastgeber rechnet, Supabase Realtime
7. ⬜ Spieler-Code und Bestenliste (Supabase, `supabase/schema.sql`)
8. ⬜ Weitere Karten (z. B. Turm, Brücken, bewegliche Plattformen), Kartenwahl im Menü
9. ⬜ Spielwerte nach echten Runden abstimmen

## Dateien
```
index.html       Oberfläche (Spielfeld in der Mitte, Joystick links, Schusstaste rechts)
css/style.css    Gestaltung
js/i18n.js       Texte DE/EN
js/maps.js       Karten (Quader, Rampen, Sprungfelder, Startpunkte)
js/engine.js     Spiellogik ohne DOM: Physik, Schüsse, Wertung, Computer-Bälle
js/gl.js         Kleine WebGL-Hilfen (Matrizen, Shader, Puffer)
js/render.js     Zeichnen der Welt und der Namen/Wumms-Anzeigen
js/input.js      Joystick, Schusstaste, Kamera wischen, Tastatur, Maus
js/sound.js      Töne per WebAudio
js/app.js        Verbindet alles (Menü, Countdown, Spielschleife, Ergebnis)
test/engine.test.js  Node-Test der Spiellogik
```
