# Gamefrens

Kleine Browserspiele für Freunde, alle in einem Repository mit gemeinsamem Hauptmenü.
Statische Seiten, reines JavaScript ohne Build und ohne Bibliotheken. Alle Spiele nutzen dasselbe
Supabase-Projekt, daher gilt ein Spieler-Code überall.

**Spielen:** https://0x46unky.github.io/gamefrens/

| Spiel | Was | Ordner |
|---|---|---|
| Wrdfrens | Worträtsel mit 5 oder 6 Buchstaben, EN/DE (früher „Ratne“) | [Wrdfrens/](Wrdfrens/) |
| Ballerfrens | Bunte Bälle mit Augen in 3D-Parkour-Arenen (WebGL): Kampf (herunterschießen) oder Rennen durch Tore; solo, gegen Computer oder Mehrspieler 2–8 | [Ballerfrens/](Ballerfrens/) |
| Turbofrens | Neon-Gleiterrennen in Mode-7-Optik mit 8 Strecken, Neigungssteuerung, solo gegen Computer oder Mehrspieler 2–8 | [Turbofrens/](Turbofrens/) |
| Blockfrens | Fallblock-Puzzle mit VS-Modus | [Blockfrens/](Blockfrens/) |
| Snekfrens | Schlangenspiel, Mehrspieler 2–8 | [Snekfrens/](Snekfrens/) |
| Curvefrens | Linienspiel, Mehrspieler 2–8 | [Curvefrens/](Curvefrens/) |
| Spacefrens | Weltraum-Arena, Mehrspieler 2–8 | [Spacefrens/](Spacefrens/) |
| Jumpfrens | Endlos-Läufer mit Doppelsprung, Tageslauf gegen die Geister der Freunde | [Jumpfrens/](Jumpfrens/) |
| Bombfrens | Bomben-Labyrinth mit Extras, solo gegen Computer oder Mehrspieler 2–8 | [Bombfrens/](Bombfrens/) |
| Billardfrens | Billard mit Bällen, die Augen haben, in 2D oder 3D: Serie solo, 8-Ball 1 gegen 1 (Magenta gegen Cyan) und jeder gegen jeden, gegen Computer oder Mehrspieler | [Billardfrens/](Billardfrens/) |
| Boardfrens | Klassische Brettspiele, wächst nach und nach: bisher Vier in einer Reihe, Mühle, Reversi, Dame, Schach, Ludo und Käsekästchen (beide 2–4 Spieler), gegen den Computer, zusammen an einem Gerät oder online | [Boardfrens/](Boardfrens/) |
| Schmidtis Downhillfrens | Mountainbike-Downhill von der Seite in 3D-Optik (WebGL): fünf Landschaften, Stämme, Felsblöcke und Abgründe, Chiptune, Online-Bestenliste je Strecke | [Downhillfrens/](Downhillfrens/) |
| MO's Drumfrens | Schlagzeug-Rhythmusspiel zu funky Chiptunes: Hi-Hat, Snare und Bassdrum im Takt treffen, drei Stufen, 3D-Retro-Intro mit MO im Rampenlicht | [Drumfrens/](Drumfrens/) |
| Benchfrens | Prozessor-Benchmark (kein Spiel): acht Rechenaufgaben auf einem und allen Kernen, Bestenlisten für Handy und PC getrennt | [Benchfrens/](Benchfrens/) |
| 10 Jahre Die Unternehmensberater | Grußvideo als Retro-3D-Demo (kein Spiel), lässt sich als Video speichern | [Berater/](Berater/) |

## Inaktiv
Diese Spiele liegen noch im Repository, stehen aber nicht mehr im Menü. Über die direkte Adresse
sind sie weiter erreichbar.

| Spiel | Was | Ordner |
|---|---|---|
| Blockfrens3D | 3D-Fallblock-Puzzle | [Blockfrens3D/](Blockfrens3D/) |
| Tankfrens | Panzer im Labyrinth mit abprallenden Geschossen, Mehrspieler 2–8 | [Tankfrens/](Tankfrens/) |

## Lokal starten
In diesem Ordner `python -m http.server 8000` und http://localhost:8000 öffnen. Das Menü führt zu
den Spielen, ein Klick auf das Logo eines Spiels zurück zum Menü.

## Gemeinsamer Spieler
Alle Spiele liegen unter derselben Adresse und teilen sich damit den Speicher im Browser. Wer in einem
Spiel angemeldet ist, wird in den anderen automatisch übernommen (Schlüssel `ratne.player`,
`fren.player`, `snek.player`, `jump.player`, `bomb.player` … – die alten Namen bleiben, damit niemand seinen Spieler verliert).

## Globale Bestenliste
Der Pokal in der Titelzeile des Menüs zeigt die Summe je Spieler über alle Spiele und Geräte. Weil die Punkte der
Spiele nicht vergleichbar sind, werden sie umgerechnet (Richtwert: 25 Punkte je Minute guten Spiels). Alle Regeln
und Richtwerte stehen oben in [supabase/schema.sql](supabase/schema.sql); neue Spiele dort ergänzen und die Kurzfassung
`boardRules` in `index.html` anpassen. Benchfrens zählt nicht mit.

## Versionen
Jedes Spiel zählt seine Versionen selbst (vN, siehe CHANGELOG im Spielordner). Git-Tags tragen den
Spielnamen davor, z. B. `snekfrens-v5` oder `wrdfrens-v11`. Die Historie der früheren
Einzel-Repositories ist vollständig übernommen.
