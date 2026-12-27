# MO's Drumfrens

Rhythmusspiel fürs Schlagzeug: Zu funkigen Chiptunes fallen Noten auf drei Spuren – **Hi-Hat** (links), **Snare**
(Mitte) und **Bassdrum** (rechts) – auf eine Trefferlinie zu. Die Lieder 4 und 5 haben fünf Spuren (dazu **Tom** und **Stand-Tom**). Wer im richtigen Moment schlägt, spielt die
Schlagzeuglinie des Lieds selbst. Als Intro spielt MO – mit Bartkranz um den Mund, Haarkranz und Brille – im Rampenlicht
(3D-Retro-Video per WebGL). Ohne Bibliotheken, alle Klänge per WebAudio, Deutsch/Englisch.

**Spielen:** https://0x46unky.github.io/gamefrens/Drumfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Drumfrens/ öffnen.
Test: `node test/engine.test.js`.

## Steuerung
- **PC:** A / J / ← Hi-Hat · S / K / ↓ / Leertaste Snare · D / L / → Bassdrum · bei fünf Spuren W / I Tom, E / O Stand-Tom · P / Esc Pause. Im Menü ↑ ↓ Lied, Enter spielen.
- **Handy (hoch- oder querkant):** linkes, mittleres oder rechtes Drittel (bei fünf Spuren: Fünftel) antippen; mehrere Finger gleichzeitig gehen.

## Regeln
- Zeitfenster: **Perfekt** ±45 ms (100 P.), **Gut** ±90 ms (70 P.), **OK** ±135 ms (40 P.), sonst **Daneben**.
- Je 8 Treffer am Stück steigt der Multiplikator (×2, ×3, bis ×4). Daneben oder ein Schlag ohne Note beendet die Serie.
- **Groove-Meter** steigt mit Treffern und fällt mit Fehlern; mit viel Groove gehen mehr Scheinwerfer an und das
  Publikum reißt die Arme hoch.
- Ergebnis: Punkte, Trefferquote, Note (S ≥ 95 %, A ≥ 85 %, B ≥ 70 %, C ≥ 55 %, sonst D), Sterne, längste Serie,
  Auswertung des Timings (im Schnitt zu früh/zu spät, mit Tipp für die Verzögerung). Rekord je Lied und Stufe im Browser.
- Gespielte Schläge erklingen sofort; das Lied läuft ohne Schlagzeug – wer nicht trifft, hört Lücken.

## Online-Bestenliste
Wie bei den anderen Gamefrens-Spielen: Über 👤 einen Spieler anlegen (oder mit dem Spieler-Code aus einem anderen
Spiel anmelden). Gemeldet wird die beste Punktzahl je Lied und Stufe; 🏆 zeigt die Liste (Lied mit ◀ ▶, Stufe wählbar).
Ohne Verbindung warten Ergebnisse im Browser und werden später gesendet. Server: Tabelle `drum_scores` und
RPC-Funktionen in `supabase/schema.sql` (gleiches Supabase-Projekt, Tabelle für den Browser gesperrt, Punkte auf
Plausibilität geprüft). Ändert sich ein Lied, bekommt es in `js/songs.js` ein höheres `rev` und damit eine neue Liste.

## Stufen und Einstellungen
- **Leicht:** nur Viertel (höchstens zwei Noten zugleich) · **Mittel:** Achtel ohne Ghost-Notes · **Schwer:** alles,
  mit Sechzehnteln, Ghost-Notes, synkopierter Bassdrum und Tom-Fills (Toms liegen auf der Snare-Spur, in den Liedern 4 und 5 auf eigenen Spuren; Becken auf der Hi-Hat-Spur).
- **Notentempo:** ruhig / normal / schnell (wie lange eine Note sichtbar ist).
- **Verzögerung:** −150 … +300 ms, für Kopfhörer mit Verzögerung. Die Audio-Uhr wird ohnehin über
  `getOutputTimestamp` mit dem Gehörten abgeglichen.

## Lieder (eigene Kompositionen, `js/songs.js`)
Rampenlicht (Titelmusik, 108 BPM) · Pixel Pocket (Swing-Funk, 96) · Cartridge Strut (Sechzehntel-Funk, 102) ·
Disco Bitwise (Disco, 116) · MO's Breakdown (Ghost-Notes & Breaks, 110). Jedes Lied besteht aus Abschnitten mit
Akkorden, Slap-Bass, Clavinet-Stabs, Flächen (folgen den Akkorden, steigen nach dem Break ein), Melodie, Arpeggio und Schlagzeugmustern (16 Zeichen je Spur und Takt); am Ende
eines Abschnitts kommt ein Fill (in den Liedern 4 und 5 auch in jedem vierten Takt), am Anfang des nächsten ein Becken. Die Notenliste jeder Stufe wird daraus abgeleitet.

## Intro (`js/intro.js`)
Echtes 3D per WebGL in 240 Zeilen Höhe, grob hochskaliert, Farben geordnet gedithert, Rasterzeilen. MO im Stil
einfacher Avatar-Figuren (runder, schmaler Kopf, flacher schwarzer Bartkranz um den Mund, Wangen frei, kurzer flacher Haarkranz,
runde Brille, blinzelnde Augen)
an einem Schlagzeug mit Bassdrum („MO“-Fell), Snare, Hi-Hat, zwei Toms, Stand-Tom, Crash und Ride. Hände (mit
einfacher inverser Kinematik für die Arme), Füße und Kopfnicken folgen exakt den Noten der Titelmusik; Felle und
Becken wackeln beim Schlag. Spotlicht mit sichtbarem Lichtkegel, farbige Scheinwerfer, Publikum als Silhouetten.
Ablauf: Dunkelheit mit Hi-Hat („GAMEFRENS präsentieren“) → Licht an → Kamerafahrt → Nahaufnahme → Titel
„MO's DRUMFRENS“ → MO mit Bassdrum von vorn → Fill von oben → Rundflug → Schlussbild, dann Menü. Überspringbar; im Menü
wartet MO im Hintergrund. 🎬 im Menü spielt das Intro erneut.

## Leistung auf schwachen Geräten
- Ton: Schlagzeugklänge werden nach dem Start einmal vorab berechnet (`OfflineAudioContext`) und dann nur noch als
  Puffer abgespielt; auf Touch-Geräten läuft WebAudio mit `latencyHint: 'balanced'` (größerer Puffer, kein Knacksen),
  der Sequenzer plant 0,3 s voraus.
- Bild: Notenbahn höchstens 60 Bilder/s, Intro und Menü-Hintergrund 30 Bilder/s. Drei Qualitätsstufen
  (`drum.quality` im Browser): 2 = volle Pixeldichte mit Leuchten (Start am PC), 1 = Pixeldichte ≤ 1,5 ohne
  Weichzeichner-Schatten (Start auf Touch-Geräten), 0 = Pixeldichte 1, ohne Lichtkegel, Intro in 180 Zeilen.
  Wird es dauerhaft zu langsam (Notenbahn unter ~42, Intro unter ~21 Bildern/s), geht es automatisch eine Stufe runter.
