import { test } from "node:test";
import assert from "node:assert/strict";
import {
  plan,
  storySchema,
  scenePrompt,
  defaultPerson,
  type Story,
} from "./auto-journey";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";

const story: Story = {
  people: [
    { ...defaultPerson, color: "auburn", hair: "Grow longer" },
    { ...defaultPerson, hair: "Thin gradually" },
    { ...defaultPerson, age: "Stay the same age" },
  ],
  kind: "Event",
  destination: "A family reunion on the beach",
  duration: 15,
  years: 30,
  showFaces: true,
  meetAtEnd: true,
  cinematic: true,
};

test("age and cast follow the timeline, with the whole cast in the final shot", () => {
  const timeline = plan(story);
  assert.deepEqual(
    timeline.steps.map((x) => [x.people, x.year]),
    [
      [1, 10],
      [1, 20],
      [3, 30],
    ],
  );
  assert.equal(timeline.price, "1.02");
  assert.equal(plan({ ...story, cinematic: false }).price, "0.12");
  assert.deepEqual(
    plan({ ...story, meetAtEnd: false }).steps.map((s) => s.people),
    [3, 3, 3],
  );
  assert.match(scenePrompt(story, 0), /10 years older/);
  assert.doesNotMatch(scenePrompt(story, 0), /Subject 2/);
  const end = scenePrompt(story, 2);
  for (const phrase of [
    "30 years older",
    "auburn",
    "Grow longer",
    "Thin gradually",
    "same age",
    "Show each face clearly",
    story.destination,
  ])
    assert.ok(end.includes(phrase));
  assert.equal(
    evaluateEditedPromptCompliance({
      prompt: end,
      title: "Birthday Photo Journey",
      caption: "A look back through the years at Jumping Jax.",
      campaignId: "birthday-parties",
      posts: [],
    }).decision,
    "allow",
  );
});
test("run time is independent from age and the number of people is bounded", () => {
  for (let duration = 3; duration <= 30; duration++) {
    const { steps, seconds } = plan({ ...story, duration });
    assert.equal(steps.length * seconds, duration);
    assert.ok(steps.length <= 4 && steps.length >= 2);
  }
  for (const change of [
    { people: [] },
    { people: [...story.people, defaultPerson] },
    { duration: 31 },
    { duration: 0 },
    { years: -1 },
    { destination: "  " },
  ]) {
    assert.equal(storySchema.safeParse({ ...story, ...change }).success, false);
  }
});
