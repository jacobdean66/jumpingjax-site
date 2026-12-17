import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { execFileSync } from "node:child_process";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { venueImage, venuePlate } from "./venue-render";
import { venueVideo } from "./venue-video";
import { roomCastUrl, peopleDirection } from "./play-scene";

test("only this draft's composed frame can supply the people for animation", () => {
  const origin = "https://demo.supabase.co";
  const url = origin + "/storage/v1/object/public/social-media/abc/locked-12345678-0000-4000-8000-000000000000.png";
  assert.equal(roomCastUrl(url, "abc",origin),url.replace("locked-", "cast-"));
  for(const bad of [url+"?x",url.replace("abc","def"),url.replace("locked-","image-"),url.replace("demo","fake")])
    assert.equal(roomCastUrl(bad,"abc",origin),null);
  assert.doesNotMatch(peopleDirection("Birthday party",""), /cake table|pennants/);
});

test("locked room pixels outside a synthetic subject are unchanged and bad backgrounds fail", async () => {
  const base = sharp({create:{width:480,height:270,channels:3,background:"#00ff00"}});
  const box = {input:{create:{width:120,height:170,channels:3 as const,background:"#ff0000"}},left:180,top:50};
  const {image} = await venueImage(await base.composite([box]).png().toBuffer());
  const before = await sharp(await venuePlate(1080)).removeAlpha().raw().toBuffer();
  const after = await sharp(image).removeAlpha().raw().toBuffer();
  assert.equal(after.length,1080*1920*3);
  let count = 0;
  for(let i=0;i<after.length;i+=3) {
    if (after[i]===before[i] && after[i+1]===before[i+1] && after[i+2]===before[i+2]) continue;
    const x = (i/3)%1080, y = Math.floor(i/3240);
    assert.ok(x>=499 && x<668 && y>=830 && y<1070);
    count++;
  }
  assert.ok(count>30000);
  await assert.rejects(venueImage(image), /Unusable/);
});

test("ten-second keyed video encodes a portrait H264 clip and rejects a scene change",async()=>{
  execFileSync(process.execPath, ["scripts/pack-venue-encoder.mjs"]);
  const sample = (filter:string) => execFileSync(ffmpeg.path,["-v","error","-f","lavfi","-i","color=0x00ff00:s=480x270:r=16:d=10","-vf",filter,"-c:v","libx264","-threads","2","-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"]);
  const clip=await venueVideo(sample("drawbox=x=180:y=50:w=120:h=170:color=red:t=fill"));
  assert.ok(clip.includes(Buffer.from("avc1")));
  await assert.rejects(venueVideo(sample("drawbox=x=0:y=0:w=480:h=270:color=red:t=fill:enable='gt(t,2)'")),/Unusable/);
});

test("cartoon ink changes only the foreground and never recolors the venue", async () => {
  const { overlayPeople, frameSize } = await import("./venue-render");
  const rgb = Buffer.alloc(frameSize, Buffer.from([0,255,0]));
  for(let y=40;y<220;y++) rgb.fill(Buffer.from([241,100,20]),(480*y+155)*3,(480*y+325)*3);
  const plate = Buffer.alloc(720*1280*3, 128);
  const real = overlayPeople(plate,720,rgb);
  const cartoon = overlayPeople(plate,720,rgb,true);
  assert.notDeepEqual(real,cartoon);
  for(let i=0;i<plate.length;i++) if(real[i]===128 && cartoon[i]!==128) assert.fail("room changed");
  assert.ok(cartoon.includes(Buffer.from([24,24,24])));
});

test("the failed birthday brief plays without a provider or color key and keeps the original room", async () => {
  const { birthdayGroup } = await import("./scene-correction");
  const { castPlan, partyCast } = await import("./party-cast");
  const { partyFrame } = await import("./venue-render");
  assert.deepEqual(castPlan(birthdayGroup),["hop","hop","clap","clap","clap","cheer","cheer"]);
  assert.deepEqual(castPlan("3 kids dance"),["dance","dance","dance"]);
  assert.ok(!partyCast("<script>alert(1)</script>").includes("<script>"));
  const plate = await venuePlate(720);
  const still = await partyFrame(plate,720,birthdayGroup).png().toBuffer();
  const next = await partyFrame(plate,720,birthdayGroup,.25).png().toBuffer();
  assert.notDeepEqual(still,next);
  const top = (b:Buffer)=>sharp(b).extract({top:370,left:0,width:720,height:120}).raw().toBuffer();
  assert.deepEqual(await top(still),await top(plate));
});

test("Game Day supplies its own transparent group for the locked play floor", async () => {
  const { isGameDay, sceneIdeas } = await import("./scene-ideas");
  const { gameDayImage } = await import("./venue-render");
  assert.ok(isGameDay(sceneIdeas(true,12)[0].prompt));
  assert.ok(!isGameDay("Four kids play football."));
  const {cast,image}=await gameDayImage();
  const plate=await venuePlate(1080);
  const raw=(bytes:Buffer)=>sharp(bytes).removeAlpha().raw().toBuffer();
  const before=await raw(plate);
  const after=await raw(image);
  assert.deepEqual(before.subarray(0,774*1080*3),after.subarray(0,774*1080*3));
  assert.notDeepEqual(before,after);
  assert.deepEqual(before.subarray(1051*1080*3),after.subarray(1051*1080*3));
  await venueImage(cast);
});
