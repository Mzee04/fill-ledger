/** A list read from a cursor-paginated endpoint. complete=false means the safety cap stopped it early. */
export interface Paged<T> {
  rows: T[];
  complete: boolean;
}

/** Hard ceiling so a runaway cursor can never hang a page: 500 pages × 100 rows = 50,000 rows. */
export const MAX_PAGES = 500;

/** Follows next_cursor until it runs out, or stops at maxPages and reports complete=false. */
export async function paginate<T>(
  fetchPage: (cursor: string | null) => Promise<{ data?: T[] | null; pagination?: { next_cursor?: string | null } | null }>,
  maxPages = MAX_PAGES,
): Promise<Paged<T>> {
  const rows: T[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  for (let page = 0; page < maxPages; page++) {
    const body = await fetchPage(cursor);
    rows.push(...(body.data ?? []));
    cursor = body.pagination?.next_cursor ?? null;
    if (!cursor) return { rows, complete: true };
    // A cursor that repeats would loop forever; treat it as an incomplete read.
    if (seen.has(cursor)) return { rows, complete: false };
    seen.add(cursor);
  }
  return { rows, complete: false };
}

/** Runs fn over items with at most `limit` calls in flight, keeping input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return out;
}
