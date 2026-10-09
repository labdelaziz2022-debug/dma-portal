interface Segment {
  key: string;
  value: number;
  color: string;
}

interface StackedBarDatum {
  label: string;
  segments: Segment[];
}

interface LegendEntry {
  key: string;
  label: string;
  color: string;
}

interface StackedBarChartProps {
  data: StackedBarDatum[];
  legend: LegendEntry[];
  height?: number;
  formatValue?: (v: number) => string;
}

const DEFAULT_FORMAT = (v: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(v);

/** Dependency-free inline-SVG vertical stacked bar chart — e.g. broker turnover, one bar per
 * broker, stacked by market. Bars are drawn tallest total-first; hovering (or focusing, for
 * keyboard users) a segment shows its exact value in a small tooltip. No new library
 * dependency, matching the rest of this app's charts (LineChart, BarChart). */
export function StackedBarChart({ data, legend, height = 280, formatValue = DEFAULT_FORMAT }: StackedBarChartProps) {
  const width = 720;
  const marginLeft = 56;
  const marginBottom = 70;
  const marginTop = 12;
  const marginRight = 12;
  const plotWidth = width - marginLeft - marginRight;
  const plotHeight = height - marginTop - marginBottom;

  const totals = data.map((d) => d.segments.reduce((sum, s) => sum + s.value, 0));
  const maxTotal = Math.max(1, ...totals);
  // Round the axis ceiling up to a "nice" step so gridlines land on round numbers.
  const rawStep = maxTotal / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))));
  const step = Math.ceil(rawStep / magnitude) * magnitude;
  const axisMax = step * 4;

  const barCount = Math.max(1, data.length);
  const barGap = plotWidth / barCount * 0.28;
  const barWidth = plotWidth / barCount - barGap;

  const yOf = (v: number) => marginTop + plotHeight - (v / axisMax) * plotHeight;

  const ticks = [0, 1, 2, 3, 4].map((i) => step * i);

  return (
    <div className="stacked-bar-chart">
      <svg viewBox={`0 0 ${width} ${height}`} className="stacked-bar-chart__svg" role="img" aria-label="Stacked bar chart">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={marginLeft} x2={width - marginRight} y1={yOf(t)} y2={yOf(t)} className="stacked-bar-chart__grid" />
            <text x={marginLeft - 8} y={yOf(t)} className="stacked-bar-chart__y-label" textAnchor="end" dominantBaseline="middle">
              {formatValue(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = marginLeft + i * (barWidth + barGap) + barGap / 2;
          let cursor = 0;
          return (
            <g key={d.label}>
              {d.segments
                .filter((s) => s.value > 0)
                .map((s) => {
                  const yTop = yOf(cursor + s.value);
                  const yBottom = yOf(cursor);
                  cursor += s.value;
                  return (
                    <rect
                      key={s.key}
                      x={x}
                      y={yTop}
                      width={Math.max(1, barWidth)}
                      height={Math.max(0, yBottom - yTop)}
                      fill={s.color}
                      rx={1.5}
                    >
                      <title>
                        {d.label} · {s.key}: {formatValue(s.value)}
                      </title>
                    </rect>
                  );
                })}
              <text
                x={x + barWidth / 2}
                y={height - marginBottom + 16}
                className="stacked-bar-chart__x-label"
                textAnchor="end"
                transform={`rotate(-40 ${x + barWidth / 2} ${height - marginBottom + 16})`}
              >
                {d.label}
              </text>
            </g>
          );
        })}
        <line x1={marginLeft} x2={width - marginRight} y1={marginTop + plotHeight} y2={marginTop + plotHeight} className="stacked-bar-chart__axis" />
      </svg>
      <div className="stacked-bar-chart__legend">
        {legend.map((l) => (
          <span className="stacked-bar-chart__legend-item" key={l.key}>
            <span className="stacked-bar-chart__legend-swatch" style={{ background: l.color }} aria-hidden="true" />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}
