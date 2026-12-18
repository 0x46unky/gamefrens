# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Blockfrens3D vN“), als Git-Tag (`blockfrens3d-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v6** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v5** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v4** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v3** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v2** | Größerer Schacht: 6 × 6 × 14 statt 5 × 5 × 12; halbe Fallgeschwindigkeit (2 s je Ebene auf Level 1) | – |
| **v1** | Solo-Spiel: Schacht 5 × 5 × 12 mit Blick von oben, teildurchsichtige Würfel mit kräftigen Kanten, Drehen um drei Achsen mit Animation, Halten, Vorschau, Tiefenanzeige; Spieler-Code (wie Wrdfrens/Blockfrens) und Bestenliste; Handy-Layout mit Wischen und Doppeltippen | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a blockfrens3d-vN -m blockfrens3d-vN`) und hochladen (`git push --follow-tags`).
