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
| Steuerung Handy | Querformat. Links ein Kreis als Joystick (bewegt relativ zur Kamera). Mitte Spielfeld, rechts oben die Schusstaste (gedrückt halten = Dauerfeuer), darunter die Sprungtaste (seit v5; vorher Tippen auf den Joystick) | gewünscht |
| Vollbild/Hochkant | Wie Turbofrens: Spielstart am Handy schaltet Vollbild, sperrt Querformat und hält den Bildschirm an; ⛶ schaltet von Hand. Hochkant gibt es nur Menü, Lobby und Ergebnis – im Spiel erscheint „quer halten“ (solo pausiert) | Spielen nur quer; Einstellungen und Spielauswahl bequem in jeder Lage |
| Schwung & Empfindlichkeit | Voller Ausschlag in Fahrtrichtung lädt in 2,5 s „Schwung“ auf (Rollwiderstand bis −40 % → ≈ 14 m/s); Lenken gegen die Fahrt greift bis 2,4× so stark. Joystick-Stufe 1–5 (seit v29, vorher 80–250 %): voller Ausschlag bei 100/90/80/70/60 % des Kreisradius, Standard Stufe 3 | Wer durchzieht, wird belohnt; hohes Tempo muss sich trotzdem bremsen lassen. Wie die Neigung bei Turbofrens einstellbar |
| Augen | Kugel hat eine eigene Drehlage (nur Darstellung), rollt ohne Rutschen mit; langsam/im Stand richtet sie sich auf, Blick = Schussrichtung | Rollen sichtbar machen, ohne die Zielanzeige im Stand zu verlieren |
| Bewegliche Plattformen | Quader mit `move` (Weg ± Achse, Periode, Phase) pendeln mit kurzem Halt an den Enden; Bälle auf ihnen fahren mit und nehmen beim Absprung das Tempo mit. Uhr = Spielschritte seit Rundenbeginn (im Mehrspieler laufend an den Gastgeber angeglichen) | Fähren, Aufzüge und Schiebeplatten bringen Timing ins Spiel, ohne neue Steuerung |
| Wegenetz mit Bewegung | Punkte auf beweglichen Plattformen wandern mit; Kanten zu festen Flächen gibt es nur an den Wegenden – dort warten die Computer-Bälle, bis die Plattform da ist | Bots schaffen alle Strecken, ohne Sonderregeln je Karte |
| Streckenbaukasten | `MAPS.course(…)` baut Strecken Abschnitt für Abschnitt (Plattform, Lücke, Steine, Rampe, Kurve, Balken, Hürden, Sprungfeld, Fähre, Aufzug, Schiebeplatte, Tor, Ziel) | neue Strecken in wenigen Zeilen, Abstände passen zur Sprungweite |
| Kartenauswahl | Eigene Ansicht wie die Streckenwahl bei Turbofrens: Karten mit Vorschau (Schrägansicht auf Canvas 2D), Merkmalen, Bestwert; hochkant untereinander, quer nebeneinander zum Wischen | Übersicht bei vielen Karten |
| Steuerung PC | WASD/Pfeile rollen, Leertaste hüpfen, J/K/Enter schießen, Q/E oder Maus ziehen dreht die Kamera, P/Esc Pause | |
| Physik | Kugel gegen gedrehte Quader (OBB), feste Schrittweite 1/120 s, Schwerkraft 22 m/s², Sprung 9 m/s (≈ 1,8 m hoch), Sprungfelder 17 m/s | einfache, stabile Rechnung ohne Bibliothek; Spiellogik ohne DOM (für Mehrspieler und Node-Tests) |
| Mehrspieler | Wie Turbofrens: **jeder rechnet seinen eigenen Ball** und sendet 12×/s Position/Tempo/Blickrichtung. Der Gastgeber (älteste Sitzung) rechnet zusätzlich die Computer-Bälle, **entscheidet Treffer** und führt die Punkte. Fremde Bälle werden vorausgerechnet und geglättet; Zusammenstöße schieben nur den eigenen Ball | Rollen und Hüpfen ohne Verzögerung; ein einziger Schiedsrichter für Treffer und Punkte, damit alle denselben Stand sehen |
| Rennmodus | Strecke mit Toren bis zum goldenen Ziel, Zeit zählt. 0–5 Computer-Bälle oder Mehrspieler; Schießen bleibt an (wegschubsen gehört dazu). Absturz = Neustart am letzten Tor | Zum Üben der Steuerung allein (Zeitfahren) und zugleich ein eigener Spielmodus für mehrere |
| Rennen im Mehrspieler | Jeder rechnet Tore und Zielzeit seines Balls selbst und sendet sie im Ballstand mit; Ende, wenn alle Menschen im Ziel sind, 30 s nach dem ersten oder nach 5 Minuten | Gleiches Modell wie beim Kampf, keine zusätzlichen Nachrichten |
| Computer-Bälle | Wegenetz wird aus der Karte erzeugt (Punkte auf begehbaren Flächen, Kanten zum Rollen, Springen, Sprungfeld), A* zum Ziel, schießen mit Zielfehler | fühlt sich nach Absicht an, ohne dass die Karte von Hand beschriftet werden muss |

