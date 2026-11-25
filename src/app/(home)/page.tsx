import Link from "next/link";
import { getStats, effectiveMode, windowAnchor } from "@/lib/data/source";
import { orgAudits } from "@/lib/ledger";
import { summarize } from "@/lib/audit";
import type { StatsWindow } from "@/lib/tm/types";
import { fmtBps, fmtTime, fmtUsd } from "@/lib/format";
import { Kpi } from "@/components/Kpi";
import { BarChart } from "@/components/BarChart";
import { OrdersTable } from "@/components/OrdersTable";
import { InferredPill } from "@/components/Pills";
import { Incomplete } from "@/components/Incomplete";

export const dynamic = "force-dynamic";

const WINDOWS: StatsWindow[] = ["24h", "7d", "30d"];
const WINDOW_MS: Record<StatsWindow, number> = { "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000 };

export default async function Overview({ searchParams }: { searchParams: Promise<{ window?: string }> }) {
  const sp = await searchParams;
  const window: StatsWindow = WINDOWS.includes(sp.window as StatsWindow) ? (sp.window as StatsWindow) : "7d";
  const [{ stats, source }, org, anchor] = await Promise.all([getStats(window), orgAudits(), windowAnchor()]);
  // Same window as the stats response, so the execution figures and the volume figures describe the same orders.
  const end = anchor.getTime();
  const start = end - WINDOW_MS[window];
  const audits = org.audits.filter((a) => {
    const t = Date.parse(a.createdAt ?? "");
    return t >= start && t <= end;
  });
  const all = summarize(audits);
  const failures = audits.filter((a) => a.failure);
  const byCat = new Map<string, number>();
  for (const f of failures) byCat.set(f.failure!.label, (byCat.get(f.failure!.label) ?? 0) + 1);
  const flagged = audits.filter((a) => a.verdict === "worse" || a.verdict === "no-reference" || a.failure).slice(0, 6);
  const mode = effectiveMode();

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Organization overview</h1>
          <p className="sub">
            Trading across every client your organization serves on True Markets Gateway.
            {stats.last_order_at ? ` Last order ${fmtTime(stats.last_order_at)}.` : ""}
          </p>
        </div>
        <nav className="tabs" aria-label="Stats window">
          {WINDOWS.map((w) => (
            <Link key={w} href={`/?window=${w}`} aria-current={w === window ? "true" : undefined}>
              {w}
            </Link>
          ))}
        </nav>
      </div>

      <Incomplete complete={org.complete} />
      <section className="grid kpis" aria-label="Key figures">
        <Kpi label="Filled volume" value={fmtUsd(Number(stats.volume))} hint={`${window} window`} />
        <Kpi label="Orders" value={String(stats.orders)} hint={`${stats.filled_orders} with a fill`} />
        <Kpi label="Fees charged" value={fmtUsd(Number(stats.fees), Number(stats.fees) < 1 ? 4 : 2)} hint="on filled orders" />
        <Kpi label="Trading clients" value={String(stats.trading_users)} hint="with at least one fill" />
        <Kpi
          label="Avg vs Gateway reference"
          value={fmtBps(all.gateway.avgBps)}
          hint={all.gateway.count ? `notional-weighted · ${all.gateway.count} fill${all.gateway.count === 1 ? "" : "s"}` : "no fills with a Gateway reference price"}
        />
        <Kpi
          label="Avg vs public benchmark"
          value={fmtBps(all.benchmark.avgBps)}
          hint={all.benchmark.count ? `${all.benchmark.count} fill${all.benchmark.count === 1 ? "" : "s"} where Gateway's price was null` : "no fills needed a benchmark"}
        />
      </section>

      <div className="grid two" style={{ marginTop: 16 }}>
        <section className="card" aria-labelledby="vol-h">
          <h2 id="vol-h">Volume by {window === "24h" ? "hour" : "day"}</h2>
          <BarChart
            points={stats.series}
            label={source === "gateway" ? "From GET /transactions/stats. Bucket times are UTC." : "Computed from the sample fixtures in the same shape as GET /transactions/stats."}
          />
          {stats.top_assets.length ? (
            <div style={{ marginTop: 14 }}>
              <h3>Top assets</h3>
              <div className="actions">
                {stats.top_assets.map((a) => (
                  <span key={a.asset_id} className="pill neutral">
                    {a.asset_symbol} · {fmtUsd(Number(a.volume))}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <p className="note" style={{ marginTop: 12 }}>
              No fills in this window.
            </p>
          )}
        </section>

        <section className="card" aria-labelledby="q-h">
          <h2 id="q-h">Execution quality</h2>
          <p className="note" style={{ marginTop: -4 }}>
            Orders created in this {window} window: {all.orders}.
          </p>
          <dl className="facts">
            <dt>Better than compared price</dt>
            <dd>{all.better}</dd>
            <dt>At compared price (±5 bps)</dt>
            <dd>{all.within}</dd>
            <dt>Worse than compared price</dt>
            <dd>{all.worse}</dd>
            <dt>No comparable price</dt>
            <dd>{all.noReference}</dd>
            <dt>Worst fill</dt>
            <dd>{fmtBps(all.worstSlippageBps)}</dd>
            <dt>Price impact, total</dt>
            <dd>{fmtUsd(all.priceImpactUsd, 4)}</dd>
            {all.limitFills ? (
              <>
                <dt>Limit fills (not counted)</dt>
                <dd>{all.limitFills}</dd>
              </>
            ) : null}
          </dl>
          <p className="note" style={{ marginTop: 8 }}>
            The compared price is Gateway&apos;s reference price
            {all.benchmarked
              ? `, or for ${all.benchmarked} fill${all.benchmarked === 1 ? "" : "s"} where Gateway recorded none, a fresh public benchmark (public price at order time, not Gateway reference)`
              : ""}
            .{all.limitFills ? " Limit orders are measured against their own limit (price improvement) and left out of these counts." : ""}
            {all.benchmarkUnavailable
              ? ` ${all.benchmarkUnavailable} benchmark lookup${all.benchmarkUnavailable === 1 ? "" : "s"} failed (timeout or server error) and read n/a.`
              : ""}
            {all.nonUsd ? ` ${all.nonUsd} order${all.nonUsd === 1 ? " is" : "s are"} quoted in a non-USD asset and left out of $ totals.` : ""}
          </p>
          <h3 style={{ marginTop: 16 }}>
            Failed or canceled <InferredPill />
          </h3>
          {failures.length ? (
            <ul className="list-steps">
              {[...byCat.entries()].map(([k, v]) => (
                <li key={k}>
                  {k}: {v}
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">None.</p>
          )}
          <p className="note">Categories are guessed from each order&apos;s failure_reason text.</p>
        </section>
      </div>

      <section className="card flush" style={{ marginTop: 16 }} aria-labelledby="flag-h">
        <div className="card-head">
          <h2 id="flag-h">Needs a look</h2>
          <Link href="/orders">All orders →</Link>
        </div>
        <OrdersTable
          audits={flagged}
          caption="Orders in this window that filled worse than their compared price, have no comparable price, or did not fill"
          emptyTitle="Nothing needs a look"
          emptyText={`Every order in this ${window} window filled at or better than its compared price.`}
        />
      </section>

      {mode === "sample" ? (
        <p className="note" style={{ marginTop: 16 }}>
          Connect your organization key to see your own clients. See <Link href="/verify">How it works</Link>.
        </p>
      ) : null}
    </>
  );
}
