import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  phone,
  email,
  conflicts,
  session,
  edit,
  waiting,
  metrics,
  type Call,
  type Booking,
} from "./model.ts";
import { createDesk } from "../../../../tools/receptionist-desk/connector.mjs";

test("identity candidates stay separate and blank input is never a search", () => {
  assert.equal(phone("+1 (202) 555-0182"), "2025550182");
  assert.equal(phone("blocked"), null);
  assert.equal(
    email(" Customer+Event@Example.com "),
    "customer+event@example.com",
  );
  assert.equal(
    edit.safeParse({ type: "memory", phone: "", email: "" }).success,
    false,
  );
  assert.equal(
    conflicts([
      { name: "One", phone: "2025550182" },
      { name: "Two", phone: "2025550182" },
    ]),
    true,
  );
  assert.equal(
    conflicts([{ email: "other@example.com" }], null, "name@example.com"),
    true,
  );
  assert.equal(conflicts([{ name: "One" }, { name: "ONE" }]), false);
});
test("reject payment credentials, extra event fields, and invalid tasks", () => {
  const v = { type: "add", name: "Test", address: "", phone: "2025550182" };
  for (const summary of ["4111 1111 1111 1111", "CVV 111", "security code 100"])
    assert.equal(edit.safeParse({ ...v, summary }).success, false);
  assert.equal(
    edit.safeParse({ ...v, summary: "Call tomorrow", token: "secret" }).success,
    false,
  );
  assert.equal(
    edit.safeParse({ ...v, summary: "Call tomorrow" }).success,
    true,
  );
});
test("lost calls require review and linked revenue counts each confirmed booking once", () => {
  const call = {
    phase: "live",
    seen: new Date(0).toISOString(),
    task: {},
    booking_id: "9",
    kind: "rental",
  } as Call;
  assert.equal(waiting(call, 91000), true);
  assert.equal(waiting({ ...call, task: { state: "done" } }, 91000), false);
  const booking = {
    id: "9",
    kind: "rental",
    status: "approved",
    total: 100,
    paid: 5000,
  } as Booking;
  assert.deepEqual(metrics([call, call], [booking]), {
    value: 10000,
    confirmed: 1,
    paid: 5000,
    quotes: 0,
  });
  assert.equal(
    metrics([call], [{ ...booking, status: "pending", paid: null }]).paid,
    null,
  );
  assert.equal(
    metrics([call], [{ ...booking, status: "pending" }]).confirmed,
    0,
  );
});
test("signed phone lifecycle scopes transfers, excludes raw speech and only observes accepted fields", async () => {
  const key = "ab".repeat(32),
    scope = { tenantId: "jumping-jax", callId: "demo" };
  const events: Call[] = [];
  let transfers = 0,
    acks = 0;
  const desk = createDesk({
    origin: "https://example.com",
    key,
    callingNumber: () => "+12025550182",
    transfer: async () => {
      transfers++;
      return { accepted: true };
    },
    send: async (
      _: URL,
      init: { body: string; headers: Record<string, string> },
    ) => {
      const t = init.headers["x-desk-time"];
      assert.equal(
        init.headers["x-desk-signature"],
        createHmac("sha256", Buffer.from(key, "hex"))
          .update(t + "." + init.body)
          .digest("hex"),
      );
      const body = JSON.parse(init.body);
      if (body.type === "event") events.push(session.parse(body.event) as Call);
      if (body.type === "poll")
        return Response.json({
          commands: [
            { action: "transfer", id: "cmd", session_id: events[0].id },
          ],
        });
      if (body.type === "ack") acks++;
      return Response.json({ accepted: true });
    },
  });
  await desk.start({ ...scope, tenantId: "other" });
  assert.equal(events.length, 0);
  await desk.start(scope);
  await desk.turn(scope, "arbitrary sensitive speech");
  await desk.receipt(
    { ...scope, key: "customerEmail", value: "demo@example.com" },
    { stage: "rejected" },
  );
  assert.equal(events.length, 2);
  await desk.receipt(
    { ...scope, key: "customerEmail", value: "demo@example.com" },
    { revision: 1, stage: "collecting" },
  );
  assert.equal(events.at(-1)?.email, "demo@example.com");
  await desk.poll();
  await desk.poll();
  assert.equal(transfers, 1);
  assert.equal(acks, 1);
  await desk.callback(scope);
  await desk.end(scope);
  await desk.turn(scope, "party");
  assert.equal(events.at(-1)?.phase, "callback");
  assert.equal(
    JSON.stringify(events).includes("arbitrary sensitive speech"),
    false,
  );
});

import { cardResult } from "./model.ts";
test("card projection only accepts a masked display and internal admin link", () => {
  const card = {
    id: "demo",
    name: "Example",
    href: "/admin/customers/demo",
    brand: "Example",
    last4: "0123",
  };
  assert.equal(cardResult.parse([card])[0].paymentLabel, "Example •••• 0123");
  for (const change of [
    { token: "demo" },
    { last4: "012345" },
    { href: "https://example.com" },
    { href: "/admin/../redirect" },
  ]) {
    assert.equal(cardResult.safeParse([{ ...card, ...change }]).success, false);
  }
});