## Regeln (Werte in `js/engine.js`, `RULES`)
- Ball Radius 0,5 m, Beschleunigung 26 m/s² am Boden, 9 in der Luft, Höchsttempo am Boden ≈ 8,7 m/s, mit vollem Schwung ≈ 14 m/s.
- Schuss: höchstens alle 0,32 s, Kugel 30 m/s, leichte Schwerkraft, fliegt höchstens 1,4 s.
- Treffer: Wumms +11 %, Stoß 4 m/s + 0,1 × Wumms (dazu etwas nach oben), 0,25 s weniger Kontrolle.
- Kampf: Startpunkte jede Runde aus dem Seed gemischt. Absturz unter y = −18: raus, Neustart nach 1,5 s an einem zufälligen
  freien Startpunkt (≥ 5 m zu anderen Bällen, nicht derselbe wie zuletzt), 2 s geschützt, Wumms auf 0.
- **Solo:** 3 Minuten gegen 1–5 Computer-Bälle (Stärke wählbar).
- **Mehrspieler:** 2–8 Spieler, 3 Minuten, der Gastgeber kann mit 0–4 Computer-Bällen auffüllen (höchstens 8 Bälle).
- **Rennen:** Tor = Ring (Radius 2,4 m), durchfahren, wenn der Ballmittelpunkt innerhalb des Radius liegt. Neustart nach
  0,8–1,4 s am letzten Tor (Blick in Fahrtrichtung, 1 s geschützt), im Ziel nicht mehr treffbar. Höchstens 5 Minuten.
  Bestzeit je Strecke im Browser.

