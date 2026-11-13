/** SQL/native error messages may include connection strings or data values.
 * Log bounded classifications rather than raw exception text. */
export function operationalCategory(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : '';
  if (/certificate|SSL Provider|TLS handshake/i.test(message)) return 'SQL_CERTIFICATE';
  if (/kerberos|gssapi|credential cache|ticket.*expired/i.test(message)) return 'SQL_KERBEROS';
  if (/untrusted domain|login failed|SSPI|integrated authentication/i.test(message)) return 'SQL_WINDOWS_AUTH';
  if (/cannot open database|database.*not accessible|permission.*denied/i.test(message)) return 'SQL_DATABASE_ACCESS';
  if (/data source name not found|no default driver|cannot find module|native.*binary/i.test(message)) return 'SQL_DRIVER';
  if (/timeout|timed out/i.test(message)) return 'SQL_TIMEOUT';
  if (/server.*not found|network-related|TCP Provider|connection refused/i.test(message)) return 'SQL_NETWORK';
  return undefined;
}
export function logOperationalError(event: string, error: unknown): void {
  const detail = error && typeof error === 'object' ? error as { name?: unknown; code?: unknown; number?: unknown } : {};
  const code = typeof detail.code === 'string' && /^[A-Z0-9_]{1,50}$/.test(detail.code) ? detail.code : undefined;
  console.error(JSON.stringify({ event, type:typeof detail.name === 'string' ? detail.name : 'unknown', code, sqlNumber:typeof detail.number==='number'&&Number.isInteger(detail.number)?detail.number:undefined, category:operationalCategory(error) }));
}
