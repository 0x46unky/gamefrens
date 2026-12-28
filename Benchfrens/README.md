# Benchfrens

Kleiner Prozessor-Benchmark im Browser für Handy und PC: acht feste Rechenaufgaben, erst auf einem Kern,
dann auf allen. Aus den Zeiten entstehen Punkte; Handy und PC haben getrennte Bestenlisten.
Deutsch/Englisch, Spieler-Code wie bei den Gamefrens-Spielen.

## Aufgaben
| Ganzzahlen | Kommazahlen |
|---|---|
| Primzahlen bis 16 Mio. (Sieb) | Matrizen 320 × 320 |
| SHA-256 über 8 MB | Apfelmännchen 320 × 240 |
| 1 MB Text packen und entpacken (LZ77) | Schwerkraft mit 100 Körpern |
| Kürzester Weg über 360 000 Kreuzungen (Dijkstra) | Raytracing 480 × 300 |

## Messung und Punkte
- Je Aufgabe: Daten anlegen, mindestens 250 ms warmlaufen (nicht gezählt), dann 0,6 s (ein Kern) bzw. 1 s (alle) lang messen. Jeder Durchgang wird
  über eine Prüfsumme kontrolliert; es kommen nur Rechenarten vor, die jeder Browser bitgenau gleich rechnet.
- Ein Kern: unteres Viertel der Einzelzeiten (kurze Störungen zählen nicht), alle Aufgaben zweimal mit Abstand, der
  bessere Durchgang zählt. Weichen beide im Mittel stark ab (PC über 12 %, Handy über 30 %), zeigt das Ergebnis einen Hinweis. Alle Kerne: je Thread ein Worker, es zählen
  die Durchgänge aller Worker je Zeit.
- Punkte je Aufgabe = Referenzzeit ÷ Zeit × 1000. Referenz: ein Kern eines Ryzen 7 7800X3D in Chrome.
- Zusammengefasst über das geometrische Mittel (wie Geekbench und SPEC); Gesamt = √(ein Kern × alle Kerne).
- Wer Aufgaben oder Referenzzeiten ändert, erhöht `REV` in `js/tests.js`: Die Bestenliste beginnt dann neu.

Grenzen: Der Browser beeinflusst das Ergebnis (JavaScript, kein SIMD), manche Browser melden aus Datenschutzgründen
weniger Threads als vorhanden. Mit den Punkten anderer Benchmarks sind die Werte nicht vergleichbar.

## Lokal starten
Im Gamefrens-Ordner (eine Ebene höher): `python -m http.server 8000` und http://localhost:8000/Benchfrens/ öffnen.
Test: `node test/bench.test.js` (Prüfsummen, Punkte, Texte).

## Einrichtung
`supabase/schema.sql` im gemeinsamen Supabase-Projekt ausführen (nutzt `players` und `register_player`).

## Dateien
`js/tests.js` Aufgaben · `js/worker.js` rechnet abseits der Oberfläche · `js/bench.js` Ablauf und Punkte ·
`js/device.js` Handy/PC, Browser, Kerne · `js/online.js` Bestenliste · `js/app.js` Oberfläche
