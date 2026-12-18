import test from "node:test";
import assert from "node:assert/strict";
import { briefSchema, direction } from "./creative";
import { venues, weather } from "./event-scene";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";
import {
  fresh,
  signature,
  brief,
} from "../../app/admin/social-posts/studio/project";
import {
  startEvent,
  readyShot,
  moveScene,
} from "../../app/admin/social-posts/studio/event";
const p = {
  title: "Pirate Waterslide",
  slug: "pirate",
  url: "/slide.jpg",
  link: "https://example.com/slide",
  category: "water-slides",
  age: "",
  description: "",
};
const first = () => startEvent(fresh(p), p);
test("venue, weather, crowd and catalog references survive into realistic directions", () => {
  const d = first(),
    s = d.shots[0],
    e = s.event!;
  e.venue = "High school football game";
  e.weather = "Evening lights";
  e.flow = "Mixed festival activity";
  e.locationRef = "field";
  e.extras = [
    {
      name: "Popcorn machine",
      quantity: 2,
      zone: "Left",
      reference: "popcorn",
    },
    { name: "Cornhole boards", quantity: 1, zone: "Right", reference: "" },
    {
      name: "Generator",
      quantity: 1,
      zone: "Service area",
      reference: "generator",
    },
  ];
  const b = briefSchema.parse(brief(d, p, s)),
    text = direction(b, false),
    video = direction(b, true);
  for (const v of [
    "football",
    "Image 2",
    "Image 3",
    "2 × Popcorn",
    "Evening lights",
    "Cornhole boards",
    "isolated fenced",
    "Mixed festival activity",
  ])
    assert.ok(text.includes(v), v);
  assert.match(video, /walk in different directions/);
  assert.doesNotMatch(video, /Image 2/);
  assert.match(video, /five-second/);
});
test("all built-in venues pass review, wet outdoor scenes pause activity and indoors stay dry", () => {
  const d = first(),
    s = d.shots[0],
    e = s.event!;
  for (const venue of venues) {
    e.venue = venue;
    const prompt = direction(brief(d, p, s), false);
    const gate = evaluateEditedPromptCompliance({
      prompt,
      title: "Birthday Photo Journey",
      caption: "A look back through the years at Jumping Jax.",
      campaignId: "birthday-parties",
      posts: [],
    });
    assert.equal(gate.decision, "allow", venue + gate.summary);
  }
  for (const v of weather) {
    e.venue = "Church lawn";
    e.weather = v;
    const prompt = direction(brief(d, p, s), true);
    assert.equal(
      prompt.includes("Outdoor play is closed"),
      v === "Light rain" || v === "Snowfall",
    );
  }
  e.venue = "School gym";
  assert.match(direction(brief(d, p, s), false), /Dry interior/);
  e.crowd = "Setup only";
  assert.match(direction(brief(d, p, s), false), /No people anywhere/);
});
test("only current renders count and scene order keeps individual settings and media", () => {
  const d = first(),
    s = d.shots[0];
  assert.equal(s.seconds, 5);
  assert.equal(d.format, "Reel");
  s.still = new Blob();
  s.stillKey = signature(d, p, s);
  assert.ok(readyShot(d, [p], s, true));
  assert.ok(!readyShot(d, [p], s));
  s.clip = new Blob();
  s.clipKey = s.stillKey;
  assert.ok(readyShot(d, [p], s));
  const other = { ...s, event: { ...s.event!, venue: "Church lawn" as const } };
  assert.ok(!readyShot(d, [p], other));
  d.shots.push(other, { ...other, imported: "game.mp4" });
  const moved = moveScene(d, 2);
  assert.equal(moved.shots[2], s);
  assert.equal(moved.shots[0].event?.venue, "Church lawn");
  assert.ok(readyShot(d, [p], moved.shots[1]));
  assert.equal(moved.index, 2);
  assert.equal(d.shots.length, 3);
});
