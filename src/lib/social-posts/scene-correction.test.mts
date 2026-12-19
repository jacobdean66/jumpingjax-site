import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneCorrection, reviseScenePrompt, correctedImageDirection, samePostFrame } from "./scene-correction";
import { buildPlayScene } from "./play-scene";
import { playSources } from "./play-sources";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";

test("the latest correction replaces the original action in both renders without changing the caption", () => {
  const notes = "Four children take turns bouncing. Fix the extra hand.";
  for (const source of playSources()) {
    const draft = buildPlayScene(source, "Birthday party", "");
    const prompt = reviseScenePrompt(reviseScenePrompt(draft.prompt, "Old instruction"), notes);
    assert.equal(sceneCorrection(prompt), notes);
    assert.equal(reviseScenePrompt(prompt, ""), draft.prompt);
    const revised = buildPlayScene(source, "Birthday party", "", sceneCorrection(prompt));
    assert.equal(revised.caption, draft.caption);
    for (const text of [correctedImageDirection(prompt), revised.motion]) {
      assert.ok(text.includes(notes));
      assert.doesNotMatch(text, /Old instruction|one child makes|Two spaced children|Another child watches/i);
      assert.match(text, /fully clothed/);
    }
  }
});

test("existing drafts and notes work with the business claim check", () => {
  const draft = buildPlayScene(playSources()[0], "Birthday party", "");
  assert.equal(correctedImageDirection(draft.prompt), draft.prompt);
  const check = (notes: string) => evaluateEditedPromptCompliance({ title: draft.title, caption: draft.caption,
    prompt: reviseScenePrompt(draft.prompt, notes), campaignId: draft.campaign_id, posts: [] });
  assert.equal(check("Add two more children, one bouncing and three cheering.").decision, "allow");
  assert.equal(check("Offer free delivery").decision, "block");
});

test("reference image stays bound to the stored frame for this draft", () => {
  const origin = "https://demo.supabase.co";
  const url = origin + "/storage/v1/object/public/social-media/post/image-123.jpg";
  assert.ok(samePostFrame(url, "post", origin));
  assert.ok(!samePostFrame(url, "other", origin));
  for (const bad of [url + "?key=1", url.replace("demo.", "other."), url.replace("image-", "video-"), null])
    assert.ok(!samePostFrame(bad, "post", origin));
});
