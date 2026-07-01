// Seiten-Rendering: Fehlerseite und Übersichtsseite. Das HTML-Grundgerüst kommt
// aus layout.js, das Styling aus styles.js (ausgeliefert als /styles.css). Hier
// werden nur noch Inhalte und kleine Komponenten zusammengesetzt.

import { config } from './config.js';
import { page, escapeHtml } from './layout.js';

// Formatiert Zeitstempel in der konfigurierten Zeitzone (config.timezone),
// damit die Anzeige nicht von der Container-Zeitzone (UTC) abhängt.
const dateTimeFormat = new Intl.DateTimeFormat('de-CH', {
  timeZone: config.timezone,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function fmt(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return escapeHtml(iso);
  // Lesbares Format TT.MM.JJJJ HH:MM:SS in der konfigurierten Zeitzone.
  const p = Object.fromEntries(
    dateTimeFormat.formatToParts(d).map((part) => [part.type, part.value]),
  );
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

// --- Komponenten -----------------------------------------------------------

function statusBadge(status) {
  if (status === 'ok') return 'ok';
  if (status === 'error') return 'Fehler';
  return 'ausstehend';
}
function statusClass(status) {
  if (status === 'ok') return 'status-ok';
  if (status === 'error') return 'status-danger';
  return 'status-brand';
}

// Verstecktes filter/index-Feldpaar für die Formulare pro Zeile.
function idFields(flt, idx) {
  return `<input type="hidden" name="filter" value="${flt}">
      <input type="hidden" name="index" value="${idx}">`;
}

function overviewRow(e) {
  const idx = escapeHtml(e.regattaindex);
  const flt = escapeHtml(e.filter);
  const href = `/${encodeURIComponent(e.filter)}/${encodeURIComponent(e.regattaindex)}`;
  return `<tr>
  <td>${flt}</td>
  <td><a href="${href}">${idx}</a></td>
  <td class="${statusClass(e.status)}">${statusBadge(e.status)}</td>
  <td>${fmt(e.initiatedAt)}</td>
  <td>${escapeHtml(e.initiatedBy)}</td>
  <td>${fmt(e.lastSuccessAt)}</td>
  <td>
    <div class="actions">
      <form method="post" action="/api/refresh-one">
      ${idFields(flt, idx)}
        <button type="submit" class="compact">Refreshen</button>
      </form>
      <form method="post" action="/api/delete"
            onsubmit="return confirm('${flt}/${idx} löschen?');">
      ${idFields(flt, idx)}
        <button type="submit" class="del compact">Löschen</button>
      </form>
    </div>
  </td>
</tr>`;
}

// Kopfleiste mit „nächster Refresh", globalem Refresh und Auto-Refresh-Toggle.
function toolbar({ nextRunAt, autoEnabled }) {
  const next = autoEnabled
    ? `<strong id="next-abs">${fmt(nextRunAt)}</strong>
      <span id="next-rel" data-next="${escapeHtml(nextRunAt ?? '')}"></span>`
    : `<strong>pausiert</strong>`;
  return `<div class="bar">
    <span class="next">Nächster Refresh: ${next}</span>
    <form method="post" action="/api/refresh">
      <button type="submit">Jetzt refreshen</button>
    </form>
    <form method="post" action="/api/auto-refresh">
      <button type="submit" class="${autoEnabled ? 'pause' : 'resume'}">
        ${autoEnabled ? 'Auto-Refresh pausieren' : 'Auto-Refresh aktivieren'}
      </button>
    </form>
  </div>`;
}

// Zählt die verbleibende Zeit bis zum nächsten Auto-Refresh herunter und lädt
// die Seite neu, sobald er fällig ist.
const COUNTDOWN_SCRIPT = `<script>
    (function () {
      var el = document.getElementById('next-rel');
      var iso = el && el.getAttribute('data-next');
      if (!iso) return;
      var target = new Date(iso).getTime();
      function tick() {
        var diff = Math.round((target - Date.now()) / 1000);
        if (diff <= 0) {
          el.textContent = '(läuft …)';
          setTimeout(function () { location.reload(); }, 4000);
          return;
        }
        var m = Math.floor(diff / 60), s = diff % 60;
        el.textContent = '(in ' + m + ' min ' + (s < 10 ? '0' : '') + s + ' s)';
        setTimeout(tick, 1000);
      }
      tick();
    })();
  </script>`;

// --- Seiten ----------------------------------------------------------------

// Fehler-HTML aus stderr/Fehlertext bauen (Anforderung 4).
export function renderError(filter, index, { returncode, stderr, error }) {
  const message = stderr || error || '(keine Fehlerausgabe)';
  const label = `${filter}/${index}`;
  const body = `<h1>Fehler beim Abruf von ${escapeHtml(label)}</h1>
  <p class="meta">returncode: ${escapeHtml(returncode ?? 'n/a')} · ${fmt(new Date().toISOString())}</p>
  <pre>${escapeHtml(message)}</pre>
  <p><a href="/">&larr; Übersicht</a></p>`;
  return page({ title: `Fehler – ${label}`, body, bodyClass: 'error' });
}

// Übersichtsseite mit allen aktiven Regattaindexes (Anforderung 5).
export function renderOverview(entries, { refreshIntervalMs, nextRunAt, autoEnabled = true } = {}) {
  const rows = entries.length
    ? entries.map(overviewRow).join('\n')
    : `<tr><td colspan="7"><em>Noch keine aktiven Regattaindexes.</em></td></tr>`;

  const body = `<h1>Regasoft Viewer</h1>
  <p>Aufruf <code>/{filter}/{regattaindex}</code> liefert das gecachte HTML
     (regattaindex = dreistellige Zahl). Unbekannte Indizes werden bei Bedarf
     live geladen und danach alle ${Math.round(refreshIntervalMs / 60000)}
     Minuten aktualisiert.</p>
  ${toolbar({ nextRunAt, autoEnabled })}
  <table>
    <caption>Aktive Regattaindexes</caption>
    <thead>
      <tr>
        <th>Filter</th>
        <th>Regattaindex</th>
        <th>Status</th>
        <th>Initiiert am</th>
        <th>Initiiert von (IP)</th>
        <th>Zuletzt erfolgreich refresht</th>
        <th>Aktion</th>
      </tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>
  ${COUNTDOWN_SCRIPT}`;

  return page({ title: 'Regasoft Viewer – Übersicht', body });
}
