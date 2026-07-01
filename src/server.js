// HTTP-Server. Liefert gecachtes Regatta-HTML und stößt On-Demand-Abrufe für
// unbekannte Regattaindexes an.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config, isFilter } from './config.js';
import * as store from './cache.js';
import * as scheduler from './scheduler.js';
import { renderOverview } from './views.js';

// Statische Assets (z.B. /styles.css) liegen in ../public relativ zu dieser
// Datei – absoluter Pfad, damit das Ausliefern unabhängig vom Arbeitsverzeichnis
// funktioniert (lokal wie im Container).
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unbekannt';
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.urlencoded({ extended: false })); // Formular-Felder parsen

  // Healthcheck.
  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  // Statische Assets (Stylesheet unter /styles.css) aus public/.
  app.use(express.static(publicDir, { maxAge: '1h' }));

  // Maschinenlesbarer Status.
  app.get('/api/status', (_req, res) => {
    res.json({
      refreshIntervalMs: config.refreshIntervalMs,
      autoRefresh: scheduler.isAutoEnabled(),
      indexes: store.registryEntries(),
    });
  });

  // Übersichtsseite mit allen aktiven Regattaindexes (Anforderung 5).
  app.get('/', (_req, res) => {
    res.type('html').send(
      renderOverview(store.registryEntries(), {
        refreshIntervalMs: config.refreshIntervalMs,
        nextRunAt: scheduler.getNextRunAt(),
        autoEnabled: scheduler.isAutoEnabled(),
      }),
    );
  });

  // Manuelles Refresh aller aktiven Indizes (Button auf der Übersicht).
  // Läuft im Hintergrund weiter; wir leiten sofort zurück zur Übersicht.
  app.post('/api/refresh', (_req, res) => {
    scheduler.runNow().catch((err) => console.error('runNow error:', err.message));
    res.redirect(303, '/');
  });

  // Manuelles Refresh eines einzelnen Eintrags (Button pro Zeile).
  // Läuft im Hintergrund weiter; wir leiten sofort zurück zur Übersicht.
  app.post('/api/refresh-one', (req, res) => {
    const filter = req.body?.filter;
    const index = req.body?.index;
    if (!isFilter(filter) || !store.isValidIndex(index) || !store.isRegistered(filter, index)) {
      res.status(400).type('text/plain').send('Ungültiger oder unbekannter Filter/regattaindex.');
      return;
    }
    scheduler
      .refreshOne(filter, index)
      .catch((err) => console.error('refreshOne error:', err.message));
    res.redirect(303, '/');
  });

  // Auto-Refresh umschalten (Button auf der Übersicht).
  app.post('/api/auto-refresh', (_req, res) => {
    scheduler.setAuto(!scheduler.isAutoEnabled());
    res.redirect(303, '/');
  });

  // Einen Eintrag löschen (inkl. gespeichertem HTML auf der Platte).
  app.post('/api/delete', async (req, res) => {
    const filter = req.body?.filter;
    const index = req.body?.index;
    if (!isFilter(filter) || !store.isValidIndex(index)) {
      res.status(400).type('text/plain').send('Ungültiger Filter oder regattaindex.');
      return;
    }
    try {
      await store.remove(filter, index);
      res.redirect(303, '/');
    } catch (err) {
      res.status(500).type('text/plain').send(`Fehler beim Löschen: ${err.message}`);
    }
  });

  // Regatta nach Filter + Index ausliefern; unbekannte Indizes lösen einen
  // On-Demand-Abruf aus. Der Filter bestimmt den Endpoint (z.B. /Baden/127)
  // und wird über config.filters freigeschaltet.
  app.get('/:filter/:index', async (req, res) => {
    const { filter, index } = req.params;

    if (!isFilter(filter)) {
      res.status(404).type('text/plain').send(`Unbekannter Filter: ${filter}`);
      return;
    }
    if (!store.isValidIndex(index)) {
      res
        .status(400)
        .type('text/plain')
        .send('regattaindex muss eine dreistellige Zahl sein.');
      return;
    }

    // Cache-Hit -> direkt ausliefern.
    const cached = store.getContent(filter, index);
    if (cached) {
      res.type('html').send(cached.html);
      return;
    }

    // Unbekannter Index -> on-demand abrufen (mit initiierender IP).
    try {
      const entry = await scheduler.ensure(filter, index, clientIp(req));
      if (entry) {
        // Bei Script-Fehler ist der Content die Fehler-HTML; Status 502.
        res.status(entry.type === 'error' ? 502 : 200).type('html').send(entry.html);
      } else {
        res
          .status(502)
          .type('text/plain')
          .send(`Keine Antwort für ${filter}/${index}.`);
      }
    } catch (err) {
      res.status(500).type('text/plain').send(`Fehler: ${err.message}`);
    }
  });

  return app;
}
