/** SQL/native error messages may include connection strings or data values.
 * Log classifications rather than raw exception text. */
export function logOperationalError(event: string, error: unknown): void {
  const detail = error && typeof error === 'object' ? error as { name?: unknown; code?: unknown } : {};
  const code = typeof detail.code === 'string' && /^[A-Z0-9_]{1,50}$/.test(detail.code) ? detail.code : undefined;
  console.error(JSON.stringify({ event, type:typeof detail.name === 'string' ? detail.name : 'unknown', code }));
}
