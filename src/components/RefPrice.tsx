import type { OrderAudit } from "@/lib/audit";
import { fmtPrice } from "@/lib/format";
import { ageLabel } from "@/lib/staleness";

/** Table cell content for the price an order is compared against. Never shows a number Gateway or the public endpoint did not return. */
export function RefPrice({ a }: { a: OrderAudit }) {
  if (a.compareSource === "gateway") return <>{fmtPrice(a.comparePrice)}</>;
  if (a.compareSource === "limit") {
    return (
      <>
        {fmtPrice(a.comparePrice)}
        <div className="note" title="Limit price: the figure is price improvement against the client's own limit, not execution quality">
          limit
        </div>
      </>
    );
  }
  const b = a.benchmark;
  if (a.compareSource === "benchmark" && b) {
    return (
      <>
        {fmtPrice(b.price)}
        <div className="note" title="Benchmark: public price at order time, not Gateway reference">
          benchmark · {b.ageSeconds !== null ? `${ageLabel(b.ageSeconds)} old` : ""}
        </div>
      </>
    );
  }
  if (b && b.price !== null) {
    return (
      <>
        <span>n/a</span>
        <div className="note" title="Benchmark: public price at order time, not Gateway reference. Stale, so not compared.">
          <s>{fmtPrice(b.price)}</s>
          <br />
          stale benchmark
        </div>
      </>
    );
  }
  return (
    <>
      <span>n/a</span>
      {a.verdict === "no-reference" ? <div className="note">{b?.lookup === "unavailable" ? "benchmark lookup failed" : "no reference"}</div> : null}
    </>
  );
}
