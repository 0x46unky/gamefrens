# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Blockfrens vN“), als Git-Tag
und im Namen zugehöriger SQL-Dateien (`supabase/vN_….sql`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v1** | Solo-Spiel, Bestenliste Solo/VS, VS-Räume über Supabase Realtime, Revanche, eigene Töne | `schema.sql` (Grundlage) |

## Neue Version veröffentlichen
1. `APP_VERSION` in `js/app.js` und alle `?v=` in `index.html` auf die neue Nummer setzen.
2. Braucht die Version Änderungen an der Datenbank: `supabase/vN_beschreibung.sql` anlegen,
   denselben Inhalt an `supabase/schema.sql` anhängen und **zuerst in Supabase ausführen**.
3. Diese Tabelle ergänzen, committen, Git-Tag `vN` setzen und hochladen (`git push --follow-tags`).
