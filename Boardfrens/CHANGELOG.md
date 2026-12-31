# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Boardfrens vN“) und als Git-Tag (`boardfrens-vN`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v9** | Siege in Online-Räumen zählen für die globale Bestenliste im Gamefrens-Menü (50 Punkte, für jeden weiteren Gegner 10 mehr). Nur angemeldete Spieler; ohne Netz wird das Ergebnis nachgemeldet. Ein geteilter Sieg zählt als Sieg, Unentschieden und abgebrochene Partien zählen nicht | `supabase/schema.sql` im Hauptordner: Tabelle `frens_matches`, Funktion `frens_record_match` |
| **v8** | Käsekästchen für 2–4 Spieler: gegen bis zu drei Computer, zusammen an einem Gerät oder online; freie Plätze spielt auf Wunsch der Computer, und er vertritt, wer online ausfällt. Bei Gleichstand an der Spitze gibt es einen geteilten Sieg. Um Rücknahme bitten geht online nur zu zweit | – |
| **v7** | Käsekästchen auf 5 × 5 Kästchen: Linien ziehen, Kästchen schließen, mit Zwischenstand und Vorschau; Computergegner in drei Stärken, zu zweit oder online | – |
| **v6** | Ludo für 2–4 Spieler: gegen bis zu drei Computer, zusammen an einem Gerät oder online. Freie Plätze spielt auf Wunsch der Computer; wer online ausfällt, wird vertreten, bis er wieder da ist. Würfe sind online nachprüfbar und nicht wählbar. Lange Partien senden nur noch neue Züge | – |
| **v5** | Schach mit allen offiziellen Regeln (Rochade, En passant, Umwandlung mit Auswahl, Patt, Wiederholung, 50 Züge), eigenen Figuren mit Augen und Computergegner in drei Stärken; zu zweit oder online | – |
| **v4** | Dame nach deutschen Regeln mit Schlagzwang, Mehrfachsprung und weit springender Dame; Computergegner in drei Stärken, zu zweit oder online. Wer die zweite Seite spielt, sieht das Brett gedreht. Behoben: Das Brett war am PC beim Start einer Partie etwas zu hoch | – |
| **v3** | Reversi mit Zwischenstand, Vorschau der umgedrehten Steine und Aussetzen; Computergegner in drei Stärken, zu zweit oder online. Spielauswahl am Handy zweispaltig | – |
| **v2** | Mühle: setzen, ziehen, springen, wegnehmen; Computergegner in drei Stärken, zu zweit oder online. Statuszeile sagt, was zu tun ist, und warum eine Partie zu Ende ist | – |
| **v1** | Erste Fassung mit Vier in einer Reihe: gegen den Computer (drei Stärken), zu zweit an einem Gerät oder online im Raum mit Zuschauern, Zug zurücknehmen (online mit Zustimmung), Revanche mit wechselndem Anfang | – |
