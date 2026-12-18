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

test("lost submission response looks up only the saved request and never resends a photo", async (t) => {
  const { generateScene } =
    await import("../../app/admin/social-posts/photo-journey/cinematic");
  const { defaultPerson } = await import("./auto-journey");
  const controller = new AbortController();
  const calls: RequestInit[] = [];
  let saved: string | null = null;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      calls.push(options);
      if (calls.length === 1) {
        assert.ok(options.body instanceof FormData);
        assert.ok(saved && saved.startsWith("journey-"));
        assert.equal(options.body.get("requestId"), saved);
        throw new TypeError("connection reset");
      }
      return new Response("restored", {
        headers: { "content-type": "image/jpeg" },
      });
    },
  );
  const image = await generateScene(
    [],
    {
      people: [defaultPerson],
      duration: 5,
      showFaces: true,
      meetAtEnd: false,
      kind: "Place",
      destination: "The lake",
      cinematic: true,
    },
    0,
    () => {},
    controller.signal,
    undefined,
    async (reference) => {
      saved = reference;
    },
  );
  assert.equal(await image.text(), "restored");
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body, undefined);
  assert.equal(new Headers(calls[1].headers).get("x-journey-job"), saved);
  assert.equal((calls[0].body as FormData).get("requestId"), saved);
});
