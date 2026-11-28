/** Minimal accessible trend line (server-rendered SVG). */
export function Sparkline({ points, max = 100, label }: { points: { x: string; y: number }[]; max?: number; label: string }) {
  if (points.length < 2) return null;
  const w = 220;
  const h = 56;
  const step = w / (points.length - 1);
  const y = (v: number) => h - 4 - (v / max) * (h - 8);
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} role="img" aria-label={`${label}: ${points.map((p) => `${p.x} ${p.y}`).join(", ")}`} className="overflow-visible">
      <path d={path} fill="none" stroke="var(--brand)" strokeWidth="2" />
      {points.map((p, i) => (
        <circle key={i} cx={i * step} cy={y(p.y)} r="3" fill="var(--brand)" />
      ))}
    </svg>
  );
}
