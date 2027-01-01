import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  bookingsAccounts, bookingsDayData, DisabledCustomerCommunications, DisabledPaymentLinks, storedDocuments, syntheticDocuments,
} from "./adapters";
import { readDispatchConfig } from "./config";
import { businessDate, createDispatchHandlers, syntheticAccounts } from "./http";
import { MemoryDispatchStore } from "./store";
import { syntheticWorld } from "./synthetic";
import type { World } from "./types";

// Everything here is invented and kept in memory. Any outbound request fails the run.
const previousFetch = globalThis.fetch;
let outboundCalls = 0;
globalThis.fetch = async (input) => {
  outboundCalls++;
  throw new Error(`Unexpected outbound request to ${String(input)}`);
};
const savedEnv = { ...process.env };
after(() => {
  globalThis.fetch = previousFetch;
  process.env = savedEnv;
});

const PASSWORD = "synthetic-demo-passphrase";
const START = Date.UTC(2027, 0, 15, 15, 0, 0);

function setup(extraEnv: Record<string, string | undefined> = {}) {
  const env: Record<string, string | undefined> = {
    DISPATCH_API_ENABLED: "true", DISPATCH_API_DEMO_PASSWORD: PASSWORD, DISPATCH_TRACKING_ENABLED: "true", ...extraEnv,
  };
  const clock = { now: START };
  const store = new MemoryDispatchStore();
  const config = () => readDispatchConfig(env);
  const synthetic = config().data === "synthetic";
  const record = store.recordIntegrationRequest.bind(store);
  const handlers = createDispatchHandlers({
    config, store, now: () => clock.now,
    dayData: synthetic ? { seed: async ({ date, now, settings }) => syntheticWorld(now, date, settings) } : bookingsDayData,
    accounts: synthetic ? syntheticAccounts(config) : bookingsAccounts,
    communications: new DisabledCustomerCommunications(record),
    paymentLinks: new DisabledPaymentLinks(record),
    documents: synthetic ? syntheticDocuments : storedDocuments,
  });
  const day = () => store.days.get(businessDate(clock.now))!;
  return { env, clock, store, handlers, day };
}
type Kit = ReturnType<typeof setup>;

let address = 0;
function request(method: string, path: string, options: { token?: string; key?: string; body?: unknown; ip?: string } = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json", "x-forwarded-for": options.ip ?? `198.51.100.${++address % 250}` };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.key) headers["Idempotency-Key"] = options.key;
  return new Request(`https://staging.test${path}`, {
    method, headers, body: options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body),
  });
}

async function signIn(kit: Kit, username: string, password = PASSWORD) {
  const response = await kit.handlers.signIn(request("POST", "/api/dispatch/v1/session", { body: { username, password, deviceId: "synthetic-device", deviceLabel: "Test phone" } }));
  return { response, body: (await response.json()) as Record<string, unknown> };
}
async function tokenFor(kit: Kit, username: string) {
  const { response, body } = await signIn(kit, username);
  assert.equal(response.status, 200);
  return body.sessionToken as string;
}
let keys = 0;
async function send(kit: Kit, token: string, event: Record<string, unknown>, key = `key-${++keys}`) {
  const response = await kit.handlers.events(request("POST", "/api/dispatch/v1/events", { token, key, body: { at: kit.clock.now, ...event } }));
  return { status: response.status, body: (await response.json()) as Record<string, unknown>, key };
}
async function snapshot(kit: Kit, token: string) {
  const response = await kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token }));
  assert.equal(response.status, 200);
  return (await response.json()) as World;
}

