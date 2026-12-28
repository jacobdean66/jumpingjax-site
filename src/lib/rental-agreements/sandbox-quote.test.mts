import assert from "node:assert/strict";
import test from "node:test";
import { RENTALS } from "../../data/rentals";
import { estimateRentalDeliveryFee } from "../rentals/rental-pricing-text";
import { prepareRentalBooking } from "./prepare-booking";
import { sandboxQuote, type SandboxQuoteDependencies } from "./sandbox-quote";

const bounce = RENTALS.find(r => r.categoryId === "bounce-houses")!;
const other = RENTALS.find(r => r.categoryId === "bounce-houses" && r.slug !== bounce.slug)!;
const foam = RENTALS.find(r => r.categoryId === "foam-parties")!;
let prepared = 0, counter = 0;
const deps: SandboxQuoteDependencies = {
  prepare: (...args) => { prepared++; return prepareRentalBooking(...args); },
  loadCatalog: async () => RENTALS,
  nextRef: () => 4100 + ++counter,
};
const cart = (extra: Record<string, unknown> = {}) => ({ items: [{ slug: bounce.slug, quantity: 1 }], duration: "One Day", distanceMiles: 0, promotion: false, ...extra });
// What Command Center's quoteRun accepts from a quoting source.
const accepted = (r: Record<string, unknown>) => typeof r.ref === "string" && /^Q-[1-9]\d{0,11}$/.test(r.ref) &&
  (r.rejected === true ? r.cents === undefined : r.rejected === undefined && Number.isSafeInteger(r.cents) && (r.cents as number) >= 0);

test("prices an example cart with the checkout's own calculation and saves nothing", async t => {
  const calls: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (...args: unknown[]) => { calls.push(args); throw Error("network forbidden"); });
  const saved = process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const plain = await sandboxQuote(cart(), deps);
    assert.equal(plain.status, 200);
    assert.ok(accepted(plain.body));
    assert.equal(plain.body.cents, Math.round((bounce.startingPrice + estimateRentalDeliveryFee(0)) * 100));
    assert.equal(plain.body.discountCents, 0);
    assert.match(String(plain.body.note), /No availability check, hold, booking/);

    const offer = await sandboxQuote(cart({ promotion: true }), deps);
    assert.ok(accepted(offer.body));
    assert.equal(offer.body.discountCents, Math.round(bounce.startingPrice * 15));
    assert.equal(offer.body.cents, (plain.body.cents as number) - (offer.body.discountCents as number));
    assert.equal(offer.body.deliveryFeeCents, plain.body.deliveryFeeCents);
    assert.equal(offer.body.promotionSimulated, true);

    const far = await sandboxQuote(cart({ distanceMiles: 28 }), deps);
    assert.equal((far.body.cents as number) - (plain.body.cents as number), Math.round((estimateRentalDeliveryFee(28) - estimateRentalDeliveryFee(0)) * 100));
    assert.ok((far.body.cents as number) > (plain.body.cents as number));

    const several = await sandboxQuote(cart({ items: [{ slug: bounce.slug, quantity: 2 }, { slug: other.slug, quantity: 1 }], promotion: true }), deps);
    assert.equal(several.status, 200);
    assert.ok(accepted(several.body), JSON.stringify(several.body));
    const subtotal = bounce.startingPrice * 2 + other.startingPrice;
    assert.equal(several.body.cents, Math.round((subtotal * 0.85 + estimateRentalDeliveryFee(0)) * 100));

    const refs = [plain, offer, far, several].map(r => r.body.ref);
    assert.equal(new Set(refs).size, 4);
    assert.equal(calls.length, 0);
    const text = JSON.stringify([plain, offer, far, several]);
    assert.ok(!/example\.invalid|Sandbox Quote|0000000000|JAX-/.test(text), "placeholder customer details or offer code in the reply");
  } finally { if (saved !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = saved; }
});

test("a cart the checkout refuses comes back as rejected with a reference and no amount", async () => {
  const reply = await sandboxQuote(cart({ items: [{ slug: foam.slug, quantity: 1 }], duration: "not a foam option", startTime: "03:00" }), deps);
  assert.equal(reply.status, 200);
  assert.equal(reply.body.rejected, true);
  assert.equal(reply.body.cents, undefined);
  assert.ok(accepted(reply.body));
  assert.equal(typeof reply.body.reason, "string");
});

test("refuses customer details, unknown items and malformed carts before any calculation", async () => {
  const before = prepared;
  for (const bad of [null, [], "x", cart({ customer_email: "a@example.invalid" }), cart({ total: 1 }), cart({ promotion: "yes" }),
    cart({ promotion_code: "GOOGLE15" }), cart({ distanceMiles: -1 }), cart({ distanceMiles: 501 }), cart({ duration: "" }),
    cart({ items: [] }), cart({ items: [{ slug: bounce.slug, quantity: 0 }] }), cart({ items: [{ slug: bounce.slug, quantity: 1, starting_price: 1 }] }),
    cart({ items: [{ slug: bounce.slug, quantity: 1 }, { slug: bounce.slug, quantity: 1 }] }), cart({ items: [{ slug: "../x", quantity: 1 }] }),
    cart({ items: [{ slug: "not-in-catalog", quantity: 1 }] }), cart({ items: Array.from({ length: 21 }, (_, n) => ({ slug: "item-" + n, quantity: 1 })) })]) {
    const reply = await sandboxQuote(bad, deps);
    assert.equal(reply.status, 400, JSON.stringify(bad));
    assert.equal(reply.body.ref, undefined);
  }
  assert.equal(prepared, before);
});

test("catalog or calculation failures give no quote", async () => {
  assert.equal((await sandboxQuote(cart(), { ...deps, loadCatalog: async () => { throw Error("down"); } })).status, 503);
  assert.equal((await sandboxQuote(cart(), { ...deps, prepare: async () => { throw Error("down"); } })).status, 503);
  assert.equal((await sandboxQuote(cart(), { ...deps, prepare: async () => new Response("{}", { status: 503 }) })).status, 503);
  assert.equal((await sandboxQuote(cart(), { ...deps, nextRef: () => 0 })).status, 503);
});

test("the route is owner-only, same-origin and calls nothing that writes", async () => {
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../../app/api/admin/rentals/sandbox-quote/route.ts", import.meta.url), "utf8");
  const lib = readFileSync(new URL("./sandbox-quote.ts", import.meta.url), "utf8");
  assert.match(route, /verifyAdminOwnerAccess\(\)\)\.ok/);
  assert.match(route, /req\.headers\.get\("origin"\) !== req\.nextUrl\.origin/);
  assert.ok(!/export async function (GET|PUT|PATCH|DELETE)/.test(route));
  for (const source of [route, lib]) assert.ok(!/insertPendingBooking|createServiceRoleClient|\.rpc\(|sendEmail|resend|validateCustomerOffer|booking-data"/.test(source));
});
