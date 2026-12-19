import { test } from "node:test";
import assert from "node:assert/strict";
import { castDirection, distinctCharacters, wantsCast } from "./cast";
import { missingCharacters, parseCast } from "./cast-provider";
import { inspirationRequest } from "./inspired-artwork";
import { wantsCardEdit } from "./command";

test("group requests reach cast lookup, edits and exclusions stay separate", () => {
  for (const request of ["Put every character from Bluey on it", "Include the full cast", "Find all the main characters", "add everyone from the movie", "All Bluey characters"]) {
    assert.ok(wantsCast(request), request);
    assert.ok(wantsCardEdit(request), request);
  }
  for (const request of ["Do not add all characters", "Remove the whole cast", "Change the whole background", "Make Bingo bigger"]) assert.equal(wantsCast(request),false);
});
test("cast retrieval accepts citation suffixes, rejects bad output and deduplicates aliases by case", () => {
  assert.deepEqual(parseCast('["Bluey","Bingo"," bluey "] (Source) [1]'),["Bluey","Bingo"]);
  assert.throws(() => parseCast('["https://example.com/image.jpg"]'));
  assert.throws(() => parseCast("No characters"));
  assert.deepEqual(distinctCharacters(["Bandit", "Bandit ", "CHILLI", "Chilli"]),["Bandit","CHILLI"]);
  assert.match(castDirection(["Bluey","Bingo"]), /2 distinct characters exactly once/);
});
test("cast lookup accepts only the theme and checks must include a picture", () => {
  const request = {action:"cast", theme:"Bluey"};
  assert.ok(inspirationRequest.safeParse(request).success);
  assert.equal(inspirationRequest.safeParse({...request,description:"Private details"}).success,false);
  assert.equal(inspirationRequest.safeParse({...request,action:"checkCast",cast:["Bingo"]}).success,false);
});
test("inspection reports unconfirmed characters and rejects invented indexes", () => {
  const names = ["Bluey","Bingo","Bandit","Chilli"];
  assert.deepEqual(missingCharacters(names,{visible:[1,3]}),["Bingo","Chilli"]);
  assert.throws(() => missingCharacters(names,{visible:[5]}));
  assert.deepEqual(missingCharacters(names,{visible:[]}),names);
});

test("lookup sends only the theme and uses real citation annotations for source links", async context => {
  const env = {AITHURA_BASE_URL:"https://api.aithura.com/v1", AITHURA_API_KEY:"test"};
  for (const [key, value] of Object.entries(env)) {
    const previous = process.env[key];
    process.env[key] = value;
    context.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  let calls = 0;
  context.mock.method(globalThis, "fetch", async (source: string | Request, init?:RequestInit) => {
    const body = await new Request(source,init).json();
    calls++;
    assert.deepEqual(JSON.parse(body.messages[1].content),{theme:"Example Show"});
    return Response.json({choices:[{finish_reason:"stop",message:{
      content:'["A","B","A"] https://untrusted.example',
      annotations:calls === 1 ? [{type:"url_citation",url_citation:{url:"https://example.com/cast",title:"Characters"}}] : [],
    }}]});
  });
  const {findCast} = await import("./cast-provider");
  assert.deepEqual(await findCast("Example Show"), {names:["A","B"],sources:[{url:"https://example.com/cast",title:"Characters"}]});
  assert.deepEqual(await findCast("Example Show"), {names:["A","B"],sources:[]});
  assert.equal(calls,3);
});

test("mixed casts keep names tied to their own theme through generation and inspection", async () => {
  const { castNames, selectionDirection } = await import("./cast");
  const cast = [{theme:"Forest",names:["Alex","Moss"]},{theme:"Space",names:["Alex"]}];
  const names = castNames(cast);
  assert.deepEqual(names, ["Alex (Forest)", "Moss (Forest)", "Alex (Space)"]);
  assert.deepEqual(missingCharacters(names, {visible:[1,2]}),["Alex (Space)"]);
  const prompt = selectionDirection(cast);
  for (const name of names) assert.ok(prompt.includes(name));
  assert.match(prompt,/ONLY the listed characters/);
  const generate = {action:"generate", requestId:crypto.randomUUID(), theme:"Forest",description:"Space adventure",cast};
  assert.ok(inspirationRequest.safeParse(generate).success);
  assert.equal(inspirationRequest.safeParse({...generate,cast:[...cast, ...cast]}).success,false);
  assert.equal(inspirationRequest.safeParse({...generate,cast:[...cast,{theme:"Sea",names:[]}]}).success,false);
});