test("every route answers 404 while the switch is off, including the route files themselves", async () => {
  for (const value of [undefined, "", "1", "TRUE", "yes", "false"]) {
    const kit = setup({ DISPATCH_API_ENABLED: value });
    const answers = await Promise.all([
      kit.handlers.signIn(request("POST", "/api/dispatch/v1/session", { body: { username: "dana", password: PASSWORD } })),
      kit.handlers.signOut(request("DELETE", "/api/dispatch/v1/session")),
      kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot")),
      kit.handlers.events(request("POST", "/api/dispatch/v1/events", { key: "k", body: {} })),
      kit.handlers.media(request("PUT", "/api/dispatch/v1/media/m1", { body: {} }), "m1"),
      kit.handlers.agreement(request("GET", "/api/dispatch/v1/agreements/T-1001"), "T-1001"),
    ]);
    for (const answer of answers) assert.equal(answer.status, 404, `switch ${value}`);
    assert.equal(kit.store.days.size, 0, "nothing is created while off");
  }

  for (const name of Object.keys(process.env)) if (name.startsWith("DISPATCH_")) delete process.env[name];
  const session = await import("../../app/api/dispatch/v1/session/route");
  const snapshotRoute = await import("../../app/api/dispatch/v1/snapshot/route");
  const events = await import("../../app/api/dispatch/v1/events/route");
  const media = await import("../../app/api/dispatch/v1/media/[id]/route");
  const agreements = await import("../../app/api/dispatch/v1/agreements/[orderRef]/route");
  const id = { params: Promise.resolve({ id: "m1" }) };
  const routeAnswers = await Promise.all([
    session.POST(request("POST", "/api/dispatch/v1/session", { body: { username: "dana", password: PASSWORD } })),
    session.DELETE(request("DELETE", "/api/dispatch/v1/session")),
    snapshotRoute.GET(request("GET", "/api/dispatch/v1/snapshot")),
    events.POST(request("POST", "/api/dispatch/v1/events", { key: "k", body: {} })),
    media.PUT(request("PUT", "/api/dispatch/v1/media/m1", { body: {} }), id),
    media.POST(request("POST", "/api/dispatch/v1/media/m1", { body: {} }), id),
    agreements.GET(request("GET", "/api/dispatch/v1/agreements/T-1001"), { params: Promise.resolve({ orderRef: "T-1001" }) }),
  ]);
  for (const answer of routeAnswers) {
    assert.equal(answer.status, 404);
    assert.deepEqual(await answer.json(), { error: "Not found." });
  }

  // Switched on without its own database settings: refused, and the website's main database is not used instead.
  Object.assign(process.env, {
    DISPATCH_API_ENABLED: "true", DISPATCH_API_DEMO_PASSWORD: PASSWORD,
    NEXT_PUBLIC_SUPABASE_URL: "https://main-site-db.test", SUPABASE_SERVICE_ROLE_KEY: "synthetic-main-key",
  });
  try {
    const unset = await session.POST(request("POST", "/api/dispatch/v1/session", { body: { username: "dana", password: PASSWORD } }));
    assert.equal(unset.status, 503);
    assert.equal(outboundCalls, 0);
  } finally {
    for (const name of Object.keys(process.env)) if (name.startsWith("DISPATCH_")) delete process.env[name];
  }
});

test("the route files serve the synthetic day from memory when switched on outside production", async () => {
  Object.assign(process.env, { DISPATCH_API_ENABLED: "true", DISPATCH_API_STORE: "memory", DISPATCH_API_DEMO_PASSWORD: PASSWORD });
  try {
    const session = await import("../../app/api/dispatch/v1/session/route");
    const snapshotRoute = await import("../../app/api/dispatch/v1/snapshot/route");
    const signedIn = await session.POST(request("POST", "/api/dispatch/v1/session", { body: { username: "owner", password: PASSWORD } }));
    assert.equal(signedIn.status, 200);
    const { sessionToken } = (await signedIn.json()) as { sessionToken: string };
    const view = await snapshotRoute.GET(request("GET", "/api/dispatch/v1/snapshot", { token: sessionToken }));
    assert.equal(view.status, 200);
    assert.equal(((await view.json()) as World).jobs.length, 8);
  } finally {
    for (const name of Object.keys(process.env)) if (name.startsWith("DISPATCH_")) delete process.env[name];
  }
});

