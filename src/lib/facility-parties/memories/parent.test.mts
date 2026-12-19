import test from "node:test";
import assert from "node:assert/strict";
import { parentProof, validParentProof, parentMatches } from "./parent";
import { POST } from "../../../app/api/facility-party/memories/route";

test("name matching ignores case and a private link cannot authorize a different party", () => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fake";
  assert.ok(parentMatches("Sam M. Test", " sAM ", "tEsT"));
  assert.ok(!parentMatches("Sam M. Test", "Amy", "Test"));
  const value = parentProof("p", "link", Date.now() + 60000);
  assert.ok(validParentProof("p", "link", value));
  assert.ok(!validParentProof("q", "link", value));
  assert.ok(!validParentProof("p", "active", value));
  assert.ok(
    !validParentProof("p", "link", parentProof("p", "link", Date.now() - 1)),
  );
});
test("parent device, review closure, preview, publication and expiry", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://memory-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-key";
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    revision = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const album = {
    enabled: true,
    paused: false,
    video: revision,
    revision,
    dirty: false,
    review_closed: false,
    video_approved: false,
    video_available_at: null as string | null,
  };
  const known =
    "jax-memory-parent-" +
    id +
    "=" +
    parentProof(id, "known", Date.now() + 60000);
  const post = (action: string, cookie = "", extra = {}) =>
    POST(
      new Request("https://example.com/api/facility-party/memories", {
        method: "POST",
        headers: {
          origin: "https://example.com",
          "content-type": "application/json",
          cookie,
        },
        body: JSON.stringify({ id, action, revision, ...extra }),
      }),
    );
  t.mock.method(
    globalThis,
    "fetch",
    async (source: Request | string, init?: RequestInit) => {
      const r = new Request(source, init),
        url = new URL(r.url);
      assert.equal(url.hostname, "memory-test.supabase.co");
      const table = url.pathname.split("/").pop();
      if (table === "facility_bookings")
        return Response.json([
          {
            status: "confirmed",
            parent_name: "Sam Test",
            end_time: new Date(Date.now() - 10000).toISOString(),
          },
        ]);
      if (table === "party_memory_albums") {
        if (r.method === "PATCH") Object.assign(album, await r.json());
        return Response.json([album]);
      }
      if (table === "finish_party_review") {
        album.review_closed = true;
        return Response.json(true);
      }
      if (table === "party_memory_devices" || table === "party_memory_photos")
        return Response.json([]);
      if (url.pathname.includes("/storage/v1/object/sign/"))
        return Response.json({ signedURL: "/mock/video.mp4" });
      throw Error("Unexpected request");
    },
  );
  const form = { first: "sAM", last: "tEST" };
  assert.equal(
    (await post("parentSignIn", "", form)).headers.get("set-cookie"),
    null,
  );
  assert.equal(
    (await post("parentSignIn", known, { ...form, first: "Pat" })).headers.get(
      "set-cookie",
    ),
    null,
  );
  assert.equal((await post("finish", known)).status, 403);
  const mailLogin = await post("parentSignIn", "", {
    ...form,
    proof: parentProof(id, "review", Date.now() + 10000),
  });
  assert.ok(mailLogin.headers.get("set-cookie"));
  const login = await post("parentSignIn", known, form);
  const cookie = login.headers.get("set-cookie")!.split(";")[0];
  assert.equal((await post("finish", cookie)).status, 200);
  assert.equal((await post("publish", cookie)).status, 409);
  const preview = await (await post("movie", cookie)).json();
  assert.ok(preview.proof);
  assert.equal(
    (await post("publish", cookie, { proof: preview.proof })).status,
    200,
  );
  assert.equal(album.video_approved, true);
  assert.ok(album.video_available_at);
  album.video_available_at = new Date(Date.now() - 49 * 3600000).toISOString();
  assert.equal((await post("movie", cookie)).status, 403);
  assert.equal((await post("reopen", cookie)).status, 409);
});
