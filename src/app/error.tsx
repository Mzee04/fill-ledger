"use client";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Only the digest is logged; Gateway error text is already redacted server-side.
    console.error("Fill Ledger page error", error.digest ?? "");
  }, [error]);
  return (
    <div className="card" role="alert" style={{ maxWidth: 640 }}>
      <h1 style={{ fontSize: 22 }}>Could not load this page</h1>
      <p>Fill Ledger could not read from True Markets Gateway. Check the API key settings and that the organization token can be minted, then try again.</p>
      {error.digest ? <p className="note mono">Reference: {error.digest}</p> : null}
      <button className="btn primary" type="button" onClick={() => reset()}>
        Try again
      </button>
    </div>
  );
}