## Karten (`js/maps.js`)
Rampen (`ramp(a, b, w)`) werden nach dem Bau jeder Karte von `fitRamps` an die anschließenden Plattformen angepasst:
Ende genau auf Kante und Oberkante (Höhe ±0,25 m, Kante bis 1,6 m entfernt), oben ohne Überstand, unten unter der
Plattform verschwindend; trifft die Rampe schräg auf eine Kante, füllt eine flache Anschlussplatte (`landing`) den Keil.
Freie Enden behalten 0,3 m Überstand. `engine.test.js` tastet alle Rampenenden ab und meldet Kanten ab 1 cm.
| Karte | Art | Inhalt |
|---|---|---|
| Wolkenpark | Arena | Mitte mit Podest, vier Inseln, Türme, Rampen, Trittsteine, zwei Sprungfelder |
| Kraterring | Arena | Acht Plattformen im Kreis (abwechselnd hoch/tief) mit Brücken, Rampen zur Mittelinsel, Sprungfeld zur Aussicht |
| Himmelspfad | Rennen | ≈ 230 m: Brücke, Slalom-Mauern, Trittsteine, Rampe, Balken, Sprungfeld, Lücken; zweite Hälfte mit Fähre, Kurve, Aufzug, Hürden, Schiebeplatte (10 Tore) |
| Turmlauf | Rennen | ≈ 215 m: vier Runden spiralförmig um einen Turm, jeder Sprung 0,8 m höher, Ziel oben auf dem Turm (8 Tore) |
| Säulenwald | Arena | Vier Felder mit Spalten und schmalen Brücken, Säulen in drei Höhen (überspringbar bis reine Deckung), Sprungfelder zum Hochsitz |
| Inselreich | Arena | Mittelinsel und sechs Inseln im Ring, nur über Trittsteine verbunden; Sprungfeld zur Aussicht |
| Zickzack | Rennen | ≈ 190 m: Rampen im Zickzack, Mauerhürden, Abstieg über Steine, Sprungfeld, Treppe; zweite Hälfte mit Fähre, Hürden, Steinen, Schiebeplatte (8 Tore) |
| Wellenbahn | Rennen | ≈ 220 m: Achterbahn aus Rampen mit Lücken an Kuppen und Tälern, zwei Kurven, Fähre, Lückenstrecken – lohnt Schwung (8 Tore) |
| Uhrwerk | Rennen | ≈ 190 m, alles in Bewegung: vier Fähren, drei Schiebeplatten, drei Aufzüge (hinauf und hinab), Hürden, Sprungfeld (6 Tore) |
| Testgelände | Rennen (Test) | 120 × 120 m Freifläche zum Üben der Steuerung, einzelne Blöcke, Treppe, Säulen, Rampe, Balken, Hürden, Sprungfeld; 4 Tore. Ohne Wegenetz, nicht online |
| Gipfelsturm | Rennen | ≈ 200 m immer bergauf: Treppen, Rampen, Trittsteine, drei Aufzüge, Sprungfeld, Balken (7 Tore) |
| Talfahrt | Rennen | ≈ 210 m steil bergab (40 m Höhenunterschied): lange Rampen, Absätze zum Hinunterrollen, Hürden, Fähre, Schiebeplatte (7 Tore) |
| Seiltanz | Rennen | ≈ 220 m auf schmalen Balken, versetzten Stegen und kleinen Steinen; schmale Fähren und Schiebeplatte (8 Tore) |
| Federweg | Rennen | ≈ 190 m von Sprungfeld zu Sprungfeld (sieben Stück), dazwischen Rampen hinab, Hürden, Fähre (6 Tore) |
| Schlangenpfad | Rennen | ≈ 200 m in Schlangenlinien mit acht Kurven: Pfosten-Slalom, Hürden, Fähren, Schiebeplatte, Aufzug (7 Tore) |
| Sonnenwiese | Rennen, Einsteiger | ≈ 110 m, 8 m breit und flach: zwei sanfte Rampen, eine Reihe niedriger Hürden (5 Tore) |
| Wolkenallee | Rennen, Einsteiger | ≈ 130 m breite Allee mit leichtem Auf und Ab, ein Sprungfeld auf eine große Terrasse (5 Tore) |
| Brückenbogen | Rennen, Einsteiger | ≈ 130 m: große Inseln, 5 m breite Brücken, eine Bogenbrücke, Pfosten auf breiter Fläche (5 Tore) |
| Hügelland | Rennen, Einsteiger | ≈ 150 m breite Wellen aus sanften Rampen, zwei flache Stufen (5 Tore) |
| Rundkurs | Rennen, Einsteiger | ≈ 120 m, vier weite Kurven, breite Brücke, eine Hürde (5 Tore) |
| Nadelöhr | Rennen, sehr schwer | ≈ 140 m: 1,2 m schmale Balken mit Versatz, kleine Steine (auch steigend), Pfosten-Slalom (5 Tore) |
| Zahnrad | Rennen, sehr schwer | ≈ 120 m fast nur bewegliche Teile: kleine Fähren und Schiebeplatten mit kurzem Takt, Aufzüge (5 Tore) |
| Himmelsleiter | Rennen, sehr schwer | ≈ 110 m steil hinauf: 1 m hohe kurze Stufen, steigende Steine, zwei Sprungfelder auf kleine Absätze (5 Tore) |
| Abgrund | Rennen, sehr schwer | ≈ 130 m weite Lücken (bis 3,2 m), nur mit Schwung: Rampen hinab, kleine Landeflächen (5 Tore) |
| Feuerprobe | Rennen, sehr schwer | ≈ 180 m alles auf einmal: Balken, Pfosten, Fähre, Steine, Sprungfeld, Schiebeplatte, weite Lücke, Aufzug (6 Tore) |
| Schanzenflug | Extrem | ≈ 470 m, 94 m bergab: lange Steilrampen, Flüge 17–21 m auf tiefere Landeflächen, schmale Balken und Rampen (7 Tore) |
| Gratwanderung | Extrem | ≈ 200 m fast nur schmal: Balken 0,8–1 m, schräge Stege, Steine 1,4 m, enge Rampe und Hürden (5 Tore) |
| Hasensprung | Extrem | ≈ 560 m flach: 40–50 m Anlaufbahnen, Lücken 14–19 m – nur mit Tempo aus Dauerhüpfen (7 Tore) |
| Sturzflug | Extrem | ≈ 380 m, 78 m bergab auf Rampen 1,2–1,8 m breit, unten Lücken 11–19 m (7 Tore) |
| Wolkenstiege | Extrem | ≈ 490 m bergauf: Sprünge 1,2 m höher über 10,5 m (Anlauf) bzw. 13,5–14 m (Hüpfen), schmale Balken dazwischen (8 Tore) |

