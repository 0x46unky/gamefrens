# Ballerfrens

Bunte Bälle mit Augen rollen durch eine Parkour-Arena aus schwebenden Plattformen – mit Rampen, Brücken,
Trittsteinen und Sprungfeldern – und schießen sich mit kleinen Kugeln gegenseitig herunter. Echtes 3D per
WebGL, ohne Bibliotheken. Deutsch/Englisch.

**Spielen:** https://0x46unky.github.io/gamefrens/Ballerfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Ballerfrens/ öffnen.
Tests: `node test/engine.test.js` (Spiellogik), `node test/net.test.js` (Mehrspieler mit Verzögerung), `node test/clock.test.js` (Plattform-Uhr im Mehrspieler), `node test/ghost.test.js` (Geist), `node test/extreme.test.js` (Extrem-Strecken), `node test/custom.test.js` (eigene Strecken).

## Steuerung
- **Handy:** Menü, Lobby und Einstellungen gehen hochkant; gespielt wird quer. Beim Start schaltet das Spiel auf
  Vollbild und sperrt das Querformat (wo der Browser es erlaubt; ⛶ oben schaltet Vollbild von Hand).
- **Handy (im Spiel quer):** In der Mitte das Spielfeld. Links ein Kreis als Joystick: ziehen zum Rollen
  (relativ zur Kamera); länger voll gedrückt wird der Ball schneller, Gegensteuern bremst kräftig. Rechts oben die
  Schusstaste (gedrückt halten für Dauerfeuer), darunter die Sprungtaste. Im Menü und in der Pause lässt sich die
  Joystick-Stufe einstellen: Stufe 1 = voller Ausschlag am Kreisrand, Stufe 5 = schon bei 60 % des Radius (Standard: Stufe 3 = 80 %).
  Wischen auf dem Spielfeld dreht die Kamera; sonst dreht sie sich beim Rollen von selbst mit.
- **PC:** WASD/Pfeile rollen · Leertaste hüpfen · J/K/Enter schießen · Q/E oder Maus ziehen dreht die Kamera · P/Esc Pause.

## Musik
Chiptune, komplett per WebAudio erzeugt: im Rennen ruhig und entspannt, in der Arena tanzbar, auf den sehr schweren
Strecken treibender Chip-Rock und auf den Extrem-Strecken ein schnelles „Endgegner“-Thema. Jede Karte hat eigene
Tonart und eigenes Tempo; die Musik beginnt bei „LOS!“ und endet mit einem Schlussakkord. „Musik: An/Aus“ im Menü
und im Pausenmenü; 🔊 oben schaltet alles stumm.

## Regeln
- Geschossen wird in Blickrichtung (die Augen zeigen sie); ein Gegner in der Nähe der Blickrichtung wird anvisiert.
- Jeder Treffer erhöht den **Wumms** des Getroffenen (+11 %) und stößt ihn weg – je mehr Wumms, desto weiter.
- Wer von der Karte fällt, kommt nach 1,5 s wieder (2 s geschützt, Wumms wieder 0).
- +1 Punkt für jeden Ball, den man herunterschießt (letzter Treffer innerhalb von 6 s), −1 für jeden eigenen Absturz.
- **Rennen** (Standardmodus): durch alle Tore so schnell wie möglich ins goldene Ziel; wer abstürzt, startet am letzten Tor neu.
  Allein als Zeitfahren (zum Üben der Steuerung), mit 1–5 Computer-Bällen oder im Mehrspieler. Bestzeit je Strecke.
  Solo fährt ein **Geist** halbdurchsichtig mit; an jedem Tor siehst du den Abstand. Im Menü: **Meiner** (deine schnellste Fahrt,
  auch von anderen Geräten), **Bester** (schnellste Fahrt aller Spieler) oder **Aus**; in der Bestenliste wählt 👻 den Geist
  eines bestimmten Spielers. Wer bei der Bestenliste mitmacht, lädt seine Bestfahrten mit hoch.
  Solo startet ↻ oben links (oder Taste R) das Rennen sofort neu.
  **Replay** hinter einer Zeit (Bestenliste, eigene Bestzeit im Menü oder eigene Zielzeit im Ergebnis) spielt die gespeicherte Fahrt ab: die Kamera folgt dem Geist.
- **Arena (solo):** 3 Minuten gegen 1–5 Computer-Bälle, Stärke leicht/mittel/schwer. Bestwert je Einstellung im Browser.
- **Karten:** Rennen – zum Einstieg sechs breite, leichte Strecken (Sonnenwiese, Wolkenallee, Brückenbogen, Hügelland,
  Rundkurs, Rutschpartie), dann Himmelspfad, Turmlauf, Zickzack, Wellenbahn,
  Uhrwerk, Gipfelsturm, Talfahrt, Seiltanz, Federweg, Schlangenpfad, Kanalfahrt, Bergwerk, zum Schluss sechs sehr schwere (Nadelöhr, Zahnrad,
  Himmelsleiter, Abgrund, Feuerprobe, Korkenzieher), **Extrem** (nur solo, ohne Gegner) – Schanzenflug, Gratwanderung, Hasensprung, Sturzflug, Wolkenstiege, Fallschacht: schmale Balken und Lücken, die nur mit Anlauf oder mit Tempo aus mehreren Sprüngen hintereinander reichen; und das **Testgelände** (große Freifläche zum Ausprobieren der Steuerung, nicht in der Bestenliste); Arena – Wolkenpark, Kraterring, Säulenwald, Inselreich. Orange Plattformen bewegen sich (Fähren, Aufzüge, Schiebeplatten) – wer draufsteht, fährt mit.
  Die Karte wählt man in einer eigenen Ansicht mit Vorschau (im Menü bzw. in der Lobby auf den Kartennamen tippen).
