/** Removes anything that looks like a credential before text reaches a log or the UI. */
export function redact(text: string): string {
  return text
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]")
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[redacted-jwt]")
    .replace(/("?(?:private_key|signer_private_key|signature|access_token|d)"?\s*[:=]\s*)"[^"]*"/gi, '$1"[redacted]"');
}
