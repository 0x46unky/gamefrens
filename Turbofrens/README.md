# Turbofrens

Schwebegleiter-Rennen in Mode-7-Optik (Retro-3D mit flachem, gedrehtem Boden) für 1–8 Spieler. Acht Strecken:
**Neon-Hafen** (Nachtflug-Look wie in der Berater-Grußdemo, Skyline aus VELOCITY) und sieben Strecken nach dem Vorbild von VELOCITY –
Dünenstadt, Frostkanal, Orbitalring, Stahlwerk, Dschungeltal, Rotstaub und Sternenmeer, je mit eigenem Himmel und Skyline.
Solo gegen 7 Computer-Fahrer oder im Mehrspieler-Raum mit Freunden (freie Plätze füllen Computer-Fahrer).

**Spielen:** https://0x46unky.github.io/gamefrens/Turbofrens/

## Steuerung
- **Handy:** Im Menü unter „Steuerung“ zwischen **Touch** (Standard) und **Neigung** wählen.
- **Handy (Touch):** links ein halbdurchsichtiger Joystick, nur links/rechts und stufenlos. Rechts die Bremse oben, Gas darunter
  (in Kurven driftet man beim Bremsen enger). Gas zweimal tippen = Boost. Ohne Gas rollt der Gleiter aus.
- **Handy (Neigung):** Handy quer halten und wie ein Lenkrad drehen (geht auch flach gehalten). Gas rechts unten,
  Bremse links unten. Ohne Neigungssensor schaltet das Spiel auf Touch.
- **Tastatur:** ← → lenken, ↑ Gas, ↓ bremsen, Leertaste oder Umschalt = Boost, Esc Pause.

## Gleiter
Sechs Gleiter wie in VELOCITY (Werte relativ, 256 = Grundwert):

| Gleiter | Charakter | Tempo | Beschl. | Griff | Panzerung |
| --- | --- | --- | --- | --- | --- |
| NOVA | ausgewogen | 256 | 256 | 256 | 256 |
| AZUR | Kurvenkünstler | 250 | 252 | 310 | 250 |
| AURUM | Höchsttempo, träge | 268 | 220 | 236 | 256 |
| VIRIDIS | Sprinter | 248 | 300 | 262 | 236 |
| FLAMMA | gepanzert | 254 | 236 | 240 | 340 |
| LUMEN | leicht und wendig, empfindlich | 252 | 290 | 284 | 196 |

Tempo skaliert Höchst-, Boost- und Feldtempo, Beschleunigung den Schub, Griff die Querhaftung (und etwas die
Lenkung), Panzerung teilt den Schaden. Die Computer-Fahrer nehmen zuerst die nicht gewählten Gleiter.

## Regeln
- 3 Runden, 8 Gleiter. Solo startest du von ganz hinten.
- **Energie** sinkt an der Leitplanke und beim Rempeln. In der **Box** (türkiser Streifen links nach der
  Ziellinie) lädt sie wieder auf. Bei 0 scheidest du aus.
- **Boost** ab Runde 2, kostet 16 % Energie. **Beschleunigerfelder** (gelbe Pfeile) geben kostenlos Tempo.
- **Schanzen** (weiß-farbige Querstreifen) tragen ab ~210 km/h über **Lücken**. Abschnitte **ohne Leitplanke**
  (gelb-schwarze Kante): wer darüber gerät, stürzt ab und wird hinter der Gefahr wieder abgesetzt (−20 % Energie).
- **Minen** (rotes Blinklicht): −7 % Energie, Tempo auf ein Drittel, Dreher; nach 7 s wieder da. Im Sprung fliegt man darüber.
- Auf **Frostkanal** (Eis) und **Rotstaub** (Staub) greift der Gleiter schlechter.
- Streckenauswahl als Liste laufender Demo-Rennen: das Rennen in der Mitte läuft, Antippen wählt die Strecke.
- Zeitfahren mit Geist: allein gegen einen Geist, mit laufendem Abstand und Zwischenzeiten. Im Menü unter „Geist“:
  **Meiner** (eigene Bestfahrt, auch von anderen Geräten), **Bester** (schnellste Fahrt aller Spieler); in der Bestenliste
  (Zeitfahren) wählt 👻 den Geist eines bestimmten Spielers. Wer bei der Bestenliste mitmacht, lädt seine Bestfahrt mit hoch.
- Bestzeit und beste Runde je Strecke werden im Browser gespeichert.
- Online-Bestenliste je Strecke (Zeitfahren und schnellste Runde), gemeinsamer Spieler mit den anderen Gamefrens-Spielen.

## Einrichtung der Online-Bestenliste

`supabase/schema.sql` im gemeinsamen Gamefrens-Supabase-Projekt ausführen (eingerichtet am 14.12.2026; das Skript
kann gefahrlos erneut laufen, z. B. nach Änderungen). Voraussetzung ist die Spielertabelle aus Wrdfrens
(`public.players`, `register_player`). Ist der Server nicht erreichbar, warten gefahrene Zeiten im Browser und werden
später nachgetragen.

## Mehrspieler
Raum erstellen → Code oder Link (`?raum=ABCD`) an Freunde schicken → Gastgeber startet. Jeder rechnet seinen
eigenen Gleiter (keine Eingabeverzögerung), der Gastgeber zusätzlich die Computer-Fahrer.
Wer im Ziel ist, schaut den anderen zu: ◀ ▶ bzw. Pfeiltasten wechseln den Gleiter, 🏁 zeigt den Zwischenstand.

## Lokal starten
Im Gamefrens-Ordner `python -m http.server 8000`, dann http://localhost:8000/Turbofrens/ öffnen.
Für die Neigungssteuerung auf dem Handy braucht es HTTPS (GitHub Pages) – iOS fragt beim Start nach der Freigabe.
Test der Spiellogik: `node test/engine.test.js`.

## Datenschutz
In Räumen gehen nur Name und Fahrdaten an die Mitspieler. Wer bei der Bestenliste mitmacht, sendet Name, Bestzeiten und
die beste Zeitfahrt (Geist: Positionen des eigenen Gleiters) an Supabase, nach Mehrspieler-Rennen auch Platz und Teilnehmerzahl für die globale Bestenliste. Kein Tracking, keine Werbung, keine externen Schriften.

Plan und nächste Schritte: [PLAN.md](PLAN.md).