**Extrem-Strecken** (`extreme: true`, v36): nur solo, ohne Computer-Bälle und ohne Wegenetz, in der Lobby nicht wählbar
(`MAPS.forMode(mode, false)`). Gemessene Sprungweiten (Absprung an der Kante, gleiche Höhe): 8 m/s ≈ 10,5 m, 14 m/s (voller
Schwung) ≈ 14,5 m, 20 m/s ≈ 19 m, 28 m/s ≈ 25 m; 1,2 m höher: 8,5 / 12 / 15,5 m; 2 m tiefer: 13,5 / 18 / 23 m. Höher als
≈ 1,2 m geht nicht sicher (Scheitel 1,84 m). Tempo über 14 m/s nur durch Hüpfen: In der Luft schiebt der Stick weiter
(11 m/s²) bei kaum Luftwiderstand, am Boden bremst der Rollwiderstand sofort – der Absprung über eine Hüpf-Lücke muss
direkt aus einer Landung kommen. Nach jedem Tor genug Anlauf (Neustart steht), nach schnellen Landungen ≥ 16 m Platz.
Der Baukasten schreibt eine Fahrlinie (`line`, mit Hüpf-Markierung `.hop()`) für den Testpiloten in `test/extreme.test.js`.

## Strecken-Editor (`editor/`, `js/custom.js`)
Eigene Strecke = `{ id: 'u…', name, steps: [['plat', 6, 4, 0], ['gap', 2], …] }` – jeder Baustein ist ein Aufruf des
Streckenbaukastens (`Custom.SPEC`: Werte, Bereiche, Standard); Start und Ziel setzt `Custom.build` selbst, danach `fitRamps`.
Beim Aufbau wird jeder Wert auf seinen Bereich begrenzt (auch aus fremden Codes), höchstens 120 Bausteine.
Gespeichert in `localStorage['baller.custom']`; `Custom.sync()` trägt sie beim Spielstart vor dem Testgelände in `MAPS.list`
ein (`level: 'custom'`). Fassung `rev` = Prüfsumme der Bausteine (Bestzeit und Geist je Fassung). Nicht online (`offline()`
in app.js wie das Testgelände). Teilen: `BF1.` + Base64url von `{ n, s }`, Link `editor/?code=…`. Probefahrt: `?track=<id>`.
Mehrspieler: das Start-Paket enthält `track` (die Bausteine), die anderen bauen sie mit `Custom.register` nach.
Quader haben neben `yaw`/`pitch` ein optionales `roll` (Rollen um die eigene Längsachse; Engine, Render, Vorschau, `ramp(…, roll)`).
Röhre/Halfpipe (`pipe` im Baukasten): Segmente um die Achse, Innenseite zeigt zur Achse; nur der Boden schließt per
`fitRamps` an; Röhrendach `glass: true` (Render: eigener Durchgang mit Alpha 0,22, ohne Tiefe schreiben). Klebefläche
`sticky: true`: Rollwiderstand `RULES.stickyDrag` 16, Landung behält 10 % des Tempos, kein Federn, kein Schwung.
Röhreneingang: Stirnseiten der Wandsegmente sind gerade – wer seitlich versetzt anrollt, stößt dagegen; dafür gibt es den
optionalen Trichter (v40, `tubeBuild`): Öffnung Rechteck (d + 4) × (d + 1), jedes Segment läuft von seiner Stelle an der
Öffnung (Boden Mitte, Bodenecken, Seitenmitte, Dachecken, Dach) zu seiner Stelle in der Röhre. Röhre mit Winkel −85°…+30°:
seit v43 ohne Biegung – die ganze Röhre samt Trichter steht im Winkel (Öffnung quer zur Röhrenachse, bei steilen Röhren
also fast waagerecht wie ein Schacht). Kurve (v41, `curve` ±90/±180, + = rechts): eine Wendel mit gleichbleibender Steigung, Kurs dreht
gleichmäßig (Stücke ≤ 15°), Bodenradius max(Länge·cos(Winkel)/Kurvenwinkel, r + 1,5); danach `c.dir` gedreht, weiter am
Röhrenende. Jeder Querschnitt hat eigene Quer- und Innennormale. Nur Vielfache von 90°, weil alle anderen Bausteine achsparallel sind.
Steiler als −30°: Auffangfläche 1,2 m unter dem Röhrenende (die Öffnung zeigt dann nach unten). Wandsegmente mit
beliebiger Lage über `segBox` (Gieren/Nicken aus der Richtung, Rollen aus der gewünschten Innennormale).

