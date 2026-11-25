import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { TM_API_BASE, loadApiKey, type ApiKey } from "./config";
import { redact } from "../redact";

/**
 * Organization token flow from https://docs.truemarkets.co/gateway/quickstart (step 2):
 * sign "{key_id}.{timestamp}" with the API key (ES256, r||s, base64url) and POST it to
 * /v1/auth/api-key/token. The token lasts an hour and has no refresh token.
 */
export function signChallenge(key: ApiKey, timestamp: number): string {
  return sign("sha256", Buffer.from(`${key.key_id}.${timestamp}`), {
    key: createPrivateKey({ key: key.private_key as import("node:crypto").JsonWebKey, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
}

export function organizationIdFromToken(token: string): string {
  const part = token.split(".")[1];
  if (!part) throw new Error("Token is not a JWT");
  const claims = JSON.parse(Buffer.from(part, "base64url").toString()) as { tm?: { organization_id?: string } };
  const id = claims.tm?.organization_id;
  if (!id) throw new Error("Token has no tm.organization_id claim");
  return id;
}

interface Cached {
  token: string;
  organizationId: string;
  expiresAt: number;
}
let cached: Cached | null = null;

export async function getOrgToken(fetchImpl: typeof fetch = fetch): Promise<Cached> {
  if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached;
  const key = loadApiKey();
  if (!key) throw new Error("No organization API key configured (see .env.example)");
  const timestamp = Math.floor(Date.now() / 1000);
  const res = await fetchImpl(`${TM_API_BASE}/v1/auth/api-key/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key_id: key.key_id, timestamp, signature: signChallenge(key, timestamp) }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${redact(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as { access_token: string; expires_in?: string };
  const expiresAt = body.expires_in ? Date.parse(body.expires_in) : Date.now() + 55 * 60_000;
  cached = {
    token: body.access_token,
    organizationId: organizationIdFromToken(body.access_token),
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 55 * 60_000,
  };
  return cached;
}

export function resetTokenCacheForTests() {
  cached = null;
}
