import { test } from "node:test";
import assert from "node:assert/strict";
import { mix, trendList } from "./now.ts";
import { chartSources } from "./charts.ts";
import { trendBrief, filterTrends, categoryOf } from "./plays.ts";
test("alternate sources, skip duplicate plays, keep remote text out of directions", () => {
  const candidate = (title: string) => ({
    title,
    source: "Test",
    metric: "#1",
    url: "https://example.com",
  });
  const list = mix([
    ["Tidy room", "Sort colors", "Snipe for animals", "Jazz Band"].map(
      candidate,
    ),
    ["Chess private content", "Chess"].map(candidate),
  ]);
  assert.deepEqual(
    list.map((r) => r.key),
    ["sort", "chess", "rhythm"],
  );
  assert.ok(!trendBrief(list[1].key)?.text.includes("private content"));
  assert.equal(trendBrief("__proto__"), undefined);
  assert.ok(list.every((r) => trendBrief(r.key)!.action.length <= 350));
});
test("partial chart failures and stale rankings never pad the list", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.startsWith("https://itunes.apple.com/"))
      return Response.json({
        feed: {
          updated: { label: "2020-01-01" },
          entry: [
            {
              "im:name": { label: "Chess" },
              id: { attributes: { "im:id": "345" } },
            },
          ],
        },
      });
    if (!url.startsWith("https://apis.roblox.com/")) throw Error("unavailable");
    const game = {
      name: "Jazz Band",
      contentMaturity: "mild",
      rootPlaceId: 42,
    };
    return Response.json({
      sorts: [
        {
          sortId: "top-trending",
          games: [
            { ...game, isSponsored: true },
            { ...game, contentMaturity: "moderate" },
            game,
          ],
        },
      ],
    });
  });
  const result = await trendList();
  assert.equal(result.signals.length, 1);
  assert.equal(result.signals[0].metric, "Trending #3");
  assert.ok(result.unavailable.includes("App Store"));
});

test("separate ranked songs retain their own sources, filter by category, source and words", async (t) => {
  const sources = chartSources();
  assert.ok(Object.keys(sources).length >= 10);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      data: ["Birthday Dance", "Winter Dance", "Explicit", "Casino night"].map(
        (title, i) => ({
          title,
          artist: { name: "Example" },
          link: "https://www.deezer.com/track/" + i,
          explicit_lyrics: i === 2,
        }),
      ),
    }),
  );
  const songs = await sources.Deezer();
  const rows = mix([songs, [{ ...songs[0], source: "Apple Music" }]]);
  assert.equal(rows.length, 3);
  assert.equal(
    filterTrends(rows, "Music & dance", "Deezer", "WINTER example").length,
    1,
  );
  assert.equal(filterTrends(rows, "Sports", "", "").length, 0);
  assert.equal(
    categoryOf({ ...rows[0], category: undefined, key: "hoops" }),
    "Sports",
  );
  assert.ok(rows.every((r) => trendBrief(r.key)));
});
test("calendar dates stay upcoming, foreign protocols excluded", async (t) => {
  const start = (days: number) =>
    new Date(Date.now() + days * 86400000)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      events: [-1, 2, 45, 3].map((days, i) => ({
        title: "Community festival",
        utc_start_date: start(days),
        url:
          i === 3
            ? "javascript:alert(1)"
            : "https://discovergreenwood.com/event/example/",
      })),
    }),
  );
  const events = await chartSources()["Discover Greenwood"]();
  assert.equal(events.length, 1);
  assert.match(events[0].metric, /Upcoming/);
});
