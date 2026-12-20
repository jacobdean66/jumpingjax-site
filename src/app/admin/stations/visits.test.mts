import test from "node:test";
import assert from "node:assert/strict";
import { recordVisit, stationLabel } from "./visits";

test("two tabs can keep separate trails through the same nested page", () => {
  const first: string[] = [], second: string[] = [];
  for (const stack of [first, second]) {
    for (const path of ["/admin", "/admin/inventory", "/admin/inventory/example?view=detail#edit", "/admin/inventory/example?view=detail#edit"]) {
      recordVisit(stack, new URL(path, "https://example.test"));
    }
  }
  first.pop();
  assert.equal(first.at(-1), "/admin/inventory");
  assert.equal(second.at(-1), "/admin/inventory/example?view=detail#edit");
  assert.equal(second.length, 3);
  recordVisit(first, new URL("https://example.test/api/admin/session"));
  assert.equal(first.length, 2);
});

test("labels name the section without copying customer or booking IDs", () => {
  assert.equal(stationLabel("/admin"), "Front Desk");
  assert.equal(stationLabel("/admin/facility/example"), "Parties");
  assert.equal(stationLabel("/admin/check-in"), "Check-in");
  assert.equal(stationLabel("/admin/customers/example"), "Customers");
  assert.equal(stationLabel("/admin/front-desk/invitations"), "Invitations");
});
