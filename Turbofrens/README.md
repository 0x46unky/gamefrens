# Turbofrens

Schwebegleiter-Rennen in Mode-7-Optik (Retro-3D mit flachem, gedrehtem Boden) für 1–8 Spieler. Erste Strecke:
**Neonstadt** – Nachtflug-Look wie in der Berater-Grußdemo mit Synthwave-Sonne, Skyline und Cyan-Raster.
Solo gegen 7 Computer-Fahrer oder im Mehrspieler-Raum mit Freunden (freie Plätze füllen Computer-Fahrer).

**Spielen:** https://0x46unky.github.io/gamefrens/Turbofrens/

## Steuerung
- **Handy (Neigen):** Handy quer halten und wie ein Lenkrad drehen (geht auch flach gehalten). Gas gibt der Gleiter
  von allein. Finger auf dem Bildschirm = bremsen (in Kurven driftet man dabei enger), zweimal tippen = Boost.
- **Handy (Tippen):** linkes/rechtes Drittel halten = lenken, Mitte halten = bremsen, Mitte zweimal tippen = Boost.
- **Tastatur:** ← → lenken, ↓ oder Leertaste bremsen, ↑ oder Umschalt = Boost, Esc Pause.

## Regeln
- 3 Runden, 8 Gleiter. Solo startest du von ganz hinten.
- **Energie** sinkt an der Leitplanke und beim Rempeln. In der **Box** (türkiser Streifen links nach der
  Ziellinie) lädt sie wieder auf. Bei 0 scheidest du aus.
- **Boost** ab Runde 2, kostet 16 % Energie. **Beschleunigerfelder** (gelbe Pfeile) geben kostenlos Tempo.
- Bestzeit und beste Runde je Strecke werden im Browser gespeichert.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet. Jeder rechnet seinen
eigenen Gleiter (keine Eingabeverzögerung), der Gastgeber zusätzlich die Computer-Fahrer.

## Lokal starten
Im Gamefrens-Ordner `python -m http.server 8000`, dann http://localhost:8000/Turbofrens/ öffnen.
Für die Neigungssteuerung auf dem Handy braucht es HTTPS (GitHub Pages) – iOS fragt beim Start nach der Freigabe.
Test der Spiellogik: `node test/engine.test.js`.

## Datenschutz
In Räumen gehen nur Name und Fahrdaten an die Mitspieler. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