## Mehrspieler-Ablauf
1. Raum anlegen → 4-stelliger Code + Link (`?raum=ABCD`); Gastgeber = älteste Sitzung. Mehr als 8 schauen zu.
2. `start` (Gastgeber → alle): Seed, Spielerliste, Anzahl/Stärke der Computer-Bälle, Dauer. 3 s Countdown.
3. `ball` (jeder Mitspieler, 12×/s): eigener Stand `[x, y, z, vx, vy, vz, Blick, raus, geschützt, Wumms, Tor, Ziel, jx, jz, Schwung]`
   (jx/jz = Joystick in Weltrichtung). Jedes Paket trägt die Sendezeit `t` und als Echo `e` die zuletzt empfangenen Zeitstempel
   der anderen mit Haltedauer → Hin-und-zurück-Zeit ohne Zusatznachrichten. Empfänger rechnen fremde Bälle mit `Engine.simBall`
   ab dem Stand um die Laufzeit voraus (höchstens 0,4 s) und bauen den Sprung zur Anzeige als Versatz ab (10/s).
4. `bots` (Gastgeber, 12×/s): Computer-Bälle `c`, eigener Ball `h`, 3×/s Punkte `s`; am Ende dreimal mit `fin`. Dazu die Plattform-Uhr `k` (ms seit Beginn des Countdowns): Mitspieler lassen ihre Uhr bis zu 1,5× so schnell bzw. halb so schnell laufen, bis sie passt; ab 3 s Abstand wird sie direkt gestellt.
5. `shot` (wer den Ball rechnet): neuer Schuss mit Startpunkt und Tempo; die anderen holen ~60 ms Laufzeit nach.
6. `hit` (Gastgeber): Treffer mit Richtung und neuem Wumms – nur beim Besitzer des getroffenen Balls wirkt der Stoß.
7. `fall` (wer den Ball rechnet): Absturz mit dem letzten Treffer; der Gastgeber zählt die Punkte.
8. `quit`: Mitspieler verlässt die Runde; Verlässt der Gastgeber den Raum, wird die Runde abgebrochen.

