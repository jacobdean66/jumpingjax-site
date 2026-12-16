import { test } from "node:test";
import assert from "node:assert/strict";
import { discover, competitors } from "./sources.ts";

test("credential gates do not call partner APIs", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => {
    throw Error();
  });
  for (const platform of [
    "instagram",
    "youtube",
    "facebook",
    "reddit",
    "tiktok",
  ]) {
    const { status, items } = await discover({}, { platform });
    assert.equal(items.length, 0);
    assert.equal(status.length, 1);
  }
  await discover({}, { competitor: "https://localhost/a" });
  assert.equal(fetch.mock.callCount(), 0);
});

test("filters event date in UTC and strips markup", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    Response.json({
      events: [
        {
          url: "https://discovergreenwood.com/event/x",
          title: "Holiday &amp; Craft",
          description: "<b>art</b>",
          start_date: "2026-12-19 10:00:00",
          utc_start_date: "2026-12-19 15:00:00",
          date_utc: "2026-12-01 10:00:00",
        },
      ],
    }),
  );
  const s = { location: "Greenwood, SC" };
  const q = { platform: "events", keyword: "craft", from: "2026-12-19" };
  const r = await discover(s, q);
  assert.equal(r.items[0].title, "Holiday & Craft");
  assert.match(r.items[0].description, /· art$/);
  assert.equal(
    (await discover(s, { ...q, from: "2026-12-20" })).items.length,
    0,
  );
});

test("competitor sample deduplicates and respects embed policy", async (t) => {
  const name = "https://www.dailymotion.com/sample";
  const s = { competitors: [name], topics: ["birthday"] };
  const v = {
    title: "Sale",
    created_time: 1700000000,
    id: "xa",
    views_total: 8,
    allow_embed: false,
  };
  t.mock.method(globalThis, "fetch", () =>
    Response.json({ list: [v, v, { ...v, id: "xb", views_total: 0 }] }),
  );
  const r = await discover(s, { competitor: name });
  assert.equal(r.items.length, 2);
  assert.equal(r.items[0].embed, undefined);
  assert.match(competitors(r.items, s).join(" "), /median 4.*birthday/);
});

test("source errors cannot leak credentials", async (t) => {
  t.mock.method(globalThis, "fetch", () => {
    throw Error("secret");
  });
  const { status } = await discover(
    {},
    { platform: "youtube" },
    { youtubeKey: "secret" },
  );
  assert.match(status.join(""), /unavailable/);
  assert.doesNotMatch(status.join(""), /secret/);
});
