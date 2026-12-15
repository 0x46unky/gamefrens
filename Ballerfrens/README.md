# Ballerfrens

Bunte Bälle mit Augen rollen durch eine Parkour-Arena aus schwebenden Plattformen – mit Rampen, Brücken,
Trittsteinen und Sprungfeldern – und schießen sich mit kleinen Kugeln gegenseitig herunter. Echtes 3D per
WebGL, ohne Bibliotheken. Deutsch/Englisch.

**Spielen:** https://0x46unky.github.io/gamefrens/Ballerfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Ballerfrens/ öffnen.
Test der Spiellogik: `node test/engine.test.js`.

## Steuerung
- **Handy (quer halten):** In der Mitte das Spielfeld. Links ein Kreis als Joystick: ziehen zum Rollen
  (relativ zur Kamera), kurz tippen zum Hüpfen. Rechts die Schusstaste (gedrückt halten für Dauerfeuer).
  Wischen auf dem Spielfeld dreht die Kamera; sonst dreht sie sich beim Rollen von selbst mit.
- **PC:** WASD/Pfeile rollen · Leertaste hüpfen · J/K/Enter schießen · Q/E oder Maus ziehen dreht die Kamera · P/Esc Pause.

## Regeln
- Geschossen wird in Blickrichtung (die Augen zeigen sie); ein Gegner in der Nähe der Blickrichtung wird anvisiert.
- Jeder Treffer erhöht den **Wumms** des Getroffenen (+11 %) und stößt ihn weg – je mehr Wumms, desto weiter.
- Wer von der Karte fällt, kommt nach 1,5 s wieder (2 s geschützt, Wumms wieder 0).
- +1 Punkt für jeden Ball, den man herunterschießt (letzter Treffer innerhalb von 6 s), −1 für jeden eigenen Absturz.
- **Solo:** 3 Minuten gegen 1–5 Computer-Bälle, Stärke leicht/mittel/schwer. Bestwert je Einstellung im Browser.

## Datenschutz
Noch keine Daten an einen Server: Bestwerte und Einstellungen bleiben im Browser. Kein Tracking, keine Werbung,
keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
