import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("./page.tsx", import.meta.url), "utf8");
const client = readFileSync(new URL("./WhosHereLive.tsx", import.meta.url), "utf8");
const route = readFileSync(new URL("../../api/admin/open-play/whos-here/route.ts", import.meta.url), "utf8");

test("who's here updates from a staff-authorized current-day endpoint", () => {
  assert.match(page, /WhosHereLive/);
  assert.match(client, /setInterval/);
  assert.match(client, /visibilitychange/);
  assert.match(client, /cache: "no-store"/);
  assert.match(route, /requireStaffAuth/);
  assert.match(route, /businessDayYmdFromInstant\(new Date\(\)\)/);
  assert.match(route, /getOpenPlayDailyReport\(today\)/);
});
