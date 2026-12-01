import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "./route";

const token = "t".repeat(48);
const body = JSON.stringify({ mode: "owner_pending_intent", request: {
  conversationRef: "synthetic-receptionist-booking-001", revision: 1,
  services: [{ kind: "rental", date: "2026-12-05", startMinutes: 720, durationMinutes: 240,
    itemRefs: ["18-ft-basic-waterslide"], locationRef: "synthetic-location-ref", distanceMiles: 12 }],
} });
const request = (authorization?: string) => new Request("https://example.test/api/internal/receptionist/booking-stage", {
  method: "POST", headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: authorization } : {}) }, body,
});

test("unconfigured and wrong-purpose credentials fail before any booking read", async () => {
  const previous = process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN;
  try {
    delete process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN;
    assert.equal((await POST(request())).status, 503);
    process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN = token;
    assert.equal((await POST(request("Bearer " + "x".repeat(48)))).status, 401);
  } finally {
    if (previous === undefined) delete process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN;
    else process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN = previous;
  }
});

test("valid service credential cannot persist while feature flag is off", async () => {
  const previousToken = process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN;
  const previousFlag = process.env.RECEPTIONIST_BOOKING_STAGE_ENABLED;
  try {
    process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN = token;
    delete process.env.RECEPTIONIST_BOOKING_STAGE_ENABLED;
    const response = await POST(request("Bearer " + token));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).ok, false);
  } finally {
    if (previousToken === undefined) delete process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN;
    else process.env.RECEPTIONIST_BOOKING_STAGE_TOKEN = previousToken;
    if (previousFlag === undefined) delete process.env.RECEPTIONIST_BOOKING_STAGE_ENABLED;
    else process.env.RECEPTIONIST_BOOKING_STAGE_ENABLED = previousFlag;
  }
});
