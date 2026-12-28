# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Curvefrens vN“), als Git-Tag (`curvefrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v8** | Mehrspieler: Lenken wirkt beim Mitspieler sofort (vorher erst nach Laufzeit plus ~100 ms Puffer). Die eigene Linie wird vorausberechnet und stimmt mit dem Gastgeber überein; die Spitzen der anderen Linien werden bis zum selben Zeitpunkt weitergezeichnet (blasser, weil geschätzt) | – |
| **v7** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v6** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v5** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v4** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v3** | Starttempo 20 % langsamer (56 statt 70 Einheiten/s), Kurven dadurch etwas enger | – |
| **v2** | Farbschema wie Snekfrens (Lila/Grün), auch Spielfeld und Linienfarben | – |
| **v1** | Solo mit Zeitmessung (Überlebenszeit), Bestenliste Solo/Mehrspieler, Mehrspieler-Räume für 2–8 Spieler auf einem gemeinsamen Feld (Gastgeber rechnet), Lücken in den Linien, steigendes Tempo, mitwachsendes Feld, Revanche, Zuschauer, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a curvefrens-vN -m curvefrens-vN`) und hochladen (`git push --follow-tags`).
