# Änderungen

Kennung jeder Version: **vN**. Sie steht unten auf der Seite („Schmidtis Downhillfrens vN“) und als Git-Tag (`downhillfrens-vN`).

| Version | Neu | SQL-Update |
|---|---|---|
| **v2** | **Online-Bestenliste** über Supabase wie in den anderen Spielen: 🏆 zeigt die Bestzeit je Strecke (mit Gerät und Stürzen), 👤 meldet mit dem gemeinsamen Gamefrens-Spieler an; Platz im Ergebnis, beste eigene Zeit über alle Geräte im Menü. **Schwerere Hindernisse:** große Baumstämme, Felsblöcke und höhere Stufen mit steiler Vorderseite (nur mit Hüpfer), breitere Abgründe. **Sturz an Kanten:** wer gegen eine Kante fährt oder zu kurz springt, fliegt vom Rad – Fahrer und Rad fliegen in Einzelteile auseinander (Kopf mit Sternchen), dazu Lotusflöte, Boing, Scheppern und Fahrradklingel. **Chiptune** je Landschaft (Musik An/Aus im Menü und in der Pause). Alte Bestzeiten aus v1 gelten nicht mehr (Strecken geändert) | `supabase/schema.sql`: Tabelle `downhill_times` und Funktionen `downhill_*` – eingespielt |
| **v1** | Erste Version: Mountainbike-Downhill von der Seite in 3D-Optik (WebGL). Fünf Strecken in eigenen Landschaften (Waldweg, Almwiese, Felsenschlucht, Gletscher, Vulkan) mit Baumstämmen, Felsen, Stufen, Wellen, Rampen und Abgründen. Treten, Bremsen, Hüpfen, Gewicht verlagern und in der Luft drehen; Stürze mit Neustart am letzten Fähnchen; Zwischenzeiten gegen die Bestfahrt, Bestzeit je Strecke im Browser. Demo-Fahrt im Menü, Streckenwahl mit Profil, Handy (quer, Vollbild) und PC, Deutsch/Englisch, eigene Töne mit Rollgeräusch | – |
