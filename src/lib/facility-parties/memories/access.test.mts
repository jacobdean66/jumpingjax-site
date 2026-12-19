import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../../../app/api/facility-party/memories/route";
import { day, emailProof, windowFor, videoWindow } from "./access";
import { buildHostGuestListUrl } from "../host-guest-list";
import { sign } from "../reminders/delivery";
import { household } from "../household-store";

test("photos close after 24 hours, downloads after 30 days", () => {
  const end = "2027-01-03T19:00:00Z",
    now = Date.parse(end);
  assert.equal(windowFor(end, now + day - 1).upload, true);
  assert.equal(windowFor(end, now + day).upload, false);
  assert.equal(windowFor(end, now + 30 * day).available, false);
});

test("photo access requires an enabled party, email verification and current attendance", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://memory-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-key";
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    guest = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const cookie = "jax-household-" + id + "=" + "1".repeat(64);
  const address = "family@example.invalid";
  const host = new URL(
    buildHostGuestListUrl("https://example.com", id),
  ).searchParams.get("token");
  const album = {
    enabled: false,
    paused: false,
    dirty: false,
    video_approved: false,
    video_available_at: new Date().toISOString(),
    video: "movie",
    revision: "movie",
  };
  let present = true,
    approved = false;
  const request = (action: string, data = {}) =>
    new Request("https://example.com/api/facility-party/memories", {
      method: "POST",
      headers: {
        origin: "https://example.com",
        "content-type": "application/json",
        cookie,
      },
      body: JSON.stringify({ action, id, ...data }),
    });
  const owner = household(request("list"), id).owner;
  const device = {
    guest_id: guest,
    email_hash: emailProof(id, address),
    verified: false,
    requested_at: new Date().toISOString(),
    attempts: 0,
    challenge: sign("memory-pin:" + id + ":" + owner + ":123456"),
  };
  const send = (action: string, data = {}) => POST(request(action, data));
  const paths: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (source: Request | string, init?: RequestInit) => {
      const r = new Request(source, init),
        url = new URL(r.url);
      assert.equal(url.hostname, "memory-test.supabase.co");
      const table = url.pathname.split("/").pop();
      if (url.pathname.includes("/storage/v1/object/sign/")) {
        const body = await r.json();
        paths.push(...body.paths);
        return Response.json(
          body.paths.map((path: string) => ({
            path,
            signedURL: "/mock/" + path,
          })),
        );
      }
      if (table === "facility_bookings")
        return Response.json([
          { status: "confirmed", end_time: new Date().toISOString() },
        ]);
      assert.equal(url.searchParams.get("booking_id"), "eq." + id);
      if (table === "party_memory_albums") return Response.json([album]);
      if (table === "party_memory_devices") {
        assert.equal(url.searchParams.get("owner_hash"), "eq." + owner);
        if (r.method === "PATCH") Object.assign(device, await r.json());
        return Response.json([device]);
      }
      if (table === "facility_party_guests") {
        assert.equal(url.searchParams.get("checked_in_at"), "not.is.null");
        return Response.json(
          present
            ? [
                {
                  id: guest,
                  waiver_submissions: {
                    signer_email: address,
                    status: "completed",
                  },
                },
              ]
            : [],
        );
      }
      if (table === "party_memory_photos") {
        if (r.method === "PATCH") {
          approved = true;
          return new Response(null, { status: 204 });
        }
        return Response.json([{ id: guest, owner_hash: "another", approved }]);
      }
      throw Error("Unexpected request");
    },
  );
  assert.equal((await send("list")).status, 403);
  album.enabled = true;
  assert.equal((await send("list")).status, 403);
  assert.equal((await send("confirm", { code: "999999" })).status, 400);
  assert.equal((await send("confirm", { code: "123456" })).status, 200);
  assert.equal((await (await send("list")).json()).photos.length, 0);
  assert.equal(paths.length, 0);
  assert.equal((await send("approve", { photo: guest })).status, 403);
  assert.equal((await send("approve", { photo: guest, host })).status, 200);
  assert.equal((await (await send("list")).json()).photos.length, 1);
  assert.deepEqual(paths, [id + "/" + guest + ".jpg"]);
  assert.equal((await send("upload", { image: "abc" })).status, 403);
  assert.equal(
    (await send("upload", { image: "abc", consent: true })).status,
    400,
  );
  assert.equal((await send("movie")).status, 403);
  assert.equal((await (await send("list")).json()).videoReady, false);
  album.video_approved = true;
  assert.equal((await (await send("list")).json()).videoReady, true);
  album.dirty = true;
  assert.equal((await send("movie")).status, 403);
  present = false;
  assert.equal((await send("list")).status, 403);
  assert.equal((await send("list", { host })).status, 200);
  present = true;
  album.paused = true;
  assert.equal((await send("list")).status, 403);
});

test("video starts at end plus five minutes or later if awaiting approval, and expires after 48 hours", () => {
  const end = "2027-06-12T20:00:00Z";
  const target = Date.parse(end) + 300000;
  assert.equal(videoWindow(end, null, target).ready, false);
  for (const start of [target, target + 3600000]) {
    const at = new Date(start).toISOString();
    assert.equal(videoWindow(end, at, start - 1).ready, false);
    assert.equal(videoWindow(end, at, start).ready, true);
    assert.equal(videoWindow(end, at, start).seconds, 300);
    assert.equal(videoWindow(end, at, start + 2 * day - 2000).seconds, 2);
    assert.equal(videoWindow(end, at, start + 2 * day).ready, false);
  }
});
