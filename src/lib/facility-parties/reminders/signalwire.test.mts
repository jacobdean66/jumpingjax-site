import test from "node:test";
import assert from "node:assert/strict";
import { mobile, smsReady, sendText, checkTextReceipts } from "./signalwire.ts";
import { POST } from "../../../app/api/facility-party/reminders/route.ts";
import { schedulePartyReminders } from "./scheduler.ts";
import { createServiceRoleClient } from "../../supabase/admin.ts";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const campaign = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const recipient = "+18645550123",
  from = "+18645550122";
const party = {
  id,
  status: "confirmed",
  phone: "+18645550124",
  readable_date: "2028-04-04",
  readable_time: "11 AM",
  start_time: "2028-04-04T15:00:00Z",
  end_time: "2028-04-04T17:00:00Z",
};
const prefs = { events: ["week", "morning"], hour: 9 };
test("SMS requires opt-in, a verified sender, matching campaign and a one-time code. Poll receipts without retrying sends.", async (t) => {
  assert.equal(mobile("(864) 555-0123"), recipient);
  assert.equal(mobile("864-invalid"), null);
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    NEXT_PUBLIC_SITE_URL: "https://jumpingjaxllc.com",
    VERCEL_ENV: "preview",
    SIGNALWIRE_SPACE: "demo.signalwire.com",
    SIGNALWIRE_PROJECT_ID: id,
    SIGNALWIRE_API_TOKEN: "fake",
    SIGNALWIRE_SMS_ENABLED: "true",
    SIGNALWIRE_FROM: from,
    SIGNALWIRE_CAMPAIGN_ID: id,
  });
  const sent: string[] = [];
  let digest = "",
    cookie = "",
    active = false,
    consent: Record<string, unknown> | null = null;
  let claimed = false,
    received = "",
    sid = "";
  t.mock.method(
    globalThis,
    "fetch",
    async (source: Request | string, init?: RequestInit) => {
      const req = new Request(source, init),
        url = new URL(req.url);
      const path = url.pathname.split("/").pop();
      if (url.hostname === "demo.signalwire.com") {
        assert.equal(
          req.headers.get("authorization"),
          "Basic " + Buffer.from(id + ":fake").toString("base64"),
        );
        if (path === "IncomingPhoneNumbers")
          return Response.json({
            incoming_phone_numbers: [
              { phone_number: from, capabilities: { sms: true } },
            ],
          });
        if (path === "numbers")
          return Response.json({
            data: [
              {
                state: "complete",
                campaign_id: campaign,
                phone_number: { number: from },
              },
            ],
          });
        if (path === id) return Response.json({ sid: id, status: "delivered" });
        assert.equal(path, "Messages");
        const data = new URLSearchParams(await req.text());
        assert.equal(data.get("From"), from);
        assert.equal(data.get("To"), recipient);
        sent.push(data.get("Body")!);
        return Response.json({ sid: id, status: "queued" });
      }
      assert.equal(url.hostname, "fixture.supabase.co");
      const single = url.searchParams.has("id");
      switch (path) {
        case "facility_bookings":
          return Response.json(single ? party : [party]);
        case "request_party_sms":
          digest = (await req.json()).p_digest;
          return Response.json(true);
        case "confirm_party_sms": {
          const rpc = await req.json();
          if (!digest || digest !== rpc.p_digest) return Response.json(false);
          digest = "";
          consent = {
            id,
            owner_hash: rpc.p_owner,
            recipient: rpc.p_recipient,
            audience: rpc.p_audience,
            preferences: rpc.p_preferences,
            channel: "sms",
            consent_at: new Date().toISOString(),
          };
          active = true;
          return Response.json(true);
        }
        case "facility_party_subscriptions":
          if (req.method === "PATCH") {
            assert.equal(url.searchParams.get("channel"), "eq.sms");
            active = false;
            return Response.json([]);
          }
          return Response.json(single ? consent : active ? [consent] : []);
        case "facility_party_guests":
          return Response.json([]);
        case "facility_party_responses":
          return Response.json([
            {
              owner_hash: consent?.owner_hash,
              decision: "attending",
              people: [],
            },
          ]);
        case "facility_party_deliveries":
          if (req.method === "GET")
            return Response.json([
              {
                delivery_key: "delivery",
                signalwire_sid: sid,
                created_at: new Date().toISOString(),
              },
            ]);
          if (req.method === "POST") {
            assert.equal((await req.json()).channel, "sms");
            if (claimed)
              return Response.json({ code: "23505" }, { status: 409 });
            claimed = true;
          } else {
            const data = await req.json();
            if (data.receipt) received = data.receipt;
            else sid = data.signalwire_sid;
          }
          return Response.json([]);
        default:
          throw Error(url.pathname);
      }
    },
  );
  const post = (body: object) =>
    POST(
      new Request("https://jumpingjaxllc.com/api/facility-party/reminders", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ id, channel: "sms", prefs, recipient, ...body }),
      }),
    );
  assert.equal(await smsReady(), false);
  process.env.VERCEL_ENV = "production";
  assert.equal(await smsReady(), false);
  await assert.rejects(sendText(recipient, "no campaign"));
  process.env.SIGNALWIRE_CAMPAIGN_ID = campaign;
  assert.equal(await smsReady(), true);
  assert.equal((await post({ action: "request" })).status, 400);
  assert.equal(sent.length, 0);
  const challenge = await post({ action: "request", consent: true });
  assert.equal(challenge.status, 200);
  cookie = challenge.headers.get("set-cookie")!.split(";")[0];
  const pin = sent[0].match(/\d{6}/)![0];
  const confirm = { action: "confirm", consent: true, pin };
  assert.equal(
    (await post({ ...confirm, recipient: "+18645550125" })).status,
    400,
  );
  assert.equal((await post(confirm)).status, 200);
  assert.equal((await post(confirm)).status, 400);
  const now = new Date("2028-03-28T14:00:00Z");
  assert.equal((await schedulePartyReminders(now, true)).due, 1);
  assert.equal(sent.length, 1);
  assert.equal((await schedulePartyReminders(now, false)).sent, 1);
  assert.equal((await schedulePartyReminders(now, false)).duplicate, 1);
  assert.equal(sent.length, 2);
  assert.match(sent[1], /STOP/);
  assert.doesNotMatch(sent[1], /guest-list/);
  assert.equal(sid, id);
  await checkTextReceipts(createServiceRoleClient());
  assert.equal(received, "delivered");
  assert.equal((await post({ action: "stop" })).status, 200);
  assert.equal((await schedulePartyReminders(now, false)).due, 0);
  process.env.SIGNALWIRE_SPACE = "demo.signalwire.com.attacker.invalid";
  assert.equal(await smsReady(), false);
});
