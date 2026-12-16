import test from "node:test";
import assert from "node:assert/strict";
import { gameDay, matchLocalGame, activeGame } from "./occasion";
import { plan } from "./engine";
const now = new Date("2026-12-16T22:00:00Z");
const profile = {
  business: "Jumping Jax LLC",
  cta: "Check your date at https://jumpingjaxllc.com/",
  location: "Greenwood, South Carolina",
};
test("game day needs the seasonal window, theme match and approved product", () => {
  const event = gameDay(now)!;
  assert.equal(event.occasion.theme, "Christmas Basketball");
  assert.match(event.occasion.photo, /basketball-shootout.webp/);
  assert.equal(gameDay(new Date("2027-12-16")), undefined);
  assert.equal(gameDay(new Date("2026-12-26T05:01:00Z")), undefined);
  assert.equal(activeGame({ cta: "https://another.local/" }, now), undefined);
  const draft = plan(event, profile, []);
  assert.equal(
    draft.scenes.reduce((n, x) => n + x.seconds, 0),
    12,
  );
  assert.ok(draft.script.includes(event.occasion.challenge));
  assert.ok(draft.caption.includes(event.occasion.link));
  assert.equal(draft.source, event.url);
  assert.doesNotMatch(draft.script, /setup space|checklist|NBA/);
});
test("local game search rejects expired, unrelated, or untrusted listings", () => {
  const item = {
    platform: "events",
    url: "https://discovergreenwood.com/event/hoops/",
    title: "College basketball game",
    eventAt: "2026-12-19T19:00:00Z",
  };
  assert.equal(matchLocalGame(item, profile, now)?.date, "2026-12-19");
  for (const edit of [
    { eventAt: "2026-12-14" },
    { title: "Basket weaving" },
    { url: "https://example.org" },
    { platform: "local" },
  ])
    assert.equal(matchLocalGame({ ...item, ...edit }, profile, now), undefined);
});
