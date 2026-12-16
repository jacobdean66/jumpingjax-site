import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const bookingRoute = readFileSync(
  new URL("../../app/api/book/route.ts", import.meta.url),
  "utf8",
) + readFileSync(new URL("../rental-agreements/prepare-booking.ts", import.meta.url), "utf8");
const availabilityRoute = readFileSync(
  new URL("../../app/api/unavailable-dates/route.ts", import.meta.url),
  "utf8",
);

test("rental API resolves every item from the server catalog and rejects duplicates", () => {
  assert.match(bookingRoute, /catalog\.find\(row => row.slug === slug.trim\(\)\)/);
  assert.match(bookingRoute, /new Set\(normalizedRentalItems\.map/);
  assert.match(bookingRoute, /normalizedRentalItems\.length !== requestedRentalItems\.length/);
});

test("client monetary projections are never authoritative", () => {
  for (const clientField of ["delivery_fee", "mileage_fee"]) {
    assert.doesNotMatch(bookingRoute, new RegExp(`body\\.${clientField}`));
  }
  assert.match(bookingRoute, /body.total !== total \|\| body.subtotal !== subtotal/);
  assert.match(bookingRoute, /estimateCartRentalSubtotal/);
  assert.match(bookingRoute, /estimateCartGrandTotal/);
  assert.match(bookingRoute, /estimateRentalDeliveryFee/);
});

test("server resolves foam duration independently for mixed rental carts", () => {
  assert.match(bookingRoute, /body\.foam_duration/);
  assert.match(bookingRoute, /resolveNewFoamDurationLabel/);
  assert.match(bookingRoute, /foamDurationLabel/);
});

test("availability includes secondary cart items and fails closed", () => {
  assert.match(availabilityRoute, /rpc\("rental_stock_window"/);
  const migration = readFileSync(new URL("../../../supabase/migrations/20261216184500_rental_quantities.sql",import.meta.url),"utf8");
  assert.match(migration,/left join public.booking_rental_items i on i.booking_id=b.id/);
  assert.match(migration,/coalesce\(i.quantity,1\)/);
  assert.match(availabilityRoute, /status: 503/);
  assert.doesNotMatch(availabilityRoute, /test: "NEW_DEPLOY"/);
});
