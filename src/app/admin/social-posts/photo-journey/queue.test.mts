import test from "node:test";
import assert from "node:assert/strict";
import { renderBatch } from "./queue";

test("at most two approved scenes run, and a slow first clip does not block the rest", async () => {
  const started: number[] = [];
  const gate = Promise.withResolvers<void>();
  const batch = renderBatch(
    [0, 2, 3],
    new AbortController().signal,
    async (i) => {
      started.push(i);
      if (i === 0) await gate.promise;
    },
  );
  assert.deepEqual(started, [0, 2]);
  await new Promise((resolve) => setTimeout(resolve, 1));
  assert.deepEqual(started, [0, 2, 3]);
  gate.resolve();
  await batch;
});
test("stop prevents new charges and waits for active scenes", async () => {
  const controller = new AbortController();
  const started: number[] = [];
  const batch = renderBatch([0, 1, 2], controller.signal, async (i) => {
    started.push(i);
  });
  controller.abort();
  await assert.rejects(batch, /abort/i);
  assert.deepEqual(started, [0, 1]);
});
test("failure keeps the other approved take and stops the queue", async () => {
  const started: number[] = [];
  const done: number[] = [];
  await assert.rejects(
    renderBatch([0, 1, 2], new AbortController().signal, async (i) => {
      started.push(i);
      if (i === 0) throw Error("failed");
      await new Promise((resolve) => setTimeout(resolve, 5));
      done.push(i);
    }),
    /failed/,
  );
  assert.deepEqual(started, [0, 1]);
  assert.deepEqual(done, [1]);
});
