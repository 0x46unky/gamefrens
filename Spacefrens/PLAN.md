# Spacefrens – Plan

Weltraum-Arena im Browser mit Bestenliste und Mehrspieler für 2–8 Spieler auf einem gemeinsamen Feld.
Bauweise wie bei Snekfrens und Curvefrens: statische Seite (GitHub Pages), reines JavaScript ohne Build
und ohne Fremdbibliotheken, Supabase als Backend (nur über RPC-Funktionen), Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | Eigener Name **Spacefrens**, eigene Grafik (gefüllte Brocken mit Kratern, rundliche Pfeilschiffe in Spielerfarben, Sternenfeld), eigene Töne und Texte | Das Spielprinzip (Schiff mit Trägheit, zerfallende Brocken) ist frei; Name, Grafik, Töne und Aufmachung bekannter Spiele dieser Art werden nicht übernommen |
| Farben | Farbschema wie Snekfrens | globale Vorgabe |
| Hosting | GitHub Pages, keine Abhängigkeiten | wie die anderen Spiele |
| Spieler | Dieselbe `players`-Tabelle wie die anderen Spiele | ein Konto für alle Spiele; Spieler wird aus `fren.player`/`ratne.player`/`snek.player`/`curve.player` übernommen |
| Bestenliste | Neue Tabellen mit Präfix `space_`; Zugriff nur über Funktionen | gleiches Sicherheitskonzept |
| Solo-Wertung | **Punkte** (dazu Welle und Dauer für die Plausibilitätsprüfung) | eine Zahl für die Bestenliste |
| Steuerung | Drehen + **Schub als einzige Aktionstaste**, **Dauerfeuer** | einfache Steuerung, auf Touch-Geräten bedienbar |
| Mehrspieler-Modus | **Gemeinsam gegen die Brocken**, Punkte je Spieler; Schüsse treffen keine Schiffe, Schiffe stoßen nicht zusammen | Treffer auf andere Schiffe wären bei ~100 ms Netz plus Puffer spielentscheidend; Brocken fliegen langsam und geradeaus |
| Mehrspieler-Technik | Supabase Realtime (Broadcast), **Gastgeber rechnet** | ein gemeinsames Feld braucht eine Instanz, die über Treffer entscheidet |
| Übertragung | Gastgeber schickt alle 5 Schritte (100 ms) den ganzen Stand; Mitspieler spielen etwa ein Paket dahinter ab. Schiffe werden zwischen zwei Ständen verschoben, Brocken und Geschosse aus Ort + Geschwindigkeit genau berechnet | 10 Nachrichten/s wie bei Curvefrens; ein verlorenes Paket schadet nicht, weil jeder Stand vollständig ist |
| Takt | Web Worker als Taktgeber | läuft weiter, wenn der Gastgeber den Tab wechselt |
| Geheimnis | Die geheime Spieler-ID wird nie über Realtime gesendet | Spieler-ID ist das Passwort |

## Regeln
- Feld in Einheiten, Ränder offen. Rechenschritt 20 ms (50/s).
- **Schiff**: Drehen 4,2 rad/s, Schub 230 Einheiten/s², Abbremsen 55 %/s, höchstens 260 Einheiten/s.
- **Dauerfeuer**: ein Schuss alle 240 ms, höchstens 4 gleichzeitig je Schiff; Geschosse 380 Einheiten/s
  (plus Schiffstempo), 0,88 s Flugzeit.
- **Brocken**: groß (Radius 28, 20 Punkte) → 2 mittlere (15, 50 Punkte) → 2 kleine (8, 100 Punkte).
  Ein großer Brocken bringt samt Teilen 520 Punkte. Je Welle 6 % schneller (höchstens ×1,8).
- **Wellen**: solo 3 + Welle große Brocken (höchstens 11), Mehrspieler 2 + Welle + ⌈Spieler/2⌉ (höchstens 14).
  Neue Brocken entstehen mindestens 110 Einheiten von jedem Schiff entfernt. 2 s Pause zwischen den Wellen.
- **Leben**: 3, alle 10 000 Punkte eines mehr (höchstens 5). Nach einem Zusammenstoß 1,5 s Pause, dann
  Neustart an der freiesten Stelle mit 2,5 s Schutzschild. Der Brocken zerfällt dabei (ohne Punkte).
- **Solo**: Feld 480×360, 2 s Countdown. Ende, wenn alle Leben weg sind. Ergebnis = Punkte.
- **Mehrspieler**: Feldgröße nach Spielerzahl, Start auf einem Kreis um die Mitte (Spitze nach außen):

  | Spieler | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
  |---|---|---|---|---|---|---|---|
  | Feld | 560×400 | 620×440 | 680×480 | 720×520 | 760×540 | 800×570 | 840×600 |

- Runde endet nach **3 Minuten** oder wenn niemand mehr Leben hat. Platz: Punkte, dann wer länger dabei war,
  dann übrige Leben.

## Mehrspieler-Ablauf
1. Raum anlegen → 4-stelliger Code + Link (`?raum=ABCD`); Gastgeber = älteste Sitzung.
2. `start` (Gastgeber → alle): Runde, Seed, Spielerliste (max. 8; weitere schauen zu), Gastgeber-ID. 3 s Countdown.
   Die erste Welle entsteht bei allen aus dem Seed und ist schon im Countdown zu sehen.
