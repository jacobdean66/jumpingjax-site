import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { commercialClaim, marketingPassport, stampLabel, type PassportInput } from "./marketing-passport";

const base: PassportInput = {
  item: { kind: "image", url: "https://media.example.invalid/a.jpg", origin: "Catalog" },
  title: "Castle weekend", direction: "Kids jumping in the castle", campaign: "Birthday Parties",
  caption: "The castle is ready for your backyard party.",
};
const states = (input: Partial<PassportInput> = {}) => Object.fromEntries(marketingPassport({ ...base, ...input }).map(s => [s.id, s.state]));
const stampOf = (id: string, input: Partial<PassportInput> = {}) => marketingPassport({ ...base, ...input }).find(s => s.id === id)!;

test("seven stations in line order, each with one state and one next action", () => {
  const stamps = marketingPassport(base);
  assert.deepEqual(stamps.map(s => s.id), ["idea", "offer", "words", "picture", "facts", "approval", "results"]);
  for (const s of stamps) {
    assert.ok(Object.hasOwn(stampLabel, s.state));
    assert.ok(s.text.trim() && s.next.trim());
  }
  assert.deepEqual(states(), { idea: "pass", offer: "pass", words: "needs-you", picture: "needs-you", facts: "pass", approval: "not-yet", results: "not-yet" });
});

test("idea needs a known campaign, a title and a direction", () => {
  assert.equal(states({ campaign: "" }).idea, "needs-you");
  assert.equal(states({ campaign: undefined }).idea, "needs-you");
  assert.equal(states({ title: "  " }).idea, "needs-you");
  assert.equal(states({ direction: "" }).idea, "needs-you");
});

test("price, discount and availability wording stops at the offer station and is never passed", () => {
  for (const caption of ["Castle for $150 this weekend", "Save 15% on combos", "Free delivery this month", "Only 3 spots left", "Dates still available", "Use promo code JAX"]) {
    assert.equal(commercialClaim(caption), true, caption);
    const s = states({ caption });
    assert.equal(s.offer, "stopped", caption);
    assert.equal(s.facts, "needs-you", caption);
  }
  assert.equal(commercialClaim("See https://example.invalid/save-20%-off for the story"), false);
  assert.equal(states({ caption: "" }).offer, "not-yet");
  assert.match(stampOf("offer", { caption: "Castle for $150" }).text, /does not check/);
});

test("words and picture never pass, because this page checks neither", () => {
  for (const input of [{}, { caption: "Short." }, { item: { kind: "video" as const, url: "https://media.example.invalid/a.mp4", origin: "Upload" } }]) {
    const s = states(input);
    assert.equal(s.words, "needs-you");
    assert.equal(s.picture, "needs-you");
  }
  assert.equal(states({ caption: "   " }).words, "stopped");
  assert.equal(states({ item: null }).picture, "stopped");
  assert.equal(states({ item: { kind: "image", url: null, origin: "Upload" } }).picture, "stopped");
  assert.equal(states({ item: { kind: "audio", url: "https://media.example.invalid/a.mp3", origin: "Upload" } }).picture, "stopped");
  assert.match(stampOf("words").text, /no wording check/);
  assert.match(stampOf("picture").text, /not checked here/);
});

test("facts pass only when the caption has no numbers, prices or dates, and say what was not checked", () => {
  assert.equal(states({ caption: "Open 10:00 to 6:00 on June 7" }).facts, "needs-you");
  assert.match(stampOf("facts", { caption: "Open 10:00 to 6:00 on June 7" }).text, /^3 numbers/);
  assert.match(stampOf("facts", { caption: "Ages 3 and up" }).text, /^1 number /);
  assert.equal(states({ caption: "" }).facts, "not-yet");
  assert.match(stampOf("facts").text, /Names and descriptions are not checked/);
});

test("approval and results follow only the saved post status and hand-recorded numbers", () => {
  const post = (status: string, extra = {}) => ({ post: { status, posted_at: null, scheduled_for: null, ...extra } });
  assert.equal(states(post("draft")).approval, "needs-you");
  assert.equal(states(post("approved")).approval, "pass");
  assert.equal(states(post("scheduled", { scheduled_for: "2099-06-07T15:00:00Z" })).approval, "pass");
  assert.match(stampOf("approval", post("scheduled", { scheduled_for: "2099-06-07T15:00:00Z" })).text, /2099-06-07/);
  assert.equal(states(post("posted")).approval, "pass");
  assert.equal(states(post("rejected")).approval, "stopped");
  assert.equal(states(post("failed")).approval, "stopped");
  assert.equal(states(post("something-new")).approval, "stopped");
  for (const status of ["draft", "approved", "scheduled", "rejected", "failed"]) assert.equal(states(post(status)).results, "not-yet");
  assert.equal(states(post("posted")).results, "needs-you");
  assert.equal(states({ ...post("posted"), feedback: { views: 0, responses: 0, inquiries: 0, bookings: 0 } }).results, "needs-you");
  const recorded = { ...post("posted"), feedback: { views: 420, responses: 9, inquiries: 3, bookings: 1 } };
  assert.equal(states(recorded).results, "pass");
  assert.match(stampOf("results", recorded).text, /420 views, 9 responses, 3 inquiries and 1 bookings recorded by hand/);
  // Numbers recorded against an unpublished draft are not results.
  assert.equal(states({ feedback: { views: 5, responses: 0, inquiries: 0, bookings: 0 } }).results, "not-yet");
});

test("the panel is read-only: no request, button, form or approval wording in its source", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const panel = read("../../app/admin/social-posts/marketing/Passport.tsx"), lib = read("./marketing-passport.ts");
  for (const source of [panel, lib]) assert.ok(!/fetch\(|api\(|onClick|<button|<form|<input|<a |href=|router|useState|useEffect|localStorage/.test(source));
  assert.match(panel, /does not approve or publish/);
  const page = read("../../app/admin/social-posts/marketing/Marketing.tsx");
  assert.equal(page.match(/<Passport/g)?.length, 1);
  // Everything handed to the panel is state the page already holds.
  const call = page.slice(page.indexOf("<Passport"), page.indexOf("/>", page.indexOf("<Passport")));
  assert.deepEqual([...call.matchAll(/\n\s+(\w+)=/g)].map(m => m[1]), ["item", "title", "direction", "campaign", "caption", "post", "feedback"]);
  assert.ok(!/await|api\(/.test(call));
});
