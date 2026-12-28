import type { SocialOAuthSessionRow } from "./social-oauth-service";

// Normalize PostgreSQL timestamps to sortable UTC keys. Date alone discards
// microseconds, which could collapse distinct logins into a false tie.
function instant(value: string): string | null {
  const match = typeof value === "string" &&
    /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,6}))?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.exec(value);
  if (!match) return null;
  const day = Date.parse(match[1] + "T00:00:00Z");
  const millis = Date.parse(value);
  if (!Number.isFinite(day) || !Number.isFinite(millis) ||
      new Date(day).toISOString().slice(0, 10) !== match[1]) return null;
  return new Date(millis).toISOString().slice(0, 19) + (match[3] ?? "").padEnd(6, "0");
}

/** Select one unequivocal latest connected Meta login per target. */
export function selectMetaSessions(rows: readonly SocialOAuthSessionRow[], truncated = false) {
  const selected = new Map<string, SocialOAuthSessionRow>();
  const ambiguous = new Set<string>();
  const latest = new Map<string, string>();
  const invalid = new Set<string>();
  // The persistence reader orders the complete page by descending timestamp.
  // A row at an incomplete page boundary may have an unseen equal-time peer.
  const boundary = truncated && rows.length ? instant(rows[rows.length - 1].updated_at) : null;

  for (const row of rows) {
    if (row.provider !== "meta" || row.lifecycle_state !== "connected") continue;
    const target = row.publication_target_id;
    const time = instant(row.updated_at);
    if (!time || !target?.trim() || (truncated && !boundary)) {
      invalid.add(target);
      continue;
    }
    const previous = latest.get(target);
    if (previous && time < previous) continue;
    latest.set(target, time);
    if (time === previous || (boundary && time <= boundary) || !row.session_id?.trim()) {
      selected.delete(target);
      ambiguous.add(target);
    } else {
      selected.set(target, row);
      ambiguous.delete(target);
    }
  }
  for (const target of invalid) {
    selected.delete(target);
    ambiguous.add(target);
  }
  return { selected, ambiguous };
}
