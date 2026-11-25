import { NextResponse, type NextRequest } from "next/server";

/**
 * In live and recorded modes the console shows client data, so it sits behind HTTP Basic auth.
 * Shared statement links (/s/...) carry their own signed token, and /api/health is public.
 * Sample mode is public: it only ever contains the bundled sample fixtures.
 * CONSOLE_PUBLIC=true opens recorded mode for a judge-facing demo (our own test organization only).
 * Live mode is never public.
 */
export async function proxy(req: NextRequest) {
  // Next decodes dynamic route params itself and answers a malformed escape such as %E0%A4%A with a bare 500.
  // Catch it here and give the not-found status instead.
  if (!wellEncoded(req.nextUrl.pathname)) return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const mode = (process.env.FILL_LEDGER_MODE ?? "sample").toLowerCase();
  if (mode !== "live" && mode !== "recorded") return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/s/") || pathname === "/api/health") return NextResponse.next();
  if (mode === "recorded" && process.env.CONSOLE_PUBLIC === "true") return NextResponse.next();
  const password = process.env.CONSOLE_PASSWORD;
  const user = process.env.CONSOLE_USER || "admin";
  if (!password) {
    return new NextResponse("Console locked: set CONSOLE_PASSWORD to use live or recorded mode.", { status: 503 });
  }
  const ip = clientIp(req);
  if (isLimited(ip)) {
    return new NextResponse("Too many failed sign-ins. Try again in a few minutes.", { status: 429, headers: { "retry-after": String(Math.ceil(WINDOW_MS / 1000)) } });
  }
  const creds = parseBasic(req.headers.get("authorization"));
  if (creds) {
    // Compare digests of both fields so neither the length nor the first differing byte leaks through timing.
    const [uOk, pOk] = await Promise.all([digestEqual(creds.user, user), digestEqual(creds.password, password)]);
    if (uOk && pOk) return NextResponse.next();
    recordFailure(ip);
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Fill Ledger"' } });
}

export function wellEncoded(pathname: string): boolean {
  try {
    decodeURIComponent(pathname);
    return true;
  } catch {
    return false;
  }
}

/** Decodes an HTTP Basic header. Anything malformed is treated as no credentials (401), never a server error. */
export function parseBasic(header: string | null): { user: string; password: string } | null {
  if (!header || !/^Basic /i.test(header)) return null;
  try {
    const bin = atob(header.slice(6).trim());
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    const i = text.indexOf(":");
    if (i < 0) return null;
    return { user: text.slice(0, i), password: text.slice(i + 1) };
  } catch {
    return null;
  }
}

async function digestEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const ax = new Uint8Array(x);
  const by = new Uint8Array(y);
  let r = 0;
  for (let i = 0; i < ax.length; i++) r |= ax[i]! ^ by[i]!;
  return r === 0;
}

/**
 * In-memory limit on failed sign-ins: MAX_FAILURES per WINDOW_MS per client IP. It is per process, which is
 * enough for one Render instance; several instances would each keep their own count.
 */
const WINDOW_MS = 5 * 60_000;
const MAX_FAILURES = 10;
const failures = new Map<string, { count: number; since: number }>();

function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

function isLimited(ip: string, now = Date.now()): boolean {
  const f = failures.get(ip);
  if (!f) return false;
  if (now - f.since > WINDOW_MS) {
    failures.delete(ip);
    return false;
  }
  return f.count >= MAX_FAILURES;
}

function recordFailure(ip: string, now = Date.now()) {
  const f = failures.get(ip);
  if (!f || now - f.since > WINDOW_MS) failures.set(ip, { count: 1, since: now });
  else f.count++;
  if (failures.size > 10_000) failures.clear();
}

export function resetRateLimitForTests() {
  failures.clear();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
