/** Full values stay available to keyboard users without stretching every table row. */
export function TableText({ value,mode }: { value: string;mode?:'compact'|'expanded' }) {
  const threshold=mode==='compact'?72:mode==='expanded'?500:160;
  if (value.length <= threshold) return <>{value}</>;
  return <details className="portal-table-text">
    <summary><span>{value.slice(0, Math.max(50,threshold-20))}…</span><small>Show full value</small></summary>
    <div>{value}</div>
  </details>;
}