3. `steer` (Mitspieler → Gastgeber): Eingabe 0–5 = (Drehen + 1) + 3 × Schub, bei jeder Änderung.
4. `tick` (Gastgeber → alle, alle 5 Schritte): `t` Schritt, `w` Welle, `s` Schiffe
   (`x:y:Winkel:Punkte:Leben[:Flags]`), `r` Brocken / `b` Geschosse (`id:x:y:vx:vy:Größe|Farbe[:geboren]`),
   `x` entfernte Objekte (`id:Schritt`), `e` Ereignisse (`Schritt:Art:x:y:Wert`); im letzten Paket `p` die
   Plätze (wird 3× gesendet). Bei 8 Spielern höchstens etwa 1,5 KB je Paket.
5. Mitspieler weg (7 s ohne Lebenszeichen) → sein Schiff scheidet aus.
   Gastgeber weg oder 4 s kein Stand → Runde abgebrochen, zurück zur Lobby.

Vorausberechnung (`js/predict.js`, gleiche Datei in Curvefrens, Snekfrens und Spacefrens): Der Mitspieler läuft dem
Gastgeber um die Laufzeit voraus und schickt jede Eingabe als `i: [[Nummer, Schritt, Wert], …]` (alle noch offenen) mit
seiner Uhr `c`. Der Gastgeber wendet sie genau in diesem Schritt an und meldet die letzte angewendete Nummer und den
gemessenen Vorlauf zurück; danach regelt der Mitspieler seinen Vorlauf (Ziel: 50 ms zu früh). Bei jedem Stand
wird das ganze Spiel ab dort neu gerechnet (`h` im `tick`: Zufallsstand, Geschwindigkeiten …); Abweichungen klingen weich ab.
Schüsse und Zusammenstöße der anderen meldet nur der Gastgeber. Zuschauer spielen weiter gepuffert ab.

## Phasen
### Phase 1 – Spiel und Mehrspieler (lokal getestet)
- ✅ Solo mit Punkten und Wellen, Bestenliste Solo/Mehrspieler, Mehrspieler-Räume, Revanche, Zuschauer, eigene Töne
- ✅ Bot-Simulation 2/4/8 Spieler mit 40–160 ms Laufzeit (auch mit 3 % Paketverlust): Punkte, Ereignisse und
  Plätze beim Mitspieler identisch mit dem Gastgeber; Brocken ±0,2 Einheiten
- ✅ Im Browser getestet (Headless Edge): Solo bis Spielende, Handy-Ansicht, Mehrspieler mit zwei Tabs über
  Supabase Realtime; keine Konsolenfehler
- ✅ `supabase/schema.sql` in Supabase ausgeführt
- ✅ Bestenliste im Browser getestet
- ⬜ Mehrspieler mit mehreren echten Geräten testen (Verzögerung, Abbrüche, Gefühl beim Steuern)
- ✅ Veröffentlicht auf GitHub Pages: https://0x46unky.github.io/gamefrens/Spacefrens/

### Phase 2 – Feinschliff
- ✅ Eigenes Schiff beim Mitspieler sofort vorausberechnen (v6); Node-Test `test/net.test.js` mit 20–200 ms Laufzeit, Browser-Test mit zwei Fenstern über Supabase Realtime
- ⬜ Spielwerte nach echten Runden abstimmen (Tempo, Wellengröße, Rundenlänge)
- ⬜ Extras aus Brocken (z. B. kurz Dreifachschuss, Schild) – eigene Ideen, keine Kopie

## Offene Punkte / Risiken
- **Verzögerung**: Eigene Eingaben wirken seit v6 sofort. Bei stark schwankender Leitung (über ~80 ms) kommen einzelne
  Eingaben zu spät an; dann springt die eigene Figur kurz auf den Stand des Gastgebers.
- **Realtime-Kontingent**: 10 Pakete/s an alle Empfänger. Eine 8er-Runde von 3 Minuten sind etwa
  12 600 Nachrichten (Kontingent: 2 Mio./Monat, 100/s). Mehrere große Runden gleichzeitig können die 100/s erreichen.
- **Schummeln**: Der Gastgeber rechnet und könnte schummeln; jeder im Raum kann gefälschte Nachrichten
  senden (öffentlicher Kanal). Solo-Ergebnisse prüft der Server nur auf Plausibilität (Punkte je Welle,
  Wellen je Zeit). Für eine Freundes-Bestenliste ausreichend.

## Dateien
```
index.html          Oberfläche
css/style.css       Gestaltung
js/config.js        Supabase-Projekt und öffentlicher Schlüssel
js/i18n.js          Texte DE/EN
js/engine.js        Spiellogik (ohne DOM), Übertragung und Abspielen der Stände
js/render.js        Zeichnen (Canvas, Sternenfeld auf eigener Ebene, Funken)
js/input.js         Tastatur, Touch-Tasten, Drücken aufs Feld
js/online.js        Spieler + Bestenliste (Supabase RPC)
js/sound.js         Töne per WebAudio
js/predict.js       Vorausberechnung beim Mitspieler: Uhr mit Vorlauf, Eingaben mit Schritt
js/realtime.js      Minimaler Supabase-Realtime-Client (WebSocket, Broadcast) – wie Curvefrens
js/versus.js        Räume, Lobby, Gastgeber/Mitspieler-Nachrichten
js/app.js           Verbindet alles
supabase/schema.sql Datenbank (einmal im SQL-Editor ausführen)
```
