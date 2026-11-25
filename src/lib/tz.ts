/**
 * The report time zone. Defaults to Africa/Lagos (WAT, UTC+1, no daylight saving). Set REPORT_TIMEZONE to
 * any IANA zone; every time, date-range filter and CSV header then uses it and names it.
 */
export const DEFAULT_TZ = "Africa/Lagos";

export function reportTimeZone(): string {
  const tz = process.env.REPORT_TIMEZONE?.trim();
  if (!tz) return DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
}

/** Offset of `tz` from UTC at instant `at`, in minutes (Lagos = +60). */
export function offsetMinutes(tz: string, at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(part);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** "UTC+1", "UTC−5", "UTC+5:30". */
export function utcOffsetLabel(tz: string, at = new Date()): string {
  const o = offsetMinutes(tz, at);
  if (o === 0) return "UTC";
  const h = Math.floor(Math.abs(o) / 60);
  const mm = Math.abs(o) % 60;
  return `UTC${o < 0 ? "−" : "+"}${h}${mm ? `:${String(mm).padStart(2, "0")}` : ""}`;
}

/** Short zone name: "WAT" for Lagos, otherwise what Intl gives (e.g. "EST", "GMT+1"). */
export function tzLabel(tz = reportTimeZone(), at = new Date()): string {
  if (tz === DEFAULT_TZ) return "WAT";
  if (tz === "UTC" || tz === "Etc/UTC") return "UTC";
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? tz;
}

/**
 * UTC milliseconds of a wall-clock time in `tz` on calendar date `ymd` (YYYY-MM-DD). Handles zones with
 * daylight saving by re-checking the offset at the computed instant.
 */
export function zonedTimeToUtc(ymd: string, hms: string, tz: string): number {
  const naive = Date.parse(`${ymd}T${hms}Z`);
  let t = naive - offsetMinutes(tz, new Date(naive)) * 60_000;
  t = naive - offsetMinutes(tz, new Date(t)) * 60_000;
  return t;
}
