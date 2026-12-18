# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Tankfrens vN“), als Git-Tag (`tankfrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v7** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v6** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v5** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v4** | Statusanzeigen auf dem Handy in einer einzigen, flacheren Zeile; dadurch mehr Platz fürs Spielfeld | – |
| **v3** | Spielfeld wird auf großen Bildschirmen deutlich größer dargestellt (höherer Maximalzoom, weniger Rand) | – |
| **v2** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v1** | Zufällige Labyrinthe, abprallende Geschosse, Solo-Level gegen Computer-Panzer (Wegsuche, Schüsse über Bande), Mehrspieler-Runden für 2–8 Spieler (Gastgeber rechnet), Bestenliste Solo/Mehrspieler, hochkantes Labyrinth im Hochformat, Revanche, Zuschauer, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a tankfrens-vN -m tankfrens-vN`) und hochladen (`git push --follow-tags`).
