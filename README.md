# Sonnenuhr drucken

Webapp, die eine Sonnenuhr für einen bestimmten Standort berechnet und als 3D-Modell für den 3D-Drucker ausgibt.

**[App öffnen](https://lichtbaendiger.github.io/sundial/)**

![Wanduhr](assets/wand.jpg)

## Funktionen

- Montage auf dem Boden oder an der Wand
- Standort über die OpenStreetMap-Ortssuche, per GPS oder durch Tippen auf die Karte
- Ausrichtung der Wand mit zwei Ziehpunkten auf der Karte
- Bodenuhr nach Norden oder parallel zu einer Linie, zum Beispiel zu Fliesen oder zur Hauswand, Ziffern um 180° drehbar
- Winterzeit oder Sommerzeit, die Zeitzone wird aus dem Standort bestimmt
- Schattendreieck statt Schattenstab
- Rund, quadratisch oder rechteckig mit frei wählbaren Kantenlängen und Eckenradius
- Größe, Höhe, Dicke und Rundung des Dreiecks, Ziffernhöhe, Plattendicke, Reliefhöhe und Schriftart einstellbar, eigene Schriften (TTF, OTF, WOFF) möglich
- Schrift und Dreieck schwarz auf weißem Körper, oder alles einfarbig
- 3D-Vorschau mit Himmelsrichtungen und dem echten Sonnenstand zu jeder Uhrzeit
- Ausgabe als STL oder OBJ in Millimetern, im ZIP mit einer Textdatei aller Einstellungen

## Lokal starten

Die App besteht aus statischen Dateien, es gibt keinen Build-Schritt.

```sh
npm start        # http://localhost:8000
npm test         # Berechnung und 3D-Körper prüfen, braucht Node 22
```

Die Datei `index.html` lässt sich nicht per Doppelklick öffnen, weil Browser Module nur über einen Webserver laden.
GPS braucht HTTPS oder `localhost`.

## Berechnung

Die Schattenkante des Dreiecks liegt parallel zur Erdachse. Jede Stundenlinie ist der Schnitt des Zifferblatts mit der Ebene aus Erdachse und Sonnenrichtung. Berücksichtigt sind Breite, Länge, Zeitzone, Wandrichtung und die Dicke des Dreiecks.

Die Zeitgleichung (bis zu 16 Minuten Abweichung im Jahreslauf) ist nicht eingerechnet, weil eine feste Linie sie nicht abbilden kann. Die Vorschau zeigt sie für jeden Tag an.

Bei Ost- und Westwänden und nahe am Äquator verläuft die Erdachse fast parallel zum Zifferblatt. Dort wird aus dem Dreieck ein Trapez mit angehobener Kante.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `js/sun.js` | Sonnenstand, Zeitzone |
| `js/dial.js` | Stundenlinien, Ziffern, Dreieck |
| `js/font.js` | Schriften in Konturen umwandeln |
| `js/model.js` | 3D-Körper |
| `js/export.js` | STL, OBJ, ZIP |
| `js/info.js` | Textdatei mit den Einstellungen |
| `js/map.js` | Karte, Ortssuche, GPS |
| `js/preview.js` | 3D-Vorschau |
| `js/main.js` | Bedienung |

## Fremde Bestandteile

Kartendaten © [OpenStreetMap-Mitwirkende](https://www.openstreetmap.org/copyright), Ortssuche über [Nominatim](https://nominatim.org/), ersatzweise über [Photon](https://photon.komoot.io/).
Die öffentlichen Server sind für geringe Nutzung gedacht ([Kacheln](https://operations.osmfoundation.org/policies/tiles/), [Nominatim](https://operations.osmfoundation.org/policies/nominatim/)).

Im Ordner `vendor/` liegen [three.js](https://threejs.org/) (MIT), [Leaflet](https://leafletjs.com/) (BSD-2-Clause), [Manifold](https://github.com/elalish/manifold) (Apache-2.0), [opentype.js](https://opentype.js.org/) (MIT), [fflate](https://github.com/101arrowz/fflate) (MIT) und [tz-lookup](https://github.com/photostructure/tz-lookup) (CC0). Die Schriften in `fonts/` stehen unter der SIL Open Font License. Die Lizenztexte liegen jeweils daneben.
