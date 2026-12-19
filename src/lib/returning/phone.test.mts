import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign, randomUUID } from "node:crypto";
import { check, changes, hashPin, pin } from "./phone.ts";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-key".repeat(4);
test("phone edit commands are short-lived and scoped", () => {
  const pair = generateKeyPairSync("ed25519"),
    key = pair.publicKey.export({ format: "pem", type: "spki" }).toString();
  function issue(x: object) {
    const payload = JSON.stringify({
      action: "verify",
      tenant: "jumping-jax",
      tool: "booking.phone.edit.v1",
      expires: 13000,
      nonce: randomUUID(),
      call: "b".repeat(64),
      code: "0012",
      ...x,
    });
    return {
      payload,
      signature: sign(null, Buffer.from(payload), pair.privateKey).toString(
        "base64url",
      ),
    };
  }
  assert.equal(check(issue({}), 1000, key).action, "verify");
  assert.throws(() => check(issue({}), 13000, key));
  assert.throws(() => check(issue({}), 1000));
  for (const x of [
    { code: "12345678" },
    { email: "someone@example.org" },
    { action: "commit" },
    { tool: "booking.return.read.v1" },
    { price: 0 },
  ])
    assert.throws(() => check(issue(x), 1000, key));
  assert.match(pin(), /^\d{4}$/);
  assert.notEqual(hashPin("a", "0012"), hashPin("b", "0012"));
});
test("exact product match, quantities and removals", () => {
  const catalog = [
    { title: "6 Ft Table", slug: "6-ft-table" },
    { title: "Chairs", slug: "chairs" },
    { title: "Big Slide", slug: "big-slide" },
  ];
  const current = new Map([
    ["chairs", 3],
    ["big-slide", 1],
  ]);
  const items = [
    { name: "chairs", mode: "set" as const, quantity: 8 },
    { name: "six foot table", mode: "add" as const, quantity: 2 },
    { name: "big slide", mode: "remove" as const, quantity: null },
  ];
  assert.deepEqual(
    changes(items, catalog, current).map((x) => [x.before, x.after]),
    [
      [3, 8],
      [0, 2],
      [1, 0],
    ],
  );
  assert.throws(() => changes([...items, items[0]], catalog, current));
  assert.throws(() => changes(items, catalog, new Map()));
  assert.throws(() => changes(items, [...catalog, catalog[0]], current));
});
