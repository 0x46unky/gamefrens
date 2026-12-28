# Curvefrens – Plan

Linienspiel im Browser mit Bestenliste und Mehrspieler für 2–8 Spieler auf einem gemeinsamen Feld.
Bauweise wie bei Snekfrens (Wrdfrens, Blockfrens): statische Seite (GitHub Pages), reines JavaScript ohne Build
und ohne Fremdbibliotheken, Supabase als Backend (nur über RPC-Funktionen), Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | Eigener Name **Curvefrens**, eigene Farben, Grafik, Töne und Texte | Das Spielprinzip (Linien mit Lücken) ist frei; Name, Code und Gestaltung bekannter Spiele dieser Art (z. B. „Achtung, die Kurve!“, „Curve Fever“) sind geschützt und werden nicht übernommen |
| Hosting | GitHub Pages, keine Abhängigkeiten | wie die anderen Spiele |
| Spieler | Dieselbe `players`-Tabelle wie Wrdfrens/Blockfrens/Snekfrens | ein Konto für alle Spiele; Spieler wird aus `fren.player`/`ratne.player`/`snek.player` übernommen |
| Bestenliste | Neue Tabellen mit Präfix `curve_`; Zugriff nur über Funktionen | gleiches Sicherheitskonzept |
| Solo-Wertung | **Überlebenszeit** (ms) | Wunsch: bei Einzelspielern wird die Zeit gemessen |
| Mehrspieler | Supabase Realtime (Broadcast), **Gastgeber rechnet** | ein gemeinsames Feld braucht eine Instanz, die über Zusammenstöße entscheidet |
| Übertragung | Gastgeber schickt alle 5 Schritte (100 ms) die neuen Punkte; Mitspieler puffern ein Paket und spielen gleichmäßig ab | 10 Nachrichten/s wie bei Snekfrens; kein Gleichlauf von Gleitkomma-Rechnungen zwischen Browsern nötig |
| Takt | Web Worker als Taktgeber | läuft weiter, wenn der Gastgeber den Tab wechselt |
| Geheimnis | Die geheime Spieler-ID wird nie über Realtime gesendet | Spieler-ID ist das Passwort |

## Regeln
- Feld in Einheiten; Linienbreite 4, Grundtempo 56 Einheiten/s (seit v3, vorher 70), Drehung 2,8 rad/s (Wenderadius 20).
- Rechenschritt 20 ms (50/s). Lenken: −1 / 0 / +1, solange die Taste gehalten wird.
- **Lücken**: alle 1,6–3,4 s (zufällig) eine Lücke von 18 Einheiten Länge; dort wird nichts gemalt.
- **Ausscheiden**: Wand oder irgendeine Linie (auch die eigene, außer dem gerade gemalten Stück).
  Geprüft werden drei Punkte am vorderen Kopfrand gegen ein Belegungsraster (1 Einheit).
- **Tempo**: +5 % alle 15 s (solo) bzw. 20 s (Mehrspieler), höchstens ×1,6.
- **Solo**: Feld 400×400, 2 s Countdown. Ergebnis = Überlebenszeit.
- **Mehrspieler**: Feldgröße nach Spielerzahl:

  | Spieler | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
  |---|---|---|---|---|---|---|---|
  | Feld | 480×360 | 540×400 | 600×440 | 640×480 | 680×500 | 720×530 | 760×560 |

- Startpunkte zufällig (mind. 15 % vom Rand, mind. 70 Einheiten auseinander), Richtung grob zur Mitte (±60°).
- Platz: wer zuletzt übrig ist, gewinnt; dann wer später ausschied; bei Gleichstand die gefahrene Strecke.

## Mehrspieler-Ablauf
1. Raum anlegen → 4-stelliger Code + Link (`?raum=ABCD`); Gastgeber = älteste Sitzung.
2. `start` (Gastgeber → alle): Runde, Seed, Spielerliste (max. 8; weitere schauen zu), Gastgeber-ID. 3 s Countdown.
3. `steer` (Mitspieler → Gastgeber): Lenkwert −1/0/1 bei jeder Änderung.
4. `tick` (Gastgeber → alle, alle 5 Schritte): `q` Paketnummer, `s` Schritte (`;`), darin je Spieler
   `x:y[:Flags]` in Zehntel-Einheiten (`g` Lücke, `d` ausgeschieden); im letzten Paket `p` die Plätze
   (wird 3× gesendet). Bei 8 Spielern etwa 420 Zeichen je Paket.
