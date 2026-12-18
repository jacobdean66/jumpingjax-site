import test from "node:test";
import assert from "node:assert/strict";
import { pollJob } from "../../app/admin/social-posts/photo-journey/cinematic";

test("restoring a scene only polls its existing job and sends no generation payload", async (t) => {
  const requests: RequestInit[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      requests.push(options);
      return new Response("clip", { headers: { "content-type": "video/mp4" } });
    },
  );
  const task = new AbortController();
  await assert.rejects(
    pollJob("", "action", () => {}, task.signal),
    /Missing render/,
  );
  const clip = await pollJob("existing", "action", () => {}, task.signal);
  assert.equal(await clip.text(), "clip");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body, undefined);
  assert.equal(
    new Headers(requests[0].headers).get("x-journey-job"),
    "existing",
  );
});
