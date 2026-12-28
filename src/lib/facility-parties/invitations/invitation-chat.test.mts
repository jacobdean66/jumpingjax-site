import test from "node:test";
import assert from "node:assert/strict";
import { invitationChat, warmInvitationModel } from "./invitation-chat";
import { findCast } from "./cast-provider";

test("Qwen theme agent isolates the worker and rejects unsafe or incomplete results", async t => {
  const old = process.env;
  const origin = "https://jacobdean1166--jjx-invitation-qwen-serve.us-east.modal.run";
  process.env = {...old, INVITATION_CHAT_PROVIDER:"qwen-modal", INVITATION_MODAL_ORIGIN:origin,
    INVITATION_MODAL_KEY:"fixture", INVITATION_MODAL_SECRET:"fixture-secret"};
  const originalFetch = globalThis.fetch;
  t.after(() => {process.env=old; globalThis.fetch=originalFetch;});
  let calls = 0;
  const model = "jjx-invitation-qwen";
  const request = {model:"ignored", messages:[{role:"user" as const,content:"Space"}]};
  const transport: typeof fetch = async (url, opts) => {
    calls++;
    assert.equal(opts?.redirect,"error");
    assert.equal(new Headers(opts?.headers).get("X-JJX-Secret"),"fixture-secret");
    if (calls === 1) {
      assert.equal(url,origin+"/health");
      assert.equal(opts?.body,undefined);
      return new Response(null);
    }
    assert.equal(url,origin+"/v1/chat/completions");
    const body = JSON.parse(String(opts?.body));
    assert.equal(body.model,model);
    assert.equal(body.chat_template_kwargs.enable_thinking,false);
    assert.equal(body.tools,undefined);
    if (calls === 2) {
      assert.equal(body.response_format.json_schema.schema.maxItems, 12);
      assert.equal(body.max_tokens, 350);
    }
    return Response.json({model,choices:[{finish_reason:"stop", message:{content:'["Rocket"]'}}]});
  };
  assert(await warmInvitationModel(transport));
  globalThis.fetch=transport;
  assert.deepEqual(await findCast("Space"),{names:["Rocket"],sources:[]});
  const complete = invitationChat(1000,transport)!;
  const image = (url:string) => ({...request,messages:[{role:"user" as const,content:[
    {type:"image_url" as const,image_url:{url}}]}]});
  await complete(image("data:image/jpeg;base64,/9j/2Q=="));
  await assert.rejects(complete(image("https://example.com/image.jpg")));
  await assert.rejects(complete(request,{signal:AbortSignal.abort()}));
  assert.equal(calls,3);
  for (const [served,reason] of [[model,"length"],["wrong","stop"]]) {
    const invalid = invitationChat(1000,async()=>Response.json({model:served,choices:[
      {finish_reason:reason,message:{content:"unsafe"}}]}))!;
    await assert.rejects(invalid(request),/Incomplete/);
  }
  process.env.INVITATION_MODAL_ORIGIN=origin+".example.com";
  assert.equal(invitationChat(1000),null);
  assert.equal(await warmInvitationModel(transport),false);
  process.env.INVITATION_MODAL_ORIGIN=origin;
  delete process.env.INVITATION_MODAL_SECRET;
  assert.equal(invitationChat(1000),null);
  assert.equal(calls,3);
});
