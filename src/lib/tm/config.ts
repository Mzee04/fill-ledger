import "server-only";
import { readFileSync } from "node:fs";

export type DataMode = "sample" | "recorded" | "live";

export const TM_API_BASE = "https://api.truemarkets.co";

export interface ApiKey {
  key_id: string;
  private_key: JsonWebKey;
}

export function dataMode(): DataMode {
  const m = (process.env.FILL_LEDGER_MODE ?? "sample").trim().toLowerCase();
  return m === "live" || m === "recorded" ? m : "sample";
}

/**
 * How old a public benchmark may be at order time and still be compared (STALE_AFTER_SECONDS, default 120).
 * Kept short because the "at reference" band is only ±5 bps, which a stock token can move in a few minutes.
 */
export const DEFAULT_STALE_AFTER_SECONDS = 120;
export function staleAfterSeconds(): number {
  const n = Number(process.env.STALE_AFTER_SECONDS ?? DEFAULT_STALE_AFTER_SECONDS);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_STALE_AFTER_SECONDS;
}

/** Loads the organization API key. Never logs or returns it to a client. */
export function loadApiKey(): ApiKey | null {
  const file = process.env.TM_KEY_FILE?.trim();
  if (file) {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<ApiKey>;
    if (parsed.key_id && parsed.private_key) return { key_id: parsed.key_id, private_key: parsed.private_key };
    throw new Error("TM_KEY_FILE does not contain key_id and private_key");
  }
  const id = process.env.TM_API_KEY_ID?.trim();
  const jwk = process.env.TM_API_PRIVATE_KEY_JWK?.trim();
  if (id && jwk) return { key_id: id, private_key: JSON.parse(jwk) as JsonWebKey };
  return null;
}

export function hasApiKey(): boolean {
  return Boolean(process.env.TM_KEY_FILE?.trim() || (process.env.TM_API_KEY_ID?.trim() && process.env.TM_API_PRIVATE_KEY_JWK?.trim()));
}
