// Client für die Scraper-Runner-API.
//
// POST {apiBase}/run?script={script}&timeout={scriptTimeout}
// Body: JSON-Array der CLI-Argumente, z.B.
//   ["--format","html","--template","iframe","--regattaindex","127","--filter","Baden","--use-alias"]
//
// Antwort: JSON { "returncode": <int>, "stdout": "<text>", "stderr": "<text>" }
//   returncode === 0  -> stdout enthält das gerenderte HTML
//   returncode !== 0  -> stderr enthält die Fehlermeldung

import { config, buildArgs } from './config.js';

// Holt das Resultat für einen einzelnen regattaindex.
// Rückgabe:
//   { ok:true,  returncode:0,    html }
//   { ok:false, returncode:<n>,  stderr }           (Script-Fehler)
//   { ok:false, returncode:null, error, stderr }    (Transport-/Parse-Fehler)
export async function fetchRegatta(filter, regattaindex) {
  const url = new URL('/run', config.apiBase);
  url.searchParams.set('script', config.script);
  url.searchParams.set('timeout', String(config.scriptTimeout));

  const body = JSON.stringify(buildArgs(filter, regattaindex));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.fetchTimeoutMs);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/plain, */*',
      },
      body,
      signal: controller.signal,
    });

    const text = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        returncode: null,
        error: `Runner returned HTTP ${res.status}`,
        stderr: text,
      };
    }

    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      return {
        ok: false,
        returncode: null,
        error: 'Antwort des Runners war kein gültiges JSON',
        stderr: text,
      };
    }

    const returncode = payload.returncode;

    if (returncode === 0) {
      return { ok: true, returncode: 0, html: payload.stdout ?? '' };
    }

    return {
      ok: false,
      returncode: typeof returncode === 'number' ? returncode : null,
      stderr: payload.stderr ?? '',
    };
  } catch (err) {
    const reason =
      err.name === 'AbortError'
        ? `Timeout nach ${config.fetchTimeoutMs} ms`
        : err.message;
    return { ok: false, returncode: null, error: reason, stderr: reason };
  } finally {
    clearTimeout(timer);
  }
}
