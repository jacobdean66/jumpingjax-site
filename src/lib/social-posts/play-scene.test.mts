import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { playSources } from "./play-sources";
import { buildPlayScene } from "./play-scene";
import { resolveApprovedAssetContext, resolveVideoSourceAssetContext } from "./agents/approved-asset-context";
import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";
import { startVideoGeneration, getVideoGenerationStatus } from "./video-engine";

test("every scene starts from a real catalog photo with reviewable themed still and motion", () => {
  const sources = playSources();
  assert.equal(sources[0].category, "facility");
  assert.ok(sources.some(s => s.category === "water-slides"));
  const failures: string[] = [];
  for (const source of sources) {
    assert.ok(existsSync("public" + decodeURIComponent(new URL(source.url).pathname)), source.url);
    assert.ok(resolveApprovedAssetContext(source.url).ok);
    const draft = buildPlayScene(source, "Winter carnival", "");
    assert.equal(draft.source_image_url, source.url);
    assert.ok(draft.caption.includes(source.link));
    for (const prompt of [draft.prompt, draft.motion]) {
      assert.match(prompt, /Winter carnival/);
      const check = evaluateEditedPromptCompliance({ prompt, caption: draft.caption, title: draft.title, campaignId: draft.campaign_id, posts: [] });
      if (!check.allowedToProceed) failures.push(source.title + " " + check.summary);
    }
  }
  assert.deepEqual(failures, []);
});

test("ad copy restrictions still apply to custom promotions", () => {
  const sports = buildPlayScene(playSources().find(s => s.title === "Sports Star")!, "Carnival", "Our Sports Star has a 5 star rating.");
  assert.equal(evaluateEditedPromptCompliance({ prompt: sports.prompt, caption: sports.caption, title: sports.title, campaignId: sports.campaign_id, posts: [] }).allowedToProceed, false);
  const d = buildPlayScene(playSources()[0], "Disco", "Guaranteed availability and free delivery!");
  assert.equal(evaluateEditedPromptCompliance({ prompt: d.prompt, caption: d.caption, title: d.title, campaignId: d.campaign_id, posts: [] }).allowedToProceed, false);
});

test("animate the approved still, reject unrelated images and retrieve the clip", async t => {
  const approved = "https://example.org/scene.jpg";
  const input = { postId: "demo", postApprovedImageUrl: approved };
  assert.equal(resolveVideoSourceAssetContext({ ...input, candidateUrl: "https://example.org/wrong.jpg" }).ok, false);
  const asset = resolveVideoSourceAssetContext({ ...input, candidateUrl: approved });
  assert.ok(asset.ok && asset.kind === "owner-approved-generated");
  const draft = buildPlayScene(playSources()[0], "Space party", "");
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    if (url.includes("/api/status?jobId=clip")) return Response.json({ status: "succeeded", video_url: "https://example.org/clip.mp4" });
    assert.ok(url.endsWith("/api/generate"));
    const body = JSON.parse(String(init.body));
    assert.equal(body.imageUrl, approved);
    assert.equal(body.qualityMode, "high");
    assert.equal(body.duration, 10);
    assert.equal(body.prompt, draft.motion);
    return Response.json({ jobId: "clip", status: "starting" });
  });
  const started = await startVideoGeneration({ prompt: draft.motion, sourceImageUrl: asset.url, qualityMode: "high" });
  assert.equal((await getVideoGenerationStatus(started.jobId)).videoUrl, "https://example.org/clip.mp4");
});

test("the private video worker receives only server credentials and a supported duration", async t=>{
 const old = process.env.JJX_MARKETING_BRIDGE, url = process.env.AI_VIDEO_APP_URL;
 process.env.JJX_MARKETING_BRIDGE="synthetic";
 delete process.env.AI_VIDEO_APP_URL;
 t.after(()=>{if(old===undefined)delete process.env.JJX_MARKETING_BRIDGE;else process.env.JJX_MARKETING_BRIDGE=old;if(url!==undefined)process.env.AI_VIDEO_APP_URL=url;else delete process.env.AI_VIDEO_APP_URL});
 t.mock.method(globalThis,"fetch",async (address:string,init:RequestInit)=>{
  assert.equal(new URL(address).origin, "http://jjx-video-edge:3000");
  assert.equal(new Headers(init.headers).get("authorization"), "Bearer synthetic");
  assert.equal(init.redirect,"error");
  if(init.body)assert.equal(JSON.parse(String(init.body)).duration,5);
  return Response.json({jobId:"test",status:"processing"});
 });
 await startVideoGeneration({sourceImageUrl:"https://example.com/image.jpg",prompt:"A party",duration:5});
 await getVideoGenerationStatus("test");
 process.env.AI_VIDEO_APP_URL="http://jjx-video-edge:3000/";
 await getVideoGenerationStatus("test");
 for(const lookalike of ["https://example.com","http://jjx-video-edge:3000.example.com","https://jjx-video-edge:3000","http://jjx-video-edge:3001"]){
  process.env.AI_VIDEO_APP_URL=lookalike;
  await assert.rejects(getVideoGenerationStatus("test"), /private Contabo endpoint/);
  await assert.rejects(startVideoGeneration({sourceImageUrl:"https://example.com/image.jpg",prompt:"A party"}), /private Contabo endpoint/);
 }
});
