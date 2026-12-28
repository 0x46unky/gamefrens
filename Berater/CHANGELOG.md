# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite und als Git-Tag (`berater-vN`).

| Version | Neu |
|---|---|
| **v4** | Quelle des Logos in der Fußzeile genannt: „Die Unternehmensberater“ (Vorlage `Berater.png`, als Vektorgrafik nachgezeichnet). |
| **v3** | Startdialog wird auf dem Handy und in niedrigen Fenstern nicht mehr oben abgeschnitten: Bei kleiner Bühne ist er kompakter (Knöpfe nebeneinander, kleineres bzw. kein Logo), und reicht der Platz trotzdem nicht, wächst die Bühne nach unten mit. |
| **v2** | Musik knistert nicht mehr: Spitzen (v. a. Snare in den vollen Teilen) übersteuerten bis 140 %. Jetzt etwas leiserer Mix mit weichem Begrenzer am Ausgang, sanfte Einsätze bei Bass und Arpeggio, längerer Vorlauf beim Notenplanen. |
| **v1** | Grußdemo „10 Jahre Die Unternehmensberater“: Sternenflug mit Logo, Plasma, Rotozoomer, Sinus-Scroller, wachsende Drahtgitter-Stadt, Flug durch die Neon-Stadt, Dachparty mit tanzenden Anzugträgern, Leuchtreklame „52375“, Laser und Feuerwerk. Eigener Synthwave-Soundtrack (WebAudio). Aufnahme als Video (MP4 oder WebM, je nach Browser). Logo als Vektorgrafik nachgezeichnet (`logo.svg`, `logo.png` in 928×1024). |

## Neue Version veröffentlichen
1. `v1` im Fuß von `index.html` und alle `?v=` auf die neue Nummer setzen.
2. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a berater-vN -m berater-vN`) und hochladen (`git push --follow-tags`).

## Testen
`index.html?t=63&still` zeigt ein Standbild der Sekunde 63 ohne Startdialog.
