# Schmidtis Downhillfrens – Plan

Mountainbike-Downhill von der Seite: Man fährt durch verschiedene Landschaften bergab und muss Hindernisse
(Wurzeln, Baumstämme, Felsen, Stufen) und Abgründe (Schluchten, Gletscherspalten, Lava) überwinden. Spielidee
angelehnt an Motorrad-Seitenansicht-Spiele (Gas, Gewicht verlagern, in der Luft drehen, sauber landen), aber eigenes
Spiel mit eigenem Namen, eigener Figur und eigener Optik.

Bauweise wie Ballerfrens: statische Seite (GitHub Pages), reines JavaScript ohne Build und ohne Bibliotheken,
eigenes WebGL (`js/gl.js` aus Ballerfrens), Deutsch/Englisch, Farbschema der Gamefrens, später Supabase
(Bestenliste, Geister, Räume) wie bei Ballerfrens.

## Darstellung: 2D-Spiel mit 3D-Elementen
| Thema | Entscheidung | Grund |
|---|---|---|
| Spiel | Physik und Steuerung rein 2D (x = vorwärts, y = hoch) | Klar lesbar wie ein klassisches Seiten-Spiel |
| Bild | Echtes 3D per WebGL: Strecke als „Schnitt“ durch die Landschaft (Diorama), Kamera seitlich leicht von oben | Tiefe, Licht, Nebel und Parallaxe kommen von selbst |
| Gelände | Fahrweg als Streifen, dahinter ansteigende Hänge, vorne die Schnittkante mit Erdschichten; Abgründe als durchgehende Schluchten mit Boden (Bach, Eis, Lava …) | Abgründe sehen wie echte Schluchten aus, nicht wie Löcher im Weg |
| Hintergrund | Berge in zwei Ebenen weit hinten, Bäume/Kakteen/Felsen in verschiedenen Tiefen, Himmel als Verlauf | Jede Landschaft hat ihren eigenen Look |
| Figur | Schmidti: Fahrer mit Helm und großen Augen (wie die Bälle in Ballerfrens), Rad aus Rahmen, Speichenrädern, Kurbel | Passt zu den anderen Gamefrens-Spielen |

## Steuerung
| Aktion | Handy (quer) | PC |
|---|---|---|
| Treten (beschleunigen) | rechts oben | W / ↑ |
| Hüpfen (Bunny-Hop) | rechts unten | Leertaste |
| Zurücklehnen – am Boden bremsen, in der Luft nach hinten drehen | links ◀ | A / ← (S / ↓ nur bremsen) |
| Vorlehnen – in der Luft nach vorn drehen | links ▶ | D / → |
| Pause / Neustart | ⏸ / ↻ | P, Esc / R |

## Regeln
- Bergab gibt die Schwerkraft Tempo, Treten hilft nur bis etwa 45 km/h; Luftwiderstand begrenzt das Höchsttempo.
- Sturz, wenn der Kopf den Boden berührt (zu steil gelandet, überschlagen) oder man in einen Abgrund fällt:
  nach 1 s geht es am letzten Kontrollpunkt weiter, die Zeit läuft weiter.
- Kontrollpunkte (Fähnchen) unterwegs, Ziel mit Zielbogen. Bestzeit je Strecke.

## Strecken (v1)
| # | Strecke | Landschaft | Was |
|---|---|---|---|
| 1 | Waldweg | Nadelwald, Bach | Wurzeln, Baumstämme, kleine Sprünge |
| 2 | Almwiese | Bergwiese, Gipfel mit Schnee | Wellen, Stufen, größere Lücken |
| 3 | Felsenschlucht | rote Felsen, Kakteen | Steinfelder, breite Schluchten |
| 4 | Gletscher | Schnee und Eis | steile Abfahrten, Gletscherspalten |
| 5 | Vulkan | dunkles Gestein, Lava | alles zusammen, Lava in den Abgründen |

Strecken werden aus Bausteinen beschrieben (Gefälle, Rampe, Lücke, Stufe runter/hoch, Steinfeld, Baumstämme, Wellen,
Kontrollpunkt) und mit festem Zufallswert gebaut – gleiche Strecke auf allen Geräten.

## Technik
- `js/tracks.js` Landschaften und Strecken (Bausteine → Bodenlinie, Deko, Kontrollpunkte)
- `js/engine.js` Physik mit festem Takt (120 Schritte/s): Rad als starrer Körper mit zwei Rädern, Stöße gegen die
  Bodenlinie, Stürze, Kontrollpunkte, Ziel; dazu ein Autopilot (Demo im Menü und Test, ob jede Strecke schaffbar ist)
