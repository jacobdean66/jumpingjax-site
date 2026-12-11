import assert from "node:assert/strict";
import test from "node:test";
import { handleReceptionistBookingStage, type ReceptionistBookingStageDependencies } from "./receptionist-booking-stage-handler";
import { parseCompositeBookingRequest } from "./composite-booking-request";
import { buildStagedCompositeBookingIntent } from "./composite-booking-intent";

const fixture = {
  conversationRef: "synthetic-receptionist-booking-001", revision: 1,
  services: [{ kind: "rental", date: "2026-12-05", startMinutes: 720, durationMinutes: 240,
    itemRefs: ["18-ft-basic-waterslide"], locationRef: "synthetic-location-ref", distanceMiles: 12 }],
};
const request = (mode: string, body: unknown = fixture) => new Request("https://example.test/api/internal/receptionist/booking-stage", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, request: body }),
});

function setup(overrides: Partial<ReceptionistBookingStageDependencies> = {}) {
  const calls = { availability: 0, persist: 0 };
  const deps: ReceptionistBookingStageDependencies = {
    authorized: () => true, parse: parseCompositeBookingRequest,
    loadBlocks: async () => { calls.availability++; return []; },
    build: buildStagedCompositeBookingIntent,
    persist: async (intent, ownerId) => { calls.persist++; assert.equal(ownerId, "fixture-owner"); return intent; },
    pendingIntentEnabled: false, ownerId: null, ...overrides,
  };
  return { deps, calls };
}

test("synthetic receptionist preview checks live conflicts but never persists", async () => {
  const { deps, calls } = setup();
  const response = await handleReceptionistBookingStage(request("synthetic_preview"), deps);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(calls, { availability: 1, persist: 0 });
  assert.equal(body.persisted, false);
  assert.equal(body.approvalRequired, true);
  for (const field of ["bookingWrites", "externalCalendarWrites", "customerMessages", "paymentWrites", "aiInvocations"]) assert.equal(body[field], 0);
  assert.equal(JSON.stringify(body).includes(fixture.conversationRef), false);
});

test("pending-intent mode is disabled before any availability or persistence call", async () => {
  const { deps, calls } = setup();
  const response = await handleReceptionistBookingStage(request("owner_pending_intent"), deps);
  assert.equal(response.status, 403);
  assert.deepEqual(calls, { availability: 0, persist: 0 });
});

test("purpose-scoped pending-intent mode stages only an approval intent when enabled", async () => {
  const { deps, calls } = setup({ pendingIntentEnabled: true, ownerId: "fixture-owner" });
  const response = await handleReceptionistBookingStage(request("owner_pending_intent"), deps);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(calls, { availability: 1, persist: 1 });
  assert.equal(body.intent.status, "pending_owner_approval");
  assert.equal(body.bookingWrites, 0);
  assert.equal(body.customerMessages, 0);
  assert.equal(JSON.stringify(body).includes(fixture.conversationRef), false);
});

test("auth, malformed input and availability conflict fail closed", async () => {
  const denied = setup({ authorized: () => false });
  assert.equal((await handleReceptionistBookingStage(request("synthetic_preview"), denied.deps)).status, 401);
  assert.deepEqual(denied.calls, { availability: 0, persist: 0 });
  const invalid = setup();
  assert.equal((await handleReceptionistBookingStage(request("synthetic_preview", { ...fixture, services: [] }), invalid.deps)).status, 400);
  assert.deepEqual(invalid.calls, { availability: 0, persist: 0 });
  const conflict = setup({ loadBlocks: async () => [{ resourceRef: "rental:18-ft-basic-waterslide", date: "2026-12-05", startMinutes: 0, endMinutes: 1439 }] });
  assert.equal((await handleReceptionistBookingStage(request("synthetic_preview"), conflict.deps)).status, 409);
  assert.equal(conflict.calls.persist, 0);
});

test("oversized body is rejected before availability or persistence", async () => {
  const { deps, calls } = setup();
  const large = request("synthetic_preview", { ...fixture, conversationRef: "x".repeat(9000) });
  const response = await handleReceptionistBookingStage(large, deps);
  assert.equal(response.status, 413);
  assert.deepEqual(calls, { availability: 0, persist: 0 });
});
