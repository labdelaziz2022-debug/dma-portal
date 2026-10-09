import { AppError } from './errors';
/** Lex the unquoted SQL surface, respecting escaped quotes, delimited names
 * and nested block comments. This is defense in depth; SQL permissions must
 * still be read-only. It is not a full SQL parser or an entitlement policy. */
export function assertReadOnlyMonitoringQuery(query: string): void {
  if (typeof query !== 'string' || !query.trim()) throw new AppError(422, 'The imported card query is empty.');
  let surface = '';
  for (let i = 0; i < query.length;) {
    const ch = query[i], next = query[i + 1];
    if (ch === '-' && next === '-') { while (i < query.length && query[i] !== '\n' && query[i] !== '\r') i++; surface += ' '; continue; }
    if (ch === '/' && next === '*') {
      let depth = 1; i += 2;
      while (i < query.length && depth) {
        if (query[i] === '/' && query[i + 1] === '*') { depth++; i += 2; }
        else if (query[i] === '*' && query[i + 1] === '/') { depth--; i += 2; }
        else i++;
      }
      if (depth) throw new AppError(422, 'The imported card query has an unterminated comment.');
      surface += ' '; continue;
    }
    if (ch === "'" || ch === '"' || ch === '[') {
      const end = ch === '[' ? ']' : ch; i++; let closed = false;
      while (i < query.length) {
        if (query[i] === end && query[i + 1] === end) { i += 2; continue; }
        if (query[i++] === end) { closed = true; break; }
      }
      if (!closed) throw new AppError(422, 'The imported card query has an unterminated quoted value.');
      surface += ' quoted '; continue;
    }
    surface += ch; i++;
  }
  const normalized = surface.trim();
  if (!/^(select|with)\b/i.test(normalized)) throw new AppError(422, 'The imported card query is not a SELECT statement.');
  const statement = normalized.replace(/;\s*$/, '');
  if (statement.includes(';')) throw new AppError(422, 'The imported card query contains multiple SQL statements.');
  const forbidden = /\b(insert|update|delete|merge|drop|alter|create|truncate|execute|exec|grant|revoke|deny|backup|restore|dbcc|use|into|openrowset|opendatasource|go)\b/i;
  if (forbidden.test(statement)) throw new AppError(422, 'The imported card query contains a forbidden SQL operation.');
}
