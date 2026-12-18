import test from "node:test";
import assert from "node:assert/strict";
import { playSources } from "./play-sources";
import {
  actionsFor,
  briefSchema,
  direction,
  worlds,
  goals,
  rank,
  suggest,
} from "./creative";
import {
  brief,
  fresh,
  metric,
  signature,
  track,
} from "../../app/admin/social-posts/studio/project";
import {
  options,
  interpret,
  refine,
} from "../../app/admin/social-posts/studio/ideas";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";
const products = playSources().map((p, i) => ({
  ...p,
  slug: String(i),
  description: "",
  age: "",
}));
const p = {
  ...products[0],
  title: "Pirate waterslide",
  category: "water-slides",
};
test("catalog directions pass scene review and stay within the render schema", () => {
  assert.ok(products.length > 5);
  for (const product of products) {
    const d = fresh(product);
    for (const shot of d.shots) {
      const b = briefSchema.parse(brief(d, product, shot));
      const prompt = direction(b, true);
      const gate = evaluateEditedPromptCompliance({
        prompt,
        title: "Birthday Photo Journey",
        caption: "A look back through the years at Jumping Jax.",
        campaignId: "birthday-parties",
        posts: [],
      });
      assert.equal(gate.decision, "allow", product.title + gate.summary);
      assert.match(prompt, /sidelines/);
    }
  }
});
test("distinct directions retain the selected product and theme", () => {
  for (const [w, world] of worlds.entries()) {
    for (const goal of goals) {
      const ideas = options(p, goal, w, 0, [], [], false, "", "");
      assert.equal(new Set(ideas.map((i) => i.hook)).size, 5);
      for (const idea of ideas) {
        assert.equal(idea.theme, world[0]);
        if (goal === "No people")
          assert.ok(idea.beats.every((b) => b.cast === "Nobody"));
        const next = refine(idea, p, "Setting only", 1);
        assert.equal(idea.beats[1].action, next.beats[1].action);
        assert.notEqual(idea.beats[1].environment, next.beats[1].environment);
        assert.deepEqual(idea.beats[0], next.beats[0]);
      }
    }
  }
});
test("suggestions account for the play area and visibility", () => {
  assert.match(actionsFor(p)[0], /seated/);
  assert.match(
    actionsFor({ category: "bounce-houses", title: "Castle" })[0],
    /bounces/,
  );
  assert.match(
    actionsFor({ category: "inflatable-games", title: "Basketball" })[0],
    /hoop|basket|shot/i,
  );
  assert.equal(
    interpret("funny dad watching a slide", [p], products[0]).found,
    p,
  );
  const hidden = options(
    p,
    "Laughs",
    0,
    0,
    [],
    [],
    false,
    "",
    "landing hidden",
  );
  assert.ok(
    hidden.every((i) => actionsFor(p).slice(-6).includes(i.beats[1].action)),
  );
});
test("feedback adjusts suggestions, timing does not invalidate a take", () => {
  const d = fresh(p),
    s = d.shots[1],
    key = signature(d, p, s);
  assert.equal(signature(d, p, { ...s, text: "New", seconds: 7 }), key);
  assert.notEqual(signature(d, p, { ...s, mood: "Curious" }), key);
  const down = track(d, p, { failure: 4, vote: -1 });
  assert.ok(rank(metric(down, p)) < 0);
  assert.notEqual(
    suggest(p, d.goal, -1, 0, down.history, []).theme,
    d.idea.theme,
  );
});
import { stories, story } from "../../app/admin/social-posts/studio/stories";
test("all fifteen story cards make valid three-shot plans with a sideline alternative for adults", () => {
  assert.equal(stories.length, 15);
  const d = fresh(p);
  for (const [j] of stories.entries()) {
    const { idea } = story(p, j, false);
    assert.equal(idea.beats.length, 3);
    for (const beat of idea.beats)
      briefSchema.parse({ ...brief(d, p, d.shots[0]), beat });
  }
  assert.match(story(p, 3, false).idea.beats[1].action, /sidelines/);
  assert.match(story(p, 3, true).idea.beats[1].action, /adult takes/i);
});
test("built-in hooks and captions pass draft review without a date or availability claim", () => {
  for (const [j] of worlds.entries()) {
    const idea = suggest(p, goals[0], j, 0, [], []);
    const gate = evaluateEditedPromptCompliance({
      title: idea.theme + " · " + p.title,
      caption: idea.hook + " " + idea.cta + " " + p.link,
      prompt: idea.beats
        .map((b) =>
          [
            b.name,
            b.action,
            b.reaction,
            b.camera,
            b.equipment,
            b.environment,
            b.text,
          ].join(" · "),
        )
        .join("\n"),
      campaignId: "birthday-parties",
      posts: [],
    });
    assert.equal(gate.decision, "allow", idea.theme + gate.summary);
  }
});
