import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneIdeas, readStyle, styleNotes } from "./scene-ideas";
import { buildPlayScene, peopleDirection } from "./play-scene";
import { playSources } from "./play-sources";
import { correctedImageDirection, reviseScenePrompt, sceneCorrection } from "./scene-correction";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";

test("five seasonal ideas per scene, no location changes for the venue, style survives save", () => {
  const sources = playSources();
  for (const month of [2,4,7,10,12]) {
    for (const room of [true,false]) {
      const src = sources[room ? 0 : 1];
      const ideas = sceneIdeas(room, month);
      assert.equal(new Set(ideas.map(i => i.label)).size,5);
      for(const idea of ideas) {
        const notes = styleNotes(idea.prompt,true);
        const draft = buildPlayScene(src,"Birthday party","",notes);
        const prompt = reviseScenePrompt(draft.prompt, notes);
        assert.deepEqual(readStyle(sceneCorrection(prompt)), {cartoon:true,notes:idea.prompt});
        const image = room ? peopleDirection("Birthday party", notes) : correctedImageDirection(prompt);
        for(const text of [image,draft.motion]) {
          assert.match(text,/cartoon/i);
          assert.ok(text.includes(idea.prompt));
          if (room) assert.doesNotMatch(text,/rental setting|photoreal|backyard|lawn|cake table/i);
          else assert.doesNotMatch(text,/realistic vertical|lawn in daylight|cake table/i);
          const result=evaluateEditedPromptCompliance({title:draft.title,caption:draft.caption,campaignId:draft.campaign_id,posts:[],prompt:text});
          assert.equal(result.decision,"allow",result.summary);
        }
      }
    }
  }
});

test("selecting cartoon alone preserves the inflatable-specific activity", () => {
  const source = playSources().find(s=>s.category==="water-slides")!;
  const notes = styleNotes("",true);
  const draft = buildPlayScene(source,"Summer","",notes);
  assert.match(correctedImageDirection(reviseScenePrompt(draft.prompt,notes)),/feet first/);
  assert.match(draft.motion,/feet first/);
});
