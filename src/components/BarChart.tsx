import { fmtUsd } from "@/lib/format";

export function BarChart({ points, label }: { points: { timestamp: string; volume: string; orders: number }[]; label: string }) {
  const vals = points.map((p) => Number(p.volume) || 0);
  const max = Math.max(1, ...vals);
  const w = 600;
  const h = 150;
  const bw = w / Math.max(1, points.length);
  const total = vals.reduce((a, b) => a + b, 0);
  return (
    <figure style={{ margin: 0 }}>
      <svg className="chart" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`${label}. Total ${fmtUsd(total)} across ${points.length} buckets.`}>
        {points.map((p, i) => {
          const v = vals[i] ?? 0;
          const bh = v > 0 ? Math.max(3, (v / max) * (h - 22)) : 2;
          return (
            <rect key={p.timestamp} className={`bar${v > 0 ? " has" : ""}`} x={i * bw + bw * 0.15} y={h - 16 - bh} width={bw * 0.7} height={bh} rx={2}>
              <title>{`${new Date(p.timestamp).toISOString().slice(0, 16).replace("T", " ")} UTC · ${fmtUsd(v)} · ${p.orders} orders`}</title>
            </rect>
          );
        })}
        <line x1="0" x2={w} y1={h - 15} y2={h - 15} stroke="#e3e8ef" />
      </svg>
      <figcaption className="note">{label}</figcaption>
    </figure>
  );
}
