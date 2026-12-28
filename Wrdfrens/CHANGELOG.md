# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Wrdfrens vN“), als Git-Tag
(`wrdfrens-vN`) im Repository und im Namen der zugehörigen SQL-Datei (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v25** | Wortquellen und Lizenzen stehen jetzt auch im Spiel (unten auf der Seite aufklappbar), nicht nur im README | – |
| **v24** | Statistik in der Kopfzeile auf dem Handy wieder etwas größer | – |
| **v23** | Kopfzeile zeigt auch die aktuelle Serie (neben der längsten); Statistik auf dem Handy kleiner, damit sie in eine Zeile passt | – |
| **v22** | Spieler-Knopf am Handy hochkant nur als Symbol 👤 (der Name steht im Spieler-Fenster). Texte im Spieler-Fenster in allen Spielen gleich: der Spieler-Code gilt in allen Gamefrens-Spielen | – |
| **v21** | Ein Spielerprofil für ganz Gamefrens: alle Spiele lesen und schreiben denselben Eintrag im Browser. Anmelden, Abmelden und Spielerwechsel gelten sofort in allen Spielen; bestehende Profile werden beim ersten Öffnen automatisch übernommen | – |
| **v20** | Bestenliste wieder ohne Verteilungen; Antippen eines Namens blendet dessen Verteilung der Versuche darunter ein (erneutes Antippen blendet sie aus) | – |
| **v19** | Bestenliste zeigt unter jedem Spieler dessen Verteilung der Versuche (1–6, verloren) mit Prozenten, jetzt auch auf dem Handy | – |
| **v18** | Lösung nach einer Niederlage steht in einem Kasten mitten auf dem Spielfeld; Balken der Versuchsverteilung 20 % höher | – |
| **v17** | Kopfzeile auf dem Handy wieder etwas höher (Desktop unverändert); keine Glückwunschtexte mehr nach einem Sieg (nach einer Niederlage steht weiter die Lösung da) | – |
| **v16** | Kopfzeile rund 20 % flacher (weniger Innenabstand und Zeilenabstand) | – |
| **v15** | Weniger Abstand zwischen Kopfzeile und Spielfeld (Meldungen erscheinen jetzt kurz über dem Spielfeld); am Spielende erscheinen Ergebnis, Verteilung der Versuche und „Neues Spiel“ gemeinsam, die Verteilung steht über dem Knopf | – |
| **v14** | Ergebnisse werden wieder zuverlässig gesendet (die Warteschlange hing nach dem Start fest und schickte nichts mehr) | – |
| **v13** | Verteilung der Versuche in der Bestenliste: kleine Balken je Spieler, Antippen zeigt sie groß | `v13_board_dist.sql` |
| **v12** | Angemeldete Spieler sehen nach jedem Spiel, wie sich ihre Versuche (1–6, verloren) prozentual verteilen | `v12_guess_dist.sql` |
| **v11** | Neuer Name **Wrdfrens**, umgezogen ins gemeinsame Gamefrens-Repository mit Hauptmenü; Spieler, Statistik und Spielstände im Browser bleiben erhalten | – |
| **v10** | Eigene Meldungen bei Sieg und ungültiger Eingabe | – |
| **v9** | Neuer Name **Ratne**, eigene Farben (Türkis/Pink), eigene englische Wortauswahl (ENABLE + Häufigkeit), Datenschutzhinweis; bisherige Daten im Browser werden übernommen | – |
| **v8** | Durchschnittlich gebrauchte Versuche (nur Siege) in Kopfzeile und Bestenliste | `v8_avg_guesses.sql` |
| **v7** | Wortlänge 5 oder 6 Buchstaben; Statistik, Bestenliste und Spiel je Sprache und Länge | `v7_word_length.sql` |
| **v6** | „Neues Spiel“ aktualisiert die Statistik in der Kopfzeile | – |
| **v5** | Laufendes Spiel geräteübergreifend, Ergebnisse bucht der Server; Versionsnummer gegen Browser-Cache, Anzeige des Abgleich-Status | `v5_shared_game.sql` |
| **v4** | Felder drehen halb so schnell um, Spielende erst nach der Animation | – |
| **v3** | Statistik und Bestenliste getrennt nach Sprache | `v3_per_language.sql` |
| **v2** | Spielername, gemeinsame Bestenliste (Supabase), lila Design | `schema.sql` (Grundlage) |
| **v1** | Grundspiel Englisch/Deutsch, Statistik im Browser | – |

v1 bis v8 erschienen als „Wordler“, v9 und v10 als „Ratne“. Die Daten im Browser liegen
weiterhin unter Schlüsseln mit `ratne.`, damit nichts verloren geht und die anderen Gamefrens-Spiele
den Spieler finden.

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag `wrdfrens-vN` setzen und hochladen (`git push --follow-tags`).