test("requests without a valid sign-in answer 401", async () => {
  const kit = setup();
  const token = await tokenFor(kit, "alex");
  const attempts: Array<string | undefined> = [undefined, "not-a-token", token + "x"];
  for (const candidate of attempts) {
    const answers = await Promise.all([
      kit.handlers.signOut(request("DELETE", "/api/dispatch/v1/session", { token: candidate })),
      kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token: candidate })),
      kit.handlers.events(request("POST", "/api/dispatch/v1/events", { token: candidate, key: "k", body: { type: "shift.clockIn", at: 1 } })),
      kit.handlers.media(request("PUT", "/api/dispatch/v1/media/m1", { token: candidate, body: {} }), "m1"),
      kit.handlers.agreement(request("GET", "/api/dispatch/v1/agreements/T-1001", { token: candidate }), "T-1001"),
    ]);
    for (const answer of answers) {
      assert.equal(answer.status, 401);
      assert.deepEqual(await answer.json(), { error: "Sign in again." });
    }
  }
  // A token in the address is never read, whatever it is called.
  for (const name of ["sessionToken", "token", "access_token", "authorization"]) {
    const answer = await kit.handlers.snapshot(request("GET", `/api/dispatch/v1/snapshot?${name}=${token}`));
    assert.equal(answer.status, 401, name);
  }
  assert.equal(kit.store.events.size, 0);
});

test("sign-in gives the shape the phone reads, and refuses wrong or unset passwords", async () => {
  const kit = setup();
  const { response, body } = await signIn(kit, "Dana");
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(body).sort(), ["driver", "expiresAt", "ok", "role", "sessionToken"]);
  assert.deepEqual(body.driver, { id: "dispatch:dana", name: "Dana Lee (demo)" });
  assert.equal(body.role, "dispatcher");
  assert.equal(body.expiresAt, START + 12 * 3600 * 1000);
  assert.match(body.sessionToken as string, /^[A-Za-z0-9_-]{43}$/);
  // Only a hash is kept.
  assert.ok(![...kit.store.sessions.keys()].includes(body.sessionToken as string));

  for (const [username, password] of [["dana", "demo"], ["dana", ""], ["nobody", PASSWORD], ["riley", PASSWORD]]) {
    const refused = await signIn(kit, username, password);
    assert.equal(refused.response.status, 401);
    assert.deepEqual(refused.body, { error: "Check your username and password." });
  }
  const unreadable = await kit.handlers.signIn(request("POST", "/api/dispatch/v1/session", { body: "not json" }));
  assert.equal(unreadable.status, 401);

  for (const weak of [undefined, "", "demo", "short-pass"]) {
    const closed = setup({ DISPATCH_API_DEMO_PASSWORD: weak });
    for (const password of [weak ?? "", "demo", "password", PASSWORD]) {
      assert.equal((await signIn(closed, "owner", password)).response.status, 401, `password setting ${weak}`);
    }
  }
});

test("sign-in attempts are limited per address", async () => {
  const kit = setup();
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    const response = await kit.handlers.signIn(request("POST", "/api/dispatch/v1/session", { ip: "203.0.113.77", body: { username: "dana", password: "wrong" } }));
    statuses.push(response.status);
  }
  assert.deepEqual(statuses, [...Array(10).fill(401), 429, 429]);
});

