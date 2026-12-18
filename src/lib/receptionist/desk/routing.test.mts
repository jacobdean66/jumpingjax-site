import test from "node:test";
import assert from "node:assert/strict";
import { defaults, settings, customerRequest } from "./model.ts";
import {
  createRouting,
  modeAt,
} from "../../../../tools/receptionist-desk/routing.mjs";
import { createDesk } from "../../../../tools/receptionist-desk/connector.mjs";

const scope = { tenantId: "jumping-jax", callId: "demo" };
const question = { ...scope, text: "When do you open?" };
const full = {
  ...defaults,
  mode: "Full service",
  onRequest: true,
  escalate: true,
};
const facts = () => ({ kind: "public-fact", text: "Example hours" });
const normal = () => ({ source: "clarification", text: "Repeat please" });
test("staff profiles normalize contacts, reject credentials and enforce revision pairs", () => {
  const data = {
    name: "Morgan",
    phone: "+1 (202) 555-0112",
    email: "DEMO@example.com",
    address: "",
    preference: "Phone",
    notes: "",
  };
  const input = { type: "save", profile: data, distinct: false };
  assert.deepEqual(customerRequest.parse(input).profile, {
    ...data,
    phone: "2025550112",
    email: "demo@example.com",
  });
  for (const change of [
    { phone: "invalid" },
    { email: "@" },
    { phone: "" },
    { notes: "4111111111111111" },
    { token: "token" },
  ]) {
    assert.equal(
      customerRequest.safeParse({ ...input, profile: { ...data, ...change } })
        .success,
      false,
    );
  }
  assert.equal(
    customerRequest.safeParse({ ...input, revision: 1 }).success,
    false,
  );
});
test("Eastern schedule uses weekday, daylight savings, overnight and end-exclusive boundaries", () => {
  const s = { ...full, schedule: true, days: ["Mon"] };
  for (const date of ["2026-12-14T14:00Z", "2026-06-15T13:00Z"])
    assert.equal(modeAt(s, Date.parse(date)), "Full service");
  for (const date of [
    "2026-12-14T13:59Z",
    "2026-06-15T21:00Z",
    "2026-12-13T15:00Z",
  ])
    assert.equal(modeAt(s, Date.parse(date)), "Enquiries only");
  assert.equal(
    modeAt(
      { ...s, open: "20:00", close: "03:00" },
      Date.parse("2026-12-15T06:00Z"),
    ),
    "Full service",
  );
  assert.equal(settings.safeParse({ ...s, close: s.open }).success, false);
});
test("enquiries and stale settings bypass transactional responder; active calls keep their initial mode", async () => {
  let time = 0;
  const r = createRouting({ now: () => time, information: facts });
  r.start(scope);
  r.applySettings(full);
  assert.equal((await r.respond(question, normal)).source, "public-fact");
  r.end(scope);
  r.start(scope);
  assert.equal((await r.respond(question, normal)).source, "clarification");
  time = 61000;
  assert.equal((await r.respond(question, normal)).source, "public-fact");
});
test("one-shot guidance is scoped, bilingual, expires and cannot be supplied as speech", async () => {
  let t = 0;
  const r = createRouting({ now: () => t, information: facts });
  r.applySettings(full);
  r.start(scope);
  assert.equal(
    r.guidance({ ...scope, tenantId: "other" }, "date").accepted,
    false,
  );
  assert.equal(r.guidance(scope, "read out this private text").accepted, false);
  assert.ok(r.guidance(scope, "date").accepted);
  assert.equal(r.guidance(scope, "verify").accepted, false);
  assert.match(
    (await r.respond({ ...question, language: "es" }, normal)).text,
    /fecha/,
  );
  assert.equal((await r.respond(question, normal)).source, "clarification");
  r.guidance(scope, "callback");
  t = 31000;
  assert.equal(
    (await r.respond(question, () => ({ source: "other" }))).source,
    "other",
  );
  assert.equal(r.outcome(scope), null);
  r.end(scope);
  assert.equal(r.guidance(scope, "date").accepted, false);
});
test("immediate handoff, direct requests and repeated confusion route once, failed transfers leave work for staff", async () => {
  for (const mode of ["Human routing", "direct", "clarify"]) {
    let count = 0;
    const r = createRouting({
      information: facts,
      transfer: async () => {
        count++;
        throw Error("offline");
      },
    });
    r.applySettings(mode === "Human routing" ? { ...full, mode } : full);
    r.start(scope);
    if (mode === "direct")
      await r.respond({ ...scope, text: "Can I talk to a manager?" }, normal);
    if (mode === "clarify") {
      await r.respond(question, normal);
      assert.equal(count, 0);
      await r.respond(question, normal);
    }
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(count, 1);
    assert.equal(r.outcome(scope)?.phase, "manager");
    assert.equal((await r.transfer(scope)).accepted, false);
    assert.match(r.outcome(scope)?.summary, /unavailable/);
    r.end(scope);
  }
});
test("connector applies a saved revision, queues guidance once, and sends the staff outcome on hangup", async () => {
  let event, ack, applied;
  const r = createRouting({
    information: facts,
    transfer: async () => ({ accepted: true }),
  });
  const desk = createDesk({
    ...r,
    key: "ab".repeat(32),
    origin: "https://example.com",
    callingNumber: () => null,
    send: async (_: URL, req: { body: string }) => {
      const v = JSON.parse(req.body);
      if (v.type === "poll") {
        applied = v.applied;
        return Response.json({
          settings: full,
          revision: 2,
          commands: event
            ? [
                {
                  id: "one",
                  action: "guidance",
                  detail: "callback",
                  session_id: event.id,
                },
              ]
            : [],
        });
      }
      if (v.type === "event") event = v.event;
      if (v.type === "ack") ack = v.result;
      return Response.json({ accepted: true });
    },
  });
  await desk.poll();
  r.start(scope);
  await desk.start(scope);
  await desk.poll();
  assert.equal(applied, 2);
  assert.equal(ack, "accepted");
  assert.match((await r.respond(question, normal)).text, /call you back/);
  await desk.end(scope);
  r.end(scope);
  assert.equal(event.phase, "review");
  assert.equal(desk.hasCalls(), false);
});