- `js/render.js` WebGL-Szene (Gelände, Deko, Fahrer, Staub) und Streckenleiste
- `js/input.js`, `js/sound.js`, `js/i18n.js`, `js/app.js` wie in Ballerfrens
- `test/engine.test.js`: der Autopilot fährt jede Strecke ins Ziel

## Stand
- ✅ v1: spielbar solo auf 5 Strecken, Bestzeit im Browser, Handy und PC, Demo-Fahrt im Menü
- ✅ Node-Test: Autopilot fährt alle Strecken ohne Sturz ins Ziel (25–37 s); ein Fahrer, der nur tritt, schafft den Waldweg
- ✅ Im Browser getestet (Headless Chrome): PC und Handy quer/hochkant, Autopilot-Fahrten über alle Abgründe ohne Fehler
- ✅ Im Gamefrens-Hauptmenü eingetragen
- ✅ v2: Online-Bestenliste (Schema eingespielt und als `anon` mit Rollback geprüft; Ablauf im Browser mit
  abgefangenen Server-Anfragen getestet), schwerere Hindernisse, Sturz an Kanten mit zerfallendem Rad, Chiptune
- ✅ Node-Test v2: Autopilot sturzfrei auf allen Strecken; wer nur tritt, stürzt überall; zu kurzer Sprung → Sturz
- ✅ v3: Schrei beim Sturz, Ergebnisbild mit Verletzungen und Radschäden (Stufe = Zahl der Stürze, höchstens 7), lange Haare; Waldweg-Abgründe entschärft (nötiges Tempo an der Kante überall ≈ 9 m/s statt bis 15,5 m/s)
- ✅ v4: „Edition 40“ im Menü, Grußvideo als 3D-Retro-Demo mit „Happy Birthday“-Chiptune (im Browser durch alle Szenen geprüft)
  an der Wand; vor jedem Hüpf-Hindernis mindestens 8 m Anlauf

## Entscheidungen
| Thema | Entscheidung | Grund |
|---|---|---|
| Physik | Starrer Körper mit zwei Rädern und Tretlager gegen eine Bodenlinie; innen/außen an Ecken über die gemittelte Normale | Einfach, stabil, auch an Kanten von Abgründen |
| Federung | Stöße an den Rädern drehen den Rahmen nur zu 45 %, Trägheit 0,75 | Sonst warf jeder Stamm das Rad bei 50 km/h senkrecht hoch |
| Hindernisse | Stämme und Steine sind für die Räder runde Buckel unter Radhöhe | Mit Schwung überrollbar, kein Hängenbleiben an senkrechten Kanten |
| Stufen hoch | Nur mit Hüpfer, nie direkt hinter einer Landung | Sonst prallt man im Flug gegen die Wand |
| Bremsen | Zurücklehnen bremst am Boden (eigene Bremstaste nur am PC) | Vier Tasten reichen am Handy |
| Kanten-Sturz (v2) | Stoß an einem Rad, der fast waagerecht von vorn kommt (Normale x < −0,72) und schneller als 3,2 m/s ist | Trifft Stämme, Felsblöcke, Stufen und Wände nach zu kurzem Sprung, aber nicht Rampen, Wellen und kleine Steine |
| Hüpf-Hindernisse (v2) | Großer Stamm, Felsblock, Stufe hoch; davor immer ≥ 8 m ruhiger Anlauf (im Test geprüft) | Man soll sie sehen und rechtzeitig hüpfen können, nicht aus einem Sprung direkt davor landen |
| Sturz-Darstellung (v2) | Nur im Bild: das Rad wird in seine Teile zerlegt (Rahmenrohre, Räder, Arme, Beine, Kopf mit Helm), jedes Teil fliegt mit eigener Drehung und prallt am Boden ab; die Kamera folgt dem Kopf | Physik bleibt einfach und gleich auf allen Geräten |
| Bestenliste (v2) | Eine Liste je Strecke und Fassung, beste Zeit je Spieler (Gerät dabei); Fassung `rev` erhöhen bei Streckenänderung | Wie bei den anderen Spielen; alte Zeiten passen nicht zu geänderten Strecken |

## Nächste Schritte
1. Geist der eigenen Bestfahrt (wie Ballerfrens `ghost.js`)
2. Tricks in der Luft (Salto vor/zurück) als Zeitbonus, Sammelobjekte
3. Mehrspieler-Rennen im Raum (Gegner als halbdurchsichtige Fahrer), Computer-Fahrer
4. Mehr Strecken (Nachtfahrt, Stadt-Downhill über Treppen, Regenwald), ggf. Strecken-Editor wie Ballerfrens