test("a sign-in ends at its expiry and at sign-out", async () => {
  const kit = setup();
  const token = await tokenFor(kit, "alex");
  await snapshot(kit, token);
  kit.clock.now = START + 12 * 3600 * 1000 - 1;
  // Late in the evening the business day has not changed yet (15:00 UTC start is 10:00 Eastern).
  assert.equal((await kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token }))).status, 200);
  kit.clock.now = START + 12 * 3600 * 1000;
  assert.equal((await kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token }))).status, 401);
  assert.equal((await kit.handlers.events(request("POST", "/api/dispatch/v1/events", { token, key: "late", body: { type: "shift.clockIn", at: 1 } }))).status, 401);

  const short = setup({ DISPATCH_SESSION_HOURS: "1" });
  const brief = await tokenFor(short, "sam");
  short.clock.now = START + 3600 * 1000;
  assert.equal((await short.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token: brief }))).status, 401);

  const other = setup();
  const first = await tokenFor(other, "dana");
  const second = await tokenFor(other, "dana");
  const out = await other.handlers.signOut(request("DELETE", "/api/dispatch/v1/session", { token: first }));
  assert.deepEqual([out.status, await out.json()], [200, { ok: true }]);
  assert.equal((await other.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token: first }))).status, 401);
  assert.equal((await other.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token: second }))).status, 200);
});

test("dispatch tokens and website admin or driver sessions do not open each other", async () => {
  process.env.ADMIN_SESSION_SECRET = "synthetic-dispatch-audience-secret";
  const { createAdminSessionValue, verifyAdminSessionValue } = await import("../admin/delivery-auth");
  const kit = setup();
  const token = await tokenFor(kit, "owner");
  // The phone's owner token is not a website session.
  assert.equal(verifyAdminSessionValue(token).ok, false);
  // A website owner session, or a driver session made by the same signer, is not a dispatch token.
  for (const role of ["owner", "employee"] as const) {
    const cookie = createAdminSessionValue({ id: "owner:demo", name: "Demo Owner", username: "owner", role });
    assert.ok(cookie);
    assert.equal(verifyAdminSessionValue(cookie).ok, true);
    assert.equal((await kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token: cookie }))).status, 401);
    const withCookie = request("GET", "/api/dispatch/v1/snapshot");
    withCookie.headers.set("Cookie", `jumpingjax-admin-session=${cookie}; jumpingjax-driver-session=${cookie}`);
    assert.equal((await kit.handlers.snapshot(withCookie)).status, 401);
  }
});

test("a driver cannot send dispatch-only events", async () => {
  const kit = setup();
  const alex = await tokenFor(kit, "alex");
  await snapshot(kit, alex);
  const before = JSON.stringify(kit.day());
  const dispatchOnly: Array<Record<string, unknown>> = [
    { type: "dispatch.assign", jobId: "T-1004-delivery", crewId: "crew-1" },
    { type: "dispatch.allocate", jobId: "T-1001-delivery", unitId: "unit-0005" },
    { type: "dispatch.crewVehicles", crewId: "crew-1", truckId: "truck-a" },
    { type: "dispatch.optimize", crewId: "crew-1" },
    { type: "dispatch.emergencyReassign", crewId: "crew-1", note: "crew-2" },
    { type: "dispatch.announce", title: "Hello" },
    { type: "dispatch.crewMembers", crewId: "crew-2", ids: ["driver:alex"] },
    { type: "dispatch.crewCreate", title: "Crew 9" },
    { type: "dispatch.shiftSet", employeeId: "driver:alex", start: 1, end: 2 },
    { type: "dispatch.shiftReopen", employeeId: "driver:alex" },
  ];
  for (const event of dispatchOnly) {
    const answer = await send(kit, alex, event);
    assert.deepEqual([answer.status, answer.body], [403, { error: "Only dispatch can do this." }], String(event.type));
  }
  assert.equal(JSON.stringify(kit.day()), before);
  assert.equal(kit.store.events.size, 0, "a refused change is not remembered, so it can be sent again later");

  // The same change from dispatch is accepted.
  const dana = await tokenFor(kit, "dana");
  const accepted = await send(kit, dana, { type: "dispatch.assign", jobId: "T-1004-delivery", crewId: "crew-2" });
  assert.deepEqual([accepted.status, accepted.body], [200, { ok: true, duplicate: false }]);
});

