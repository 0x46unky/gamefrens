# Billardfrens – Plan

Billard von oben mit Bällen, die Augen haben. Bauweise wie Bombfrens: statische Seite (GitHub Pages), reines
JavaScript ohne Build und ohne Fremdbibliotheken, Supabase als Backend (Datenbank nur über RPC-Funktionen,
Räume über Realtime-Broadcast), Deutsch/Englisch.

## Modi
| Modus | Was | Bestenliste |
|---|---|---|
| **Serie** (Solo) | 15 bunte Bälle abräumen. Start mit 10 Stößen; ein Stoß ohne Treffer kostet 1, ein Foul 2, jeder weitere Ball im selben Stoß gibt 1 Stoß zurück. Jeder Ball zählt 10 × Kombo (Kombo steigt mit jedem Ball, ein Fehlstoß setzt sie zurück). Tisch abgeräumt: neuer Tisch und +5 Stöße | Solo (Punkte) |
| **Gegen Computer** | Jeder gegen jeden mit 1–5 Computer-Gegnern, drei Stärken | – |
| **Mehrspieler 2–8** | Jeder gegen jeden im Raum | Mehrspieler (Siege) |
| **8-Ball 1 gegen 1** (ab v4) | Magenta gegen Cyan: gegen den Computer, zu zweit an einem Gerät oder im Raum (Gastgeber wählt die Spielart) | Mehrspieler (Siege, nur im Raum) |

## Regeln „Jeder gegen jeden“
- Jeder Spieler bekommt eigene Bälle in seiner Farbe (2 Spieler: 7, 3: 5, 4–5: 3, 6–8: 2). Übrige Bälle bis 15
  sind grau und gehören niemandem.
- Ziel: die Bälle der anderen versenken und die eigenen schützen. Wer keinen Ball mehr auf dem Tisch hat, ist
  raus. Wer zuletzt noch Bälle hat, gewinnt.
- Wer einen fremden oder grauen Ball versenkt, ist noch einmal dran. Eigene Bälle versenken ist erlaubt, kostet
  aber den eigenen Ball und beendet den Zug.
- Foul (weiße Kugel versenkt oder keinen Ball getroffen): der Nächste darf die Weiße frei hinlegen.
- Anstoß: die Weiße liegt hinter der Kopflinie (linkes Viertel) und darf dort verschoben werden.
- Zeit je Stoß im Mehrspieler: 40 s, danach ist der Nächste dran (wie ein Foul).

## Regeln „8-Ball“
- 7 Magenta, 7 Cyan, eine Schwarze; die Schwarze liegt in der Mitte des Dreiecks, die hinteren Ecken sind verschiedenfarbig.
- Nach dem Anstoß ist der Tisch offen. Wer danach als Erster korrekt eine Farbe versenkt, spielt diese Farbe.
- Immer zuerst eine eigene Kugel treffen (offener Tisch: nicht die Schwarze; eigene Farbe leer: die Schwarze).
- Wer eine eigene Kugel versenkt (beim Anstoß: irgendeine), ist nochmal dran.
- Foul (Weiße versenkt, nichts getroffen, falsche Kugel zuerst): der Gegner legt die Weiße frei hin.
- Schwarze: gewinnt, wenn die eigene Farbe vorher leer war und kein Foul passiert; sonst verloren. Beim Anstoß
  versenkt, wird sie auf den Fußpunkt zurückgelegt.
