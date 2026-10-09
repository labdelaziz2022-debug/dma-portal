const numberFormatter = new Intl.NumberFormat("en-US");
const decimalFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return numberFormatter.format(value);
}

export function formatDecimal(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return decimalFormatter.format(value);
}

export function formatCurrency(
  value: number | null | undefined,
  currency = "USD",
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${formatDecimal(value)} ${currency}`;
  }
}

export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${formatNumber(value)} ms`;
}

/** Same as formatMs but rounded to whole milliseconds — for compact "at a glance" tiles (the
 * global monitor strip) where "14,374.857 ms" reads as clutter and the exact fraction of a
 * millisecond is never the point; full precision stays available in the underlying tables. */
export function formatMsCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${numberFormatter.format(Math.round(value))} ms`;
}

/** Compact "17.59M" / "128.55M" / "339.5K" style formatting for USD figures on the Trade
 * Analysis broker-flow cards and chart axis — matches the reference report's own number
 * formatting, which favors this over a full "$17,586,954.09" for an at-a-glance summary card. */
export function formatUsdCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return numberFormatter.format(value);
}

export function formatBoolean(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value ? "Yes" : "No";
}

/** Masks a NIN per the server contract shape ("xxxxx" + last 3 chars) as a
 * client-side fallback display helper — the server is the actual masking
 * authority and always sends already-masked values unless reveal is granted. */
export function maskNin(value: string): string {
  if (value.length <= 3) return value;
  return `xxxxx${value.slice(-3)}`;
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
