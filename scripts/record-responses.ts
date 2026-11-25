/**
 * Captures REAL read-only Gateway responses from YOUR organization into
 * fixtures/recorded/recorded-org.json, so a public demo can run in "recorded" mode without a key
 * on the server. Reads only: users, order transactions, and stats. Prints counts, never secrets.
 *
 *   TM_KEY_FILE=~/secrets/tm-api-key.json npm run record
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { get, mintToken, organizationId } from "./tm";

async function pages(first: string) {
  const out: unknown[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 50; i++) {
    const sep = first.includes("?") ? "&" : "?";
    const body = await get(cursor ? `${first}${sep}cursor=${encodeURIComponent(cursor)}` : first);
    out.push(...(body.data ?? []));
    cursor = body.pagination?.next_cursor ?? null;
    if (!cursor) break;
  }
  return out;
}

async function main() {
  await mintToken();
  const users = await pages(`/v1/account/organizations/${organizationId}/users`);
  const transactions = await pages(`/v1/gateway/organizations/${organizationId}/transactions?type=order&limit=100`);
  const stats: Record<string, unknown> = {};
  for (const w of ["24h", "7d", "30d"]) stats[w] = await get(`/v1/gateway/organizations/${organizationId}/transactions/stats?window=${w}`);
  const dir = path.join(process.cwd(), "fixtures", "recorded");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "recorded-org.json");
  writeFileSync(file, JSON.stringify({ meta: { kind: "recorded", recorded_at: new Date().toISOString() }, users, transactions, stats }, null, 2));
  console.log(`✓ recorded ${users.length} users, ${transactions.length} order rows, 3 stats windows → ${path.relative(process.cwd(), file)}`);
  console.log("This file contains your test users' ids and wallet addresses. Review it before committing.");
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
