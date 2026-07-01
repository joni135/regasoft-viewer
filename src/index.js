// Entry-Point: Store, Scheduler und HTTP-Server verbinden.

import { config } from './config.js';
import * as store from './cache.js';
import * as scheduler from './scheduler.js';
import { createApp } from './server.js';

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

async function main() {
  await store.init();
  log(`Cache bereit unter ${config.cacheDir}, ${store.trackedIndexes().length} Index(e) geladen`);

  const app = createApp();
  const server = app.listen(config.port, () => {
    log(`HTTP-Server lauscht auf :${config.port}`);
    log(`Runner: ${config.apiBase}/run?script=${config.script}&timeout=${config.scriptTimeout}`);
  });

  // Periodisches Aktualisieren starten (kein initiales Laden).
  scheduler.start();

  const shutdown = (signal) => {
    log(`${signal} empfangen, fahre herunter`);
    scheduler.stop();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fataler Startfehler:', err);
  process.exit(1);
});
