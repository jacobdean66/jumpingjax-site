import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { jax } from "./jax.mjs";
test("pairing requires a live call and current owner browser, one use, expires, no replay", async () => {
  let time = 0;
  const j = jax({ now: () => time }),
    id = randomUUID(),
    device = randomUUID();
  const phone = (op) => j.phone({ op, id }),
    web = (op, code) => j.web("a", { device, op, code });
  assert.equal((await phone("print")).connected, false);
  const { code } = await phone("pair");
  assert.equal(web("pair", code).paired, true);
  assert.equal(web("pair", code).paired, false);
  await phone("print");
  assert.equal(j.web("b", { op: "poll", device }).paired, false);
  assert.equal(web("poll").command, "print");
  assert.equal(web("poll").command, null);
  time += 15000;
  assert.equal((await phone("print")).connected, false);
  time += 900000;
  assert.equal(web("poll").paired, false);
  const next = await phone("pair");
  time += 121000;
  assert.equal(web("pair", next.code).paired, false);
  j.close();
});
test("history isolated by identity, supports deletion", () => {
  const j = jax();
  j.record("a", "t", "question", "answer");
  assert.equal(j.history("a", "t").length, 1);
  assert.deepEqual(j.history("b", "t"), []);
  j.web("b", { op: "forget", thread: "t" });
  assert.equal(j.history("a", "t").length, 1);
  j.web("a", { op: "forget", thread: "t" });
  assert.equal(j.history("a", "t").length, 0);
  j.close();
});
