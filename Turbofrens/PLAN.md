# Turbofrens – Plan

Futuristisches Schwebegleiter-Rennen in Mode-7-Optik (flacher, gedrehter Boden mit Horizont) für 1–8 Spieler.
Spielgefühl angelehnt an schnelle Zukunftsrennen (hohes Tempo, Energieleiste, Boost, Beschleunigerfelder,
Boxengasse), aber mit eigenem Namen, eigenen Strecken, Fahrzeugen, Grafik, Tönen und Texten.
Bauweise wie die anderen Gamefrens: statische Seite, reines JavaScript ohne Build und ohne Bibliotheken,
Supabase-Realtime für Räume, Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | **Turbofrens**, eigene Gleiter (v6: Rumpf mit Kuppel, zwei Triebwerksgondeln, Flossen, beleuchtete Flächen in Spielerfarben), eigene Strecken | Spielprinzip frei, keine Übernahme von Namen, Figuren, Strecken oder Aussehen eines bestehenden Spiels |
| Darstellung | Mode 7 in Software: Boden zeilenweise aus einer vorgerechneten Streckentextur (mit Mip-Stufen gegen Flimmern), Nebel zum Horizont, Himmel als Panorama, Gleiter als kleine 3D-Modelle, Leuchtpfosten als Sprites. Auflösung bis 720 Zeilen, automatisch nach Display und Rechenzeit (Stufen 720/600/480/360/240), Nahbereich bilinear gefiltert | Echter Retro-Look, auf Handys flüssig (≈ 70 000 Bodenpunkte je Bild) |
| Level 1 | **Neon-Hafen** (bis v7 „Neonstadt“) im Look der Berater-Grußdemo: Nachthimmel Violett → Magenta, Sterne, Leitplanken in Magenta/Cyan; seit v8 mit der Hafen-Skyline aus VELOCITY und deren Namen, seit v9 Wasser mit Kaimauer statt Stadtraster | Wunsch des Nutzers |
| Steuerung Handy | **Neigen** = lenken (Schwerkraft in Bildschirmebene, funktioniert wie ein Lenkrad und auch flach gehalten; voller Einschlag bei 15° (v1/v2: 24°), per Regler 50–250 % einstellbar), **Gas-Knopf rechts unten, Bremse links unten** über dem Spielfeld, **Gas doppelt tippen = Boost** | v1 hatte automatisches Gas und Tippen = Bremsen; in v2 auf Wunsch durch Knöpfe ersetzt |
| Steuerung ohne Neigungssensor | Tastatur: ← → lenken, ↓/Leertaste bremsen, ↑/Umschalt Boost. Touch ohne Sensor: Joystick | Desktop und abgelehnte Sensor-Freigabe |
| Touch-Steuerung (v24, Standard auf Handys) | Joystick links (nur links/rechts, stufenlos, gleiche Glättung wie Neigung), rechts Bremse oben und Gas darunter; im Menü „Steuerung: Touch/Neigung“, am PC ausgeblendet | Lenken ohne Kippen, beide Daumen bleiben an ihrer Stelle |
| Rennen | 3 Runden, 8 Gleiter (fehlende Plätze füllen Computer-Fahrer), Start aus der letzten Reihe (solo) | Klassischer Aufholrennen-Ablauf |
| Energie | 100 %, Schaden an Leitplanke und bei Rempeleien, Boxengasse lädt auf, Boost ab Runde 2 kostet Energie, bei 0 scheidet man aus | Typischer Risiko/Nutzen-Kern des Genres |
| Computer-Fahrer | Folgen der Ideallinie mit eigener Spur, bremsen nach vorberechnetem Tempo-Profil (Kurvenradius + Bremsweg), weichen Vorausfahrenden aus, fahren bei Energiemangel in die Box, leichtes Gummiband | Wirkt lebendig, ohne unfair zu sein |
| Mehrspieler | **Jeder rechnet seinen eigenen Gleiter** und sendet 15×/s Position/Tempo; der Gastgeber rechnet zusätzlich die Computer-Fahrer. Fremde Gleiter werden vorausberechnet und geglättet; Zusammenstöße schieben nur den eigenen Gleiter | Bei Rennspielen ist eigenes Fahrgefühl ohne Verzögerung entscheidend; kaum Betrugsgefahr unter Freunden |

## Regeln (Werte in `js/engine.js`, `RULES`)
- 60 Schritte/s. Höchsttempo 620 Einheiten/s (Anzeige ×0,75 = km/h), Boost 900, Beschleunigerfeld 960.
- Streckenbreite 150, Gleiter-Radius 13. Lenkrate 2,6 rad/s langsam → 1,75 rad/s bei Höchsttempo, beim Bremsen ×1,35 (Driften).
- Boost: ab Runde 2, kostet 16 % Energie, 1,1 s. Box: +35 %/s.
- Schaden (v2 gesenkt): Leitplanke 0,018 × Aufprallgeschwindigkeit (ab 60), Schleifen 0,6 %/s, Rempeln 0,008 × Relativgeschwindigkeit.

## Schritte
1. ✅ Plan
2. ✅ Strecke (Spline, gleichmäßige Abtastung, Tempo-Profil), Fahrphysik, Runden, Energie, Computer-Fahrer + Node-Test
3. ✅ Mode-7-Darstellung, Himmel/Skyline/Sonne, Gleiter-Modelle, Leuchtpfosten, Minikarte, HUD
4. ✅ Steuerung: Neigung (inkl. iOS-Freigabe), Tippen/Doppeltipp, Tastatur, Ersatz-Touch
5. ✅ Solo-Rennen mit Countdown, Ergebnis, Bestzeiten im Browser
6. ✅ Mehrspieler-Räume (Lobby, Start, Positionen, Ergebnis)
7. ⬜ Auf echten Handys testen (Neigungsgefühl, Tempo, Schwierigkeit)
8. ✅ Sieben weitere Strecken nach VELOCITY (Strecken 2–8 aus `velocity/gen_art.py`): Themenfarben, Skyline-Bilder (`img/`, grün freigestellt), Griff, Schanzen, Lücken, Abschnitte ohne Leitplanke, Minen
9. ✅ Bestenliste in Supabase: Zeitfahren und schnellste Runde je Strecke (v16)
10. ✅ Geist der eigenen Bestzeit im Zeitfahren (v12), Geister aller Spieler über Supabase (v26)
11. ✅ Sechs Gleiter mit eigenen Werten und Formen (wie VELOCITY), Gleiterwahl mit Vorschau

## Dateien
```
index.html          Oberfläche
css/style.css       Gestaltung
js/config.js        Supabase-Projekt und öffentlicher Schlüssel
js/i18n.js          Texte DE/EN
js/tracks.js        Streckendaten und Streckenaufbau (ohne DOM); Strecken 2–8 aus VELOCITY übernommen
img/skyline_*.webp  Skylines der Strecken 2–8 (aus velocity/assets/gemini, Grün freigestellt)
js/engine.js        Fahrphysik, Runden, Computer-Fahrer (ohne DOM)
js/render.js        Mode-7-Darstellung
js/input.js         Neigung, Touch, Tastatur
js/sound.js         Töne per WebAudio
js/realtime.js      Minimaler Supabase-Realtime-Client
js/versus.js        Räume, Lobby, Positionen austauschen
js/app.js           Verbindet alles
```
