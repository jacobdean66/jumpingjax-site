import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { createRequire } from "node:module";
import { after, test } from "node:test";

// Supply Next's request context so these tests execute the actual cookie guards.
Object.assign(globalThis, { AsyncLocalStorage });
const require = createRequire(import.meta.url);
const { workUnitAsyncStorage } = require("next/dist/server/app-render/work-unit-async-storage.external");
const { workAsyncStorage } = require("next/dist/server/app-render/work-async-storage.external");
const { RequestCookies } = require("next/dist/compiled/@edge-runtime/cookies");
const { createAdminSessionValue, ADMIN_SESSION_COOKIE } = await import("../admin/delivery-auth");
const { GET } = await import("../../app/api/mobile/me/route");
const { POST, DELETE } = await import("../../app/api/mobile/push-devices/route");
const saved = { ...process.env };
const original = globalThis.fetch;
after(() => { globalThis.fetch = original; process.env = saved; });
process.env.ADMIN_SESSION_SECRET = "synthetic-mobile-route-test";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mobile-db.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const cookie = createAdminSessionValue({ id: "owner", name: "Example", username: "test", role: "owner" });
const staff = { [ADMIN_SESSION_COOKIE]: cookie };
let account: { role: string; is_active: boolean } | null = { role: "employee", is_active: true };
let writes = 0;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.equal(url.origin, "https://mobile-db.test");
  if (url.pathname.endsWith("/admin_staff_users")) {
    assert.equal(url.searchParams.get("id"), "eq.owner");
    return Response.json(account ? [account] : []);
  }
  assert.ok(url.pathname.endsWith("/staff_push_devices"));
  if (init?.method === "POST") {
    assert.equal(url.searchParams.get("on_conflict"), "token,bundle_id,environment");
    assert.equal(JSON.parse(String(init.body)).owner_id, "owner");
  } else {
    assert.equal(init?.method, "DELETE");
    assert.equal(url.searchParams.get("owner_id"), "eq.owner");
    assert.equal(url.searchParams.get("environment"), "eq.development");
    assert.equal(url.searchParams.get("bundle_id"), "eq.com.jumpingjaxllc.operations");
  }
  writes++;
  return new Response(null, { status: 204 });
};
function context<T>(values: Record<string, string | null>, callback: () => T): T {
  const cookies = new RequestCookies(new Headers({ cookie: Object.entries(values).map(([key, value]) => `${key}=${value}`).join("; ") }));
  return workAsyncStorage.run({ route: "/synthetic", isStaticGeneration: false }, () => workUnitAsyncStorage.run({ type: "request", phase: "render", cookies }, callback));
}

test("direct mobile requests enforce account state and scope device changes", async () => {
  const me = () => GET(new Request("https://app.test/api/mobile/me"));
  const request = (method: string) => new Request("https://app.test/api/mobile/push-devices", {
    method, body: JSON.stringify({ token: "a".repeat(64), platform: "ios", environment: "development",
      bundleId: "com.jumpingjaxllc.operations", appVersion: "1", owner_id: "ignored" }),
  });
  assert.equal((await context({}, me)).status, 401);
  assert.equal((await context({}, () => POST(request("POST")))).status, 401);
  const response = await context(staff, me);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal((await response.json()).permissions.includes("edit.staff"), false);
  assert.equal((await context(staff, () => POST(request("POST")))).status, 200);
  assert.equal((await context(staff, () => DELETE(request("DELETE")))).status, 200);
  account = { role: "owner", is_active: false };
  assert.equal((await context(staff, me)).status, 401);
  account = null;
  assert.equal((await context(staff, () => POST(request("POST")))).status, 401);
  assert.equal(writes, 2);
});
