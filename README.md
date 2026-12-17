# Luftlage – Live-Flugverfolgung in 3D

Live-Flugverkehr auf einem 3D-Globus. Jedes Flugzeug steht in seiner echten Flughöhe (wahlweise überhöht), ist nach Höhe eingefärbt und zeigt in Flugrichtung. Ein Klick auf ein Flugzeug öffnet den Flugstreifen mit allen Details:

- **Exakter Flugzeugtyp**: ICAO-Typcode, Typname und Variante (z. B. „Airbus A320 271N“), Hersteller, maßstäbliche Draufsicht mit Länge und Spannweite, Triebwerke, Wirbelschleppenkategorie und typische Kenndaten (Sitzplätze, Reichweite, MTOW, Erstflug)
- **Das konkrete Flugzeug**: Kennzeichen, ICAO-Adresse, Registrierungsland, Halter, Baujahr, Foto von planespotters.net
- **Der Flug**: Rufzeichen und Flugnummer, Airline, Route mit Flughäfen, Fortschritt, Restflugzeit und geschätzter Ankunft. Passt die Position nicht zur hinterlegten Route, wird das angezeigt.
- **Live-Daten**: barometrische und GNSS-Höhe, Vertikalrate, Geschwindigkeiten (GS, IAS, TAS, Mach), Kurs, am Autopiloten gewählte Höhe, Wind, Außentemperatur, Squawk, Datenquelle (ADS-B/MLAT)
- **Verlauf**: farbige 3D-Flugspur mit Vorhang bis zum Boden sowie ein Höhen- und Geschwindigkeitsprofil

Dazu: 3D-Modelle aus der Nähe, Kamera „Folgen“ und „Verfolgerkamera“, Höhenleiste als Histogramm und Filter, weltweite Suche nach Rufzeichen, Kennzeichen oder ICAO-Adresse, teilbare Links (`?flug=<icao-adresse>`), Notfall-Hinweise bei Squawk 7500/7600/7700, Tag-Nacht-Grenze in Echtzeit, Kartenstile Dunkel, Hell und Satellit, metrische oder Luftfahrt-Einheiten. Die Oberfläche funktioniert auch auf dem Handy.

## Datenquellen

Die Seite ist rein statisch und fragt alle Daten direkt im Browser ab.

| Zweck | Quelle | Hinweis |
| --- | --- | --- |
| Positionen | [adsb.lol](https://adsb.lol), [airplanes.live](https://airplanes.live), [adsb.fi](https://adsb.fi), [OpenSky Network](https://opensky-network.org) | In dieser Reihenfolge. Fällt eine Quelle aus oder ist ihr Anfragelimit erreicht, wechselt die Seite automatisch zur nächsten. |
| Flugzeug & Route | [adsbdb](https://www.adsbdb.com), Ersatz: [hexdb.io](https://hexdb.io) | Ergebnisse werden im Browser zwischengespeichert. |
| Fotos | [planespotters.net](https://www.planespotters.net) | Fotograf und Link werden angezeigt. |
| Karten | CARTO (OpenStreetMap), Esri World Imagery, Natural Earth II | Der öffentliche CARTO-Key steht in `src/config.ts` und lässt sich beim Build mit `VITE_CARTO_API_KEY` ersetzen. Lehnt CARTO den Key ab, lädt die Seite die Kacheln ohne Key. Natural Earth II ist eingebaut und dient als Rückfallebene. |

Lassen die Anbieter direkte Anfragen aus dem Browser nicht zu, hilft der Proxy in [`proxy/`](proxy/README.md): ein kleiner Docker-Container, der die Anfragen weiterleitet, zwischenspeichert und die Anfragelimits einhält. Die Seite fragt zuerst über `https://flights.apps.haemmerle.cloud` an (einstellbar mit `VITE_PROXY_URL`, leer schaltet den Proxy ab) und direkt, wenn der Proxy nicht erreichbar ist.

Ist keine Live-Quelle erreichbar (z. B. offline), zeigt die Seite deutlich gekennzeichnete simulierte Flüge und prüft im Hintergrund jede Minute, ob eine Live-Quelle wieder antwortet. Abgefragt wird immer der sichtbare Ausschnitt (bis 250 NM Radius). Im Hintergrund-Tab pausiert die Abfrage.

Die Nutzungsbedingungen der Quellen gelten: adsb.lol steht unter ODbL 1.0, airplanes.live und adsb.fi erlauben nur nicht-kommerzielle Nutzung. Schriften werden selbst ausgeliefert. Beim Laden von Daten, Kacheln und Fotos sehen die jeweiligen Anbieter die IP-Adresse des Browsers.

## Entwicklung

```bash
npm install
npm run dev      # Entwicklungsserver
npm test         # Unit-Tests (Vitest)
npm run build    # Produktions-Build nach dist/
npm run preview  # Build lokal ansehen
```

Benötigt Node.js 20.19 oder neuer. Aufbau:

- `src/data/` Anbieter und Parser (`providers/`), Positions-Extrapolation (`tracker.ts`), Failover (`feed.ts`), Anreicherung (`enrichment.ts`), Typ-, Länder- und Airline-Daten
- `src/globe/` Cesium-Globus, Flugzeug-Layer mit Detailstufen, prozedural erzeugte 3D-Modelle (`glb.ts`), Auswahl-Spur und Route, Kamera
- `src/ui/` Detailpanel, Höhenleiste, Suche, Einstellungen
- `proxy/` Docker-Container für den Proxy (siehe [proxy/README.md](proxy/README.md))

Die 3D-Modelle werden zur Laufzeit aus parametrischen Flugzeugformen als glTF erzeugt, es gibt keine Binärdateien im Repository.

## Deployment auf GitHub Pages

Der Workflow `.github/workflows/deploy.yml` testet, baut und veröffentlicht die Seite bei jedem Push auf `main`.

Einmalig einrichten: im Repository unter **Settings → Pages → Build and deployment** als Quelle **GitHub Actions** wählen. Danach ist die Seite unter `https://<benutzer>.github.io/flight-tracking/` erreichbar. Alle Pfade sind relativ, die Seite funktioniert also auch unter einer eigenen Domain.

## Lizenz

GPL-3.0, siehe [LICENSE](LICENSE). Keine Gewähr für Vollständigkeit oder Richtigkeit der Daten; nicht zur Navigation geeignet.
