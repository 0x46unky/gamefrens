# MO's Drumfrens – Plan

Rhythmusspiel im Stil von Gitarren-Rhythmusspielen, aber fürs Schlagzeug: Zu funkigen Chiptunes fallen Noten auf
drei Spuren auf eine Trefferlinie zu – wer im richtigen Moment schlägt, spielt die Schlagzeuglinie selbst. Eigenes
Spiel mit eigenem Namen, eigener Figur (MO) und eigener Musik.

Bauweise wie die anderen Gamefrens-Spiele: statische Seite (GitHub Pages), reines JavaScript ohne Build und ohne
Bibliotheken, Deutsch/Englisch, Gamefrens-Farbschema. Alle Töne und Lieder werden per WebAudio erzeugt.

## Spuren und Steuerung
| Spur | Instrument | PC | Handy |
|---|---|---|---|
| links | Hi-Hat (auch Becken) | A / J / ← | linkes Drittel antippen |
| Mitte | Snare (auch Toms) | S / K / ↓ / Leertaste | mittleres Drittel |
| rechts | Bassdrum | D / L / → | rechtes Drittel |
| halblinks (nur Lieder 4 und 5) | Tom | W / I | zweites Fünftel |
| halbrechts (nur Lieder 4 und 5) | Stand-Tom | E / O | viertes Fünftel |
| | Pause | P / Esc | ⏸ |

Mehrere Finger gleichzeitig gehen (Hi-Hat + Bassdrum kommen oft zusammen). Handy hochkant **und** quer spielbar.

## Regeln
- Zeitfenster: **Perfekt** ±45 ms (100 P.), **Gut** ±90 ms (70 P.), **OK** ±135 ms (40 P.), sonst **Daneben**.
- Schlag ohne Note in der Nähe = Fehlschlag: bricht die Serie.
- Serie (Combo) erhöht den Multiplikator: ab 8 ×2, ab 16 ×3, ab 24 ×4.
- **Groove-Meter**: steigt mit Treffern, fällt mit Fehlern; steuert Bühnenlicht und Publikum. (v1: kein Abbruch.)
- Am Ende: Punkte, Trefferquote, Note (S ≥ 95 %, A ≥ 85 %, B ≥ 70 %, C ≥ 55 %, sonst D), längste Serie,
  Rekord je Lied und Stufe im Browser.
- Gespielte Schläge erklingen sofort (eigenes Schlagzeug); das Lied selbst läuft ohne Schlagzeug.
- Latenz-Ausgleich: Audio-Uhr per `getOutputTimestamp`, dazu eine Einstellung „Verzögerung“ in ms.

## Schwierigkeit (aus derselben Schlagzeuglinie abgeleitet)
| Stufe | Noten |
|---|---|
| Leicht | nur Viertel: Hi-Hat auf den Schlägen, Snare-Backbeat, Bassdrum auf Vierteln |
| Mittel | Achtel, keine Ghost-Notes |
| Schwer | alles: Sechzehntel, Ghost-Notes, synkopierte Bassdrum, Fills mit Toms |

## Lieder (v1, alle eigene Kompositionen)
| # | Titel | Tempo | Stil |
|---|---|---|---|
| 1 | Rampenlicht (Titelmusik) | 108 | kurz, zum Reinkommen |
| 2 | Pixel Pocket | 96 | Swing-Funk, Em7–A9 |
| 3 | Cartridge Strut | 102 | geradliniger 16tel-Funk |
| 4 | Disco Bitwise | 116 | Disco, Four-on-the-floor, offene Hi-Hats |
| 5 | MO's Breakdown | 110 | Ghost-Notes, Synkopen, Breaks |

Instrumente: Slap-Bass (Rechteck mit Filterhüllkurve, Oktav-Pops), Clavinet-Stabs (kurze Pulswellen-Akkorde),
Lead (warmer Synth: verstimmte Sägezähne + Pulswelle durch Tiefpass mit Resonanz, leicht verzerrt), Arpeggio-Glitzer.

## Intro: 3D-Retro-Video
MO – Schlagzeuger im Stil einer Avatar-Figur (großer runder Kopf, einfache Formen) mit braunem Vollbart,
Haarkranz und Brille – spielt im Rampenlicht zur Titelmusik. Echtes 3D per WebGL in 240 Zeilen Höhe, grob hochskaliert,
Farben geordnet gedithert, Rasterzeilen. Spotlicht mit sichtbarem Lichtkegel, farbige Scheinwerfer im Refrain,
Publikum als Silhouetten, Chrom-Schrift. Die Figur spielt genau die Noten der Titelmusik (Hände, Fuß, Kopfnicken).
Kameraschnitte: Totale im Dunkeln → Licht an → Kamerafahrt → Nahaufnahme Gesicht → Bassdrum mit „MO“-Logo →
Fill von oben → Titel. Überspringbar; im Menü steht MO im Hintergrund.

## Technik
- `js/songs.js` Lieder als Daten (Akkorde, Bass, Stabs, Melodie, Schlagzeugmuster je Abschnitt) + Zeitraster
- `js/engine.js` Notenliste je Stufe, Bewertung, Punkte, Serie, Groove (rein, in Node testbar)
- `js/sound.js` Audio-Kontext, Schlagzeugklänge, Synth-Stimmen
- `js/music.js` Sequenzer (plant das Lied auf der Audio-Uhr)
- `js/highway.js` Notenbahn (2D-Canvas mit Perspektive)
- `js/gl.js` WebGL-Hilfen (aus Downhillfrens), `js/intro.js` 3D-Szene mit MO
- `js/i18n.js`, `js/app.js`, `test/engine.test.js`

## Stand
- ✅ v1: spielbar solo, 5 Lieder × 3 Stufen, Intro-Video, Rekorde im Browser, Hauptmenü-Eintrag
- ✅ Node-Test: Stufen bauen aufeinander auf, Autospieler erreicht in jedem Lied und jeder Stufe 100 %
- ✅ Im Browser getestet (Headless Chrome): Intro mit allen Kameraeinstellungen, Menü, Spiel mit Tastatur-Autospieler
  (99,7 %, Timing ±3 ms), Ergebnis, Handy hochkant
- ✅ v2: Online-Bestenliste (Supabase, gemeinsamer Gamefrens-Spieler, `supabase/schema.sql`), MO überarbeitet
- ✅ v18: Lieder 4 und 5 mit fünf Spuren (Tom, Stand-Tom) und je fünf Fills
- [ ] später: Kalibrierung per Klopftest,
  Star-Power-artiger „Funk-Modus“, Mehrspieler-Duell