test("a driver's snapshot holds only their crew's work, and nobody's phone number", async () => {
  const kit = setup();
  const alex = await snapshot(kit, await tokenFor(kit, "alex"));
  assert.equal(alex.viewerId, "driver:alex");
  assert.equal(alex.generatedAt, START);
  assert.equal(alex.date, "2027-01-15");
  assert.deepEqual(alex.jobs.map((job) => job.id).sort(), ["T-1001-delivery", "T-1001-pickup", "T-1002-delivery", "T-1002-pickup"]);
  assert.ok(alex.jobs.every((job) => job.crewId === "crew-1"));
  assert.deepEqual(alex.crews.map((crew) => crew.id), ["crew-1"]);
  assert.deepEqual(alex.employees.map((person) => person.id).sort(), ["driver:alex", "driver:riley"]);
  assert.deepEqual(alex.shifts.map((shift) => shift.employeeId), ["driver:alex"]);
  assert.deepEqual(alex.units.map((unit) => unit.id).sort(), ["unit-0001", "unit-0002", "unit-0101", "unit-0102"]);
  assert.deepEqual(alex.vehicles.map((vehicle) => vehicle.id).sort(), ["trailer-short", "truck-a"]);

  const sam = await snapshot(kit, await tokenFor(kit, "sam"));
  assert.deepEqual(sam.jobs.map((job) => job.id).sort(), ["T-1003-delivery", "T-1003-pickup"]);

  const owner = await snapshot(kit, await tokenFor(kit, "owner"));
  assert.equal(owner.jobs.length, 8);
  assert.equal(owner.employees.length, 5);

  for (const view of [alex, sam, owner]) {
    const text = JSON.stringify(view);
    assert.doesNotMatch(text, /"[^"]*(phone|email|mobile|card|password|token)[^"]*"\s*:/i);
    assert.doesNotMatch(text, /\+?1?[ (-]*\d{3}[) -]+\d{3}[ -]\d{4}/, "no phone-number-shaped text");
  }
});

test("the same Idempotency-Key answers again without changing anything", async () => {
  const kit = setup();
  const dana = await tokenFor(kit, "dana");
  const first = await send(kit, dana, { type: "dispatch.announce", title: "Rain at noon", note: "Bring tarps." }, "announce-1");
  assert.deepEqual([first.status, first.body], [200, { ok: true, duplicate: false }]);
  const saved = JSON.stringify(kit.day());
  const version = kit.day().version;

  const again = await send(kit, dana, { type: "dispatch.announce", title: "Rain at noon", note: "Bring tarps." }, "announce-1");
  assert.deepEqual([again.status, again.body], [200, { ok: true, duplicate: true }]);
  // Same key with a different body, or from another person: still the first answer, still no change.
  const changed = await send(kit, dana, { type: "dispatch.announce", title: "Something else" }, "announce-1");
  assert.deepEqual([changed.status, changed.body], [200, { ok: true, duplicate: true }]);
  const unreadable = await kit.handlers.events(request("POST", "/api/dispatch/v1/events", { token: dana, key: "announce-1", body: "not json" }));
  assert.equal(unreadable.status, 200);
  const other = await send(kit, await tokenFor(kit, "owner"), { type: "dispatch.announce", title: "Third" }, "announce-1");
  assert.deepEqual(other.body, { ok: true, duplicate: true });

  assert.equal(JSON.stringify(kit.day()), saved);
  assert.equal(kit.day().version, version);
  assert.equal(kit.day().state.announcements.filter((entry) => entry.id === "announce-1").length, 1);
  assert.equal(kit.store.events.size, 1);
});