5. Mitspieler weg (7 s ohne Lebenszeichen) → seine Linie scheidet aus.
   Gastgeber weg oder 4 s kein Stand → Runde abgebrochen, zurück zur Lobby.

Vorausberechnung (`js/predict.js`, gleiche Datei in Curvefrens, Snekfrens und Spacefrens): Der Mitspieler läuft dem
Gastgeber um die Laufzeit voraus und schickt jede Eingabe als `i: [[Nummer, Schritt, Wert], …]` (alle noch offenen) mit
seiner Uhr `c`. Der Gastgeber wendet sie genau in diesem Schritt an und meldet die letzte angewendete Nummer und den
gemessenen Vorlauf zurück; danach regelt der Mitspieler seinen Vorlauf (Ziel: 50 ms zu früh). Bei jedem Paket
werden alle Linien ab dem bestätigten Stand (`h` im `tick`) neu gerechnet; vor Wänden und Spuren hält die Vorhersage an,
ausscheiden lässt nur der Gastgeber. Zuschauer spielen weiter gepuffert ab.

## Phasen
### Phase 1 – Spiel und Mehrspieler (lokal getestet)
- ✅ Solo mit Zeitmessung, Bestenliste Solo/Mehrspieler, Mehrspieler-Räume, Revanche, Zuschauer, eigene Töne
- ✅ Bot-Simulation 1–8 Spieler: Ausfälle und Plätze beim Mitspieler identisch mit dem Gastgeber, Punkte ±0,05
- ✅ Solo im Browser getestet (Headless Edge): Spur, Lücken, Zeit, Bestzeit, keine Konsolenfehler
- ✅ `supabase/schema.sql` in Supabase ausgeführt
- ✅ Bestenliste in Betrieb (Solo und Mehrspieler mit echten Einträgen)
- ⬜ Mehrspieler mit mehreren echten Geräten testen (Verzögerung, Abbrüche)

### Phase 2 – Feinschliff
- ✅ Eigene Linie beim Mitspieler sofort vorausberechnen (v8); Node-Test `test/net.test.js` mit 20–200 ms Laufzeit, Browser-Test mit zwei Fenstern über Supabase Realtime
- ⬜ Extras auf dem Feld (z. B. kurz schneller/langsamer, Wände durchlässig) – eigene Ideen, keine Kopie
- ✅ Veröffentlicht auf GitHub Pages: https://0x46unky.github.io/gamefrens/Curvefrens/

## Offene Punkte / Risiken
- **Verzögerung**: Eigene Eingaben wirken seit v8 sofort. Bei stark schwankender Leitung (über ~80 ms) kommen einzelne
  Eingaben zu spät an; dann springt die eigene Figur kurz auf den Stand des Gastgebers.
- **Realtime-Kontingent**: 10 Pakete/s an alle Empfänger. Eine 8er-Runde von 1 Minute sind etwa
  4 800 Nachrichten (Kontingent: 2 Mio./Monat, 100/s). Mehrere große Runden gleichzeitig können die 100/s erreichen.
- **Schummeln**: Der Gastgeber rechnet und könnte schummeln; jeder im Raum kann gefälschte Nachrichten
  senden (öffentlicher Kanal). Solo-Zeiten prüft der Server nur auf den Wertebereich. Für eine
  Freundes-Bestenliste ausreichend.

## Dateien
```
index.html          Oberfläche
css/style.css       Gestaltung
js/config.js        Supabase-Projekt und öffentlicher Schlüssel
js/i18n.js          Texte DE/EN
js/engine.js        Spiellogik (ohne DOM), Übertragung und Abspielen der Punkte
js/render.js        Zeichnen (Canvas, Spuren auf eigener Ebene)
js/input.js         Tastatur, Touch-Tasten, Drücken auf die Feldhälften
js/online.js        Spieler + Bestenliste (Supabase RPC)
js/sound.js         Töne per WebAudio
js/predict.js       Vorausberechnung beim Mitspieler: Uhr mit Vorlauf, Eingaben mit Schritt
js/realtime.js      Minimaler Supabase-Realtime-Client (WebSocket, Broadcast) – wie Snekfrens
js/versus.js        Räume, Lobby, Gastgeber/Mitspieler-Nachrichten
js/app.js           Verbindet alles
supabase/schema.sql Datenbank (einmal im SQL-Editor ausführen)
```
