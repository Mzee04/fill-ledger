import { orgAudits } from "@/lib/ledger";
import { auditsToCsv } from "@/lib/csv";
import { effectiveMode } from "@/lib/data/source";

export const dynamic = "force-dynamic";

export async function GET() {
  const { audits } = await orgAudits();
  const mode = effectiveMode();
  const csv = auditsToCsv(audits, [
    `Fill Ledger organization execution audit, generated ${new Date().toISOString()}`,
    mode === "sample" ? "SAMPLE DATA - illustrative fixtures, not real trading activity" : `Data mode: ${mode}`,
    "slippage_bps: positive = worse for the client than the reference price; failure_category is inferred from failure_reason text",
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="fill-ledger-org${mode === "sample" ? "-SAMPLE" : ""}.csv"`,
      "cache-control": "no-store",
    },
  });
}