## Schritte
1. ✅ Plan, Ordner, Eintrag im Hauptmenü
2. ✅ Spiellogik: Karte aus Quadern und Rampen, Kugelphysik, Sprungfelder, Schüsse, Wumms, Absturz/Neustart
3. ✅ WebGL-Renderer: Karte mit Kanten, Bälle mit Augen, Schatten, Schüsse, Treffer-Wölkchen, Abgrund mit Raster
4. ✅ Steuerung: Joystick links, Schuss- und Sprungtaste rechts, Kamera wischen; Tastatur/Maus
5. ✅ Computer-Bälle (Wegenetz + A*), Solo-Runde mit Countdown, Ergebnis, Bestwert im Browser
6. ✅ Mehrspieler 2–8 wie Turbofrens: Raum-Code und Link, Lobby, Computer-Bälle zum Auffüllen, Revanche
   - ✅ Node-Test (`test/net.test.js`): Gastgeber + 2 Mitspieler + 2 Computer-Bälle mit 40–140 ms Verzögerung –
     gleicher Endstand bei allen, Treffer kommen beim Besitzer an, Gastgeber sieht Mitspieler im Mittel 0,65 m daneben
   - ✅ Browser-Test mit zwei Tabs (Realtime durch BroadcastChannel ersetzt): Lobby, Runde, Ergebnis, Revanche
   - ⬜ Mit echten Geräten über Supabase Realtime testen
7. ✅ Spieler-Code und Bestenliste (Supabase, `supabase/schema.sql`): Rennen je Strecke/Fassung, Arena je Karte/Gegner/Stärke;
   im Browser getestet (Anmelden, Nachmelden der lokalen Bestwerte, Platz im Ergebnis), SQL als `anon` geprüft
   - ✅ Gerät je Eintrag (📱 Touch / 🖥️ Tastatur): gemeinsame Liste, je Spieler ein Eintrag pro Gerät (v14)
8. ✅ Weitere Karten (Kraterring, Himmelspfad, Turmlauf), Karten- und Moduswahl in Menü und Lobby
   - ✅ Node-Test: alle Karten zusammenhängend; auf beiden Strecken kommen Computer-Bälle aller Stärken ins Ziel (25–55 s)
8b. ✅ Rennmodus solo (Zeitfahren, mit/ohne Computer) und im Mehrspieler; im Browser mit zwei Tabs getestet
8c. ✅ Vier weitere Karten (Säulenwald, Inselreich, Zickzack, Wellenbahn); Node-Test: alle zusammenhängend, auf allen
    Strecken kommen Computer-Bälle aller Stärken ins Ziel
8d. ✅ Geist der eigenen Bestzeit (Solo-Rennen), gespeichert im Browser; Node-Test `test/ghost.test.js`
8e. ✅ Geister über Supabase (v17): Bestfahrt je Spieler/Strecke/Gerät in `baller_ghosts` (Server prüft Strecke, Zeit, Probenzahl,
    Tore), Geist „Meiner“ (auch von anderen Geräten), „Bester“ oder per 👻 aus der Bestenliste; im Browser mit zwei Spielern getestet
