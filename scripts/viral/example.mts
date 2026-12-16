import { handle, list, add } from "../../src/lib/viral/store";
import { readFileSync } from "node:fs";
if (!(await list("settings")).length)
  await add("settings", {
    settings: JSON.parse(readFileSync("scripts/viral/profile.json", "utf8")),
  });
const state = await handle({
  action: "search",
  query: { platform: "events", keyword: "Christmas" },
});
console.log(
  state.status,
  state.history!.map(({ item, score, id }) => [
    item.title,
    item.eventAt,
    item.url,
    score.total,
    id,
  ]),
);
