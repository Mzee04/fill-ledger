import { RefPrice } from "./RefPrice";
import Link from "next/link";
import type { OrderAudit } from "@/lib/audit";
import { fmtBps, fmtNum, fmtPrice, fmtQuote, fmtTime } from "@/lib/format";
import { benchmarkAge } from "@/lib/view";
import { tzLabel } from "@/lib/tz";
import { InferredPill, StatusPill, VerdictPill } from "./Pills";

export function OrdersTable({
  audits,
  showClient = true,
  linkOrders = true,
  caption,
  emptyTitle = "No orders in this view",
  emptyText = "Orders placed through Gateway for your users appear here once they exist.",
}: {
  audits: OrderAudit[];
  showClient?: boolean;
  linkOrders?: boolean;
  caption: string;
  emptyTitle?: string;
  emptyText?: string;
}) {
  if (!audits.length) {
    return (
      <div className="empty">
        <strong>{emptyTitle}</strong>
        {emptyText}
      </div>
    );
  }
  return (
    <div className="table-wrap">
      <table>
        <caption style={{ position: "absolute", left: -9999 }}>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Time ({tzLabel()})</th>
            {showClient ? <th scope="col">Client</th> : null}
            <th scope="col">Asset</th>
            <th scope="col">Side</th>
            <th scope="col">Venue / chain</th>
            <th scope="col" className="num">
              Reference
            </th>
            <th scope="col" className="num">
              Fill VWAP
            </th>
            <th scope="col" className="num">
              Notional
            </th>
            <th scope="col" className="num">
              Fee
            </th>
            <th scope="col" className="num">
              vs reference
            </th>
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {audits.map((a) => (
            <tr key={a.id}>
              <td style={{ whiteSpace: "nowrap" }}>
                {linkOrders ? <Link href={`/orders/${a.id}`}>{fmtTime(a.createdAt, { label: false })}</Link> : fmtTime(a.createdAt, { label: false })}
              </td>
              {showClient ? (
                <td>
                  <Link href={`/clients/${a.userId}`} style={{ whiteSpace: "nowrap" }}>
                    {a.externalRefId}
                  </Link>
                </td>
              ) : null}
              <td>
                <strong>{a.symbol}</strong>
                <div className="note">{a.orderType ?? ""}</div>
              </td>
              <td>{a.side ?? "—"}</td>
              <td>
                {a.venue ?? "—"}
                {a.chain ? <div className="note">{a.chain}</div> : null}
              </td>
              <td className="num">
                <RefPrice a={a} />
              </td>
              <td className="num">{a.verdict === "unfilled" ? "—" : fmtPrice(a.executedVwap)}</td>
              <td className="num">
                {fmtQuote(a.notional, a.quoteAsset)}
                {a.executedQty ? <div className="note">{fmtNum(a.executedQty)}</div> : null}
              </td>
              <td className="num">
                {a.fee ? fmtQuote(a.fee, a.quoteAsset, 4) : "—"}
                {a.feeBps !== null ? <div className="note">{a.feeBps.toFixed(1)} bps</div> : null}
              </td>
              <td className="num">
                {a.slippageBps !== null ? fmtBps(a.slippageBps) : a.verdict === "unfilled" ? "—" : "n/a"}
                {a.compareSource === "benchmark" ? <div className="note">vs benchmark</div> : a.compareSource === "limit" ? <div className="note">vs limit</div> : null}
              </td>
              <td>
                {a.failure ? (
                  <div style={{ display: "grid", gap: 4 }}>
                    <StatusPill s={a.status} />
                    <span className="note">
                      {a.failure.label} <InferredPill />
                    </span>
                  </div>
                ) : (
                  <VerdictPill v={a.verdict} source={a.compareSource} age={benchmarkAge(a)} compact />
                )}
                {a.explorerUrl ? (
                  <div className="note" style={{ marginTop: 4 }}>
                    <a href={a.explorerUrl} target="_blank" rel="noopener noreferrer" aria-label={`On-chain transaction for order ${a.id}`}>
                      On-chain tx ↗
                    </a>
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
