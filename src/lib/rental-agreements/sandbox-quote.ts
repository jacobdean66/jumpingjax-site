// Read-only sandbox quote for an example cart (Social Media Manager T11).
// It runs the same preparation the checkout runs before saving, with made-up
// customer details, and stops there: no booking, hold, offer use, email or
// availability check. The price is the catalog estimate the checkout would show.
import { randomInt } from "node:crypto";
import { calculateInflatableDiscount, isInflatablePromotionCategory } from "@/lib/rentals/ad-promotion";
import {
  estimateCartGrandTotal, estimateCartRentalSubtotal, estimateRentalDeliveryFee, resolveNewFoamDurationLabel,
  resolveNewRentalDuration,
} from "@/lib/rentals/rental-pricing-text";
import type { prepareRentalBooking } from "./prepare-booking";

// A well-formed personal code that is never looked up, claimed or redeemed.
const SANDBOX_OFFER = "JAX-" + "0".repeat(32);
const NOTE = "Catalog estimate for an example cart. No availability check, hold, booking, offer use or message.";

type Catalog = readonly { slug: string; startingPrice: number; categoryId: string }[];
export type SandboxQuoteDependencies = Readonly<{
  prepare: typeof prepareRentalBooking;
  loadCatalog: () => Promise<Catalog>;
  nextRef?: () => number;
}>;
export type SandboxQuoteReply = Readonly<{ status: number; body: Record<string, unknown> }>;

const fail = (status: number, error: string): SandboxQuoteReply => ({ status, body: { error } });
const cents = (dollars: number) => Math.round(dollars * 100);

export async function sandboxQuote(body: unknown, deps: SandboxQuoteDependencies): Promise<SandboxQuoteReply> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "Send one example cart.");
  const input = body as Record<string, unknown>;
  const allowed = ["items", "duration", "foamDuration", "startTime", "distanceMiles", "promotion"];
  if (Object.keys(input).some(key => !allowed.includes(key))) return fail(400, "Unknown field. Customer details are never accepted here.");
  const { items, duration, foamDuration, startTime, distanceMiles, promotion } = input;
  if (!Array.isArray(items) || items.length < 1 || items.length > 20 ||
      typeof duration !== "string" || !duration.trim() || duration.length > 40 ||
      (foamDuration !== undefined && (typeof foamDuration !== "string" || foamDuration.length > 40)) ||
      (startTime !== undefined && (typeof startTime !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime))) ||
      !(distanceMiles === null || typeof distanceMiles === "number" && Number.isFinite(distanceMiles) && distanceMiles >= 0 && distanceMiles <= 500) ||
      typeof promotion !== "boolean") return fail(400, "Check the items, duration, distance and promotion fields.");
  const cart: { slug: string; quantity: number }[] = [];
  for (const row of items) {
    const item = row as Record<string, unknown> | null;
    if (!item || typeof item !== "object" || Object.keys(item).sort().join() !== "quantity,slug" ||
        typeof item.slug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug) || item.slug.length > 80 ||
        typeof item.quantity !== "number" || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 50 ||
        cart.some(c => c.slug === item.slug)) return fail(400, "List each item once with its slug and a quantity from 1 to 50.");
    cart.push({ slug: item.slug, quantity: item.quantity });
  }

  let catalog: Catalog;
  try { catalog = await deps.loadCatalog(); } catch { return fail(503, "The catalog is unavailable. No quote was produced."); }
  const lines = [];
  for (const { slug, quantity } of cart) {
    const rental = catalog.find(row => row.slug === slug);
    if (!rental) return fail(400, "An item is not in the current catalog.");
    lines.push({ rental_item: slug, quantity, starting_price: rental.startingPrice, eligible: isInflatablePromotionCategory(rental.categoryId) });
  }

  // The checkout refuses a multi-item cart unless the browser's totals equal its
  // own. Work them out with the same exported pricing functions; the checkout
  // preparation below recomputes everything and remains the only source of the price.
  const rows = lines.map(({ rental_item, quantity, starting_price }) => ({ rental_item, quantity, starting_price }));
  const resolved = resolveNewRentalDuration(rows, duration.trim());
  const foam = resolveNewFoamDurationLabel(rows, (foamDuration as string | undefined)?.trim() || duration.trim(), resolved.label);
  const fee = estimateRentalDeliveryFee(distanceMiles as number | null);
  const plainSubtotal = estimateCartRentalSubtotal(rows, resolved.label, resolved.spanDays, foam);
  const plainTotal = estimateCartGrandTotal(rows, resolved.label, resolved.spanDays, fee, foam);
  const saving = promotion ? calculateInflatableDiscount(SANDBOX_OFFER, rows, lines.filter(l => l.eligible).map(l => l.rental_item), resolved.label, resolved.spanDays, foam) : 0;
  const expected = plainSubtotal == null || plainTotal == null ? {} : {
    subtotal: Math.round((plainSubtotal - saving) * 100) / 100, total: Math.round((plainTotal - saving) * 100) / 100,
  };

  const ref = "Q-" + (deps.nextRef ?? (() => randomInt(1, 999_999_999_999)))();
  if (!/^Q-[1-9]\d{0,11}$/.test(ref)) return fail(503, "No quote reference could be issued.");
  let prepared: Awaited<ReturnType<typeof prepareRentalBooking>>;
  try {
    prepared = await deps.prepare({
      rental_items: rows, duration: duration.trim(), ...(foamDuration ? { foam_duration: (foamDuration as string).trim() } : {}),
      distance_miles: distanceMiles, ...(promotion ? { promotion_code: SANDBOX_OFFER } : {}), ...expected,
      // Fixed placeholders. They satisfy the checkout's own validation and are discarded.
      customer_name: "Sandbox Quote", customer_email: "sandbox-quote@example.invalid", customer_phone: "0000000000",
      event_date: "2099-06-06", event_start_time: startTime ?? "12:00", requested_delivery_window: "Decide later",
      event_address: "Sandbox quote, no delivery", setup_surface: "Decide later", setup_access: "Decide later",
      setup_notes: "Sandbox quote", payment_method: "Decide later", idempotency_key: "sandbox-quote",
    }, async () => SANDBOX_OFFER, async () => [...catalog] as never);
  } catch { return fail(503, "The checkout calculation failed. No quote was produced."); }

  if (prepared instanceof Response) {
    if (prepared.status >= 500) return fail(503, "The checkout calculation is unavailable. No quote was produced.");
    let reason = "The checkout refused this cart.";
    try { const text = (await prepared.json())?.error; if (typeof text === "string") reason = text.slice(0, 200); } catch {}
    return { status: 200, body: { ref, rejected: true, reason, note: NOTE } };
  }
  const { total, subtotal, delivery_fee, promotion: applied } = prepared.input;
  const amount = cents(total ?? NaN);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 9_999_999_999) return fail(503, "The checkout returned no usable total.");
  return { status: 200, body: {
    ref, cents: amount, subtotalCents: cents(subtotal ?? 0), deliveryFeeCents: cents(delivery_fee ?? 0),
    discountCents: cents(applied?.discount ?? 0), promotionSimulated: promotion,
    duration: prepared.input.durationLabel, note: NOTE,
  } };
}