test("events need a key and a readable body, and rule refusals carry their status and words", async () => {
  const kit = setup();
  const alex = await tokenFor(kit, "alex");
  const noKey = await kit.handlers.events(request("POST", "/api/dispatch/v1/events", { token: alex, body: { type: "shift.clockIn", at: 1 } }));
  assert.deepEqual([noKey.status, await noKey.json()], [400, { error: "Idempotency-Key is required." }]);
  for (const body of ["not json", { type: "job.fly", at: 1 }, { type: "job.advance" }, { type: "job.advance", at: 1, status: "teleported" }]) {
    const answer = await kit.handlers.events(request("POST", "/api/dispatch/v1/events", { token: alex, key: `bad-${++keys}`, body }));
    assert.deepEqual([answer.status, await answer.json()], [400, { error: "The change could not be read." }]);
  }
  const early = await send(kit, alex, { type: "job.advance", jobId: "T-1001-delivery", status: "preparing" });
  assert.deepEqual([early.status, early.body], [422, { error: "Clock in before working on a job." }]);
  const notMine = await send(kit, alex, { type: "job.advance", jobId: "T-1003-delivery", status: "preparing" });
  assert.deepEqual([notMine.status, notMine.body], [403, { error: "This job is not assigned to you." }]);
  const missing = await send(kit, alex, { type: "job.advance", jobId: "T-9999-delivery", status: "preparing" });
  assert.deepEqual([missing.status, missing.body], [404, { error: "That job is no longer on your route." }]);
  const dana = await tokenFor(kit, "dana");
  assert.equal((await send(kit, dana, { type: "dispatch.crewCreate", title: "crew 1" })).status, 409);

  // A refused change can be sent again with the same key once the cause is fixed.
  assert.equal((await send(kit, alex, { type: "shift.clockIn" })).status, 200);
  const retried = await send(kit, alex, { type: "job.advance", jobId: "T-1001-delivery", status: "preparing" }, early.key);
  assert.deepEqual([retried.status, retried.body], [200, { ok: true, duplicate: false }]);
});

test("changes sent at the same moment are all kept", async () => {
  const kit = setup();
  const dana = await tokenFor(kit, "dana");
  const owner = await tokenFor(kit, "owner");
  await snapshot(kit, dana);
  const versionBefore = kit.day().version;
  const answers = await Promise.all(
    Array.from({ length: 6 }, (_, index) => send(kit, index % 2 ? dana : owner, { type: "dispatch.announce", title: `Notice ${index}` }, `same-moment-${index}`)),
  );
  for (const answer of answers) assert.deepEqual([answer.status, answer.body], [200, { ok: true, duplicate: false }]);
  const titles = kit.day().state.announcements.map((entry) => entry.title);
  for (let index = 0; index < 6; index++) assert.ok(titles.includes(`Notice ${index}`), `Notice ${index} was lost`);
  assert.equal(kit.day().version, versionBefore + 6);
  assert.equal(kit.store.events.size, 6);

  // The store itself refuses a save worked out from an old version.
  const stale = await kit.store.commitEvent({
    date: businessDate(START), expectedVersion: versionBefore, state: kit.day().state, key: "stale", actorId: "dispatch:dana",
    event: { type: "dispatch.announce", at: START, title: "Stale" }, answer: { status: 200, body: { ok: true, duplicate: false } },
  });
  assert.equal(stale, "conflict");
  assert.equal(kit.store.events.has("stale"), false);

  // The same key sent twice at once is applied once.
  const twins = await Promise.all([1, 2].map(() => send(kit, dana, { type: "dispatch.announce", title: "Twin" }, "twin")));
  assert.deepEqual(twins.map((answer) => answer.status), [200, 200]);
  assert.deepEqual(twins.map((answer) => answer.body.duplicate).sort(), [false, true]);
  assert.equal(kit.day().state.announcements.filter((entry) => entry.title === "Twin").length, 1);
});

