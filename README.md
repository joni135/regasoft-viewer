# Regasoft Viewer

Webapp (Node.js), die das Resultat des `regasoft-scraper` zwischenspeichert und
pro `regattaindex` ausliefert.

## Funktionsweise

- Für jeden *aktiven* `regattaindex` wird **alle 5 Minuten** ein POST an die
  Runner-API geschickt:

  ```
  POST {apiBase}/run?script={script}&timeout={scriptTimeout}
  Content-Type: application/json

  ["--format","html","--template","iframe","--regattaindex","127","--filter","Baden","--use-alias"]
  ```

- Die Antwort ist JSON: `{ "returncode": <int>, "stdout": "...", "stderr": "..." }`.
  - **returncode == 0** → `stdout` wird als HTML gespeichert und ausgeliefert.
  - **returncode != 0** → `stderr` wird zu einer Fehler-HTML formatiert und als
    eigene Fehlerseite gespeichert.
- Gecacht wird im Speicher **und** auf Platte: eine Datei pro
  Filter + `regattaindex` (`{cacheDir}/{filter}-{regattaindex}.html`), plus
  `_registry.json` mit den Metadaten.
- **Kein initiales Laden** – Indizes werden erst aktiv, wenn sie angefragt werden.
- `GET /{filter}/{regattaindex}` (z.B. `/Baden/127`):
  - `filter` muss in `config.filters` konfiguriert sein (sonst 404).
  - `regattaindex` muss eine **dreistellige Zahl** sein (sonst 400).
  - bekannter Index → gecachtes HTML.
  - unbekannter Index → sofortiger Live-Abruf; das Resultat (Erfolg oder Fehler)
    wird gespeichert, der Index wird aktiv und ab dann alle 5 Minuten aktualisiert
    (mit Vermerk von Zeitpunkt und initiierender IP).

## Endpunkte

| Route               | Beschreibung                                                        |
|---------------------|--------------------------------------------------------------------|
| `GET /`               | Übersicht aller aktiven Regattaindexes (Links, Status, Initiierung, IP, letzter erfolgreicher Refresh) |
| `GET /{filter}/{index}` | HTML der Regatta (Cache oder On-Demand-Abruf); `filter` aus `config.filters`, `index` dreistellig |
| `GET /api/status`     | JSON: alle aktiven Einträge inkl. Metadaten                       |
| `GET /healthz`        | Healthcheck                                                        |

## Konfiguration

Alle Einstellungen werden direkt in [`src/config.js`](src/config.js) verwaltet
(Runner-URL, Script, Timeout, Filter, Format/Template, Refresh-Intervall,
Cache-Verzeichnis, Port). Es gibt **keine** Environment-Variablen.

Die Liste `filters` steuert, welche Endpoints freigeschaltet sind: jeder Eintrag
erzeugt einen Endpoint `/{filter}/{regattaindex}` und wird zugleich als
`--filter`-Argument an den Scraper weitergegeben. Standard ist `['Baden']`
(→ `/Baden/{index}`). Weitere alphanumerische Filternamen ergänzen, um zusätzliche
Endpoints zu aktivieren.

## Docker

```bash
docker compose up --build -d
# -> http://<host>:1031
```

Das Cache-Verzeichnis wird über das Bind-Mount `./data:/data` persistiert.

Der Build installiert die Abhängigkeiten per `npm ci` und braucht daher eine
eingecheckte `package-lock.json`. Nach Änderungen an `package.json` den
Lockfile neu erzeugen (ohne lokales Node, direkt über das Image):

```bash
docker run --rm -v "$PWD":/app -w /app node:26-alpine npm install --package-lock-only
```

## Lokal starten

```bash
npm install
npm start
```
