# Bombfrens – Plan

Bomben-Labyrinth mit Bestenliste und Mehrspieler für 2–8 Spieler. Bauweise wie Tankfrens: statische Seite
(GitHub Pages), reines JavaScript ohne Build und ohne Fremdbibliotheken, Supabase als Backend (Datenbank nur
über RPC-Funktionen, Räume über Realtime-Broadcast), Deutsch/Englisch.

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Name/Optik | Eigener Name **Bombfrens**, eigene Grafik (runde Figuren in Spielerfarben, Feld im Farbschema), eigene Töne und Texte | Das Spielprinzip ist frei; Name, Figuren und Aufmachung bekannter Spiele dieser Art werden nicht übernommen |
| Bewegung | Frei auf Spuren, mit Eck-Hilfe (rutscht in die Nachbarspur, wenn der Weg frei ist) | Fühlt sich flüssig an, ohne pixelgenau zielen zu müssen |
| Bomben | Wer auf der frisch gelegten Bombe steht, kann herunterlaufen; danach blockiert sie | Üblich im Genre, sonst sitzt man fest |
| Spielende | Nach 2 Minuten wächst das Feld spiralförmig zu | Keine endlosen Patt-Runden |
| Mehrspieler | **Gastgeber rechnet**; Mitspieler bekommen 10× je Sekunde den ganzen Stand (Feld als Text, Bomben, Flammen, Figuren, Ereignisse) | Einfach und robust; ein Stand ist nur ~0,5 KB |
| Eigene Figur beim Mitspieler | Wird lokal vorausgesagt, rastet nur bei > 1 Feld Abweichung ein; andere Figuren 100 ms verzögert und geglättet | Steuerung ohne spürbare Verzögerung, trotzdem ruhige Darstellung |
| Ereignisse | Mit fortlaufender Nummer, 1,5 s lang in jedem Stand wiederholt | Ein verlorenes Paket schadet nicht |
| Computer-Gegner | Gefahrenkarte (wann brennt welches Feld, inkl. Kettenreaktion), Breitensuche zu sicheren Feldern; Bombe nur mit Fluchtweg; Ziele: Extras, Gegner, Kisten | Wirkt klug, sprengt sich selten selbst |

## Regeln (Werte in `js/engine.js`, `RULES`)
- 60 Schritte/s. Zündschnur 2,4 s, Kettenreaktion nach 80 ms, Flammen 0,55 s.
- Tempo 3,6 Felder/s, je ⚡ +0,55 (höchstens 6×). Start mit 1 Bombe, Reichweite 2.
- 72 % der freien Felder sind Kisten (um die Startpunkte bleibt ein Bereich frei), 34 % davon enthalten ein Extra.
- Feld: 2 Spieler 13×11, 3–4: 15×13, 5–6: 19×13, 7–8: 21×15.
- Computer-Gegner: Reaktionszeit 280 → 90 ms, Tempo 78 → 100 %, Angriffslust 35 → 90 % (Level 1 → 8).

## Stand
- ✅ Node-Test: Hunderte Bot-Runden (2–8 Bots) ohne Hänger; Bot-Tode: ~20 % eigene Bombe, ~50 % durch andere
- ✅ Node-Test: Solo mit KI-Spieler – Level, Leben, Spielende und Punkte wie geplant
- ✅ Im Browser getestet (Headless Chrome): Solo, Handy-Hochformat mit Touch, Mehrspieler mit zwei Tabs über
  Supabase Realtime (Bomben, Explosionen, Extras synchron)
- ✅ `supabase/schema.sql` in Supabase ausgeführt; Funktionen erreichbar, Tabellen für den Browser gesperrt

## Ideen
- Computer-Gegner im Mehrspieler-Raum auffüllen
- Weitere Extras (Bombe schieben, Fernzünder)
