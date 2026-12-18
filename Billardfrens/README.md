# Billardfrens

Billard von oben mit Bällen, die Augen haben. Teil von [Gamefrens](../README.md); Plan und Regeln in
[PLAN.md](PLAN.md), Versionen in [CHANGELOG.md](CHANGELOG.md).

| Datei | Inhalt |
|---|---|
| `js/engine.js` | Tisch, Physik (bitgenau gleich auf allen Geräten), Regeln, Computer-Gegner; läuft auch in Node |
| `js/render.js` | 2D: Zeichnen auf dem Canvas, Drehung hochkant |
| `js/render3d.js`, `js/gl.js` | 3D-Ansicht per WebGL (Tisch, Kugeln, Queue, Kamera); `gl.js` aus Ballerfrens |
| `js/app.js` | Oberfläche, Zielen und Stoßen, Ablauf der Modi |
| `js/versus.js`, `js/realtime.js` | Mehrspieler-Raum über Supabase Realtime (Broadcast) |
| `js/online.js` | Spieler und Bestenliste über Supabase-RPC |
| `supabase/schema.sql` | Tabellen und Funktionen (im gemeinsamen Gamefrens-Projekt) |
