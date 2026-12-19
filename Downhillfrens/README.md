# Schmidtis Downhillfrens

Mountainbike-Downhill von der Seite: Schmidti fährt durch verschiedene Landschaften bergab und muss Baumstämme,
Felsblöcke, Stufen und Abgründe überwinden. Gespielt wird in 2D, gezeigt in echtem 3D per WebGL (Strecke als Schnitt
durch die Landschaft, Berge, Bäume, Schluchten). Ohne Bibliotheken, Deutsch/Englisch.

**Spielen:** https://0x46unky.github.io/gamefrens/Downhillfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Downhillfrens/ öffnen.
Test: `node test/engine.test.js` (der Autopilot fährt jede Strecke ins Ziel).

## Steuerung
- **Handy (quer):** links ◀ zurücklehnen (am Boden bremsen) und ▶ vorlehnen, rechts oben treten (»), unten hüpfen (▲).
  Man kann mit dem Daumen zwischen den Tasten rutschen. Beim Start schaltet das Spiel auf Vollbild und Querformat.
- **PC:** W/↑ treten · S/↓ bremsen · A/← zurücklehnen · D/→ vorlehnen · Leertaste hüpfen · P/Esc Pause · R Neustart.
- In der Luft drehen ◀ ▶ das Rad – passend zum Hang landen.

## Regeln
- Bergab gibt die Schwerkraft Tempo, Treten hilft bis etwa 45 km/h.
- Kleine Stämme, Steine und Wellen überrollt man. Große Stämme, Felsblöcke und Stufen nach oben haben eine steile
  Vorderseite: wer nicht rechtzeitig hüpft, fährt dagegen.
- **Sturz**, wenn man gegen eine Kante fährt (auch: Sprung zu kurz und gegen die Wand gegenüber), auf dem Kopf
  landet, sich überschlägt oder in einen Abgrund fällt. Dann fliegt Schmidti vom Rad, das Rad fliegt in Einzelteile
  auseinander (mit Schrei, Zeichentrick-Geräusch und Fahrradklingel). Nach gut 2 s geht es am letzten Fähnchen weiter, die
  Zeit läuft weiter.
- **Nach der Fahrt** steht Schmidti neben dem Rad: ohne Sturz jubelnd, mit jedem Sturz mehr verarztet (Pflaster, Verband, Gips, Krücken …) und das Rad immer kaputter – bis zum Totalschaden ab 7 Stürzen.
- Fähnchen (Kontrollpunkte) zeigen die Zwischenzeit und den Abstand zur eigenen Bestfahrt.

## Grußvideo (Edition 40)
Im Hauptmenü steht „Edition 40“; 🎬 **Grußvideo** startet eine 3D-Retro-Demo zum 40. Geburtstag (`js/demo.js`):
gezeichnet in 320×180 und grob hochskaliert, mit Rasterzeilen. Ablauf (im Takt der Musik, danach Schleife ab Teil 1):
Vorspann im Sternenflug → Punktkugel wird zur 3D-„40“ unter Copper-Balken („ALLES GUTE ZUM 40.“) → Synthwave-Abfahrt
mit Neon-Gitter, Sonne und Fahrer („DOWNHILL“) → rotierende Voxel-„40“ auf Plasma mit Feuerwerk. Unten läuft eine
Sinus-Laufschrift. Musik: „Happy Birthday“ (gemeinfrei) als Chiptune-Walzer in `js/music.js` (`start('demo')`), spielt
auch bei ausgeschalteter Spielmusik; nur 🔊 Stumm schaltet sie ab.
⛶ im Video schaltet nur das Video ins Vollbild (ohne Vollbild-Schnittstelle, z. B. iPhone: über die ganze Seite).

## Musik
Chiptune, komplett per WebAudio erzeugt (Pulswellen-Melodie, Arpeggio, Dreieck-Bass, Rausch-Schlagzeug). Jede
Landschaft hat eigene Tonart, Tempo, Akkordfolge und Schlagzeug (Wald 138, Alm 146 in Dur, Schlucht 126 phrygisch,
Gletscher 154, Vulkan 172 BPM). Beginnt bei „LOS!“, endet im Ziel mit Schlussakkord. „Musik: An/Aus“ im Menü und in
der Pause; 🔊 oben schaltet alles stumm.

## Bestenliste (Supabase)
- 🏆 oben oder im Menü: Bestzeit je Strecke, mit 📱/🖥️ (Gerät der Bestfahrt) und Zahl der Stürze dieser Fahrt.
- Mitmachen mit dem gemeinsamen Gamefrens-Spieler (👤 oben, derselbe Spieler-Code wie in den anderen Spielen).
  Gemeldet wird jede Zielzeit, die die eigene schlägt; ohne Netz bleibt sie in einer Warteschlange. Als Gast
  gefahrene Bestzeiten werden nach dem Anmelden nachgemeldet. Menü und Streckenwahl zeigen die beste eigene Zeit
  über alle Geräte.
- `supabase/schema.sql` legt die Tabelle `downhill_times` und die Funktionen `downhill_player`, `downhill_submit`,
  `downhill_leaderboard`, `downhill_my_rank` und `downhill_my_best` an. Die Tabelle ist für den Browser gesperrt,
  Zugriff nur über die Funktionen. Plausibilität: mindestens 15 s plus 2 s je Sturz, ein Eintrag je 2 s.
- Jede Strecke hat eine Fassung (`rev` in `js/tracks.js`). Wird eine Strecke geändert, wird `rev` erhöht und ihre
  Bestenliste beginnt neu.

## Strecken
Waldweg (leicht), Almwiese (mittel), Felsenschlucht (schwer), Gletscher (sehr schwer), Vulkan (extrem) – jede mit
eigener Landschaft (Nadelwald mit Bach, Bergwiese, rote Felsen mit Kakteen, Schnee und Eisspalten, Vulkan mit Lava).
Im Menü zeigt eine Demo-Fahrt die gewählte Strecke.

## Datenschutz
Einstellungen bleiben im Browser. Wer bei der Bestenliste mitmacht, sendet Name, Zielzeiten, Zahl der Stürze und
die Geräteart (Handy/PC) an Supabase (Frankfurt); als Gast bleibt alles im Browser. Kein Tracking, keine Werbung,
keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
