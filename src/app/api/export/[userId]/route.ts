import { clientStatement, parseRange } from "@/lib/ledger";
import { auditsToCsv } from "@/lib/csv";
import { effectiveMode } from "@/lib/data/source";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ userId: string }> }) {
  const { userId } = await ctx.params;
  const url = new URL(req.url);
  const range = parseRange({ from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined });
  const data = await clientStatement(decodeURIComponent(userId), range);
  if (!data) return new Response("Unknown client", { status: 404 });
  const mode = effectiveMode();
  const csv = auditsToCsv(data.audits, [
    `Fill Ledger statement for ${data.user.external_ref_id} (${data.user.user_id}), generated ${new Date().toISOString()}`,
    `Period: ${range.from ?? "start"} to ${range.to ?? "today"} (WAT)`,
    mode === "sample" ? "SAMPLE DATA - illustrative fixtures, not real trading activity" : `Data mode: ${mode}`,
  ]);
  const safe = data.user.external_ref_id.replace(/[^A-Za-z0-9_-]/g, "_");
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="statement-${safe}${mode === "sample" ? "-SAMPLE" : ""}.csv"`,
      "cache-control": "no-store",
    },
  });
}
