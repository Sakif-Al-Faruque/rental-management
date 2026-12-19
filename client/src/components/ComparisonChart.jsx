import { useEffect, useRef, useState } from 'react';

const HEIGHT = 300;
const PAD = { top: 16, right: 12, bottom: 30, left: 64 };
const GAP = 2; // surface gap between the bars of one group
const RADIUS = 4; // rounded data-end; the baseline end stays square

// "Nice" axis ticks covering [min, max], always including 0
function ticks(min, max, count = 5) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
  return out;
}

// Bar from the baseline y0 to the value y1, rounding only the end away from the baseline
function barPath(x, y0, y1, w) {
  const h = Math.abs(y1 - y0);
  const r = Math.min(RADIUS, w / 2, h);
  if (y1 <= y0) {
    // positive: grows up
    return `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`;
  }
  return `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 - r} V${y0} Z`;
}

/**
 * Grouped bar chart comparing series per category.
 * series: [{ name, color, values: (number|null)[] }], labels: string[]
 */
export default function ComparisonChart({ labels, series, format, formatAxis = format, title }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const el = wrapRef.current;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(320, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const all = series.flatMap((s) => s.values).filter((v) => v !== null);
  const yTicks = ticks(Math.min(0, ...all), Math.max(0, ...all));
  const yMin = yTicks[0];
  const yMax = yTicks[yTicks.length - 1];
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const y = (v) => PAD.top + ((yMax - v) / (yMax - yMin || 1)) * plotH;
  const band = plotW / labels.length;
  const groupW = Math.min(band * 0.7, 64);
  const barW = (groupW - GAP * (series.length - 1)) / series.length;
  const zero = y(0);

  return (
    <div className="chart" ref={wrapRef}>
      <svg width={width} height={HEIGHT} role="img" aria-label={title}>
        {/* recessive grid + y axis labels */}
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'chart-baseline' : 'chart-grid'} />
            <text x={PAD.left - 8} y={y(t)} className="chart-tick" textAnchor="end" dominantBaseline="middle">
              {formatAxis(t)}
            </text>
          </g>
        ))}

        {labels.map((label, i) => {
          const bx = PAD.left + band * i;
          const gx = bx + (band - groupW) / 2;
          return (
            <g key={label}>
              {hover === i && <rect x={bx} y={PAD.top} width={band} height={plotH} className="chart-hover-band" />}
              {series.map((s, si) => {
                const v = s.values[i];
                if (v === null || v === 0) return null;
                return <path key={s.name} d={barPath(gx + si * (barW + GAP), zero, y(v), barW)} fill={s.color} />;
              })}
              <text x={bx + band / 2} y={HEIGHT - 10} className="chart-tick" textAnchor="middle">
                {band < 28 ? label[0] : label /* J F M… on phones; the tooltip has the full name */}
              </text>
              {/* hit target: the whole band, bigger than the bars */}
              <rect
                x={bx}
                y={PAD.top}
                width={band}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>

      {hover !== null && (
        <div
          className="chart-tooltip"
          style={{
            left: Math.min(PAD.left + band * hover + band / 2, width - 110),
            top: PAD.top,
          }}
        >
          <div className="chart-tooltip-title">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.name} className="chart-tooltip-row">
              <span className="swatch" style={{ background: s.color }} />
              <span>{s.name}</span>
              <strong>{s.values[hover] === null ? '—' : format(s.values[hover])}</strong>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