test("customer messages and payment links are written down and never sent, whatever the switches say", async () => {
  for (const extra of [{}, { DISPATCH_COMMUNICATIONS_ENABLED: "true", DISPATCH_PAYMENT_LINKS_ENABLED: "true" }]) {
    const kit = setup(extra);
    const alex = await tokenFor(kit, "alex");
    const view = await snapshot(kit, alex);
    assert.equal(view.settings.communicationsEnabled, false);
    assert.equal(view.settings.paymentLinksEnabled, false);
    assert.equal(view.settings.simulated, true);

    assert.equal((await send(kit, alex, { type: "shift.clockIn" })).status, 200);
    const text = await send(kit, alex, { type: "comms.request", jobId: "T-1001-delivery", commsKind: "text" });
    assert.equal(text.status, 200);
    const link = await send(kit, alex, { type: "payment.linkRequest", jobId: "T-1001-delivery" });
    assert.equal(link.status, 200);
    assert.equal((await send(kit, alex, { type: "payment.linkRequest", jobId: "T-1001-delivery" })).status, 200);

    const after = await snapshot(kit, alex);
    assert.deepEqual(after.contactLog.map((entry) => [entry.kind, entry.sent]), [["text", false]]);
    const job = after.jobs.find((candidate) => candidate.id === "T-1001-delivery")!;
    assert.ok(job.timeline.some((line) => line.title === "Text recorded (customer messages are off in testing, nothing sent)"));
    assert.ok(job.timeline.some((line) => line.title === "Payment link requested (links are off in testing, nothing sent)"));
    assert.ok(!job.timeline.some((line) => / sent$/.test(line.title)));
    assert.ok(!("url" in job.payment) && !("link" in job.payment));

    const written = [...kit.store.integrationRequests.values()];
    assert.deepEqual(written.map((entry) => [entry.kind, entry.sent]).sort(), [["communication", false], ["paymentLink", false]]);
    assert.doesNotMatch(JSON.stringify(written), /phone|email|card/i);
  }
  assert.equal(outboundCalls, 0);
});

test("employee location is refused unless tracking is switched on, the person is on duty and has agreed", async () => {
  const fixes = [
    { point: { lat: 34.19, lon: -82.16 }, accuracy: 10, at: START + 60_000 },
    { point: { lat: 34.2, lon: -82.15 }, accuracy: 10, at: START + 180_000 },
  ];
  const off = setup({ DISPATCH_TRACKING_ENABLED: undefined });
  const offToken = await tokenFor(off, "alex");
  assert.equal((await snapshot(off, offToken)).settings.trackingEnabled, false);
  await send(off, offToken, { type: "shift.clockIn" });
  await send(off, offToken, { type: "shift.consent", consent: true });
  assert.equal((await send(off, offToken, { type: "location.batch", fixes })).status, 403);
  assert.deepEqual(off.day().state.tracks, []);

  const kit = setup();
  const alex = await tokenFor(kit, "alex");
  await send(kit, alex, { type: "shift.clockIn" });
  assert.equal((await send(kit, alex, { type: "location.batch", fixes })).status, 403, "no consent yet");
  await send(kit, alex, { type: "shift.consent", consent: true });
  assert.equal((await send(kit, alex, { type: "location.batch", fixes })).status, 200);
  assert.equal(kit.day().state.tracks[0].fixCount, 2);
  // Clocking out removes the last position.
  kit.clock.now = START + 600_000;
  await send(kit, alex, { type: "shift.clockOut" });
  assert.equal(kit.day().state.tracks[0].last, undefined);
  // Another driver never sees it.
  assert.deepEqual((await snapshot(kit, await tokenFor(kit, "sam"))).tracks, []);
});

