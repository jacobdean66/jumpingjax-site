import { motionPrompt, preset } from "./directed-journey";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  endings,
  plan,
  storySchema,
  scenePrompt,
  defaultPerson,
  type Story,
} from "./auto-journey";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";

const story: Story = {
  people: [
    {
      ...defaultPerson,
      startAge: 20,
      endAge: 50,
      color: "auburn",
      hair: "Grow longer",
    },
    {
      ...defaultPerson,
      startAge: 60,
      endAge: 30,
      skin: "More wrinkles",
      gender: "Feminine",
      ethnicity: "Brazilian",
      hair: "Thin gradually",
    },
    { ...defaultPerson, startAge: 45, endAge: 45 },
  ],
  kind: "Event",
  destination: "A family reunion on the beach",
  duration: 15,

  showFaces: true,
  meetAtEnd: true,
  cinematic: true,
};

test("age and cast follow the timeline, with the whole cast in the final shot", () => {
  const timeline = plan(story);
  assert.deepEqual(
    timeline.steps.map((x) => [x.people, x.ages]),
    [
      [1, [30, 50, 45]],
      [1, [40, 40, 45]],
      [3, [50, 30, 45]],
    ],
  );
  assert.equal(timeline.price, "1.02");
  assert.equal(plan({ ...story, cinematic: false }).price, "0.12");
  assert.deepEqual(
    plan({ ...story, meetAtEnd: false }).steps.map((s) => s.people),
    [3, 3, 3],
  );
  assert.match(scenePrompt(story, 0), /show age 30 in this frame/);
  assert.doesNotMatch(scenePrompt(story, 0), /Subject 2/);
  const end = scenePrompt(story, 2);
  for (const phrase of [
    "show age 50 in this frame",
    "show age 30 in this frame",
    "More wrinkles",
    "Feminine",
    "Brazilian",
    "auburn",
    "Grow longer",
    "Thin gradually",
    "show age 45 in this frame",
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
    { people: [defaultPerson] },
    { people: [{ ...story.people[0], startAge: -1 }] },
    { people: [{ ...story.people[0], endAge: 121 }] },
    { people: [{ ...story.people[0], endAge: 1985 }] },
    { destination: "  " },
  ]) {
    assert.equal(storySchema.safeParse({ ...story, ...change }).success, false);
  }
});

test("all eight ending types reach the scene generator", () => {
  assert.deepEqual([...endings].sort(), [
    "Animation",
    "Event",
    "Game",
    "Movie",
    "Person",
    "Place",
    "TV show",
    "Theme",
  ]);
  for (const kind of endings) {
    const data = storySchema.parse({ ...story, kind });
    const prompt = scenePrompt(data, 2);
    assert.ok(
      prompt.includes("Destination (" + kind + "): " + story.destination),
    );
    if (["Movie", "Game", "TV show", "Animation"].includes(kind))
      assert.match(prompt, /original setting/);
  }
});

test("action shots start at the first age and reserve the closing beat for the finale", () => {
  const director = {
    look: "Live action" as const,
    ending: "Wave to the crowd",
    scenes: preset("Adventure"),
  };
  const project = storySchema.parse({ ...story, director });
  assert.deepEqual(
    plan(project).steps.map((s) => [s.people, s.ages[0]]),
    [
      [1, 20],
      [1, 35],
      [3, 50],
    ],
  );
  const opening = scenePrompt(project, 0);
  assert.match(opening, /Unroll a map/);
  const first = motionPrompt(director, 0, story.destination);
  assert.match(first, /Dolly forward/);
  assert.doesNotMatch(first, /Wave to the crowd/);
  const ending = motionPrompt(director, 2, story.destination);
  assert.match(ending, /Wave to the crowd/);
  assert.match(ending, /Pull back/);
  for (const prompt of [opening, first, ending])
    assert.equal(
      evaluateEditedPromptCompliance({
        prompt,
        title: "Birthday Photo Journey",
        caption: "A look back through the years at Jumping Jax.",
        campaignId: "birthday-parties",
        posts: [],
      }).decision,
      "allow",
    );
  const single = { ...director, scenes: director.scenes.slice(-1) };
  assert.deepEqual(
    plan({ ...story, director: single }).steps[0].ages,
    [50, 30, 45],
  );
  for (const scenes of [
    [],
    [...director.scenes, ...director.scenes],
    [{ ...director.scenes[0], seconds: 9 }],
  ]) {
    assert.equal(
      storySchema.safeParse({ ...story, director: { ...director, scenes } })
        .success,
      false,
    );
  }
});
