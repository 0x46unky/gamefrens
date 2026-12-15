# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Ballerfrens vN“) und als Git-Tag (`ballerfrens-vN`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v16** | Zuschauen im Mehrspieler-Rennen: nach dem eigenen Ziel folgt die Kamera dem Bestplatzierten, der noch fährt (oben „👁 Name · Tor n/m“, ◀ ▶ bzw. Pfeiltasten wechseln, springt weiter, wenn der Beobachtete ins Ziel kommt). Zuschauer ohne Ball (ab dem 9. Spieler) können so ebenfalls wechseln | – |
| **v15** | Stärkeres Wabbeln: Bälle verformen sich beim Landen, Springen und auf Sprungfeldern etwa dreimal so deutlich (normale Landung ≈ 22 % platt statt 8 %) und federn länger nach (≈ 1,5 s statt 0,9 s) | – |
| **v14** | Bestenliste mit Gerät: hinter jedem Eintrag 📱 (Handy, Touch-Steuerung) oder 🖥️ (PC, Tastatur/Maus). Gemeinsame Liste, aber je Spieler ein Eintrag pro Gerät; „Dein Platz“ zeigt beide. Bestwerte aus dem Browser werden einmal neu gemeldet. Fehler behoben: Nachmelden direkt nach dem Laden blieb in der Warteschlange liegen | `supabase/schema.sql`: Spalte `device`, `baller_submit` mit `p_device`, Liste und Platz je Gerät – eingespielt, alte Einträge ohne Gerät gelöscht |
| **v13** | Bestenliste auch über 🏆 in der Titelzeile wie bei den anderen Gamefrens-Spielen: von überall erreichbar, ein laufendes Solo-Spiel wird angehalten, „Zurück“ führt dorthin zurück, wo man war | – |
| **v12** | Online-Bestenliste über Supabase: im Menü „🏆 Bestenliste“ je Karte – Rennen nach Bestzeit je Strecke, Kampf nach Punkten je Gegnerzahl und Stärke. Mitmachen mit Namen oder Spieler-Code (derselbe Spieler wie in den anderen Gamefrens-Spielen), Code für andere Geräte, Abmelden. Solo-Ergebnisse werden gemeldet (offline in einer Warteschlange), Platz steht im Ergebnis; nach dem Anmelden werden die Bestwerte aus dem Browser nachgemeldet | `supabase/schema.sql` (Tabelle `baller_scores`, Funktionen `baller_*`) – bereits eingespielt |
| **v11** | Bewegliche Plattformen (Fähren, Aufzüge, Schiebeplatten; Bälle fahren mit, Computer-Bälle warten auf die richtige Stellung). Rennstrecken doppelt so lang (Himmelspfad, Zickzack, Wellenbahn verlängert, Turmlauf vier Runden) – alte Bestzeiten und Geister gelten nur für die alte Fassung. Fünfte Strecke Uhrwerk. Kartenauswahl wie bei Turbofrens: Karten mit Vorschau, Merkmalen und Bestwert, quer zum Wischen | – |
| **v10** | Kampf: Startpunkte werden jede Runde neu verteilt (im Mehrspieler für alle gleich); Neustart nach Absturz zufällig unter den freien Punkten (≥ 5 m zu anderen, nicht zweimal derselbe) | – |
| **v9** | Geist der eigenen Bestzeit im Solo-Rennen: läuft halbdurchsichtig mit, Abstand an jedem Tor (grün schneller, rot langsamer), Vergleich im Ergebnis; im Menü an/aus. Gespeichert je Strecke im Browser (Format für die spätere Bestenliste vorbereitet). Rennzeiten auf Hundertstel | – |
| **v8** | Vier neue Karten: Säulenwald und Inselreich (Kampf), Zickzack und Wellenbahn (Rennen). Computer-Bälle hüpfen über niedrige Mauern und wählen kürzere Sprünge | – |
| **v7** | Wabbeln: Bälle federn beim Absprung, auf Sprungfeldern und bei der Landung als gedämpfte Feder nach (auch fremde Bälle im Mehrspieler) | – |
| **v6** | Schwung: länger voller Ausschlag in Fahrtrichtung macht den Ball schneller (in ~3 s von 8,7 auf ~14 m/s), Gegensteuern greift deutlich stärker. Einstellung „Empfindlichkeit“ für den Joystick (80–250 %, im Menü und in der Pause) wie bei Turbofrens. Augen rollen mit der Kugel mit und richten sich im Stand wieder auf | – |
| **v5** | Hüpfen am Handy über eine eigene Taste rechts unter der Schusstaste (Tippen auf den Joystick hüpft nicht mehr) | – |
| **v4** | Vollbild wie bei Turbofrens: ⛶-Knopf in der Kopfzeile, beim Spielstart am Handy Vollbild, Querformat-Sperre und Bildschirm bleibt an. Hochkant nur Menü, Lobby und Ergebnis; Joystick und Schusstaste nur im Spiel. Im Spiel hochkant: Hinweis „quer halten“, solo hält das Spiel (auch den Countdown) an und läuft quer von selbst weiter | – |
| **v3** | Rennmodus: Strecken mit Toren bis ins Ziel, Zeitfahren allein oder mit Computer-Bällen und im Mehrspieler, Bestzeit je Strecke, Wegweiser zum nächsten Tor. Neue Karten: Kraterring (Kampf), Himmelspfad und Turmlauf (Rennen); Modus- und Kartenwahl in Menü und Lobby. Computer-Bälle springen genauer (Anlauf passend zur Sprungweite, Landesteuerung), Landungen federn weniger | – |
| **v2** | Mehrspieler für 2–8 über Raum-Code oder Link: jeder rechnet seinen eigenen Ball, der Gastgeber rechnet Computer-Bälle (0–4 zum Auffüllen), entscheidet Treffer und zählt Punkte; Lobby, Revanche, Zuschauer ab dem 9. Spieler | – |
| **v1** | Erste spielbare Fassung: 3D-Arena „Wolkenpark“ (WebGL), Bälle mit Augen, Hüpfen, Sprungfelder, Schüsse mit Zielhilfe, Wumms und Absturz, Solo gegen 1–5 Computer-Bälle mit Wegenetz, Handy-Steuerung im Querformat (Joystick links, Schusstaste rechts), Tastatur/Maus, eigene Töne | – |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Diese Tabelle ergänzen, committen, Git-Tag setzen (`git tag -a ballerfrens-vN -m ballerfrens-vN`) und hochladen (`git push --follow-tags`).
