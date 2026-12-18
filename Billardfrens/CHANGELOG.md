# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Billardfrens vN“), als Git-Tag (`billardfrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v4** | 8-Ball 1 gegen 1: Magenta gegen Cyan, die Schwarze zuletzt. Gegen den Computer (Spiel „8-Ball“ oder „Jeder gegen jeden“ wählbar), zu zweit an einem Gerät und im Mehrspieler-Raum (Gastgeber wählt die Spielart; bei 8-Ball spielen die ersten zwei, die anderen schauen zu). Lobby zeigt die Regeln der gewählten Spielart; ohne laufendes Spiel keine Statusfelder | – |
| **v3** | 3D-Ansicht (im Menü umschaltbar, wird gespeichert): Tisch, Kugeln mit Augen und Queue in WebGL. Kamera hinter der Queue (seitlich ziehen dreht die Queue, hoch/runter ändert die Höhe) oder von oben (🎥); während die Kugeln rollen immer von oben. Mausrad zielt fein (auch in 2D). Gilt für alle Modi und Räume – jeder wählt seine Ansicht selbst | – |
| **v2** | Das Menü ist eine eigene Seite und nicht mehr im Spielfeld: es ist immer vollständig zu sehen (auf kleinen Bildschirmen lässt es sich normal scrollen) | – |
| **v1** | Billard von oben mit Bällen, die Augen haben. Serie (solo, Bestenliste): Tisch mit möglichst wenigen Stößen abräumen, Kombo-Punkte. Jeder gegen jeden: gegen 1–5 Computer-Gegner (drei Stärken) oder Mehrspieler 2–8 (nur der Stoß wird gesendet, alle rechnen bitgenau gleich; Gastgeber ist Schiedsrichter, 40 s je Stoß). Zielen mit Maus, Touch (Kraftleiste, Feinzielen) oder Tastatur; Hilfslinie mit Geisterkugel; Tisch am Handy hochkant gedreht; eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a billardfrens-vN -m billardfrens-vN`) und hochladen (`git push --follow-tags`).
