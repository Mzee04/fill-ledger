import { NextResponse, type NextRequest } from "next/server";

/**
 * In live and recorded modes the console shows client data, so it sits behind HTTP Basic auth.
 * Shared statement links (/s/...) carry their own signed token, and /api/health is public.
 * Sample mode is public: it only ever contains the bundled sample fixtures.
 * CONSOLE_PUBLIC=true opens recorded mode for a judge-facing demo (our own test organization only).
 * Live mode is never public.
 */
export function proxy(req: NextRequest) {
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
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const [u, ...rest] = atob(header.slice(6)).split(":");
    if (u === user && safeEqual(rest.join(":"), password)) return NextResponse.next();
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Fill Ledger"' } });
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"] };
