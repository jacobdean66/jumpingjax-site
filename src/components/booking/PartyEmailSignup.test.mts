import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PartyEmailSignup } from "./PartyEmailSignup.tsx";

const key = "NEXT_PUBLIC_COMMAND_MAIL_SIGNUP_URL";
const prefix = "https://links.news.jumpingjaxllc.com/m/join/";
const valid = prefix + "abcd0123".repeat(8);

function render(url?: string) {
  const saved = process.env[key];
  try {
    if (url === undefined) delete process.env[key];
    else process.env[key] = url;
    return renderToStaticMarkup(createElement(PartyEmailSignup));
  } finally {
    if (saved === undefined) delete process.env[key];
    else process.env[key] = saved;
  }
}

test("no signup offer without an exact approved URL", () => {
  for (const url of [
    undefined, "", " " + valid, valid + "\n", valid + "/", valid + "#other", valid + "?email=synthetic",
    valid.replace("https:", "http:"), valid.replace("links.", "user@links."),
    valid.replace(".com/", ".com.example/"), valid.replace(".com/", ".com:443/"),
    valid.replace("/m/join/", "/m/redirect/"), valid.slice(0, -1), valid + "0", prefix + "A".repeat(64),
  ]) assert.equal(render(url), "");
});

test("the optional offer has one private link and no booking or subscription submission", () => {
  const html = render(valid);
  assert.match(html, /optional/);
  assert.match(html, /check the box/);
  assert.match(html, /confirm by email/);
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), [valid]);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /referrerPolicy="no-referrer"/i);
  assert.doesNotMatch(html, /<(form|input|img|script|link)\b|\bonclick=|\bping=/i);
});

test("both checkouts include the offer once, after success and outside the form", () => {
  for (const [file, guard] of [
    ["RentalBookingPanel.tsx", "if (activeSuccessId)"],
    ["../facility-parties/FacilityPartyBookingForm.tsx", "if (bookingSubmitted)"],
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    const start = source.indexOf(guard);
    const offer = source.indexOf("<PartyEmailSignup />");
    const form = source.indexOf("<form", start);
    assert.ok(start >= 0 && start < offer && offer < form);
    assert.equal(source.match(/<PartyEmailSignup\b/g)?.length, 1);
  }
});
