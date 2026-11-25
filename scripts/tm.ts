/**
 * Minimal True Markets client for the command-line scripts. Mirrors
 * https://docs.truemarkets.co/gateway/quickstart. Never prints keys, tokens or signatures.
 */
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

export const BASE = "https://api.truemarkets.co";

export function loadApiKey(): { key_id: string; private_key: import("node:crypto").JsonWebKey } {
  const file = process.env.TM_KEY_FILE?.trim();
  if (file) return JSON.parse(readFileSync(file, "utf8"));
  if (process.env.TM_API_KEY_ID && process.env.TM_API_PRIVATE_KEY_JWK)
    return { key_id: process.env.TM_API_KEY_ID, private_key: JSON.parse(process.env.TM_API_PRIVATE_KEY_JWK) };
  throw new Error("Set TM_KEY_FILE (path to the dashboard key file) or TM_API_KEY_ID + TM_API_PRIVATE_KEY_JWK");
}

export class ApiError extends Error {
  constructor(public status: number, public body: unknown, path: string) {
    super(`${status} on ${path}`);
  }
}

let token = "";
export let organizationId = "";

async function request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : {};
  if (!res.ok) throw new ApiError(res.status, parsed, path.split("?")[0]!);
  return parsed;
}
export const get = (path: string, headers?: Record<string, string>) => request("GET", path, undefined, headers);
export const post = (path: string, body: unknown, headers?: Record<string, string>) => request("POST", path, body, headers);

export async function mintToken(): Promise<string> {
  const { key_id, private_key } = loadApiKey();
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = sign("sha256", Buffer.from(`${key_id}.${timestamp}`), {
    key: createPrivateKey({ key: private_key, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  }).toString("base64url");
  token = "";
  const minted = await post("/v1/auth/api-key/token", { key_id, timestamp, signature });
  token = minted.access_token;
  const claims = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString());
  organizationId = claims.tm.organization_id;
  return minted.expires_in;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
