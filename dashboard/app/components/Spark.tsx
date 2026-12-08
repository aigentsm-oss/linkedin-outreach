/** Tiny line chart for a series of numbers. */
export default function Spark({ values, color = "#0a66c2", height = 44 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return <div className="muted" style={{ height }}>Collecting data…</div>;
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i * 200) / (values.length - 1)},${height - 4 - ((v - min) / (max - min || 1)) * (height - 8)}`).join(" ");
  return (
    <svg viewBox={`0 0 200 ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      <polyline fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" points={pts} />
    </svg>
  );
}
