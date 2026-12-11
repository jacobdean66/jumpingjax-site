import assert from "node:assert/strict";
import test from "node:test";
import { handleCompositeBookingStage, type CompositeBookingStageDependencies } from "./composite-booking-stage-handler";
import { parseCompositeBookingRequest } from "./composite-booking-request";
import { buildStagedCompositeBookingIntent } from "./composite-booking-intent";

const fixture = {
  conversationRef: "synthetic-booking-intent-001",
  revision: 1,
  services: [{ kind: "rental", date: "2026-12-05", startMinutes: 720, durationMinutes: 240, itemRefs: ["18-ft-basic-waterslide"], locationRef: "synthetic-location-ref", distanceMiles: 12 }],
};

function request(body: unknown = fixture) {
  return new Request("https://example.test/api/admin/agents/composite-booking-stage", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

function dependencies(overrides: Partial<CompositeBookingStageDependencies> = {}) {
  const calls = { availability: 0, persist: 0 };
  const deps: CompositeBookingStageDependencies = {
    verify: async () => ({ ok: true, identity: { id: "fixture-owner" } }),
    guard: () => null,
    parse: parseCompositeBookingRequest,
    loadBlocks: async () => { calls.availability++; return []; },
    build: buildStagedCompositeBookingIntent,
    persist: async (intent, ownerId) => { calls.persist++; assert.equal(ownerId, "fixture-owner"); return intent; },
    ...overrides,
  };
  return { deps, calls };
}

test("owner-scoped synthetic request stages a redacted intent with zero external effects", async () => {
  const { deps, calls } = dependencies();
  const response = await handleCompositeBookingStage(request(), deps);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.intent.status, "pending_owner_approval");
  assert.equal(result.approvalRequired, true);
  for (const field of ["bookingWrites", "externalCalendarWrites", "customerMessages", "paymentWrites", "aiInvocations"]) assert.equal(result[field], 0);
  assert.equal(calls.availability, 1);
  assert.equal(calls.persist, 1);
  assert.equal(JSON.stringify(result).includes(fixture.conversationRef), false);
});

test("denied owner, rejected request and invalid input never read availability or persist", async () => {
  for (const [overrides, body, status] of [
    [{ verify: async () => ({ ok: false as const }) }, fixture, 401],
    [{ guard: () => Response.json({ error: "CSRF" }, { status: 403 }) }, fixture, 403],
    [{}, { ...fixture, services: [] }, 400],
  ] as const) {
    const { deps, calls } = dependencies(overrides);
    const response = await handleCompositeBookingStage(request(body), deps);
    assert.equal(response.status, status);
    assert.deepEqual(calls, { availability: 0, persist: 0 });
  }
});

test("availability conflicts and persistence failures fail closed", async () => {
  const conflict = dependencies({ loadBlocks: async () => [{ resourceRef: "rental:18-ft-basic-waterslide", date: "2026-12-05", startMinutes: 0, endMinutes: 1439 }] });
  const response = await handleCompositeBookingStage(request(), conflict.deps);
  assert.equal(response.status, 409);
  assert.equal(conflict.calls.persist, 0);

  const failed = dependencies({ persist: async () => { throw Error("private store unavailable"); } });
  const failedResponse = await handleCompositeBookingStage(request(), failed.deps);
  assert.equal(failedResponse.status, 503);
  assert.equal((await failedResponse.json()).ok, false);
});
