import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createDispatchSupabaseClient, DispatchStoreNotConfiguredError, SupabaseDispatchStore } from "./supabase-store";
import { syntheticWorld } from "./synthetic";

// A stand-in for the database's HTTP interface. Only the dispatch database's
// own address may be reached; the website's main database never is.
const DISPATCH_DB = "https://synthetic-dispatch-staging.test";
const previousFetch = globalThis.fetch;
const calls: Array<{ method: string; path: string; query: string; body: unknown; prefer: string | null }> = [];
let reply: (call: (typeof calls)[number]) => Response = () => Response.json([]);
globalThis.fetch = async (input, init) => {
  const request = new Request(input as RequestInfo, init);
  const url = new URL(request.url);
  assert.equal(url.origin, DISPATCH_DB, "Unexpected request outside the dispatch database");
  const text = await request.text();
  const call = { method: request.method, path: url.pathname, query: url.search, body: text ? JSON.parse(text) : null, prefer: request.headers.get("prefer") };
  calls.push(call);
  return reply(call);
};
after(() => {
  globalThis.fetch = previousFetch;
});

const env = { DISPATCH_SUPABASE_URL: DISPATCH_DB, DISPATCH_SUPABASE_SERVICE_ROLE_KEY: "synthetic-dispatch-key" };
const store = () => new SupabaseDispatchStore(createDispatchSupabaseClient(env));
const world = syntheticWorld(1, "2027-01-15", { simulated: true, communicationsEnabled: false, paymentLinksEnabled: false, trackingEnabled: false });

test("the database store needs its own settings and ignores the website's main database", () => {
  const main = { NEXT_PUBLIC_SUPABASE_URL: "https://main-site-db.test", SUPABASE_SERVICE_ROLE_KEY: "synthetic-main-key" };
  assert.throws(() => createDispatchSupabaseClient(main), DispatchStoreNotConfiguredError);
  assert.throws(() => createDispatchSupabaseClient({ ...main, DISPATCH_SUPABASE_URL: DISPATCH_DB }), DispatchStoreNotConfiguredError);
});

test("a day is read with its version and created without overwriting", async () => {
  calls.length = 0;
  reply = (call) => (call.method === "GET" ? Response.json({ state: world, version: 7 }) : new Response(null, { status: 201 }));
  const day = await store().loadDay("2027-01-15");
  assert.equal(day?.version, 7);
  assert.equal(day?.state.jobs.length, 8);
  assert.equal(calls[0].path, "/rest/v1/dispatch_days");
  assert.match(calls[0].query, /business_date=eq\.2027-01-15/);

  await store().createDay("2027-01-15", world);
  assert.equal(calls[1].method, "POST");
  assert.match(String(calls[1].prefer), /resolution=ignore-duplicates/);
  assert.equal((calls[1].body as { version: number }).version, 1);

  reply = () => new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
  assert.equal(await store().loadDay("2027-01-16"), null);
});

test("a change is saved through the commit function, which answers ok, conflict or duplicate", async () => {
  const input = {
    date: "2027-01-15", expectedVersion: 7, state: world, key: "k1", actorId: "dispatch:dana",
    event: { type: "dispatch.announce" as const, at: 1, title: "Hello" }, answer: { status: 200, body: { ok: true, duplicate: false } },
  };
  for (const outcome of ["ok", "conflict", "duplicate"] as const) {
    calls.length = 0;
    reply = () => Response.json(outcome);
    assert.equal(await store().commitEvent(input), outcome);
    assert.equal(calls[0].path, "/rest/v1/rpc/dispatch_commit_event");
    const sent = calls[0].body as Record<string, unknown>;
    assert.deepEqual([sent.p_date, sent.p_expected_version, sent.p_key, sent.p_actor_id, sent.p_answer_status], ["2027-01-15", 7, "k1", "dispatch:dana", 200]);
  }
  reply = () => Response.json({ message: "boom" }, { status: 500 });
  await assert.rejects(() => store().commitEvent(input), /Dispatch store/);
  reply = () => Response.json("something else");
  await assert.rejects(() => store().commitEvent(input), /unexpected commit answer/);
});

test("sessions, stored answers and unsent requests map to their rows", async () => {
  calls.length = 0;
  reply = () => Response.json({ employee_id: "driver:alex", role: "driver", expires_at: "2027-01-16T03:00:00.000Z", revoked_at: null });
  assert.deepEqual(await store().findSession("hash"), { employeeId: "driver:alex", role: "driver", expiresAt: Date.UTC(2027, 0, 16, 3), revokedAt: null });
  assert.match(calls[0].query, /token_hash=eq\.hash/);

  reply = () => Response.json({ answer_status: 200, answer: { ok: true, duplicate: false } });
  assert.deepEqual(await store().findEvent("k1"), { status: 200, body: { ok: true, duplicate: false } });

  calls.length = 0;
  reply = () => new Response(null, { status: 201 });
  await store().recordIntegrationRequest({ id: "r1", kind: "communication", date: "2027-01-15", jobId: "j1", detail: { commsKind: "text", requestedBy: "Dana Lee (demo)" }, at: 1, sent: false });
  assert.equal((calls[0].body as { sent: boolean }).sent, false);
  await store().revokeSession("hash", 5);
  assert.equal(calls[1].method, "PATCH");
  assert.match(calls[1].query, /revoked_at=is\.null/);
});
