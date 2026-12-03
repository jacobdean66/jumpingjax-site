import { rentalDatePlusDays, rentalReservedDates } from "../rentals/rental-period";
import { RENTAL_INVENTORY_BLOCKING_STATUSES } from "./rental-lifecycle";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_ROWS = 500;
const validDate = (value: unknown): value is string => typeof value === "string" && /^20\d\d-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value + "T12:00:00Z")) && new Date(value + "T12:00:00Z").toISOString().slice(0, 10) === value;
const validSlug = (value: unknown): value is string => typeof value === "string" && value.length <= 80 && SLUG.test(value);

export function parseBatchRentalRequest(params: URLSearchParams) {
  if ([...params.keys()].some(key => !["rental_items", "date"].includes(key)) ||
      params.getAll("rental_items").length !== 1 || params.getAll("date").length !== 1)
    throw Error("A bounded rental_items list and one date are required");
  const slugs = (params.get("rental_items") ?? "").split(",");
  const date = params.get("date");
  if (!validDate(date) || slugs.length < 1 || slugs.length > 32 || slugs.some(slug => !validSlug(slug)) || new Set(slugs).size !== slugs.length)
    throw Error("A bounded rental_items list and one date are required");
  return { slugs, date };
}

type BatchInput = { slugs: string[]; date: string; window: { start: string; end: string }; tenantId?: string };
type ReadInput = { from: string; to: string; statuses: typeof RENTAL_INVENTORY_BLOCKING_STATUSES; limit: number };
type Dependencies = { loadRows: (input: ReadInput) => Promise<unknown>; loadApprovedSlugs: () => Promise<string[]>; clock?: () => number };

/** One canonical inventory-hold projection for up to 32 publicly approved rentals. No customer fields returned. */
export async function readBatchRentalHolds(input: BatchInput, { loadRows, loadApprovedSlugs, clock = Date.now }: Dependencies) {
  if (!input || Object.keys(input).some(key => !["slugs", "date", "window", "tenantId"].includes(key)) ||
      input.tenantId !== undefined && input.tenantId !== "jumping-jax" || !validDate(input.date) ||
      !validDate(input.window?.start) || !validDate(input.window?.end) ||
      input.date < input.window.start || input.date > input.window.end ||
      !Array.isArray(input.slugs) || input.slugs.length < 1 || input.slugs.length > 32 ||
      input.slugs.some(slug => !validSlug(slug)) || new Set(input.slugs).size !== input.slugs.length)
    throw Error("Invalid batch rental date or scope");
  const approved = await loadApprovedSlugs();
  if (!Array.isArray(approved) || approved.length > 200 || approved.some(slug => !validSlug(slug)) ||
      input.slugs.some(slug => !approved.includes(slug))) throw Error("A valid public rental is required");
  // The canonical rentalReservedDates clamps at 30 days. Include the preceding
  // 29 dates so multi-day primary and cart-item holds cannot be missed.
  const from = rentalDatePlusDays(input.date, -29);
  const loaded = await loadRows({ from, to: input.date, statuses: RENTAL_INVENTORY_BLOCKING_STATUSES, limit: MAX_ROWS + 1 });
  const result = loaded as { rows?: unknown; count?: unknown } | null;
  const rows = result?.rows;
  // PostgREST may cap a response below our requested limit. Only its exact
  // count plus a matching row count proves that no active hold was omitted.
  if (!Array.isArray(rows) || !Number.isSafeInteger(result?.count) || (result?.count as number) < 0 ||
      (result?.count as number) > MAX_ROWS || rows.length !== result?.count) throw Error("Batch calendar source is incomplete");
  const held = new Set<string>();
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") throw Error("Batch calendar source is invalid");
    const row = raw as Record<string, unknown>;
    if (!validDate(row.event_date) || row.event_date < from || row.event_date > input.date ||
        !validSlug(row.rental_item) || !RENTAL_INVENTORY_BLOCKING_STATUSES.includes(row.status as typeof RENTAL_INVENTORY_BLOCKING_STATUSES[number]) ||
        row.span_days !== null && (!Number.isSafeInteger(row.span_days) || (row.span_days as number) < 1 || (row.span_days as number) > 30) ||
        row.booking_rental_items !== null && !Array.isArray(row.booking_rental_items)) throw Error("Batch calendar source is invalid");
    const children = row.booking_rental_items === null ? [] : row.booking_rental_items as unknown[];
    if (children.length > 100) throw Error("Batch calendar source is too large");
    const slugs = [row.rental_item];
    for (const child of children) {
      if (!child || typeof child !== "object" || !validSlug((child as Record<string, unknown>).rental_item)) throw Error("Batch calendar cart source is invalid");
      slugs.push((child as { rental_item: string }).rental_item);
    }
    if (rentalReservedDates(row.event_date, Number(row.span_days) || 1).includes(input.date))
      for (const slug of slugs) held.add(slug);
  }
  const observed = clock();
  if (!Number.isSafeInteger(observed)) throw Error("Calendar observation clock unavailable");
  return { schema: 1, tenantId: "jumping-jax", source: "website-rental-holds-batch-v1", date: input.date,
    observedAt: new Date(observed).toISOString(), expiresAt: new Date(observed + 30000).toISOString(),
    availabilityVerified: false, bookingConfirmed: false, error: null,
    items: input.slugs.map(slug => ({ slug, date: input.date, held: held.has(slug) })) };
}
