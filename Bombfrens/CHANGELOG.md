# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Bombfrens vN“), als Git-Tag (`bombfrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v7** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v6** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v5** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v4** | Statusanzeigen auf dem Handy in einer einzigen, flacheren Zeile; dadurch mehr Platz fürs Spielfeld | – |
| **v3** | Keine Obergrenze mehr für die Spielfeldgröße: das Feld füllt auch auf sehr großen Bildschirmen den ganzen freien Platz | – |
| **v2** | Spielfeld wird auf großen Bildschirmen deutlich größer dargestellt (höherer Maximalzoom, weniger Rand) | – |
| **v1** | Bomben-Labyrinth mit Kettenreaktionen, Extras (Bomben, Reichweite, Tempo), schrumpfendem Feld; Solo gegen Computer-Gegner mit Leveln und Leben; Mehrspieler 2–8 (Gastgeber rechnet, wer zuerst 3 Runden gewinnt); Bestenliste Solo/Mehrspieler; Touch-Steuerkreuz; eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a bombfrens-vN -m bombfrens-vN`) und hochladen (`git push --follow-tags`).
