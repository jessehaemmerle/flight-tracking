# Luftlage-Proxy

Kleiner Server, der die Flugdaten-APIs für die Luftlage-Seite abfragt und die Antworten mit Freigabe (CORS) für die Seite zurückgibt. Er ist nötig, weil mehrere Anbieter direkte Anfragen aus dem Browser nicht zulassen.

Gemessen am 17.12.2026 mit `Origin: https://jessehaemmerle.github.io`: adsb.lol, adsb.fi und hexdb.io senden keinen Freigabe-Header, OpenSky gibt nur die eigene Domain frei. adsbdb, airplanes.live und planespotters.net geben jede Domain frei.

- Leitet nur eine feste Liste von Anfragen weiter (`routes.mjs`). Andere Ziele lehnt er ab, er ist also kein offener Proxy.
- Speichert Antworten zwischen: Positionen 4 s, Flugzeugdaten 1 Tag, Routen 1 h. Gleichzeitige gleiche Anfragen bündelt er zu einer. Kartenausschnitte rundet er auf ein 0,25°-Raster, damit benachbarte Besucher denselben Zwischenspeicher nutzen.
- Hält die Anfragelimits der Anbieter ein (adsb.fi und airplanes.live höchstens 1 Anfrage pro Sekunde) und begrenzt Anfragen pro Besucher.
- Speichert keine IP-Adressen. Die Anbieter sehen nur die Adresse des Servers, nicht die der Besucher.
- Nutzt nur Node.js ohne zusätzliche Pakete.

## Starten

Auf dem Server, im Ordner `proxy/` dieses Repositorys:

```bash
docker compose up -d --build
curl http://127.0.0.1:8080/healthz      # {"ok":true}
```

Alternativ ohne Compose:

```bash
docker build -t luftlage-proxy .
docker run -d --name luftlage-proxy --restart unless-stopped --read-only --cap-drop ALL \
  --security-opt no-new-privileges -p 127.0.0.1:8080:8080 \
  -e ALLOWED_ORIGINS=https://jessehaemmerle.github.io -e TRUST_PROXY=true luftlage-proxy
```

Nach jedem Push auf `main`, der `proxy/` ändert, veröffentlicht GitHub Actions das Image zusätzlich als `ghcr.io/jessehaemmerle/flight-tracking-proxy:latest` (amd64 und arm64). Ist das Paket auf GitHub privat, vorher `docker login ghcr.io` ausführen oder das Paket in den Paket-Einstellungen öffentlich machen.

## HTTPS unter flights.apps.haemmerle.cloud

Der Container spricht nur HTTP auf `127.0.0.1:8080`. HTTPS übernimmt der vorhandene Reverse Proxy, der den Header `X-Forwarded-For` setzen muss (alle drei Beispiele tun das).

**Caddy**

```caddy
flights.apps.haemmerle.cloud {
    reverse_proxy 127.0.0.1:8080
}
```

**nginx** (Zertifikat z. B. über certbot)

```nginx
server {
    listen 443 ssl http2;
    server_name flights.apps.haemmerle.cloud;
    # ssl_certificate …; ssl_certificate_key …;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

**Traefik**: in `compose.yaml` den `ports`-Eintrag durch das Netzwerk von Traefik ersetzen und diese Labels ergänzen:

```yaml
    labels:
      - traefik.enable=true
      - traefik.http.routers.luftlage.rule=Host(`flights.apps.haemmerle.cloud`)
      - traefik.http.routers.luftlage.entrypoints=websecure
      - traefik.http.routers.luftlage.tls.certresolver=letsencrypt
      - traefik.http.services.luftlage.loadbalancer.server.port=8080
```

Den Namen des Zertifikats-Resolvers und des Entrypoints an die eigene Traefik-Konfiguration anpassen.

## Prüfen

```bash
curl -i -H 'Origin: https://jessehaemmerle.github.io' \
  https://flights.apps.haemmerle.cloud/adsblol/v2/point/48.2/16.4/50
```

Erwartet: `HTTP 200`, `Access-Control-Allow-Origin: https://jessehaemmerle.github.io` und JSON mit dem Feld `ac`. Ein zweiter Aufruf innerhalb von 4 s antwortet mit `X-Cache: HIT`.

Auf der Seite steht danach oben rechts „Live“ mit dem Zusatz „über Proxy“. Ist der Proxy nicht erreichbar, fragt die Seite die Anbieter automatisch direkt an.

## Einstellungen

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `ALLOWED_ORIGINS` | `https://jessehaemmerle.github.io` | Seiten, die den Proxy nutzen dürfen, durch Kommas getrennt (z. B. zusätzlich `http://localhost:5173` zum Entwickeln) |
| `TRUST_PROXY` | `false` | `true`, wenn ein Reverse Proxy davor steht. Dann gilt der letzte Eintrag in `X-Forwarded-For` als Besucheradresse. |
| `PORT` | `8080` | Port im Container |
| `RATE_LIMIT_PER_SECOND` / `RATE_LIMIT_BURST` | `4` / `40` | Anfragen pro Besucher |
| `MAX_QUEUE_WAIT_MS` | `2500` | Wie lange eine Anfrage auf ein freies Anbieter-Limit warten darf, danach antwortet der Proxy mit 429 und die Seite wechselt zum nächsten Anbieter |
| `UPSTREAM_TIMEOUT_MS` | `8000` | Zeitlimit pro Anbieter-Anfrage |
| `CACHE_MAX_MB` | `64` | Größe des Zwischenspeichers |
| `LOG_REQUESTS` | `false` | Jede Anfrage protokollieren (ohne IP-Adresse) |

Ohne Header `Origin` (z. B. mit curl) antwortet der Proxy ohne Freigabe-Header, wendet aber dieselben Limits an.

## Nutzungsbedingungen

adsb.lol steht unter ODbL 1.0. adsb.fi und airplanes.live erlauben nur nicht-kommerzielle Nutzung, OpenSky hat eigene Bedingungen. Vor dem öffentlichen Betrieb prüfen, ob die Weitergabe über einen eigenen Server erlaubt ist.
