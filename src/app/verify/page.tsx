import type { Metadata } from "next";
import { effectiveMode, getTransactions, getUsers } from "@/lib/data/source";
import type { OrganizationTransaction } from "@/lib/tm/types";
import { dataMode, hasApiKey, staleAfterSeconds } from "@/lib/tm/config";
import { ageLabel } from "@/lib/staleness";

export const metadata: Metadata = { title: "How it works" };
export const dynamic = "force-dynamic";

const ENDPOINTS: { method: string; path: string; use: string; auth: string; doc: string }[] = [
  {
    method: "POST",
    path: "/v1/auth/api-key/token",
    use: "Mint the organization token (ES256 signature of {key_id}.{timestamp}), cached until shortly before expires_in.",
    auth: "API key signature",
    doc: "https://docs.truemarkets.co/api/auth/auth-service-api",
  },
  {
    method: "GET",
    path: "/v1/gateway/organizations/{organization_id}/transactions/stats?window=",
    use: "Overview KPIs and the volume chart (24h, 7d, 30d).",
    auth: "Organization token",
    doc: "https://docs.truemarkets.co/api/gateway/trading-rest",
  },
  {
    method: "GET",
    path: "/v1/gateway/organizations/{organization_id}/transactions?type=order",
    use: "Every client's orders with the full order object: price, executed_vwap, fee, venue, chain, explorer_url, failure_reason.",
    auth: "Organization token",
    doc: "https://docs.truemarkets.co/api/gateway/trading-rest",
  },
  {
    method: "GET",
    path: "/v1/account/organizations/{organization_id}/users",
    use: "The clients list (user_id and your external_ref_id).",
    auth: "Organization token",
    doc: "https://docs.truemarkets.co/api/account/true-markets-account-api",
  },
  {
    method: "GET",
    path: "/v1/gateway/assets",
    use: "Public asset catalog, to find the same stock from other issuers.",
    auth: "None",
    doc: "https://docs.truemarkets.co/api/gateway/trading-rest",
  },
  {
    method: "GET",
    path: "/v1/defi/market/prices/history/point?asset_id=&timestamp=",
    use: "Last known price at the order's time: the benchmark when Gateway's price is null, and the cross-issuer table. Staleness-checked.",
    auth: "None",
    doc: "https://docs.truemarkets.co/api/market-data/market-data-service-api",
  },
];

function describeRecorded(rows: OrganizationTransaction[], users: number): string {
  const orders = rows.filter((r) => r.type === "order" || r.order);
  const parts = orders
    .slice()
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))
    .map((r) => `${r.order?.side ?? "?"} ${r.asset_symbol ?? r.order?.asset_symbol ?? "?"} on ${r.order?.chain ?? r.order?.venue ?? "?"}`);
  return `${users} test client${users === 1 ? "" : "s"} and ${orders.length} real order${orders.length === 1 ? "" : "s"} (${parts.join(", ")}), each with its block-explorer link.`;
}