test("media uploads keep a description only, by PUT or POST", async () => {
  const kit = setup();
  const alex = await tokenFor(kit, "alex");
  const image = Buffer.from("synthetic image bytes").toString("base64");
  for (const method of ["PUT", "POST"]) {
    const answer = await kit.handlers.media(request(method, "/api/dispatch/v1/media/photo-1", { token: alex, key: "photo-1", body: { contentType: "image/jpeg", data: image } }), "photo-1");
    assert.deepEqual([answer.status, await answer.json()], [200, { ok: true }]);
  }
  assert.equal(kit.store.media.size, 1, "the same id replaces");
  const saved = kit.store.media.get("photo-1")!;
  assert.deepEqual([saved.contentType, saved.byteSize, saved.uploadedBy], ["image/jpeg", 21, "driver:alex"]);
  assert.ok(!JSON.stringify(saved).includes(image));

  const bad: Array<[string, unknown]> = [
    ["../secret", { contentType: "image/jpeg", data: image }],
    ["photo-2", { contentType: "text/html", data: image }],
    ["photo-2", { contentType: "image/jpeg", data: "not base64!" }],
    ["photo-2", { contentType: "image/jpeg" }],
    ["photo-2", "not json"],
  ];
  for (const [id, body] of bad) {
    const answer = await kit.handlers.media(request("PUT", "/api/dispatch/v1/media/x", { token: alex, body }), id);
    assert.equal(answer.status, 400, JSON.stringify([id, body]));
  }
  assert.equal(kit.store.media.size, 1);
});

test("agreements open only for the caller's own orders, as a generated sample", async () => {
  const kit = setup();
  const alex = await tokenFor(kit, "alex");
  const open = async (token: string, order: string) => {
    const answer = await kit.handlers.agreement(request("GET", `/api/dispatch/v1/agreements/${order}`, { token }), order);
    return { status: answer.status, body: (await answer.json()) as Record<string, string> };
  };
  const mine = await open(alex, "T-1001");
  assert.equal(mine.status, 200);
  assert.equal(mine.body.contentType, "application/pdf");
  const pdf = Buffer.from(mine.body.data, "base64").toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.trimEnd().endsWith("%%EOF"));
  assert.match(pdf, /DEMO, not a real document/);
  assert.match(pdf, /Test Customer Maple/);

  assert.deepEqual(await open(alex, "T-1003"), { status: 403, body: { error: "This order is not assigned to you." } });
  assert.deepEqual(await open(alex, "T-0000"), { status: 404, body: { error: "No such order." } });
  assert.equal((await open(await tokenFor(kit, "dana"), "T-1003")).status, 200);

  const day = kit.store.days.get(businessDate(START))!;
  day.state.jobs.filter((job) => job.orderRef === "T-1002").forEach((job) => { job.documents.agreementAvailable = false; });
  assert.deepEqual(await open(alex, "T-1002"), { status: 404, body: { error: "No agreement is on file." } });
});

test("the bookings data source is not built and refuses every request", async () => {
  const kit = setup({ DISPATCH_API_DATA: "bookings" });
  const signInAnswer = await signIn(kit, "dana");
  assert.equal(signInAnswer.response.status, 501);
  assert.match(String(signInAnswer.body.error), /not enabled/);
  const view = await kit.handlers.snapshot(request("GET", "/api/dispatch/v1/snapshot", { token: "anything" }));
  assert.equal(view.status, 501);
  assert.equal(kit.store.days.size, 0);
});

test("a new business day starts from a fresh synthetic day", async () => {
  const kit = setup();
  const dana = await tokenFor(kit, "dana");
  await send(kit, dana, { type: "dispatch.announce", title: "Today only" });
  kit.clock.now = START + 10 * 3600 * 1000;
  const late = await tokenFor(kit, "dana");
  assert.equal((await snapshot(kit, late)).date, "2027-01-15");
  kit.clock.now = START + 20 * 3600 * 1000;
  const next = await snapshot(kit, await tokenFor(kit, "dana"));
  assert.equal(next.date, "2027-01-16");
  assert.deepEqual(next.announcements.map((entry) => entry.id), ["a1"]);
  assert.equal(kit.store.days.size, 2);
});

test("no test reached the network", () => {
  assert.equal(outboundCalls, 0);
});
