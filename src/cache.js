// Store: gecachter HTML-Inhalt (eine Datei pro Filter+regattaindex) plus eine
// Registry mit Metadaten (wann/von welcher IP initiiert, letzter erfolgreicher
// Refresh).
//
// Layout im cacheDir:
//   {filter}-{index}.html  -> ausgelieferter Inhalt (Erfolgs- ODER Fehler-HTML)
//   _registry.json         -> Metadaten aller aktiven Einträge

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

// `${filter}/${index}` -> { html, type: 'ok'|'error', fetchedAt }
const content = new Map();

// `${filter}/${index}` -> {
//   filter, regattaindex, initiatedAt, initiatedBy,
//   lastAttemptAt, lastSuccessAt, lastReturncode, status
// }
const registry = new Map();

// regattaindex ist genau eine dreistellige Zahl.
const VALID_INDEX = /^\d{3}$/;
// Filternamen (zugleich Dateinamen-Präfix) nur alphanumerisch – verhindert
// Mehrdeutigkeit im Dateinamen und Path-Traversal.
const VALID_FILTER = /^[A-Za-z0-9]+$/;
// Dateiname: {filter}-{index}.html
const FILE_RE = /^([A-Za-z0-9]+)-(\d{3})\.html$/;

export function isValidIndex(index) {
  return typeof index === 'string' && VALID_INDEX.test(index);
}

function isValidFilter(filter) {
  return typeof filter === 'string' && VALID_FILTER.test(filter);
}

function keyFor(filter, index) {
  return `${filter}/${index}`;
}

function fileFor(filter, index) {
  return path.join(config.cacheDir, `${filter}-${index}.html`);
}

const registryFile = () => path.join(config.cacheDir, '_registry.json');

async function persistRegistry() {
  const data = JSON.stringify([...registry.values()], null, 2);
  const tmp = `${registryFile()}.${process.pid}.tmp`;
  await fs.writeFile(tmp, data, 'utf8');
  await fs.rename(tmp, registryFile());
}

async function writeContentFile(filter, index, html) {
  const target = fileFor(filter, index);
  const tmp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(tmp, html, 'utf8');
  await fs.rename(tmp, target);
}

export async function init() {
  await fs.mkdir(config.cacheDir, { recursive: true });

  // Registry-Metadaten laden.
  try {
    const raw = await fs.readFile(registryFile(), 'utf8');
    const arr = JSON.parse(raw);
    for (const entry of arr) {
      if (isValidFilter(entry.filter) && isValidIndex(entry.regattaindex)) {
        registry.set(keyFor(entry.filter, entry.regattaindex), entry);
      }
    }
  } catch {
    // keine Registry vorhanden -> leer starten
  }

  // Gecachte HTML-Dateien in den Speicher laden.
  let files = [];
  try {
    files = await fs.readdir(config.cacheDir);
  } catch {
    return;
  }
  for (const name of files) {
    const m = FILE_RE.exec(name);
    if (!m) continue;
    const [, filter, index] = m;
    const key = keyFor(filter, index);
    try {
      const html = await fs.readFile(path.join(config.cacheDir, name), 'utf8');
      const stat = await fs.stat(path.join(config.cacheDir, name));
      const type = registry.get(key)?.status === 'error' ? 'error' : 'ok';
      content.set(key, { html, type, fetchedAt: stat.mtime.toISOString() });
    } catch {
      // unlesbare Datei überspringen
    }
  }
}

// --- Content ---------------------------------------------------------------

export function getContent(filter, index) {
  return content.get(keyFor(filter, index));
}

export function hasContent(filter, index) {
  return content.has(keyFor(filter, index));
}

// --- Registry --------------------------------------------------------------

export function isRegistered(filter, index) {
  return registry.has(keyFor(filter, index));
}

// Eintrag erstmalig registrieren (merkt Zeitpunkt + initiierende IP).
export async function register(filter, index, ip) {
  const key = keyFor(filter, index);
  if (registry.has(key)) return registry.get(key);
  const now = new Date().toISOString();
  const entry = {
    filter,
    regattaindex: index,
    initiatedAt: now,
    initiatedBy: ip || 'unbekannt',
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastReturncode: null,
    status: 'pending',
  };
  registry.set(key, entry);
  await persistRegistry();
  return entry;
}

export function registryEntries() {
  return [...registry.values()].sort((a, b) => {
    const byFilter = a.filter.localeCompare(b.filter);
    if (byFilter !== 0) return byFilter;
    return a.regattaindex.localeCompare(b.regattaindex, undefined, { numeric: true });
  });
}

export function trackedIndexes() {
  return [...registry.values()].map((e) => ({ filter: e.filter, index: e.regattaindex }));
}

// --- Speichern von Resultaten ---------------------------------------------

export async function setSuccess(filter, index, html) {
  const key = keyFor(filter, index);
  const now = new Date().toISOString();
  content.set(key, { html, type: 'ok', fetchedAt: now });
  await writeContentFile(filter, index, html);

  const entry = registry.get(key) || { filter, regattaindex: index, initiatedAt: now, initiatedBy: 'system' };
  entry.lastAttemptAt = now;
  entry.lastSuccessAt = now;
  entry.lastReturncode = 0;
  entry.status = 'ok';
  registry.set(key, entry);
  await persistRegistry();
}

// Einen Eintrag vollständig entfernen: aus dem Speicher, die HTML-Datei von der
// Platte und den Registry-Eintrag. Danach ist der Eintrag nicht mehr aktiv und
// wird nicht mehr refresht.
export async function remove(filter, index) {
  const key = keyFor(filter, index);
  content.delete(key);
  registry.delete(key);
  try {
    await fs.unlink(fileFor(filter, index));
  } catch {
    // Datei existierte evtl. nicht – ignorieren
  }
  await persistRegistry();
}

export async function setError(filter, index, errorHtml, returncode) {
  const key = keyFor(filter, index);
  const now = new Date().toISOString();
  content.set(key, { html: errorHtml, type: 'error', fetchedAt: now });
  await writeContentFile(filter, index, errorHtml);

  const entry = registry.get(key) || { filter, regattaindex: index, initiatedAt: now, initiatedBy: 'system', lastSuccessAt: null };
  entry.lastAttemptAt = now;
  if (entry.lastSuccessAt === undefined) entry.lastSuccessAt = null;
  entry.lastReturncode = returncode;
  entry.status = 'error';
  registry.set(key, entry);
  await persistRegistry();
}
