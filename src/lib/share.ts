import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { effectiveMode } from "./data/source";

/** Sample mode uses a fixed, public secret: sample links can only ever show sample data. */
const SAMPLE_SECRET = "fill-ledger-sample-mode-public-secret";

function secret(): string | null {
  const s = process.env.STATEMENT_LINK_SECRET?.trim();
  if (s && s.length >= 16) return s;
  return effectiveMode() === "sample" ? SAMPLE_SECRET : null;
}

export interface SharePayload {
  u: string; // user_id
  exp: number; // unix seconds
  from?: string;
  to?: string;
  /** Link version. Bumping STATEMENT_LINK_VERSION revokes every link issued under an older one. */
  v?: number;
}

/**
 * Current link version (STATEMENT_LINK_VERSION, default 1). To revoke all outstanding share links without
 * rotating STATEMENT_LINK_SECRET, raise this number and redeploy. Links minted before this field existed
 * count as version 1.
 */
export function linkVersion(): number {
  const n = Number(process.env.STATEMENT_LINK_VERSION ?? 1);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export function canShare(): boolean {
  return secret() !== null;
}

function mac(body: string, key: string) {
  return createHmac("sha256", key).update(body).digest("base64url");
}

export function makeShareToken(p: SharePayload, key = secret()): string {
  if (!key) throw new Error("STATEMENT_LINK_SECRET is not set (16+ characters)");
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${mac(body, key)}`;
}

export function readShareToken(token: string, key = secret(), now = Date.now()): SharePayload | null {
  if (!key) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(mac(body, key));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as SharePayload;
    if (typeof p.u !== "string" || typeof p.exp !== "number" || p.exp * 1000 < now) return null;
    if ((p.v ?? 1) !== linkVersion()) return null;
    return p;
  } catch {
    return null;
  }
}

/** A 7-day read-only link to one client's statement, or null when sharing is not configured. */
export function shareLinkFor(userId: string, range: { from: string | null; to: string | null }, days = 7): string | null {
  if (!canShare()) return null;
  const p: SharePayload = { u: userId, exp: Math.floor(Date.now() / 1000) + days * 86400, v: linkVersion() };
  if (range.from) p.from = range.from;
  if (range.to) p.to = range.to;
  return `/s/${makeShareToken(p)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
