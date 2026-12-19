# Schmidtis Downhillfrens

Mountainbike-Downhill von der Seite: Schmidti fährt durch verschiedene Landschaften bergab und muss Baumstämme,
Felsen, Stufen und Abgründe überwinden. Gespielt wird in 2D, gezeigt in echtem 3D per WebGL (Strecke als Schnitt
durch die Landschaft, Berge, Bäume, Schluchten). Ohne Bibliotheken, Deutsch/Englisch.

**Spielen:** https://0x46unky.github.io/gamefrens/Downhillfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Downhillfrens/ öffnen.
Test: `node test/engine.test.js` (der Autopilot fährt jede Strecke ins Ziel).

## Steuerung
- **Handy (quer):** links ◀ zurücklehnen (am Boden bremsen) und ▶ vorlehnen, rechts oben treten (»), unten hüpfen (▲).
  Man kann mit dem Daumen zwischen den Tasten rutschen. Beim Start schaltet das Spiel auf Vollbild und Querformat.
- **PC:** W/↑ treten · S/↓ bremsen · A/← zurücklehnen · D/→ vorlehnen · Leertaste hüpfen · P/Esc Pause · R Neustart.
- In der Luft drehen ◀ ▶ das Rad – passend zum Hang landen.

## Regeln
- Bergab gibt die Schwerkraft Tempo, Treten hilft bis etwa 45 km/h.
- Sturz, wenn der Kopf den Boden berührt, das Rad sich überschlägt oder man in einen Abgrund fällt: nach gut 1 s geht
  es am letzten Fähnchen weiter, die Zeit läuft weiter.
- Fähnchen (Kontrollpunkte) zeigen die Zwischenzeit und den Abstand zur eigenen Bestfahrt; Bestzeit je Strecke im Browser.

## Strecken
Waldweg (leicht), Almwiese (mittel), Felsenschlucht (schwer), Gletscher (sehr schwer), Vulkan (extrem) – jede mit
eigener Landschaft (Nadelwald mit Bach, Bergwiese, rote Felsen mit Kakteen, Schnee und Eisspalten, Vulkan mit Lava).
Im Menü zeigt eine Demo-Fahrt die gewählte Strecke.

## Datenschutz
Einstellungen und Bestzeiten bleiben im Browser. Kein Server, kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
