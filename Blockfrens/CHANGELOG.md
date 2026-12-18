# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Blockfrens vN“), als Git-Tag (`blockfrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v9** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v8** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v7** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v6** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v5** | Touch-Tasten neu angeordnet: oben ↺ ↻ ⇄ ❚❚, unten ◀ ▼ ▶ ⤓ | – |
| **v4** | Spielfeld etwas kleiner: 11 × 21 statt 12 × 22 | – |
| **v3** | Größeres Spielfeld: 12 × 22 statt 10 × 20 | – |
| **v2** | Stein springt beim Drücken von ↓ nicht mehr mehrere Reihen; gedrückte ↓-Taste wirkt nicht auf den nächsten Stein; schnelles Fallen langsamer | – |
| **v1** | Solo-Spiel, Bestenliste Solo/VS, VS-Räume über Supabase Realtime, Revanche, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a blockfrens-vN -m blockfrens-vN`) und hochladen (`git push --follow-tags`).
