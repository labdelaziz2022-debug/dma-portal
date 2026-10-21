/** Full values stay available to keyboard users without stretching every table row. */
export function TableText({ value }: { value: string }) {
  if (value.length <= 160) return <>{value}</>;
  return <details className="portal-table-text">
    <summary><span>{value.slice(0, 140)}…</span><small>Show full value</small></summary>
    <div>{value}</div>
  </details>;
}
