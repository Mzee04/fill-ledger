/** Field names whose values are always secrets. Matched as whole keys only, so user_id or order_id are left alone. */
const SECRET_KEYS = "private_key|signer_private_key|signature|access_token|refresh_token|d";

/** Removes anything that looks like a credential before text reaches a log or the UI. */
export function redact(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[redacted-jwt]")
    .replace(new RegExp(`(?<![A-Za-z0-9_])("?)(${SECRET_KEYS})\\1(\\s*[:=]\\s*)"[^"]*"`, "gi"), '$1$2$1$3"[redacted]"');
}
