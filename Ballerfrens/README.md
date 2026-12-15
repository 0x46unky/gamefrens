# Ballerfrens

Bunte Bälle mit Augen rollen durch eine Parkour-Arena aus schwebenden Plattformen – mit Rampen, Brücken,
Trittsteinen und Sprungfeldern – und schießen sich mit kleinen Kugeln gegenseitig herunter. Echtes 3D per
WebGL, ohne Bibliotheken. Deutsch/Englisch.

**Spielen:** https://0x46unky.github.io/gamefrens/Ballerfrens/

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Ballerfrens/ öffnen.
Tests: `node test/engine.test.js` (Spiellogik), `node test/net.test.js` (Mehrspieler mit Verzögerung), `node test/ghost.test.js` (Geist).

## Steuerung
- **Handy:** Menü, Lobby und Einstellungen gehen hochkant; gespielt wird quer. Beim Start schaltet das Spiel auf
  Vollbild und sperrt das Querformat (wo der Browser es erlaubt; ⛶ oben schaltet Vollbild von Hand).
- **Handy (im Spiel quer):** In der Mitte das Spielfeld. Links ein Kreis als Joystick: ziehen zum Rollen
  (relativ zur Kamera); länger voll gedrückt wird der Ball schneller, Gegensteuern bremst kräftig. Rechts oben die
  Schusstaste (gedrückt halten für Dauerfeuer), darunter die Sprungtaste. Die Empfindlichkeit des Joysticks lässt sich
  im Menü und in der Pause einstellen.
  Wischen auf dem Spielfeld dreht die Kamera; sonst dreht sie sich beim Rollen von selbst mit.
- **PC:** WASD/Pfeile rollen · Leertaste hüpfen · J/K/Enter schießen · Q/E oder Maus ziehen dreht die Kamera · P/Esc Pause.

## Regeln
- Geschossen wird in Blickrichtung (die Augen zeigen sie); ein Gegner in der Nähe der Blickrichtung wird anvisiert.
- Jeder Treffer erhöht den **Wumms** des Getroffenen (+11 %) und stößt ihn weg – je mehr Wumms, desto weiter.
- Wer von der Karte fällt, kommt nach 1,5 s wieder (2 s geschützt, Wumms wieder 0).
- +1 Punkt für jeden Ball, den man herunterschießt (letzter Treffer innerhalb von 6 s), −1 für jeden eigenen Absturz.
- **Kampf (solo):** 3 Minuten gegen 1–5 Computer-Bälle, Stärke leicht/mittel/schwer. Bestwert je Einstellung im Browser.
- **Rennen:** durch alle Tore so schnell wie möglich ins goldene Ziel; wer abstürzt, startet am letzten Tor neu.
  Allein als Zeitfahren (zum Üben der Steuerung), mit 1–5 Computer-Bällen oder im Mehrspieler. Bestzeit je Strecke.
  Solo fährt der **Geist** deiner Bestzeit halbdurchsichtig mit; an jedem Tor siehst du den Abstand (im Menü abschaltbar).
- **Karten:** Kampf – Wolkenpark, Kraterring, Säulenwald, Inselreich; Rennen – Himmelspfad, Turmlauf, Zickzack, Wellenbahn,
  Uhrwerk. Orange Plattformen bewegen sich (Fähren, Aufzüge, Schiebeplatten) – wer draufsteht, fährt mit.
  Die Karte wählt man in einer eigenen Ansicht mit Vorschau (im Menü bzw. in der Lobby auf den Kartennamen tippen).
- **Mehrspieler:** 2–8 Spieler, 3 Minuten; der Gastgeber kann mit Computer-Bällen auffüllen.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet. Jeder rechnet seinen
eigenen Ball (kein Verzug beim Rollen); der Gastgeber rechnet die Computer-Bälle, entscheidet Treffer und zählt
die Punkte. Verlässt er den Raum, wird die Runde abgebrochen. Nutzt Supabase Realtime im selben Projekt wie die
anderen Gamefrens-Spiele (öffentliche Kanäle, keine Tabellen nötig).

## Datenschutz
Bestwerte und Einstellungen bleiben im Browser. In Räumen gehen nur der gewählte Name, eine zufällige
Sitzungs-ID und der Spielstand an die Mitspieler (Supabase Realtime, Frankfurt); gespeichert wird nichts. Kein Tracking, keine Werbung,
keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
