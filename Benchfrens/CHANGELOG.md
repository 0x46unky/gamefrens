# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Benchfrens vN“) und als Git-Tag (`benchfrens-vN`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v4** | Bestenliste am PC breiter, Gerät in eigener Spalte, Tabellenkopf immer einzeilig | – |
| **v3** | Hinweis auf schwankende Messung nennt die Abweichung in Prozent und erscheint am Handy erst ab 30 % (am PC weiter ab 12 %), mit passenden Gründen. Punkte unverändert | – |
| **v2** | Punkte neu geeicht: Die Referenzzeiten des Ryzen 7 7800X3D waren zu langsam gemessen (andere Programme liefen mit), alle Punkte fielen dadurch rund 50 % zu hoch aus. Die Bestenliste beginnt neu (`REV` 2). Ein Kern wird jetzt in zwei getrennten Durchgängen gemessen, der bessere zählt; bei starken Schwankungen erscheint ein Hinweis. Bestenliste auf dem Handy lesbar: Werte für einen und alle Kerne stehen unter den Punkten, lange Gerätenamen brechen um | – |
| **v1** | Erste Fassung: acht Rechenaufgaben auf einem und auf allen Kernen, Punkte, letzte Läufe, getrennte Bestenlisten für Handy und PC | `supabase/schema.sql` – eingespielt |
