import test from "node:test";
import assert from "node:assert/strict";
import { schedulePartyReminders } from "./scheduler.ts";
import { due, preferences } from "./rules.ts";
import { POST } from "../../../app/api/facility-party/reminders/route.ts";
import { GET } from "../../../app/api/cron/party-reminders/route.ts";
const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const party = {
  id,
  status: "confirmed",
  email: "host@example.com",
  readable_date: "2027-01-14",
  readable_time: "11 AM",
  start_time: "2027-01-14T16:00:00Z",
  end_time: "2027-01-14T18:00:00Z",
};
const prefs = preferences.parse({
  events: ["week", "reply", "waiver", "morning", "thanks"],
  hour: 9,
});
const at = (n: number) =>
  new Date(Date.parse(party.start_time) - n * 86400000 - 3600000);
test("Eastern calendar, attendance, opt-out and rescheduling", () => {
  const a = {
    host: false,
    decision: "attending",
    attended: true,
    needsWaiver: true,
    count: 1,
  };
  for (const [delta, event] of [
    [7, "week"],
    [3, "reply"],
    [1, "waiver"],
    [0, "morning"],
    [-1, "thanks"],
  ] as const) {
    const target = { ...a, decision: delta === 3 ? "maybe" : a.decision };
    assert.equal(due(party, prefs, target, at(delta)), event);
    assert.equal(due(party, { ...prefs, events: [] }, target, at(delta)), null);
    assert.equal(
      due({ ...party, status: "cancelled" }, prefs, target, at(delta)),
      null,
    );
    assert.equal(
      due({ ...party, readable_date: "2027-02-14" }, prefs, target, at(delta)),
      null,
    );
    assert.equal(
      due(party, prefs, { ...target, decision: "declined" }, at(delta)),
      null,
    );
  }
  assert.equal(due(party, prefs, a, at(3)), null);
  assert.equal(due(party, prefs, { ...a, needsWaiver: false }, at(1)), null);
  assert.equal(due(party, prefs, { ...a, attended: false }, at(-1)), null);
});
test("Simulated email enrollment and reminder run, concurrent claims and opt-out", async (t) => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    RESEND_API_KEY: "fake",
    RESEND_FROM_EMAIL: "Fixture <test@example.com>",
    NEXT_PUBLIC_SITE_URL: "https://jumpingjaxllc.com",
  });
  const sent: { text: string; to: string | string[] }[] = [];
  const keys = new Set<string>();
  let consent: Record<string, unknown> | undefined;
  let active = true;
  let cancelDuringRun = false;
  let digest: string | undefined;
  t.mock.method(
    globalThis,
    "fetch",
    async (source: Request | string, init?: RequestInit) => {
      const request = new Request(source, init),
        url = new URL(request.url);
      if (url.hostname === "api.resend.com") {
        sent.push(await request.json());
        return Response.json({ id: "simulated" });
      }
      assert.equal(url.hostname, "fixture.supabase.co");
      const single = url.searchParams.has("id");
      switch (url.pathname.split("/").pop()) {
        case "facility_bookings":
          return Response.json(single ? party : [party]);
        case "facility_party_email_codes":
          if (request.method === "POST") digest = (await request.json()).digest;
          return Response.json([]);
        case "confirm_party_reminders": {
          const rpc = await request.json();
          if (!digest || rpc.p_digest !== digest) return Response.json(false);
          digest = undefined;
          consent = {
            id,
            owner_hash: rpc.p_owner,
            recipient: rpc.p_recipient,
            audience: rpc.p_audience,
            preferences: rpc.p_preferences,
            consent_at: new Date().toISOString(),
          };
          active = true;
          return Response.json(true);
        }
        case "facility_party_subscriptions":
          if (request.method === "PATCH") {
            if (single) active = false;
            return Response.json([]);
          }
          return Response.json(single ? consent : active ? [consent] : []);
        case "facility_party_guests":
          return Response.json([]);
        case "facility_party_responses":
          return Response.json([
            {
              owner_hash: consent?.owner_hash,
              decision:
                cancelDuringRun && url.searchParams.has("owner_hash")
                  ? "cancelled"
                  : "attending",
              people: [{ first: "Test", last: "Guest", role: "adult" }],
            },
          ]);
        case "facility_party_deliveries":
          if (request.method === "POST") {
            const key = (await request.json()).delivery_key;
            if (keys.has(key))
              return Response.json({ code: "23505" }, { status: 409 });
            keys.add(key);
          }
          return Response.json([]);
        default:
          throw Error(url.pathname);
      }
    },
  );
  const recipient = "adult@example.com";
  let cookie = "";
  const post = (body: object) =>
    POST(
      new Request("https://jumpingjaxllc.com/api/facility-party/reminders", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ id, ...body }),
      }),
    );
  assert.equal(
    (await GET(new Request("https://jumpingjaxllc.com"))).status,
    401,
  );
  assert.equal(
    (await post({ action: "request", host: "bad", prefs })).status,
    403,
  );
  const result = await post({ action: "request", recipient, prefs });
  assert.equal(result.status, 200);
  cookie = result.headers.get("set-cookie")!.split(";")[0];
  const pin = sent[0].text.match(/\d{6}/)![0];
  assert.equal(
    (
      await post({
        action: "confirm",
        recipient: "other@example.com",
        prefs,
        pin,
      })
    ).status,
    400,
  );
  assert.equal(
    (await post({ action: "confirm", recipient, prefs, pin })).status,
    200,
  );
  assert.equal((await schedulePartyReminders(at(1), true)).due, 1);
  assert.equal(keys.size, 0);
  const jobs = await Promise.all(
    [1, 2].map(() => schedulePartyReminders(at(1), false)),
  );
  assert.equal(jobs[0].sent + jobs[1].sent, 1);
  assert.equal(jobs[0].duplicate + jobs[1].duplicate, 1);
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /waivers/);
  assert.doesNotMatch(sent[1].text, /guest-list/);
  cancelDuringRun = true;
  assert.equal((await schedulePartyReminders(at(7), false)).skipped, 1);
  assert.equal(sent.length, 2);
  cancelDuringRun = false;
  const proof = new URL(sent[1].text.split("\n").at(-1)!).searchParams.get(
    "proof",
  );
  assert.equal((await post({ action: "stop", proof: "bad" })).status, 403);
  assert.equal((await post({ action: "stop", proof })).status, 200);
  assert.equal(
    (await post({ action: "confirm", recipient, prefs, pin })).status,
    400,
  );
  assert.equal((await schedulePartyReminders(at(0), false)).due, 0);
});