- **Mehrspieler:** 2–8 Spieler, 3 Minuten; der Gastgeber kann mit Computer-Bällen auffüllen. Wer im Rennen im Ziel ist,
  schaut den anderen zu (◀ ▶ bzw. Pfeiltasten wechseln den Ball).
- **Strecken-Editor:** im Menü „🛠 Strecken-Editor“ (oder direkt https://0x46unky.github.io/gamefrens/Ballerfrens/editor/).
  Eigene Rennstrecken aus Bausteinen bauen (Flächen, Lücken, Rampen, Kurven, Tore, Steine, Fähren, Aufzüge …), mit
  Vorschau, Probefahrt und Rückgängig. Gespeichert im Browser, teilbar per Code oder Link; spielbar solo, mit
  Computer-Bällen und im Mehrspieler.
- **Strecken laden:** im Editor „Laden“ – offizielle Strecken, Strecken anderer aus dem Eigenbau-Pool oder ein Code,
  immer als eigene Kopie unter eigenem Namen (im Spiel öffnet „🛠 Strecken-Editor“ die gewählte Strecke direkt so).
  Streckennamen sind eindeutig, auch gegenüber den offiziellen Strecken.
- **Eigenbau:** dritter Modus neben Rennen und Arena – der Streckenpool aus eigenen Strecken (im Browser) und den
  hochgeladenen Strecken aller Spieler, mit Ersteller, dessen Zeit und Anzahl der Fahrer. Hochladen („☁ Online“ im
  Editor oder „☁ Strecke hochladen“ nach der Zielankunft) geht nur angemeldet und nur, wenn man genau diese Fassung
  selbst ins Ziel gefahren ist; danach gibt es für die Strecke Bestenliste und Geister wie bei den eingebauten.
  Geänderte Strecken muss man erneut hochladen (die Bestenliste beginnt dann neu). Höchstens 30 Strecken je Spieler.
- **Online-Bestenliste:** im Menü „🏆 Bestenliste“. Rennen: Bestzeit je Strecke; Arena: meiste Punkte je Karte,
  Gegnerzahl und Stärke. Es zählen Solo-Runden. Mitmachen mit Namen; derselbe Spieler-Code gilt in allen Gamefrens-Spielen.
  Hinter jedem Eintrag steht 📱 (Handy) oder 🖥️ (PC): eine gemeinsame Liste, aber je Spieler ein Eintrag pro Gerät.
  Als Handy zählt jedes Gerät mit Touchscreen (das Spiel zeigt dort Joystick und Tasten), also auch Tablets.
  Angemeldet zeigen Menü und Kartenauswahl die eigene Bestzeit über alle Geräte (vom anderen Gerät mit 📱/🖥️ dahinter),
  „Replay“ im Menü spielt dann auch eine Bestfahrt vom anderen Gerät ab.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet. Jeder rechnet seinen
eigenen Ball (kein Verzug beim Rollen); der Gastgeber rechnet die Computer-Bälle, entscheidet Treffer und zählt
die Punkte. Verlässt er den Raum, wird die Runde abgebrochen. Nutzt Supabase Realtime im selben Projekt wie die
anderen Gamefrens-Spiele (öffentliche Kanäle).

## Bestenliste (Supabase)
`supabase/schema.sql` legt die Tabelle `baller_scores` und die Funktionen `baller_player`, `baller_submit`,
`baller_leaderboard` und `baller_my_rank` an. Die Tabelle ist für den Browser gesperrt, Zugriff nur über die Funktionen;
die Spieler kommen aus `public.players` (Wrdfrens). Der Server prüft Werte nur auf Plausibilität (Rennzeit ≥ Torstrecke
/ 16 m/s, Arena −90 bis 90 Punkte, ein Eintrag je Sekunde). Ohne Netz bleiben Ergebnisse in einer Warteschlange.

## Datenschutz
Einstellungen bleiben im Browser. Wer bei der Bestenliste mitmacht, sendet Name, Solo-Bestwerte und die Bestfahrten
(Geister: Positionen der eigenen Kugel) an Supabase (Frankfurt), hochgeladene Strecken mit Namen und Bausteinen ebenfalls; ohne Anmeldung bleiben die Bestwerte im Browser. In Räumen gehen nur der gewählte Name, eine zufällige
Sitzungs-ID und der Spielstand an die Mitspieler (Supabase Realtime, Frankfurt); gespeichert wird bei angemeldeten Spielern nur Platz und Teilnehmerzahl für die globale Bestenliste. Kein Tracking, keine Werbung,
keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
