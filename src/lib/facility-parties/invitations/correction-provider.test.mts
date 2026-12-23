import assert from "node:assert/strict";
import test from "node:test";
import { proposeInvitationCorrection } from "./correction-provider";

test("invitation correction generation proposes bounded changes without action tools or party data", async context => {
  const old = { ALLOW_DIRECT_OPENAI: process.env.ALLOW_DIRECT_OPENAI, OPENAI_API_KEY: process.env.OPENAI_API_KEY };
  process.env.ALLOW_DIRECT_OPENAI = "true"; process.env.OPENAI_API_KEY = "unit-test-only";
  context.after(() => { for (const [key, value] of Object.entries(old)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  let sent: Record<string, unknown> = {};
  const plan = { headline: "Celebrate with {name}!", optionIndex: 2, artworkQuery: null, explanation: "Try this friendlier wording in the banner layout." };
  const result = await proposeInvitationCorrection("Make the wording friendlier and try a banner", undefined, async (_url, init) => { sent = JSON.parse(String(init?.body)); return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(plan) } }] }); });
  assert.deepEqual(result, plan);
  assert.equal(sent.tools, undefined); assert.equal(sent.store, false);
  assert.equal((sent.messages as Array<{ content: string }>).at(-1)?.content, "Make the wording friendlier and try a banner");
  const image = "data:image/jpeg;base64,/9j/2Q==";
  await proposeInvitationCorrection("Use this picture", undefined, async (_url, init) => {
    const message = JSON.parse(String(init?.body)).messages.at(-1);
    assert.equal(message.content[0].text, "Use this picture");
    assert.equal(message.content[1].image_url.url, image);
    return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(plan) } }] });
  }, image);
  await assert.rejects(proposeInvitationCorrection("Use this picture", undefined, undefined, "https://example.com/image.jpg"), { name: "ZodError" });
  await assert.rejects(proposeInvitationCorrection("Fix the picture", undefined, async () => Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ ...plan, artworkQuery: "dinosaur", url: "https://invented.test" }) } }] })));
  await assert.rejects(proposeInvitationCorrection("Fix the message", undefined, async () => Response.json({ choices: [{ finish_reason: "length", message: { content: "incomplete" } }] })));
});

test("agent sees the current artwork, recent choices and text together for any theme",async context=>{
 const {adviseOnInvitation}=await import("./correction-provider");
 const old={ALLOW_DIRECT_OPENAI:process.env.ALLOW_DIRECT_OPENAI,OPENAI_API_KEY:process.env.OPENAI_API_KEY};
 process.env.ALLOW_DIRECT_OPENAI="true";process.env.OPENAI_API_KEY="fixture";
 context.after(()=>{for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;});
 const image="data:image/jpeg;base64,/9j/2Q==";
 for(const theme of ["Bluey","Robots","Flower garden"]){
 const history=[{request:"Which subject?",reply:"1. On the left"}];
 const result=await adviseOnInvitation("The second one", {theme,history},image,AbortSignal.timeout(2000),async (_,init)=>{
 const body=JSON.parse(String(init?.body)),parts=body.messages.at(-1).content;
 assert.equal(body.store,false);assert.equal(body.tools,undefined);
 assert.deepEqual(JSON.parse(parts[0].text),{theme,history,message:"The second one"});
 assert.equal(parts[1].image_url.url,image);
 return Response.json({choices:[{finish_reason:"stop",message:{content:JSON.stringify({reply:"Try the subject on the right",suggestions:[{subject:"Right",reason:"Most visible",x:.7,y:.4,zoom:2}]})}}]});
 });
 assert.equal(result.suggestions.length,1);
 }
});
