import { effectiveMode } from "@/lib/data/source";
import { hasApiKey, dataMode } from "@/lib/tm/config";

export const dynamic = "force-dynamic";

/** Reports configuration state only. Never returns key material. */
export async function GET() {
  return Response.json({ ok: true, requested_mode: dataMode(), effective_mode: effectiveMode(), api_key_configured: hasApiKey() });
}
