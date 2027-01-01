import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { hashDriverPassword } from "./driver-login-policy";

// Synthetic credentials and an in-memory database stand-in only.
const saved = Object.fromEntries(
  ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ADMIN_SESSION_SECRET", "DRIVER_SHARED_PASSWORD"]
    .map((key) => [key, process.env[key]]),
);
const previousFetch = globalThis.fetch;
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic-sign-in-db.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-sign-in-key";
process.env.ADMIN_SESSION_SECRET = "synthetic-sign-in-session-secret";
delete process.env.DRIVER_SHARED_PASSWORD;

const individualPassword = "synthetic-individual-passphrase";
const { hash, salt } = hashDriverPassword(individualPassword);
let sessionsCreated = 0;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.equal(url.origin, "https://synthetic-sign-in-db.test", "Unexpected external request");
  if (url.pathname.endsWith("/driver_login_accounts")) {
    return Response.json(url.searchParams.get("username") === "eq.account driver"
      ? [{ username: "account driver", display_name: "Account Driver", password_hash: hash, password_salt: salt, is_active: true }]
      : []);
  }
  if (url.pathname.endsWith("/booking_rental_items")) {
    return Response.json([{ delivery_driver: "Legacy Driver", pickup_driver: "Account Driver" }]);
  }
  if (url.pathname.endsWith("/driver_location_sessions")) {
    assert.equal(init?.method, "POST");
    sessionsCreated++;
    const row = JSON.parse(String(init?.body));
    return Response.json({ id: "11111111-1111-4111-8111-111111111111", driver_id: row.driver_id, driver_name: row.driver_name }, { status: 201 });
  }
  // Staff lookups: no staff user matches a driver name.
  assert.ok(url.pathname.endsWith("/admin_staff_users"), url.pathname);
  return (init?.method ?? "GET") === "GET" || init?.method === "HEAD"
    ? Response.json([])
    : new Response(null, { status: 201 });
};

const { POST: webSignIn } = await import("../../app/api/driver/session/route");
const { POST: mobileSignIn } = await import("../../app/api/driver/mobile/session/route");
const { DRIVER_SESSION_COOKIE } = await import("./driver-auth");

after(() => {
  globalThis.fetch = previousFetch;
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
beforeEach(() => {
  delete process.env.DRIVER_SHARED_PASSWORD;
});

let address = 0;
function request(path: string, body: unknown, ip = `203.0.113.${++address}`) {
  return new Request(`https://app.test${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}
const web = (username: string, password: string, ip?: string) =>
  webSignIn(request("/api/driver/session", { username, password }, ip));
const mobile = (username: string, password: string, ip?: string) =>
  mobileSignIn(request("/api/driver/mobile/session", { username, password, deviceId: "synthetic" }, ip));

test("the old shared password signs no one in on either sign-in route", async () => {
  for (const username of ["Legacy Driver", "Account Driver", "Nobody"]) {
    for (const password of ["password", "Password", "PASSWORD"]) {
      const webResponse = await web(username, password);
      assert.equal(webResponse.status, 401, `web ${username}`);
      assert.equal(webResponse.headers.get("set-cookie"), null);
      assert.equal((await mobile(username, password)).status, 401, `mobile ${username}`);
    }
  }
  assert.equal(sessionsCreated, 0);
});

test("a short DRIVER_SHARED_PASSWORD stays off, including the old literal", async () => {
  for (const value of ["password", "elevenchars"]) {
    process.env.DRIVER_SHARED_PASSWORD = value;
    assert.equal((await web("Legacy Driver", value)).status, 401);
    assert.equal((await mobile("Legacy Driver", value)).status, 401);
  }
  assert.equal(sessionsCreated, 0);
});

test("individual driver accounts still sign in on both routes", async () => {
  const webResponse = await web(" account  DRIVER ", individualPassword);
  assert.equal(webResponse.status, 200);
  assert.equal((await webResponse.json()).identity.name, "Account Driver");
  assert.match(webResponse.headers.get("set-cookie") ?? "", new RegExp(`^${DRIVER_SESSION_COOKIE}=.+HttpOnly`, "i"));

  const mobileResponse = await mobile("Account Driver", individualPassword);
  assert.equal(mobileResponse.status, 200);
  const body = await mobileResponse.json();
  assert.equal(body.driver.name, "Account Driver");
  assert.ok(body.sessionToken.length > 20);
  assert.equal(sessionsCreated, 1);
});

test("a long DRIVER_SHARED_PASSWORD works only for drivers without their own account", async () => {
  const shared = "synthetic-bridge-passphrase";
  process.env.DRIVER_SHARED_PASSWORD = shared;
  const before = sessionsCreated;

  assert.equal((await web("Legacy Driver", shared)).status, 200);
  assert.equal((await mobile("Legacy Driver", shared)).status, 200);
  assert.equal((await web("Legacy Driver", "password")).status, 401);
  assert.equal((await web("Legacy Driver", `${shared}x`)).status, 401);
  assert.equal((await web("Account Driver", shared)).status, 401);
  assert.equal((await mobile("Account Driver", shared)).status, 401);
  assert.equal((await web("Nobody", shared)).status, 401);
  assert.equal(sessionsCreated, before + 1);

  delete process.env.DRIVER_SHARED_PASSWORD;
  assert.equal((await web("Legacy Driver", shared)).status, 401);
});

test("repeated sign-in attempts from one address are slowed down", async () => {
  for (const [send, ip] of [[web, "198.51.100.7"], [mobile, "198.51.100.8"]] as const) {
    for (let attempt = 1; attempt <= 10; attempt++) {
      assert.equal((await send("Legacy Driver", `wrong-guess-${attempt}`, ip)).status, 401);
    }
    const blocked = await send("Account Driver", individualPassword, ip);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
    // Another address is not affected.
    assert.equal((await send("Legacy Driver", "wrong-guess", "198.51.100.99")).status, 401);
  }
});
