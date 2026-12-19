import { test } from "node:test";
import assert from "node:assert/strict";
import {
  directorIdeas,
  sceneIdeas,
  readStyle,
  styleNotes,
} from "./scene-ideas";
import { buildPlayScene, peopleDirection } from "./play-scene";
import { playSources } from "./play-sources";
import {
  correctedImageDirection,
  reviseScenePrompt,
  sceneCorrection,
} from "./scene-correction";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";

test("five seasonal ideas per scene, no location changes for the venue, style survives save", () => {
  const sources = playSources();
  for (const month of [2, 4, 7, 10, 12]) {
    for (const room of [true, false]) {
      const src = sources[room ? 0 : 1];
      const ideas = sceneIdeas(room, month);
      assert.equal(new Set(ideas.map((i) => i.label)).size, 5);
      for (const idea of ideas) {
        const notes = styleNotes(idea.prompt, true);
        const draft = buildPlayScene(src, "Birthday party", "", notes);
        const prompt = reviseScenePrompt(draft.prompt, notes);
        assert.deepEqual(readStyle(sceneCorrection(prompt)), {
          cartoon: true,
          notes: idea.prompt,
        });
        const image = room
          ? peopleDirection("Birthday party", notes)
          : correctedImageDirection(prompt);
        for (const text of [image, draft.motion]) {
          assert.match(text, /cartoon/i);
          assert.ok(text.includes(idea.prompt));
          if (room)
            assert.doesNotMatch(
              text,
              /rental setting|photoreal|backyard|lawn|cake table/i,
            );
          else
            assert.doesNotMatch(
              text,
              /realistic vertical|lawn in daylight|cake table/i,
            );
          const result = evaluateEditedPromptCompliance({
            title: draft.title,
            caption: draft.caption,
            campaignId: draft.campaign_id,
            posts: [],
            prompt: text,
          });
          assert.equal(result.decision, "allow", result.summary);
        }
      }
    }
  }
});

test("selecting cartoon alone preserves the inflatable-specific activity", () => {
  const source = playSources().find((s) => s.category === "water-slides")!;
  const notes = styleNotes("", true);
  const draft = buildPlayScene(source, "Summer", "", notes);
  assert.match(
    correctedImageDirection(reviseScenePrompt(draft.prompt, notes)),
    /feet first/,
  );
  assert.match(draft.motion, /feet first/);
});

test("every rental gets timed director prompts, separate hooks, and safe facility boundaries", () => {
  for (const source of playSources()) {
    const room = source.category === "facility";
    for (const seconds of [6, 10]) {
      const ideas = directorIdeas(source.category, source.title, 12, seconds);
      assert.equal(new Set(ideas.map((i) => i.label)).size, 8);
      assert.equal(new Set(ideas.map((i) => i.group)).size, 4);
      for (const { prompt, hook } of ideas) {
        assert.ok(prompt.includes("–" + seconds + "s."));
        assert.ok(!prompt.includes(hook));
        assert.equal(prompt.startsWith("Rental setting:"), !room);
        if (room) assert.doesNotMatch(prompt, /lawn|rental|backyard/i);
        const notes = styleNotes(prompt, true);
        assert.ok(notes.length < 1000);
        const draft = buildPlayScene(source, "Birthday party", "", notes);
        assert.ok(draft.motion.includes(prompt));
        assert.equal(
          readStyle(sceneCorrection(reviseScenePrompt(draft.prompt, notes)))
            .notes,
          prompt,
        );
      }
    }
  }
});

test("evergreen ideas remain available year round, actions follow the product", () => {
  const ideas = (month: number, title = "Basketball Shootout") =>
    directorIdeas("inflatable-games", title, month, 10);
  assert.deepEqual(ideas(12).slice(0, 6), ideas(6).slice(0, 6));
  assert.notDeepEqual(ideas(12).slice(6), ideas(6).slice(6));
  assert.match(ideas(1)[0].prompt, /hoop/);
  assert.match(ideas(1, "Football Game")[0].prompt, /throw/);
  assert.match(
    directorIdeas("water-slides", "Mini", 4, 10)[0].prompt,
    /feet first/,
  );
});
