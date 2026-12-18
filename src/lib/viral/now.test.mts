import { test } from "node:test";
import assert from "node:assert/strict";
import { mix, trendList } from "./now.ts";
import { trendBrief } from "./plays.ts";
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
