"use client";
import { useState } from "react";

export function CopyLink({ path, label = "Copy share link" }: { path: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  return (
    <button
      type="button"
      className="btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
          setState("copied");
        } catch {
          setState("error");
        }
        setTimeout(() => setState("idle"), 2500);
      }}
    >
      {state === "copied" ? "Link copied" : state === "error" ? "Copy failed" : label}
      <span className="sr-only" aria-live="polite" style={{ position: "absolute", left: -9999 }}>
        {state === "copied" ? "Share link copied to clipboard" : ""}
      </span>
    </button>
  );
}
