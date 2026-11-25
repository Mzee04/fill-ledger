import { orgAudits } from "@/lib/ledger";
import { auditsToCsv } from "@/lib/csv";
import { effectiveMode } from "@/lib/data/source";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { audits, complete } = await orgAudits();
  const url = new URL(req.url);
  const mode = effectiveMode();
  const csv = auditsToCsv(
    audits,
    [
      `Fill Ledger organization execution audit, generated ${new Date().toISOString()}`,
      mode === "sample" ? "SAMPLE DATA - illustrative fixtures, not real trading activity" : `Data mode: ${mode}`,
      "slippage_bps and price_impact: positive = worse for the client than compare_price; price_impact is in quote_asset units; limit rows are price improvement vs the limit",
      "failure_category is inferred from failure_reason text; times are UTC",
      ...(complete ? [] : ["PARTIAL: Gateway pagination hit the safety cap; the oldest rows are missing"]),
    ],
    { meta: url.searchParams.get("meta") !== "0" },
  );
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fill-ledger-org${mode === "sample" ? "-SAMPLE" : ""}.csv"`,
      "cache-control": "no-store",
    },
  });
}
