# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Spacefrens vN“), als Git-Tag (`spacefrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v6** | Mehrspieler: Drehen und Schub wirken beim Mitspieler sofort (vorher erst nach Laufzeit plus ~100 ms Puffer). Schiff, eigene Schüsse und Brocken werden mit denselben Regeln und demselben Zufall vorausberechnet, Treffer sind sofort zu sehen. Behoben: Endet die Runde durch Verbindungsabbruch des letzten Mitfliegers, bekommen alle das Ergebnis | – |
| **v5** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v4** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v3** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v2** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v1** | Solo mit Punkten und Wellen, Bestenliste Solo/Mehrspieler, Mehrspieler-Räume für 2–8 Spieler auf einem gemeinsamen Feld (Gastgeber rechnet, alle gemeinsam gegen die Brocken), Dauerfeuer, offene Ränder, Extraleben, mitwachsendes Feld, 3-Minuten-Runden, Revanche, Zuschauer, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a spacefrens-vN -m spacefrens-vN`) und hochladen (`git push --follow-tags`).
