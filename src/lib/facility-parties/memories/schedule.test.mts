import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../../app/api/cron/party-memories/route";
import { emailProof } from "./access";
import { validParentProof } from "./parent";

test("the parent gets the private preview first, then parent and opted-in guest get download links", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://memory-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-key";
  process.env.VERCEL_ENV = "production";
  process.env.CRON_SECRET = "test";
  process.env.RESEND_API_KEY = "test";
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    guest = "guest@example.invalid",
    host = "parent@example.invalid";
  const mail: { subject: string; text: string; to: string | string[] }[] = [];
  let released = false;
  t.mock.method(
    globalThis,
    "fetch",
    async (source: Request | string, init?: RequestInit) => {
      const req = new Request(source, init),
        url = new URL(req.url);
      if (url.hostname === "api.resend.com") {
        mail.push(await req.json());
        return Response.json({ id: "synthetic" });
      }
      assert.equal(url.hostname, "memory-test.supabase.co");
      const table = url.pathname.split("/").pop();
      if (
        table === "party_memory_albums" &&
        url.searchParams.has("parent_notice")
      ) {
        assert.equal(url.searchParams.get("review_closed"), "eq.true");
        return Response.json([
          {
            booking_id: id,
            revision: "r",
            video: "r",
            video_approved: released,
            video_available_at: released ? new Date().toISOString() : null,
            facility_bookings: {
              email: host,
              end_time: new Date().toISOString(),
            },
          },
        ]);
      }
      if (table === "party_memory_devices" && req.method === "GET") {
        assert.equal(
          url.searchParams.get("party_memory_albums.video_approved"),
          "eq.true",
        );
        assert.equal(url.searchParams.get("notify"), "eq.true");
        return Response.json(
          released
            ? [
                {
                  booking_id: id,
                  email_hash: emailProof(id, guest),
                  guest_id: "b",
                },
              ]
            : [],
        );
      }
      if (table === "facility_party_guests")
        return Response.json([
          {
            id: "b",
            waiver_submissions: { signer_email: guest, status: "completed" },
          },
        ]);
      return Response.json([]);
    },
  );
  const run = () =>
    GET(
      new Request("https://example.com", {
        headers: { authorization: "Bearer test" },
      }),
    );
  assert.equal((await run()).status, 200);
  assert.equal(mail.length, 1);
  assert.ok(mail[0].to.includes(host));
  assert.match(mail[0].subject, /preview/);
  assert.ok(validParentProof(id, "review", mail[0].text.split("#review=")[1]));
  released = true;
  assert.equal((await run()).status, 200);
  assert.equal(mail.length, 3);
  assert.ok(mail[1].to.includes(host));
  assert.ok(mail[2].to.includes(guest));
  assert.ok(!mail[2].text.includes("#review"));
});
