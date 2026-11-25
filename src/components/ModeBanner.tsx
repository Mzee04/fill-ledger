import type { Provenance } from "@/lib/data/source";
import { fmtTime } from "@/lib/format";

export function ModeBanner({ p }: { p: Provenance }) {
  const title = p.mode === "sample" ? "Sample data" : p.mode === "recorded" ? "Recorded responses" : "Live";
  return (
    <div className={`banner ${p.mode}`} role="status">
      <div className="banner-inner">
        <strong>{title}</strong>
        <span>
          {p.label.replace(/^(SAMPLE DATA\s*—|Recorded:|Live:)\s*/i, "")}
          {p.capturedAt ? ` Captured ${fmtTime(p.capturedAt)}.` : ""}
        </span>
      </div>
    </div>
  );
}
