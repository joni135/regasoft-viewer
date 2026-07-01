// Gemeinsames HTML-Grundgerüst und HTML-Hilfsfunktionen für alle gerenderten
// Seiten. Jede Seite verlinkt dasselbe zentrale Stylesheet (`/styles.css`),
// statt eigene <style>-Blöcke mitzuführen.

// Escaped Zeichen, die in HTML-Text/Attributen ausbrechen könnten.
export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Baut ein vollständiges HTML-Dokument. `title` wird als Klartext übergeben und
// hier escaped; `body` ist bereits fertiges HTML. `bodyClass` erlaubt seiten-
// spezifische Varianten (z.B. 'error').
export function page({ title, body, bodyClass = '', lang = 'de' }) {
  const cls = bodyClass ? ` class="${escapeHtml(bodyClass)}"` : '';
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body${cls}>
${body}
</body>
</html>`;
}
