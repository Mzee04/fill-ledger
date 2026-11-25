import { describe, expect, it } from "vitest";
import { generateKeyPairSync, verify } from "node:crypto";
import { organizationIdFromToken, signChallenge } from "@/lib/tm/auth";

describe("organization token signing (quickstart step 2)", () => {
  it("signs {key_id}.{timestamp} as base64url r||s that verifies with the public key", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const jwk = privateKey.export({ format: "jwk" });
    const sig = signChallenge({ key_id: "11111111-1111-4111-8111-111111111111", private_key: jwk as JsonWebKey }, 1_700_000_000);
    const raw = Buffer.from(sig, "base64url");
    expect(raw.length).toBe(64);
    expect(verify("sha256", Buffer.from("11111111-1111-4111-8111-111111111111.1700000000"), { key: publicKey, dsaEncoding: "ieee-p1363" }, raw)).toBe(true);
  });
  it("reads tm.organization_id from the token claims", () => {
    const payload = Buffer.from(JSON.stringify({ tm: { organization_id: "org-123" } })).toString("base64url");
    expect(organizationIdFromToken(`h.${payload}.s`)).toBe("org-123");
  });
});