8f. ✅ Bewegliche Plattformen, Rennstrecken doppelt so lang, fünfte Strecke Uhrwerk, Kartenauswahl mit Vorschau
    - ✅ Node-Test: auf allen fünf Strecken kommen Computer-Bälle aller Stärken ins Ziel (Uhrwerk mit Wartezeiten 2–5 min)
8h. ✅ Fünf weitere Rennstrecken (Gipfelsturm, Talfahrt, Seiltanz, Federweg, Schlangenpfad) aus dem Baukasten;
    Baukasten neu: `shift`, `steps`, `posts`. Neustart-Knopf ↻ im Solo-Rennen (oben links, im Pausenmenü, Taste R)
8k. ✅ Zehn weitere Rennstrecken (v32): fünf leichte vorn (breit, wenige Hindernisse), fünf sehr schwere hinten; in der
    Kartenwahl als „Einsteiger“ / „Sehr schwer“ markiert. Node-Test: alle Tore erreichbar, auf „mittel“ und „schwer“ kommen
    mindestens zwei Computer-Bälle ins Ziel (auf den schweren Strecken 40 s – 4 min)
8i. ✅ Steuerung gleichmäßiger: Überblenden zwischen Rechenschritten (`Engine.blend`), Kamera dreht nur bei Joystick nach vorn nach,
    Joystick-Fläche = ganzer linker Streifen, Schutz gegen verlorene Touch-Enden
8j. ✅ Kamera-Mittelweg (`CAM_COMP` in app.js): Joystick relativ zur Kamera; Schrägen bis ±10° ausgeglichen (v24; vorher ±17°), größere
    lassen die Kamera mitschwenken (nachführen nötig), nach hinten dreht sie nicht. (v20: festgehaltene Richtung, verworfen)
8k. ✅ Direktere Steuerung (v24: Antrieb 48, Rollwiderstand 5,5, Anfahrschub `startBoost`; Höchsttempo gleich); Computer-Bälle mit eigener Abstimmung `RULES.bot`
8m. ✅ Rampenübergänge ohne Kanten (v30): `fitRamps`, Baukasten-Rampen genau von Kante zu Kante, Test auf Kanten
8n. ✅ Fünf Extrem-Strecken (v36), nur solo; Testpilot prüft schaffbar mit Anlauf/Hüpfen, nicht schaffbar ohne
8o. ✅ Strecken-Editor Stufe 1 und 3 (v37): Bausteinliste mit Vorschau, Probefahrt, Speichern im Browser, Teilen per Code/Link, Mehrspieler
8p. ⬜ (zurückgestellt) Editor Stufe 2: automatisches Prüfen – Ersteller prüfen ihre Strecken selbst
8r. ✅ Editor-Bausteine Röhre, Halfpipe, Klebefläche; seitliche Neigung für Fläche, Balken, Rampe (v39)
8q. ✅ Editor Stufe 4 (v47): eigene Strecken online – Modus „Eigenbau“ (Streckenpool), hochladen nur nach eigener
    Zielankunft in dieser Fassung (Editor „☁ Online“ oder Ergebnis), Bestenliste und Geister je Strecke und Fassung.
    Tabelle `baller_tracks` (id = Editor-ID des Erstellers), Fassung 1000–9999 = Prüfsumme der Bausteine (`Custom.rev`)
    - ⬜ später: Strecken bewerten/melden, Suche im Pool, mehr als 150 Strecken laden
8s. ✅ v48: offizielle Strecken im Editor ladbar (`def.rec` = Aufzeichnung des Baukastens → `Custom.fromCourse`), eindeutige
    Namen (Editor und Server), vier neue Strecken mit Röhre/Halfpipe/Klebefläche/Neigung (Rutschpartie, Kanalfahrt,
    Korkenzieher, Fallschacht); v49: Bergwerk als 30. Strecke. Veränderte Kopien können offizielle Strecken ersetzen – dann die Bausteine zurück in maps.js
    übertragen (Start-/Zielgröße von Hand) und die Fassung (`rev`) der Strecke erhöhen
