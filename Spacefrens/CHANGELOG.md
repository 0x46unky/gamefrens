# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Spacefrens vN“), als Git-Tag (`spacefrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v3** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v2** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v1** | Solo mit Punkten und Wellen, Bestenliste Solo/Mehrspieler, Mehrspieler-Räume für 2–8 Spieler auf einem gemeinsamen Feld (Gastgeber rechnet, alle gemeinsam gegen die Brocken), Dauerfeuer, offene Ränder, Extraleben, mitwachsendes Feld, 3-Minuten-Runden, Revanche, Zuschauer, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a spacefrens-vN -m spacefrens-vN`) und hochladen (`git push --follow-tags`).
