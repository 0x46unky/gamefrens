# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Snekfrens vN“), als Git-Tag (`snekfrens-vN`)
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v13** | Mehrspieler: Abbiegen wirkt beim Mitspieler sofort im nächsten Schritt (vorher erst nach dem Weg zum Gastgeber und zurück). Die eigene Schlange wird vorausberechnet, Mäuse verschwinden gleich beim Fressen. Behoben: Scheidet jemand durch Verbindungsabbruch als Letzter aus, bekommen alle das Ergebnis (vorher „Gastgeber weg“) | – |
| **v12** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v11** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v10** | Spielerprofil aus allen Gamefrens-Spielen wird übernommen (auch aus Turbofrens und Ballerfrens): wer in einem Spiel einen Spielernamen hat, ist überall angemeldet | – |
| **v9** | Statusanzeigen auf dem Handy in einer einzigen, flacheren Zeile; dadurch mehr Platz fürs Spielfeld | – |
| **v8** | Keine Obergrenze mehr für die Spielfeldgröße: das Feld füllt auch auf sehr großen Bildschirmen den ganzen freien Platz | – |
| **v7** | Spielfeld wird auf großen Bildschirmen deutlich größer dargestellt (höherer Maximalzoom, weniger Rand) | – |
| **v6** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v5** | Tempo steigt sanfter: solo 7 ms je Level (statt 10), Mehrspieler 4 ms alle 20 s (statt 5) | – |
| **v4** | Startgeschwindigkeit 20 % langsamer (solo 175 ms, Mehrspieler 150 ms je Schritt) | – |
| **v3** | Mäuse als Mauskopf gezeichnet; Mäuse bleiben still an ihrem Platz | – |
| **v2** | Ränder sind offen: Wer hinausfährt, kommt auf der gegenüberliegenden Seite wieder herein (solo und Mehrspieler) | – |
| **v1** | Solo-Spiel, Bestenliste Solo/Mehrspieler, Mehrspieler-Räume für 2–8 Spieler auf einem gemeinsamen Feld (Gastgeber rechnet), mitwachsendes Feld, mehr Mäuse mit der Zeit, Revanche, Zuschauer, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a snekfrens-vN -m snekfrens-vN`) und hochladen (`git push --follow-tags`).