- Vereinfacht gegenüber Turnierregeln: keine Ansage der Tasche, keine Bandenpflicht nach dem Treffer.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | Eigener Name, Tisch im Gamefrens-Farbschema, Bälle mit Augen in Spielerfarben, eigene Töne | Spielprinzip Billard ist frei; nichts Bestimmtes nachgebaut |
| Physik | Eigene 2D-Physik, 480 Schritte/s, nur + − × ÷ und √ | Ergebnis ist auf allen Geräten bitgenau gleich |
| Mehrspieler | Nur der Stoß wird gesendet (Richtung, Kraft, Lage der Weißen); alle rechnen ihn selbst. Gastgeber schickt danach den Stand als Bestätigung und alle 2 s als Lebenszeichen | Wenig Daten, flüssige Darstellung, Gastgeber bleibt Schiedsrichter |
| Zielen | Maus: zeigen zum Zielen, drücken und zurückziehen zum Stoßen. Touch: auf dem Tisch ziehen zum Zielen, Kraftleiste ziehen und loslassen zum Stoßen; ◀ ▶ zum Feinzielen. Tastatur: ← → zielen, Leertaste halten | Funktioniert am Rechner und am Handy |
| Handy hochkant | Tisch wird um 90° gedreht dargestellt | Nutzt den Bildschirm aus |
| Hilfslinie | Ziellinie bis zum ersten Ball, Geisterkugel und Laufrichtung des getroffenen Balls | Freundesspiel, kein Profi-Simulator |
| Computer-Gegner | Kandidaten (Ball × Tasche über Geisterkugel), die besten mit der echten Physik durchgerechnet und bewertet; Stärke = Zielfehler | Spielt sinnvoll, Stärke leicht einstellbar |

## 3D-Ansicht (ab v3)
Umschaltbar im Menü (2D/3D, wird gespeichert); Physik, Regeln, Modi, Bestenliste und Räume bleiben gleich.
Im selben Raum kann jeder seine Ansicht wählen.

| Thema | Entscheidung | Grund |
|---|---|---|
| Technik | Eigenes WebGL wie in Ballerfrens (`js/gl.js`), keine Bibliothek | Bauweise aller Gamefrens-Spiele |
| Darstellung | Tisch aus Quadern (Tuch mit Rautenmuster, Banden, Rahmen), Löcher als dunkle Scheiben, Kugeln mit Augen und weichem Schatten, Queue als Stab | Gleiche Optik wie 2D, nur räumlich |
| Kamera | **Queue-Kamera** hinter der Weißen in Stoßrichtung (Höhe per Ziehen nach oben/unten) oder **Übersicht** schräg von oben; während die Kugeln rollen immer Übersicht; weiche Übergänge | Zielen fühlt sich wie am echten Tisch an, das Ergebnis sieht man trotzdem |
| Zielen in der Queue-Kamera | Seitlich ziehen dreht die Queue, Mausrad/◀ ▶ fein; Stoß über Kraftleiste oder Leertaste | Zeigen auf einen Punkt passt nicht, wenn sich die Kamera mitdreht |
| Zielen in der Übersicht | Wie in 2D (Punkt auf dem Tisch zeigen, Maus zurückziehen) | Gewohnt und genau |
| Weiße hinlegen | Weiße antippen und ziehen; die Kamera bleibt dabei stehen | Sonst wandert der Punkt unter dem Finger |
| Ohne WebGL | Nur 2D, Umschalter ausgeblendet | Läuft überall |

## Stand
- ✅ Node-Test: Physik bitgenau wiederholbar; Serien mit Computer (stark: 2–3 Tische); Jeder gegen jeden mit 2–8 Computer-Gegnern endet sauber
- ✅ Im Browser getestet (Headless Chrome): Serie mit Maus, Handy hochkant mit Kraftleiste, gegen Computer
- ✅ Mehrspieler mit zwei Browsern über Supabase Realtime: nach jedem Stoß bitgenau gleiche Lage aller Bälle, Zugwechsel stimmt
- ✅ `supabase/schema.sql` in Supabase ausgeführt und als `anon` geprüft (Eintragen, Plausibilität, Bestenlisten, Tabellen gesperrt)
- ✅ Im Hauptmenü eingetragen
- ✅ 8-Ball: Node-Test der Regelfälle (Anstoß, Farbzuteilung, Fouls, Schwarze zu früh/korrekt) und 30 Partien Computer gegen Computer; im Browser gegen Computer, zu zweit an einem Gerät und im Raum mit zwei Browsern (gleiche Kugellage und Farbzuteilung)
- ✅ 3D-Ansicht im Browser getestet: Queue-Kamera und Blick von oben am Rechner und hochkant am Handy, Stoß über die Kraftleiste, Spiel gegen Computer

## Ideen
- Effet (Vor- und Rückläufer)
- Computer-Gegner im Mehrspieler-Raum
- Tagestisch: gleiche Startaufstellung für alle, wenigste Stöße gewinnen
