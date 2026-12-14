# Turbofrens

Schwebegleiter-Rennen in Mode-7-Optik (Retro-3D mit flachem, gedrehtem Boden) für 1–8 Spieler. Acht Strecken:
**Neonstadt** (Nachtflug-Look wie in der Berater-Grußdemo) und sieben Strecken nach dem Vorbild von VELOCITY –
Dünenstadt, Frostkanal, Orbitalring, Stahlwerk, Dschungeltal, Rotstaub und Sternenmeer, je mit eigenem Himmel und Skyline.
Solo gegen 7 Computer-Fahrer oder im Mehrspieler-Raum mit Freunden (freie Plätze füllen Computer-Fahrer).

**Spielen:** https://0x46unky.github.io/gamefrens/Turbofrens/

## Steuerung
- **Handy (Neigen):** Handy quer halten und wie ein Lenkrad drehen (geht auch flach gehalten). Gas-Knopf rechts unten,
  Bremse links unten (in Kurven driftet man beim Bremsen enger). Gas zweimal tippen = Boost. Ohne Gas rollt der Gleiter aus.
- **Handy (Tippen):** linke/rechte Bildhälfte halten = lenken, Gas und Bremse wie oben.
- **Tastatur:** ← → lenken, ↑ Gas, ↓ bremsen, Leertaste oder Umschalt = Boost, Esc Pause.

## Regeln
- 3 Runden, 8 Gleiter. Solo startest du von ganz hinten.
- **Energie** sinkt an der Leitplanke und beim Rempeln. In der **Box** (türkiser Streifen links nach der
  Ziellinie) lädt sie wieder auf. Bei 0 scheidest du aus.
- **Boost** ab Runde 2, kostet 16 % Energie. **Beschleunigerfelder** (gelbe Pfeile) geben kostenlos Tempo.
- **Schanzen** (weiß-farbige Querstreifen) tragen ab ~210 km/h über **Lücken**. Abschnitte **ohne Leitplanke**
  (gelb-schwarze Kante): wer darüber gerät, stürzt ab und wird hinter der Gefahr wieder abgesetzt (−20 % Energie).
- **Minen** (rotes Blinklicht): −7 % Energie, Tempo auf ein Drittel, Dreher; nach 7 s wieder da. Im Sprung fliegt man darüber.
- Auf **Frostkanal** (Eis) und **Rotstaub** (Staub) greift der Gleiter schlechter.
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
