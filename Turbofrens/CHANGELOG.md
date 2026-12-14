# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Turbofrens vN“) und als Git-Tag (`turbofrens-vN`).

| Version | Neu |
|---|---|
| **v8** | Strecke 1 heißt jetzt **Neon-Hafen** und hat die Hafen-Skyline aus VELOCITY (Berater-Look bleibt: Himmel, Sterne, Raster, Leitplanken). Alle Skylines in doppelter Auflösung (2048×312, Lanczos + leichtes Nachschärfen, danach freigestellt) und geglättet gezeichnet, statt grob hochgerechneter Klötzchen – passt zur feinen Mode-7-Grafik. |
| **v7** | Sechs Gleiter wie in VELOCITY mit eigenen Werten und eigener Form: NOVA (ausgewogen), AZUR (Kurvenkünstler, breite Gondeln), AURUM (Höchsttempo, träge, Nadelnase), VIRIDIS (Sprinter, große Gondeln), FLAMMA (gepanzert, Panzerplatten), LUMEN (leicht und wendig, empfindlich, Deltaflügel). Tempo skaliert Höchst-, Boost- und Feldtempo, Beschleunigung den Schub, Griff Querhaftung und etwas Lenkung, Panzerung teilt den Schaden. Gleiterwahl mit drehender Vorschau und Wertebalken im Menü und in der Lobby; Computer-Fahrer nehmen zuerst die nicht gewählten Gleiter; jeder Gleiter hat seine Farbe (doppelt gewählte bekommen eine freie). |
| **v6** | Neuer, detaillierter Gleiter: Rumpf aus mehreren Querschnitten mit Mittelstreifen, Glaskuppel mit Glanzlicht, zwei Triebwerksgondeln mit Flügeln, Heck- und Gondelflossen, Canards, drei leuchtende Düsen, Positionslichter, farbiger Neon-Unterboden und Boost-Schweif. Beleuchtung je Fläche (Licht + Glanz), Rückseiten werden ausgelassen, Schräglage in Kurven, Nicken im Sprung. |
| **v5** | Sieben neue Strecken nach VELOCITY: Dünenstadt, Frostkanal (Eis, wenig Griff), Orbitalring, Stahlwerk, Dschungeltal, Rotstaub (Staub), Sternenmeer (offene Glasbahn) – je eigener Himmel, Farben und Skyline (Gemini-Bilder, freigestellt). Neu: Sprungschanzen über Lücken (Kamera fliegt mit), Abschnitte ohne Leitplanke mit Absturz und Bergung (−20 % Energie), Minen (−7 %, Tempo ⅓, Dreher, nach 7 s wieder da). Streckenauswahl als Liste; das Demo-Rennen im Menü zeigt die gewählte Strecke. |
| **v4** | Regler für die Empfindlichkeit der Neigung (50–250 %, im Menü und in der Pause, wird gespeichert). Grafik bis zur dreifachen Ursprungsauflösung (720 Zeilen), passt sich an Displaygröße und Rechenleistung an. Boden dicht vor dem Gleiter weich gefiltert statt blockig. |
| **v3** | Mode-7-Grafik in doppelter Auflösung (480 statt 240 Zeilen), Skyline und Sterne entsprechend feiner. Neigungssteuerung empfindlicher: voller Einschlag schon bei 15° statt 24°, kleinere Totzone (1°). |
| **v2** | Gas- und Bremsknopf über dem Spielfeld (rechts/links unten), kein automatisches Gas mehr (ohne Gas rollt man aus). Gas zweimal tippen = Boost. Deutlich weniger Energieverlust an der Leitplanke (etwa ⅓), beim Schleifen und beim Rempeln. Tempo, Energie und Minikarte neu angeordnet. Tastatur: ↑ Gas, Leertaste Boost. |
| **v1** | Erste Version: Mode-7-Renderer (Streckentextur mit Mip-Stufen, Nebel, Panorama-Himmel mit Synthwave-Sonne und Skyline, 3D-Gleiter, Leuchtpfosten, Starttor), Strecke „Neonstadt“, Fahrphysik mit Driften, Energie, Box, Boost, Beschleunigerfelder, 7 Computer-Fahrer in drei Stärken, Neigungssteuerung mit automatischem Gas, Tippen = bremsen, Doppeltipp = Boost, Tastatur, Mehrspieler-Räume 2–8 über Supabase Realtime, Demo-Rennen im Menü, Bestzeiten im Browser, DE/EN. |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a turbofrens-vN -m turbofrens-vN`) und hochladen (`git push --follow-tags`).
