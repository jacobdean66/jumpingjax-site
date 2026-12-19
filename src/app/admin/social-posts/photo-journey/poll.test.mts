import test from "node:test";
import assert from "node:assert/strict";
import { pollJob } from "./poll";

test("hidden tabs pause polling and transient errors only retry the signed job", async (t) => {
  const page = Object.assign(new EventTarget(), { hidden: true });
  Object.assign(globalThis, { document: page, window: new EventTarget() });
  t.after(() => {
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "window");
  });
  const calls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      assert.equal(init.body, undefined);
      calls.push(new Headers(init.headers).get("x-journey-job")!);
      if (calls.length === 1) return new Response("timeout", { status: 504 });
      if (calls.length === 2) throw new TypeError("disconnected");
      return new Response("clip", { headers: { "content-type": "video/mp4" } });
    },
  );
  const wake = async () => {
    page.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setImmediate(resolve));
  };
  const controller = new AbortController();
  const clip = pollJob("signed.test", "action", () => {}, controller.signal);
  await wake();
  assert.equal(calls.length, 0);
  page.hidden = false;
  await wake();
  await wake();
  await wake();
  assert.equal(await (await clip).text(), "clip");
  assert.deepEqual(calls, Array(3).fill("signed.test"));
  page.hidden = true;
  const stopped = pollJob("signed.test", "action", () => {}, controller.signal);
  controller.abort();
  await assert.rejects(stopped, /abort/i);
  assert.equal(calls.length, 3);
});
