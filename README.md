# Gamefrens

Kleine Browserspiele für Freunde, alle in einem Repository mit gemeinsamem Hauptmenü.
Statische Seiten, reines JavaScript ohne Build und ohne Bibliotheken. Alle Spiele nutzen dasselbe
Supabase-Projekt, daher gilt ein Spieler-Code überall.

**Spielen:** https://0x46unky.github.io/gamefrens/

| Spiel | Was | Ordner |
|---|---|---|
| Wrdfrens | Worträtsel mit 5 oder 6 Buchstaben, EN/DE (früher „Ratne“) | [Wrdfrens/](Wrdfrens/) |
| Blockfrens | Fallblock-Puzzle mit VS-Modus | [Blockfrens/](Blockfrens/) |
| Blockfrens3D | 3D-Fallblock-Puzzle | [Blockfrens3D/](Blockfrens3D/) |
| Snekfrens | Schlangenspiel, Mehrspieler 2–8 | [Snekfrens/](Snekfrens/) |
| Curvefrens | Linienspiel, Mehrspieler 2–8 | [Curvefrens/](Curvefrens/) |
| Spacefrens | Weltraum-Arena, Mehrspieler 2–8 | [Spacefrens/](Spacefrens/) |
| Tankfrens | Panzer im Labyrinth mit abprallenden Geschossen, Mehrspieler 2–8 | [Tankfrens/](Tankfrens/) |

## Lokal starten
In diesem Ordner `python -m http.server 8000` und http://localhost:8000 öffnen. Das Menü führt zu
den Spielen, ein Klick auf das Logo eines Spiels zurück zum Menü.

## Gemeinsamer Spieler
Alle Spiele liegen unter derselben Adresse und teilen sich damit den Speicher im Browser. Wer in einem
Spiel angemeldet ist, wird in den anderen automatisch übernommen (Schlüssel `ratne.player`,
`fren.player`, `snek.player` … – die alten Namen bleiben, damit niemand seinen Spieler verliert).

## Versionen
Jedes Spiel zählt seine Versionen selbst (vN, siehe CHANGELOG im Spielordner). Git-Tags tragen den
Spielnamen davor, z. B. `snekfrens-v5` oder `wrdfrens-v11`. Die Historie der früheren
Einzel-Repositories ist vollständig übernommen.

## Zugangssperre
Jede Seite lädt im `<head>` die Datei `gate.js`. Wer noch nicht freigeschaltet ist, landet auf
`gate.html` und muss das Passwort eingeben. Danach geht es zur ursprünglich aufgerufenen Seite weiter.
Die Freischaltung wird im Browser gespeichert (`frens.gate`). Wer schon einen Spieler (oder Gast) in
einem der Spiele hat, gilt als bekannt und wird ohne Abfrage durchgelassen. Im Code steht nur der
SHA-256-Wert des Passworts. Das ist bewusst nur eine schwache Hürde und kein echter Schutz. Für ein
neues Passwort `TOKEN` in `gate.js` und `gate.html` ersetzen und `?v=` an den Einbindungen erhöhen.
