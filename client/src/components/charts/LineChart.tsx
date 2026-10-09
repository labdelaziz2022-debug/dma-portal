import { useId, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";

interface Series {
  name: string;
  color: string;
  points: number[];
}

interface Threshold {
  name: string;
  value: number;
  color: string;
}

interface LineChartProps {
  series: Series[];
  labels?: string[];
  width?: number;
  height?: number;
  /** Optional horizontal reference lines (e.g. user-configured alert thresholds). */
  thresholds?: Threshold[];
  /** Enables drag-to-zoom: dragging a horizontal region on the chart calls this with the
   * [startIndex, endIndex] of data points under the selection. The parent owns the actual
   * windowing (slicing series/labels down to that range) — this component only reports the
   * gesture. Omit to disable drag-to-zoom entirely. */
  onZoomSelect?: (startIndex: number, endIndex: number) => void;
  /** Double-click resets zoom — only wired up when both this and onZoomSelect are provided. */
  onResetZoom?: () => void;
  /** True while the chart is showing a zoomed-in window, so the double-click-to-reset hint
   * and any "zoomed" affordance can be shown. */
  isZoomed?: boolean;
  /** Formats a Y-axis tick value (default: plain number). */
  formatYTick?: (v: number) => string;
  /** Formats a hovered value in the tooltip (default: same as formatYTick). */
  formatTooltipValue?: (v: number) => string;
  /** How many evenly-spaced X-axis tick labels to show (including the very first and last
   * point) — e.g. minute marks along an intraday chart. Default 6; ignored if `labels` has
   * fewer points than this. */
  xTickCount?: number;
  /** Fills the area under the line with a soft gradient — only applied when there's exactly one
   * series (overlapping fills for multiple series reads as clutter, not signal). Default true. */
  areaFill?: boolean;
}

const DEFAULT_FORMAT_Y = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(v);

/** Builds a smooth cubic-bezier path (Catmull-Rom → Bezier) through the given points instead of
 * straight polyline segments — reads as a considerably more "finished" chart for the same data,
 * with no new library dependency. Falls back to a straight line between the two points when
 * there are only two, and to nothing when there are fewer. */
function smoothPathD(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/** Dependency-free inline-SVG multi-series line chart for time-series panels (OPS moving
 * average, latency, daily RTT trend). Smooth (Catmull-Rom) curves, an optional gradient area
 * fill for single-series charts, y-axis gridlines/labels, several evenly spaced x-axis tick
 * labels, a hover crosshair + tooltip that snaps to the nearest data point, and optional
 * drag-to-zoom (click-drag a region, release to zoom in; double-click to reset). `thresholds`
 * draws dashed horizontal alert reference lines in the chosen colors. */
export function LineChart({
  series,
  labels,
  width = 640,
  height = 260,
  thresholds = [],
  onZoomSelect,
  onResetZoom,
  isZoomed = false,
  formatYTick = DEFAULT_FORMAT_Y,
  formatTooltipValue,
  xTickCount = 6,
  areaFill = true,
}: LineChartProps) {
  const padding = 46;
  const bottomPadding = 34;
  const topPadding = 14;
  const allValues = [...series.flatMap((s) => s.points), ...thresholds.map((t) => t.value)];
  const maxY = Math.max(1, ...allValues);
  const minY = Math.min(0, ...allValues);
  const maxLen = Math.max(1, ...series.map((s) => s.points.length));
  const formatTooltip = formatTooltipValue ?? formatYTick;
  const gradientId = useId().replace(/:/g, "");

  const xScale = (i: number) => padding + (i / Math.max(1, maxLen - 1)) * (width - padding - 12);
  const yScale = (v: number) =>
    height - bottomPadding - ((v - minY) / Math.max(1, maxY - minY)) * (height - bottomPadding - topPadding);
  const indexAtX = (px: number) => {
    const frac = (px - padding) / Math.max(1, width - padding - 12);
    return Math.min(maxLen - 1, Math.max(0, Math.round(frac * Math.max(1, maxLen - 1))));
  };

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragStartX, setDragStartX] = useState<number | null>(null);
  const [dragCurrentX, setDragCurrentX] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  function toSvgX(e: ReactMouseEvent<SVGSVGElement>): number {
    const svg = svgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    return Math.min(width - 12, Math.max(padding, relX));
  }

  function handleMouseDown(e: ReactMouseEvent<SVGSVGElement>) {
    if (!onZoomSelect) return;
    const x = toSvgX(e);
    setDragStartX(x);
    setDragCurrentX(x);
  }
  function handleMouseMove(e: ReactMouseEvent<SVGSVGElement>) {
    const x = toSvgX(e);
    if (dragStartX !== null) {
      setDragCurrentX(x);
    }
    setHoverIndex(indexAtX(x));
  }
  function handleMouseUp() {
    if (dragStartX === null || dragCurrentX === null) return;
    const lo = Math.min(dragStartX, dragCurrentX);
    const hi = Math.max(dragStartX, dragCurrentX);
    setDragStartX(null);
    setDragCurrentX(null);
    if (hi - lo < 6) return; // treat as a click, not a drag
    const startIndex = indexAtX(lo);
    const endIndex = indexAtX(hi);
    if (endIndex > startIndex && onZoomSelect) onZoomSelect(startIndex, endIndex);
  }
  function handleMouseLeave() {
    setDragStartX(null);
    setDragCurrentX(null);
    setHoverIndex(null);
  }

  // Y-axis: 4 evenly spaced gridlines/labels from min to max.
  const yTickCount = 4;
  const yTicks = Array.from({ length: yTickCount + 1 }, (_, i) => minY + ((maxY - minY) * i) / yTickCount);

  // X-axis: evenly spaced tick labels across the available points (always includes index 0
  // and the last index) — e.g. minute marks along the day, not just the chart's start/end. The
  // requested tick count is capped by how many labels can actually fit without overlapping —
  // otherwise a heavily zoomed-in (or just data-dense) chart renders illegible, stacked text.
  const longestLabelLen = labels && labels.length > 0 ? Math.max(...labels.map((l) => l.length)) : 8;
  const estimatedLabelWidth = Math.max(46, longestLabelLen * 7 + 10);
  const availableWidth = width - padding - 12;
  const maxTicksByWidth = Math.max(2, Math.floor(availableWidth / estimatedLabelWidth));
  const effectiveTickCount = Math.min(xTickCount, maxTicksByWidth);

  const xTicks: { index: number; label: string }[] = [];
  if (labels && labels.length > 0) {
    const n = Math.min(effectiveTickCount, labels.length);
    if (n <= 1) {
      xTicks.push({ index: 0, label: labels[0] });
    } else {
      for (let i = 0; i < n; i++) {
        const idx = Math.round((i / (n - 1)) * (labels.length - 1));
        xTicks.push({ index: idx, label: labels[idx] });
      }
    }
  }

  const seriesPaths = series.map((s) => ({
    ...s,
    d: smoothPathD(s.points.map((v, i) => ({ x: xScale(i), y: yScale(v) }))),
  }));
  const showAreaFill = areaFill && series.length === 1 && series[0].points.length > 1;

  // Tooltip: snap to the nearest point (not the raw pixel), so it always reads an exact value —
  // never an interpolated one — matching what the crosshair dot sits on.
  const tooltip =
    hoverIndex !== null && dragStartX === null
      ? {
          index: hoverIndex,
          x: xScale(hoverIndex),
          label: labels?.[hoverIndex],
          rows: series
            .filter((s) => s.points[hoverIndex] !== undefined)
            .map((s) => ({ name: s.name, color: s.color, value: s.points[hoverIndex] })),
        }
      : null;
  // Flip the tooltip to the left half of the chart once the crosshair passes the midpoint, so it
  // never runs off the right edge of the SVG.
  const tooltipOnLeft = tooltip !== null && tooltip.x > width / 2;
  const tooltipLeftPct = tooltip ? (tooltip.x / width) * 100 : 0;

  return (
    <div className="line-chart">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Line chart"
        preserveAspectRatio="xMidYMid meet"
        className={onZoomSelect ? "line-chart__svg--zoomable" : undefined}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onDoubleClick={() => onResetZoom?.()}
      >
        {showAreaFill && (
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={series[0].color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={series[0].color} stopOpacity={0} />
            </linearGradient>
          </defs>
        )}
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={padding} y1={yScale(t)} x2={width - 4} y2={yScale(t)} className="line-chart__gridline" />
            <text x={padding - 6} y={yScale(t)} className="line-chart__y-label" textAnchor="end" dominantBaseline="middle">
              {formatYTick(t)}
            </text>
          </g>
        ))}
        <line x1={padding} y1={height - bottomPadding} x2={width - 4} y2={height - bottomPadding} className="line-chart__axis" />
        <line x1={padding} y1={topPadding} x2={padding} y2={height - bottomPadding} className="line-chart__axis" />
        {thresholds.map((t) => (
          <g key={t.name}>
            <line
              x1={padding}
              y1={yScale(t.value)}
              x2={width - 4}
              y2={yScale(t.value)}
              stroke={t.color}
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            <text x={width - 6} y={yScale(t.value) - 4} className="line-chart__threshold-label" textAnchor="end" fill={t.color}>
              {t.name}
            </text>
          </g>
        ))}
        {showAreaFill && (
          <path
            d={`${seriesPaths[0].d} L ${xScale(series[0].points.length - 1)} ${height - bottomPadding} L ${xScale(0)} ${height - bottomPadding} Z`}
            fill={`url(#${gradientId})`}
            stroke="none"
          />
        )}
        {seriesPaths.map((s) => (
          <path key={s.name} d={s.d} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {seriesPaths.map((s) => s.points.length === 1 ? (
          <circle
            key={`${s.name}-single-point`}
            cx={xScale(0)}
            cy={yScale(s.points[0])}
            r={5}
            fill={s.color}
            stroke="#fff"
            strokeWidth={2}
            className="line-chart__single-point"
          />
        ) : null)}
        {xTicks.map((t) => (
          <line
            key={t.index}
            x1={xScale(t.index)}
            y1={topPadding}
            x2={xScale(t.index)}
            y2={height - bottomPadding}
            className="line-chart__gridline line-chart__gridline--x"
          />
        ))}
        {dragStartX !== null && dragCurrentX !== null && (
          <rect
            x={Math.min(dragStartX, dragCurrentX)}
            y={topPadding}
            width={Math.abs(dragCurrentX - dragStartX)}
            height={height - bottomPadding - topPadding}
            className="line-chart__zoom-box"
          />
        )}
        {tooltip && (
          <g className="line-chart__crosshair" pointerEvents="none">
            <line x1={tooltip.x} y1={topPadding} x2={tooltip.x} y2={height - bottomPadding} className="line-chart__crosshair-line" />
            {tooltip.rows.map((r) => (
              <circle key={r.name} cx={tooltip.x} cy={yScale(r.value)} r={3.5} fill={r.color} className="line-chart__crosshair-dot" />
            ))}
          </g>
        )}
      </svg>
      {tooltip && tooltip.rows.length > 0 && (
        <div
          className={`line-chart__tooltip${tooltipOnLeft ? " line-chart__tooltip--left" : ""}`}
          style={{ left: `${tooltipLeftPct}%` }}
        >
          {tooltip.label && <p className="line-chart__tooltip-label">{tooltip.label}</p>}
          {tooltip.rows.map((r) => (
            <p className="line-chart__tooltip-row" key={r.name}>
              <span className="line-chart__swatch" style={{ background: r.color }} />
              <span className="line-chart__tooltip-name">{r.name}</span>
              <span className="mono line-chart__tooltip-value">{formatTooltip(r.value)}</span>
            </p>
          ))}
        </div>
      )}
      <div className="line-chart__legend">
        {series.map((s) => (
          <span className="line-chart__legend-item" key={s.name}>
            <span className="line-chart__swatch" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
        {thresholds.map((t) => (
          <span className="line-chart__legend-item" key={t.name}>
            <span className="line-chart__swatch" style={{ background: t.color, borderRadius: 0, height: 2 }} />
            {t.name}
          </span>
        ))}
        {onZoomSelect && (
          <span className="line-chart__legend-item line-chart__hint">
            {isZoomed ? "Double-click to reset zoom" : "Drag to zoom · hover for values"}
          </span>
        )}
      </div>
      {xTicks.length > 0 && (
        <div className="line-chart__x-labels">
          {xTicks.map((t) => (
            <span key={t.index} title={t.label}>
              {t.label}
            </span>
          ))}
        </div>
      )}
      {/* Explicit range + point count so the visible span/interval is never ambiguous, especially
       * after zooming in — a plain read of "how much time/how many labels am I looking at now." */}
      {labels && labels.length > 1 && (
        <p className="line-chart__range-note">
          {labels.length} points · {labels[0]} → {labels[labels.length - 1]}
        </p>
      )}
      {labels?.length === 1 && (
        <p className="line-chart__range-note">1 live point · {labels[0]}</p>
      )}
    </div>
  );
}
