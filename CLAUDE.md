# CLAUDE.md

Leitfaden für die Arbeit an diesem Projekt. Details zu Endpunkten/Verhalten
stehen in [README.md](README.md); hier steht, was für Änderungen am Code wichtig
ist.

## Was das ist

Caching-Viewer (Node.js, ESM) vor dem `regasoft-scraper`. Er pollt eine
Runner-API, speichert das gerenderte HTML pro `{filter}-{regattaindex}` im
Speicher **und** auf Platte und liefert es aus. Indizes werden **on-demand**
aktiv (kein initiales Laden) und danach periodisch aktualisiert.

## Stack & Ausführen

- Node **>= 26** (Image `node:26-alpine`), ESM (`"type": "module"`), einzige Laufzeit-Dependency: `express@5`.
- Abhängigkeiten sind über `package-lock.json` fixiert (eingecheckt); das
  Dockerfile installiert mit `npm ci`. Nach Änderungen an `package.json` den
  Lockfile neu erzeugen (siehe README, Abschnitt Docker).
- Kein Build-Step, kein Test-Runner, kein Linter im Repo.
- `npm start` → `node src/index.js` · `npm run dev` → `node --watch`.
- Läuft produktiv im Container (`docker compose up --build -d`, Port 1031→8080),
  Cache liegt im Bind-Mount `./data:/data`.
- **Hinweis:** Node ist auf dem Windows-Entwickler-Host i.d.R. *nicht* installiert
  – lokale `node`-Aufrufe (auch `node --check`) schlagen fehl. Verifikation läuft
  über den Container / die Tests des Nutzers, nicht lokal.

## Dateien (`src/`)

| Datei         | Rolle |
|---------------|-------|
| `index.js`    | Entry-Point: verdrahtet Store, Scheduler, Server; Graceful Shutdown. |
| `config.js`   | **Einzige** Konfigurationsquelle (keine Env-Vars). `isFilter()`, `buildArgs()`. |
| `scraper.js`  | Client der Runner-API. `fetchRegatta()` → `{ ok, returncode, html \| stderr }`. |
| `scheduler.js`| Periodisches Refreshen. `refreshOne()`, `refreshAll()`, `ensure()`, Auto-Toggle. |
| `cache.js`    | Store: In-Memory-Maps `content` + `registry`, Persistenz als `{filter}-{index}.html` + `_registry.json`. Validierung von Filter/Index. |
| `server.js`   | Express-App: alle Routen. |
| `views.js`    | Seiten-Komposition (Übersicht + Fehlerseite) + kleine Komponenten. |
| `layout.js`   | HTML-Grundgerüst `page()` + `escapeHtml()`. |

Statische Assets liegen in **`public/`** (aktuell `public/styles.css`) und werden
über `express.static` ausgeliefert (Pfad absolut aus `src/server.js` aufgelöst).

Datenfluss: Request → `server.js` → (Cache-Hit: `cache.js`) / (Miss:
`scheduler.ensure` → `scraper.fetchRegatta` → `cache.setSuccess/​setError`).

## Konventionen

- **Kommentare & UI-Text auf Deutsch.** Bestehenden Ton/Stil beibehalten.
- **Kein Env-Config.** Neue Einstellungen kommen in `config.js`.
- **Styling zentral in `public/styles.css`.** Keine Inline-`<style>`-Blöcke oder
  `style`-Attribute in `views.js`; neue Seiten über `page({ title, body,
  bodyClass })` bauen und Buttons über die Klassen (`del`, `pause`, `resume`,
  `compact`) gestalten. Neue statische Dateien kommen nach `public/` – dann auch
  im Dockerfile mitkopieren (`COPY public ./public`).
- **Jede Nutzer-/Scraper-Eingabe escapen** (`escapeHtml`) bzw. in URLs
  `encodeURIComponent`. Filter/Index sind streng validiert
  (`VALID_FILTER = /^[A-Za-z0-9]+$/`, `VALID_INDEX = /^\d{3}$/`) – auch als
  Path-Traversal-Schutz für Dateinamen.
- **Atomare Schreibvorgänge:** Dateien werden nach `*.tmp` geschrieben und dann
  umbenannt (`cache.js`). Bei neuen Persistenz-Pfaden gleich verfahren.
- **Runner sequentiell abrufen** (nicht parallel), um ihn nicht zu überlasten –
  siehe `refreshAll()`.

## Routen (server.js)

`GET /` Übersicht · `GET /styles.css` · `GET /healthz` · `GET /api/status` ·
`GET /:filter/:index` (Cache oder On-Demand) · `POST /api/refresh` (alle) ·
`POST /api/refresh-one` (ein Eintrag) · `POST /api/auto-refresh` (Toggle) ·
`POST /api/delete`.

Die POST-Formular-Routen antworten mit `303`-Redirect zurück auf `/`.
`/:filter/:index` ist die letzte, generischste Route – neue statische Pfade
davor registrieren.

## Fallstricke

- `refreshOne()` (Einzel-Refresh) rührt den Auto-Refresh-Timer **nicht** an;
  `runNow()`/`/api/refresh` startet das Intervall dagegen neu.
- Gecachte Fehlerseiten auf Platte laden `/styles.css` erst beim Ausliefern nach
  – CSS-Änderungen wirken daher auch rückwirkend, HTML-Struktur-Änderungen an
  alten Fehlerdateien nicht.
- Zeitstempel werden in `config.timezone` (Europe/Zurich) formatiert, intern
  aber als ISO/UTC gespeichert.
