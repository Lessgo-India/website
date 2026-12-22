'use client';

/**
 * Dated samples keep their calendar spacing and break at missing days.
 * Plain numbers (the all-time snapshots) are evenly spaced.
 *
 * Purely decorative — the value and its definition are always stated in text
 * beside it, so the graphic is hidden from assistive tech.
 */
export default function Sparkline({
  points,
  className = 'text-profile',
}: {
  points: (number | { date: string; value: number })[];
  className?: string;
}) {
  if (points.length < 2) return null;

  const width = 120;
  const height = 32;
  const days = points.map((point, index) =>
    typeof point === 'number' ? index : Date.parse(point.date) / 86_400_000,
  );
  const values = points.map((point) => typeof point === 'number' ? point : point.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const duration = days[days.length - 1] - days[0];
  if (!duration) return null;
  const coords = values.map((value, index) => ({
    x: ((days[index] - days[0]) / duration) * width,
    y: span ? height - ((value - min) / span) * (height - 4) - 2 : height / 2,
    start: index === 0 || days[index] - days[index - 1] > 1,
  }));
  const path = coords.map(({ x, y, start }) =>
    `${start ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`,
  ).join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden="true"
      focusable="false"
      className={`overflow-visible ${className}`}
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {typeof points[0] !== 'number' && coords.map(({ x, y, start }, index) =>
        start || index === coords.length - 1 || coords[index + 1].start ? (
          <circle key={index} cx={x} cy={y} r={2.5} fill="currentColor" />
        ) : null,
      )}
    </svg>
  );
}
