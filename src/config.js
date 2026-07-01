// Zentrale Konfiguration. Alle Werte werden direkt hier verwaltet
// (keine Environment-Variablen).

export const config = {
  // Basis-URL des Scraper-Runners.
  apiBase: 'http://192.168.1.208:10090',

  // Auszuführendes Script und sein Timeout (Sekunden).
  script: 'regasoft-scraper/regasoft-scraper.py',
  scriptTimeout: 120,

  // Filter, die je einen eigenen Endpoint /{filter}/{regattaindex} erhalten.
  // Der Name dient gleichzeitig als URL-Präfix UND als --filter-Argument für
  // den Scraper. Weitere Filter hier ergänzen, um zusätzliche Endpoints
  // freizuschalten (Namen müssen alphanumerisch sein).
  filters: ['Baden'],

  // Statische Scraper-Argumente. Der regattaindex wird pro Anfrage eingesetzt.
  format: 'html',
  template: 'iframe',
  useAlias: true,
  useCache: false,

  // Zeitzone für die Anzeige von Zeitstempeln (IANA-Name). Behandelt MEZ/MEST
  // inkl. Sommerzeit-Umstellung automatisch – unabhängig von der Zeitzone des
  // Containers (der typischerweise in UTC läuft).
  timezone: 'Europe/Zurich',

  // Refresh-Intervall für jeden getrackten regattaindex (Millisekunden).
  refreshIntervalMs: 5 * 60 * 1000,

  // Verzeichnis für gecachte Dateien (eine HTML-Datei pro regattaindex
  // plus die Registry-Metadaten).
  cacheDir: '/data/cache',

  // HTTP-Port des Servers (im Container).
  port: 8080,

  // HTTP-Timeout zum Runner (Millisekunden). Etwas über dem Script-Timeout,
  // damit der Runner zuerst fertig werden kann.
  fetchTimeoutMs: (120 + 30) * 1000,
};

// Prüft, ob ein Filter konfiguriert (und damit als Endpoint erlaubt) ist.
export function isFilter(filter) {
  return typeof filter === 'string' && config.filters.includes(filter);
}

// Baut das Scraper-Argument-Array für einen Filter + regattaindex.
export function buildArgs(filter, regattaindex) {
  const args = [
    '--format', config.format,
    '--template', config.template,
    '--regattaindex', String(regattaindex),
    '--filter', filter,
  ];
  if (config.useAlias) args.push('--use-alias');
  if (config.useCache) args.push('--use-cache');
  return args;
}
