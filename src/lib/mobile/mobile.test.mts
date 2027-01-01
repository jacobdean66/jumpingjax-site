import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { createServer } from "node:http2";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import test from "node:test";
import { authorizeAssignedResource, authorizeMobile, permissionsFor, type MobileAuthSources } from "./access";
import { apnsPayload, apnsOutcome, apnsToken, sendApns } from "./apns";
import { parsePushDevice, pushDeviceRow } from "./push-devices";

const request = (token?: string) => new Request("https://x.test", token ? { headers: { authorization: `Bearer ${token}` } } : undefined);
const employee = { id: "employee-1", name: "Zoe", username: "zoe", role: "employee" as const };
const owner = { id: "owner", name: "Owner", username: "owner", role: "owner" as const };
const sources = (changes: Partial<MobileAuthSources> = {}): MobileAuthSources => ({
  staffCookie: async () => null, staffAccount: async () => null, driverSession: async () => null, ...changes,
});

test("permissions are enforced per role", async () => {
  assert.deepEqual(await authorizeMobile(request(), null, sources()), { ok: false, status: 401 });
  const staff = sources({ staffCookie: async () => employee });
  assert.equal((await authorizeMobile(request(), "view.rentals", staff)).ok, true);
  assert.deepEqual(await authorizeMobile(request(), "edit.payments", staff), { ok: false, status: 403 });
  assert.equal((await authorizeMobile(request(), "edit.payments", sources({ staffCookie: async () => owner }))).ok, true);
});

test("disabled and demoted accounts lose access before the cookie ends", async () => {
  const off = sources({ staffCookie: async () => employee, staffAccount: async () => ({ role: "employee", active: false }) });
  assert.deepEqual(await authorizeMobile(request(), null, off), { ok: false, status: 401 });
  const demoted = sources({ staffCookie: async () => owner, staffAccount: async () => ({ role: "employee", active: true }) });
  assert.deepEqual(await authorizeMobile(request(), "edit.staff", demoted), { ok: false, status: 403 });
  const promoted = sources({ staffCookie: async () => employee, staffAccount: async () => ({ role: "owner", active: true }) });
  assert.deepEqual(await authorizeMobile(request(), "edit.staff", promoted), { ok: false, status: 403 }, "needs a new sign-in");
  await assert.rejects(authorizeMobile(request(), null, sources({ staffCookie: async () => employee, staffAccount: async () => { throw new Error("down"); } })));
});

test("drivers and read-only agents are limited", async () => {
  const driver = await authorizeMobile(request("t"), "view.routes", sources({ driverSession: async (token) => (token === "t" ? { id: "driver:dan", name: "Dan" } : null) }));
  assert.equal(driver.ok && driver.identity.role, "driver");
  // A bad bearer token must not fall back to a cookie.
  assert.equal((await authorizeMobile(request("bad"), null, sources({ staffCookie: async () => owner }))).ok, false);
  const web = await authorizeMobile(request(), "view.rentals", sources({ staffCookie: async () => ({ ...employee, id: "driver:dan" }) }));
  assert.deepEqual(web, { ok: false, status: 403 });
  const agent = permissionsFor({ id: "a", name: "A", role: "owner", readOnly: true });
  assert.ok(agent.length > 0 && agent.every((permission) => permission.startsWith("view.")));
});

test("device input is validated and the owner comes from the session", () => {
  const good = { token: "a".repeat(64), platform: "ios", environment: "production", bundleId: "com.jumpingjaxllc.operations", appVersion: "1.0 (7)", owner_id: "owner" };
  const device = parsePushDevice(good);
  assert.ok(device);
  assert.equal(pushDeviceRow(device, { id: "employee-1", name: "Zoe", role: "employee", readOnly: false }).owner_id, "employee-1");
  for (const bad of [null, [], { ...good, token: "A".repeat(64) }, { ...good, token: "../x" }, { ...good, platform: "android" },
    { ...good, environment: "test" }, { ...good, bundleId: "com.other.app" }, { ...good, appVersion: "1".repeat(41) }]) assert.equal(parsePushDevice(bad), null);
});

test("APNs token, request and results", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwt = apnsToken({ keyId: "K", teamId: "T", privateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString() });
  const [header, body, signature] = jwt.split(".");
  assert.ok(verify("sha256", Buffer.from(`${header}.${body}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url")));

  const seen: { path: unknown; topic: unknown; body: string }[] = [];
  const server = createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => { text += chunk; });
    req.on("end", () => {
      seen.push({ path: req.headers[":path"], topic: req.headers["apns-topic"], body: text });
      if (String(req.headers[":path"]).endsWith("dead")) { res.writeHead(410); res.end('{"reason":"Unregistered"}'); } else res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const target = { token: "beef", bundleId: "com.jumpingjaxllc.operations", environment: "production" as const };
  assert.equal(await sendApns(jwt, target, { title: "New request", body: "Open the app", path: "/admin/rentals" }, host), "sent");
  assert.equal(await sendApns(jwt, { ...target, token: "dead" }, { title: "a", body: "b" }, host), "gone");
  server.close();
  assert.equal(await sendApns(jwt, target, { title: "a", body: "b" }, "http://127.0.0.1:1"), "retry");
  assert.deepEqual([seen[0].path, seen[0].topic, JSON.parse(seen[0].body).path], ["/3/device/beef", target.bundleId, "/admin/rentals"]);
  assert.deepEqual([apnsOutcome(429, ""), apnsOutcome(503, ""), apnsOutcome(403, "InvalidProviderToken"), apnsOutcome(400, "BadDeviceToken")], ["retry", "retry", "rejected", "gone"]);
});

test("the device table is closed to public keys", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/20270101200000_staff_push_devices.sql", import.meta.url), "utf8");
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.staff_push_devices from anon, authenticated/);
  assert.doesNotMatch(sql, /create policy/);
});

test("previews exclude private message text", () => {
  const payload = JSON.parse(apnsPayload({ title: "Customer", body: "Booking details", path: "/admin/rentals" }));
  assert.deepEqual(payload.aps.alert, { title: "New update", body: "Open the app to view details." });
  assert.equal(payload.path, "/admin/rentals");
});

test("explicit but incomplete credentials never select a different account", async () => {
  const req = new Request("https://x.test", { headers: { authorization: "Bearer" } });
  assert.deepEqual(await authorizeMobile(req, "edit.staff", sources({ staffCookie: async () => owner })), { ok: false, status: 401 });
});

test("current assignment, business and permission must all match", async () => {
  const auth = await authorizeMobile(request(), null, sources({ staffCookie: async () => employee }));
  const resource = { businessId: "A", assignedUserId: employee.id };
  assert.equal(authorizeAssignedResource(auth, "edit.bookings", "A", resource).ok, true);
  assert.equal(authorizeAssignedResource(auth, "edit.payments", "A", resource).ok, false);
  assert.equal(authorizeAssignedResource(auth, "edit.bookings", "B", resource).ok, false);
  resource.assignedUserId = "other";
  assert.equal(authorizeAssignedResource(auth, "edit.bookings", "A", resource).ok, false);
  assert.equal(authorizeAssignedResource(auth, "edit.bookings", "A", null).ok, false);
});
