import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../../app/api/cron/party-reminders/route.ts";
import { scheduleHealth } from "./monitor.ts";

test("Production records an empty check without contacts and alerts on missed runs. Dry runs do not reset it.", async (t) => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    CRON_SECRET: "fixture",
    VERCEL_ENV: "production",
  });
  const now = Date.now();
  const events: Record<string, unknown>[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (source: Request | string, init?: RequestInit) => {
      const request = new Request(source, init),
        url = new URL(request.url);
      assert.equal(url.hostname, "fixture.supabase.co");
      switch (url.pathname.split("/").pop()) {
        case "facility_bookings":
          return Response.json([]);
        case "agents":
          return Response.json({ id: "agent" });
        case "agent_events":
          if (request.method === "POST") {
            events.push(await request.json());
            return Response.json([]);
          }
          assert.equal(
            url.searchParams.get("event_type"),
            "eq.invitation.reminders_completed",
          );
          return Response.json(
            events.length ? [{ created_at: new Date(now).toISOString() }] : [],
          );
        default:
          throw Error(url.pathname);
      }
    },
  );
  const run = (params = "") =>
    GET(
      new Request("https://example.invalid/api/cron/party-reminders" + params, {
        headers: { authorization: "Bearer fixture" },
      }),
    );
  assert.equal((await run("?dryRun=1")).status, 200);
  assert.equal((await scheduleHealth(now)).overdue, true);
  assert.equal((await run()).status, 200);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].metadata, {
    due: 0,
    failed: 0,
    sent: 0,
    duplicate: 0,
    skipped: 0,
  });
  assert.equal((await scheduleHealth(now + 900000)).overdue, false);
  assert.equal((await scheduleHealth(now + 2000000)).overdue, true);
  process.env.VERCEL_ENV = "preview";
  assert.equal((await run()).status, 200);
  assert.equal(events.length, 1);
});
