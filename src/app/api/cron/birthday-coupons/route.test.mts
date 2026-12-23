import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

let uncertain = 1;
let runs = 0;
mock.module(new URL("../../../../lib/birthday-coupons/service.ts", import.meta.url).href, {
  namedExports: { runBirthdayCouponOutreach: async () => {
    runs++;
    return { ok: uncertain === 0, uncertain };
  } },
});
const { GET, POST } = await import("./route.ts");

test("unauthorized requests never run and ambiguous delivery returns a non-cacheable failure", async () => {
  const prior = process.env.CRON_SECRET;
  try {
    process.env.CRON_SECRET = "synthetic-cron";
    const url = "https://fixture.invalid/api/cron/birthday-coupons";
    assert.equal((await GET(new NextRequest(url))).status, 401);
    assert.equal(runs, 0);
    const headers = { authorization: "Bearer synthetic-cron" };
    const response = await GET(new NextRequest(url, { headers }));
    assert.equal(response.status, 503);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(await response.json(), { ok: false, uncertain: 1 });
    uncertain = 0;
    assert.equal((await POST(new NextRequest(url, { method: "POST", headers }))).status, 200);
    assert.equal(runs, 2);
  } finally {
    if (prior === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prior;
  }
});
