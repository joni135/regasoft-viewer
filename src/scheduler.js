// Scheduler: aktualisiert jeden registrierten regattaindex alle
// refreshIntervalMs. Indizes werden ausschließlich on-demand hinzugefügt
// (kein initiales Laden).

import { config } from './config.js';
import { fetchRegatta } from './scraper.js';
import { renderError } from './views.js';
import * as store from './cache.js';

let timer = null;
let refreshing = false;
let nextRunAt = null; // ISO-Zeitpunkt des nächsten geplanten Laufs
let autoEnabled = true; // automatisches periodisches Refreshen aktiv?

function log(...args) {
  console.log(`[${new Date().toISOString()}]`, ...args);
}

// Einen Index abrufen und Resultat speichern:
//   returncode 0   -> stdout als HTML speichern
//   returncode !=0 -> stderr als Fehler-HTML speichern
export async function refreshOne(filter, index) {
  const result = await fetchRegatta(filter, index);
  if (result.ok) {
    await store.setSuccess(filter, index, result.html);
    log(`refresh ok: ${filter}/${index} (${Buffer.byteLength(result.html, 'utf8')} bytes)`);
  } else {
    const errorHtml = renderError(filter, index, result);
    await store.setError(filter, index, errorHtml, result.returncode);
    log(`refresh error: ${filter}/${index} (returncode ${result.returncode ?? 'n/a'})`);
  }
  return result;
}

// On-Demand für eine eingehende Anfrage: registriert den Eintrag (mit IP),
// ruft ihn ab und gibt den gespeicherten Content (Erfolg ODER Fehler) zurück.
export async function ensure(filter, index, ip) {
  if (store.hasContent(filter, index)) {
    return store.getContent(filter, index);
  }
  await store.register(filter, index, ip);
  await refreshOne(filter, index);
  return store.getContent(filter, index);
}

async function refreshAll() {
  if (refreshing) {
    log('vorheriger Refresh läuft noch, überspringe diesen Tick');
    return;
  }
  refreshing = true;
  try {
    const indexes = store.trackedIndexes();
    if (indexes.length === 0) return;
    log(`refresh ${indexes.length} Eintrag/Einträge: ${indexes.map((i) => `${i.filter}/${i.index}`).join(', ')}`);
    // Sequentiell, um den Runner nicht mit parallelen Scrapes zu überlasten.
    for (const { filter, index } of indexes) {
      await refreshOne(filter, index);
    }
  } finally {
    refreshing = false;
  }
}

// Plant den nächsten Lauf in refreshIntervalMs und merkt sich den Zeitpunkt.
// Bei deaktiviertem Auto-Refresh wird kein Timer gesetzt.
function scheduleNext() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!autoEnabled) {
    nextRunAt = null;
    return;
  }
  nextRunAt = new Date(Date.now() + config.refreshIntervalMs).toISOString();
  timer = setTimeout(async () => {
    await refreshAll();
    scheduleNext();
  }, config.refreshIntervalMs);
  if (timer.unref) timer.unref();
}

export function start() {
  // Kein initiales Laden – nur das periodische Aktualisieren bereits
  // registrierter Indizes (z.B. nach einem Container-Neustart).
  scheduleNext();
  log(`Scheduler gestartet, Intervall ${config.refreshIntervalMs} ms`);
}

// Manuelles Auslösen: jetzt alle aktiven Indizes aktualisieren und den
// Intervall-Timer neu ab jetzt starten. Gibt das laufende Promise zurück.
export function runNow() {
  scheduleNext(); // nächster Auto-Lauf wieder ein volles Intervall ab jetzt
  return refreshAll();
}

export function getNextRunAt() {
  return nextRunAt;
}

export function isAutoEnabled() {
  return autoEnabled;
}

// Auto-Refresh ein-/ausschalten. Beim Einschalten startet der Intervall-Timer
// ab jetzt neu; beim Ausschalten wird der laufende Timer gestoppt.
export function setAuto(enabled) {
  autoEnabled = Boolean(enabled);
  if (autoEnabled) {
    scheduleNext();
  } else {
    if (timer) clearTimeout(timer);
    timer = null;
    nextRunAt = null;
  }
  log(`Auto-Refresh ${autoEnabled ? 'aktiviert' : 'pausiert'}`);
}

export function stop() {
  if (timer) clearTimeout(timer);
  timer = null;
}
