/** Preserve numeric cells while preventing spreadsheet formulas in untrusted text. */
export function escapeCsvCell(value: unknown, alwaysQuote = false): string {
  let text = String(value ?? '');
  if (typeof value !== 'number' && /^[\s\uFEFF]*[=+@-]/.test(text)) {
    text = "'" + text;
  }
  return alwaysQuote || /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
