import type { Metadata, Viewport } from "next";
import { reportTimeZone, tzLabel, utcOffsetLabel } from "@/lib/tz";
import Link from "next/link";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Logo } from "@/components/Logo";
import { ModeBanner } from "@/components/ModeBanner";
import { provenance } from "@/lib/data/source";

export const metadata: Metadata = {
  title: { default: "Fill Ledger", template: "%s · Fill Ledger" },
  description: "Client statements and execution (slippage) audits for fintechs on True Markets Gateway.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f1b2d" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const p = await provenance();
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand" aria-label="Fill Ledger home">
              <Logo />
              <span>
                Fill Ledger <small>on True Markets Gateway</small>
              </span>
            </Link>
            <Nav />
          </div>
        </header>
        <ModeBanner p={p} />
        <main id="main">{children}</main>
        <footer className="footer">
          Fill Ledger reads the True Markets Gateway API with your organization key on the server. It never signs or places trades. Times are shown in {tzLabel()} (
          {utcOffsetLabel(reportTimeZone())}).
        </footer>
      </body>
    </html>
  );
}