8l. ✅ Mehrspieler-Vorhersage mit Joystick-Richtung und Laufzeit (v25): Gastgeber sieht Mitspieler im Mittel 0,24 m statt 0,92 m daneben
8g. ✅ Uhr der beweglichen Plattformen im Mehrspieler an den Gastgeber angleichen (v59); Node-Test `test/clock.test.js`
9. ⬜ Spielwerte nach echten Runden abstimmen

## Geist-Format (`js/ghost.js`, Version 1)
`{ v: 1, map, time, dt: 0.1, gates: [s …], p: [x, y, z, blick, raus, …] }` – 10 Proben/s, Positionen in cm und Blick in
Hundertstel-Bogenmaß als ganze Zahlen, `raus` = 1 nach Absturz. Eine Fahrt von 30 s ≈ 6 KB JSON. Liegt im Browser unter
`baller.ghost.<strecke>`; für Supabase kann dasselbe Objekt als `jsonb` gespeichert werden (Prüfung: Länge, Zeit passend zur
Probenzahl, Tore aufsteigend).

## Dateien
```
index.html       Oberfläche (Spielfeld in der Mitte, Joystick links, Schuss- und Sprungtaste rechts)
css/style.css    Gestaltung
js/i18n.js       Texte DE/EN
js/maps.js       Karten (Quader, Rampen, Sprungfelder, bewegliche Plattformen, Startpunkte) und Streckenbaukasten
js/engine.js     Spiellogik ohne DOM: Physik, Schüsse, Wertung, Computer-Bälle
js/gl.js         Kleine WebGL-Hilfen (Matrizen, Shader, Puffer)
js/render.js     Zeichnen der Welt und der Namen/Wumms-Anzeigen
js/input.js      Joystick, Schuss- und Sprungtaste, Kamera wischen, Tastatur, Maus
js/sound.js      Töne per WebAudio
js/music.js      Chiptune-Musik per WebAudio (Rennen ruhig, Arena tanzbar)
js/config.js     Supabase-Projekt und öffentlicher Schlüssel
js/online.js     Spieler und Online-Bestenliste (Supabase-RPC, Warteschlange für offline)
js/realtime.js   Minimaler Supabase-Realtime-Client (WebSocket, Broadcast)
js/versus.js     Räume, Lobby, Rundenstart
js/preview.js    Vorschaubilder der Karten (Schrägansicht auf Canvas 2D) und Merkmale
js/ghost.js      Geist der Bestzeit: aufzeichnen, speichern, abspielen
js/net.js        Mehrspieler-Abgleich ohne DOM (eigener Ball, Computer-Bälle, Treffer, Punkte)
js/app.js        Verbindet alles (Menü, Lobby, Countdown, Spielschleife, Ergebnis)
js/custom.js     Eigene Strecken: Format, Aufbau, Speichern im Browser, Teilen per Code (Spiel und Editor)
editor/          Strecken-Editor (index.html, editor.js, editor.css)
test/engine.test.js  Node-Test der Spiellogik
test/net.test.js     Node-Test des Mehrspieler-Abgleichs mit Verzögerung
test/clock.test.js   Node-Test der Plattform-Uhr im Mehrspieler (Verzögerung, versetzter Start, Hänger, Fahrgäste)
test/ghost.test.js   Node-Test des Geists (Aufzeichnung gegen echte Fahrt)
test/extreme.test.js Node-Test der Extrem-Strecken (Testpilot mit und ohne Anlauf/Hüpfen)
test/custom.test.js  Node-Test der eigenen Strecken (Begrenzung, 150 Zufallsstrecken, Code, Fassung, Computer-Bälle)
supabase/schema.sql  Tabellen und Funktionen der Bestenliste, Geister und eigenen Strecken
```