test("owner policy cannot bypass disabled or out-of-hours transfers; staff can request one", async () => {
  const t = Date.parse("2026-12-13T15:00Z");
  let count = 0;
  const r = createRouting({
    now: () => t,
    information: facts,
    transfer: async () => {
      count++;
      return { accepted: true };
    },
  });
  for (const config of [
    { ...full, onRequest: false },
    { ...full, schedule: true, days: ["Mon"], afterHours: "Full service" },
  ]) {
    r.applySettings(config);
    r.start(scope);
    assert.equal((await r.callerTransfer(scope)).accepted, false);
    await r.respond({ ...scope, text: "Can I talk to a manager?" }, normal);
    assert.equal(count, 0);
    r.end(scope);
  }
  r.start(scope);
  assert.ok((await r.transfer(scope)).accepted);
  assert.equal(count, 1);
});
test("expired guidance can be replaced even when there has been no caller speech", () => {
  let t = 0;
  const r = createRouting({ now: () => t, information: facts });
  r.applySettings(full);
  r.start(scope);
  assert.ok(r.guidance(scope, "date").accepted);
  t = 31000;
  assert.ok(r.guidance(scope, "verify").accepted);
});
test("actual signed website receipt fields link rentals and parties through hangup", async () => {
  for (const [id, status, kind, phase] of [
    ["123", "pending", "rental", "pending"],
    ["3d62c7e5-218b-4a80-bd41-b23064008226", "confirmed", "facility", "booked"],
  ]) {
    let last;
    const d = createDesk({
      origin: "https://example.com",
      key: "ab".repeat(32),
      callingNumber: () => null,
      send: async (_: URL, req: { body: string }) => {
        last = JSON.parse(req.body).event;
        return Response.json({ accepted: true });
      },
    });
    await d.start(scope);
    await d.receipt(scope, {
      stage: "submitted_pending_confirmation",
      websiteBookingId: id,
      websiteStatus: status,
    });
    await d.turn(scope, "website-party-form");
    await d.end(scope);
    assert.equal(last.kind, kind);
    assert.equal(last.booking_id, id);
    assert.equal(last.phase, phase);
  }
});