export default async function VerifyPage() {
  const mode = effectiveMode();
  const recordedNote = mode === "recorded" ? describeRecorded((await getTransactions()).rows, (await getUsers()).rows.length) : null;
  const staleLabel = ageLabel(staleAfterSeconds());
  return (
    <>
      <div className="page-head">
        <div>
          <h1>How Fill Ledger uses Gateway</h1>
          <p className="sub">
            A console for fintechs that offer trading through True Markets Gateway: client statements and a slippage / execution audit, built from the organization&apos;s own data.
          </p>
        </div>
      </div>

      <div className="grid two">
        <section className="card" aria-labelledby="why-h">
          <h2 id="why-h">The problem</h2>
          <p>
            The Call for Builders promises “a best execution report you can share with your clients”. The Gateway API reference has no report endpoint: a fintech gets the raw facts
            per order (reference price, fill VWAP, fee, venue, chain, explorer link) but no client-ready statement or audit across all of its users. Fill Ledger turns those fields
            into one, for every client at once.
          </p>
          <h3 style={{ marginTop: 14 }}>What it never does</h3>
          <ul className="list-steps">
            <li>It never signs, places or cancels a trade. It has no signer key.</li>
            <li>The organization API key stays on the server and is never sent to the browser or written to logs.</li>
            <li>It never shows a stale issuer price as live, and labels every failure category as inferred.</li>
          </ul>
        </section>
        <section className="card" aria-labelledby="state-h">
          <h2 id="state-h">This deployment</h2>
          <dl className="facts">
            <dt>Data mode</dt>
            <dd>{mode}</dd>
            <dt>Requested mode</dt>
            <dd>{dataMode()}</dd>
            <dt>API key configured</dt>
            <dd>{hasApiKey() ? "yes (server only)" : "no"}</dd>
          </dl>
          <p className="note" style={{ marginTop: 10 }}>
            Sample mode uses bundled fixtures that are labeled as sample data everywhere they appear. Recorded mode uses real responses captured from our own test organization with{" "}
            <span className="mono">npm run record</span>
            {recordedNote ? `: ${recordedNote}` : "."}
          </p>
        </section>
      </div>

      <section className="card flush" style={{ marginTop: 16 }} aria-labelledby="ep-h">
        <div className="card-head">
          <h2 id="ep-h">Endpoints used</h2>
          <span className="note">Base URL https://api.truemarkets.co</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Call</th>
                <th scope="col">Used for</th>
                <th scope="col">Auth</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map((e) => (
                <tr key={e.path}>
                  <td className="mono">
                    <a href={e.doc} target="_blank" rel="noopener noreferrer">
                      {e.method} {e.path}
                    </a>
                  </td>
                  <td>{e.use}</td>
                  <td>{e.auth}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" style={{ marginTop: 16 }} aria-labelledby="ref-h">
        <h2 id="ref-h">Which price an order is compared against</h2>
        <ol className="list-steps">
          <li>
            <strong>
              Gateway&apos;s <span className="mono">order.price</span>
            </strong>
            , the only reference field on the order. The Gateway API reference says: “For limit orders, the limit price submitted. For market orders, the reference price at order
            creation. Null when no price was recorded.” The order object has no other quote or reference price field.
          </li>
          <li>
            <strong>If it is null: a benchmark, the public price at order time, not Gateway reference.</strong> Fill Ledger calls the price-point endpoint with the order&apos;s{" "}
            <span className="mono">economic_asset_id</span> (the documented <span className="mono">asset_id</span>; the symbol form is deprecated) and the order&apos;s{" "}
            <span className="mono">created_at</span>. It is used only if the last price is within {staleLabel} of the order. The benchmark is always labeled, in the table, on the
            order page, on the statement and in the CSV (<span className="mono">compare_source</span>).
          </li>
          <li>
            <strong>Otherwise: n/a.</strong> A stale benchmark is shown struck through with its age and is never compared. Fill Ledger never invents a price.
          </li>
          <li>
            <strong>Limit orders</strong> are compared with their own limit and labeled “vs limit (price improvement)”. That is not execution quality, so they are left out of every
            average and of the better / at / worse counts.
          </li>
        </ol>
        <p className="note" style={{ marginTop: 10 }}>
          Candidly: all four real orders in the recorded demo came back from Gateway with <span className="mono">price: null</span>, so none has a Gateway reference. The NVDAC
          orders are measured against the public benchmark; the NVDAX orders read n/a because that feed was stale. This is a slippage and execution audit against the price data the
          API exposes, not a regulatory best-execution analysis.
        </p>
      </section>

      <section className="card" style={{ marginTop: 16 }} aria-labelledby="judge-h">
        <h2 id="judge-h">How to verify the integration</h2>
        <ol className="list-steps">
          <li>Open any order under Execution audit. The “What Gateway returned” panel shows the raw transaction row the numbers come from.</li>
          <li>Check the maths: slippage = (executed_vwap − compared price) ÷ compared price × 10,000, sign-flipped for sells.</li>
          <li>For a recorded or live order, follow the explorer link to the on-chain transaction and compare the filled quantity.</li>
          <li>The cross-issuer table calls the public price endpoint, which you can repeat with curl for the same symbol and timestamp.</li>
          <li>To run it against your own organization: set the key variables from .env.example and FILL_LEDGER_MODE=live.</li>
        </ol>
      </section>
    </>
  );
}
