import type { OrderAudit, AuditSummary } from "@/lib/audit";
import type { OrganizationUser } from "@/lib/tm/types";
import type { DataMode } from "@/lib/tm/config";
import { fmtBps, fmtTime, fmtUsd } from "@/lib/format";
import { OrdersTable } from "./OrdersTable";
import { InferredPill } from "./Pills";
import { Incomplete } from "./Incomplete";
import { reportTimeZone, tzLabel, utcOffsetLabel } from "@/lib/tz";

export function Statement({
  user,
  audits,
  summary,
  range,
  mode,
  generatedAt,
  linkOrders,
  complete = true,
}: {
  user: OrganizationUser;
  audits: OrderAudit[];
  summary: AuditSummary;
  range: { from: string | null; to: string | null };
  mode: DataMode;
  generatedAt: string;
  linkOrders: boolean;
  complete?: boolean;
}) {
  const tz = reportTimeZone();
  const failed = audits.filter((a) => a.failure);
  const period = range.from || range.to ? `${range.from ?? "start"} to ${range.to ?? "today"}` : "All activity";
  return (
    <article className="statement" aria-labelledby="stmt-title">
      {mode === "sample" ? <div className="watermark">SAMPLE STATEMENT — illustrative data, not a record of real trades.</div> : null}
      {mode === "recorded" ? (
        <div className="watermark" style={{ borderColor: "#7d9be0", background: "var(--info-soft)", color: "#1d3a75" }}>
          Built from recorded Gateway responses of a test organization.
        </div>
      ) : null}
      <header className="statement-head">
        <div>
          <div className="brand-print">
            Fill <span>Ledger</span>
          </div>
          <div className="note">Execution statement · True Markets Gateway</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <h1 id="stmt-title" style={{ fontSize: 22 }}>
            {user.external_ref_id}
          </h1>
          <div className="note mono">{user.user_id}</div>
          <div className="note">
            Period: {period} · Generated {fmtTime(generatedAt)}
          </div>
        </div>
      </header>

      <Incomplete complete={complete} />
      <div className="stmt-kpis">
        <div>
          <div className="label">Orders</div>
          <div className="value">{summary.orders}</div>
        </div>
        <div>
          <div className="label">Filled volume</div>
          <div className="value">{fmtUsd(summary.notional)}</div>
        </div>
        <div>
          <div className="label">Fees paid</div>
          <div className="value">{fmtUsd(summary.fees, 4)}</div>
        </div>
        <div>
          <div className="label">Price impact</div>
          <div className="value">{fmtUsd(summary.priceImpactUsd, 4)}</div>
        </div>
        <div>
          <div className="label">Avg vs Gateway ref.</div>
          <div className="value">{fmtBps(summary.gateway.avgBps)}</div>
        </div>
        <div>
          <div className="label">Avg vs benchmark</div>
          <div className="value">{fmtBps(summary.benchmark.avgBps)}</div>
        </div>
        <div>
          <div className="label">Better / at / worse</div>
          <div className="value">
            {summary.better} / {summary.within} / {summary.worse}
          </div>
        </div>
      </div>
      {summary.limitFills || summary.nonUsd || summary.benchmarkUnavailable ? (
        <p className="note">
          {summary.limitFills
            ? `${summary.limitFills} limit fill${summary.limitFills === 1 ? "" : "s"} shown as price improvement vs the limit and left out of the averages. `
            : ""}
          {summary.nonUsd ? `${summary.nonUsd} order${summary.nonUsd === 1 ? "" : "s"} quoted in a non-USD asset, left out of $ totals. ` : ""}
          {summary.benchmarkUnavailable ? `${summary.benchmarkUnavailable} benchmark lookup${summary.benchmarkUnavailable === 1 ? "" : "s"} failed and read n/a.` : ""}
        </p>
      ) : null}

      <section className="stmt-section" aria-labelledby="stmt-orders">
        <h2 id="stmt-orders">Orders</h2>
        <div className="card flush">
          <OrdersTable audits={audits} showClient={false} linkOrders={linkOrders} caption={`Orders for ${user.external_ref_id}`} />
        </div>
      </section>

      {failed.length ? (
        <section className="stmt-section" aria-labelledby="stmt-failed">
          <h2 id="stmt-failed">
            Orders that did not fill <InferredPill />
          </h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Time ({tzLabel(tz)})</th>
                  <th scope="col">Asset</th>
                  <th scope="col">Status</th>
                  <th scope="col">Reason given by Gateway</th>
                  <th scope="col">Category (inferred)</th>
                </tr>
              </thead>
              <tbody>
                {failed.map((a) => (
                  <tr key={a.id}>
                    <td>{fmtTime(a.createdAt, { label: false })}</td>
                    <td>{a.symbol}</td>
                    <td>{a.status}</td>
                    <td className="mono">{a.failure?.raw ?? "—"}</td>
                    <td>{a.failure?.label}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="stmt-section note" aria-labelledby="stmt-method">
        <h3 id="stmt-method">Method</h3>
        <p>
          Reference price: the <span className="mono">price</span> True Markets records on each market order at creation. When that is null, the benchmark is the public price at
          order time (not a Gateway reference), used only if it is fresh, and its age is shown next to the verdict; otherwise the comparison reads n/a. Limit orders are compared
          with their own limit (price improvement) and left out of the averages. Fill: <span className="mono">executed_vwap</span> across all fills. Slippage in basis points is
          positive when the client paid more (buy) or received less (sell) than the compared price; price impact is (VWAP − compared price) × quantity, with the same sign. Fees are
          the order&apos;s <span className="mono">fee</span> in its quote asset; $ totals include USD-stablecoin quotes only. Failure categories are inferred from free-text{" "}
          <span className="mono">failure_reason</span>. Times are {tzLabel(tz)} ({utcOffsetLabel(tz)}). Data comes from the True Markets Gateway API; on-chain records can be
          checked through each order&apos;s explorer link.
        </p>
      </section>
    </article>
  );
}
