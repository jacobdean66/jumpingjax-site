import assert from "node:assert/strict";
import test from "node:test";
import { readLink, socialPayload, validatedLink } from "./direct-social";

const origin = "https://jumpingjaxllc.com";
const code = "sm-" + "a".repeat(20);
const query = "?utm_source=facebook&utm_medium=social&utm_campaign=" + code;
const href = origin + "/booking" + query;
const pair = { source: "facebook", code } as const;
const accepted = { ...pair, notice: "direct-v1", consent: true };

test("only direct eligible routes with a unique source, medium and code offer consent", () => {
  assert.deepEqual(readLink(href, {}, true), pair);
  assert.deepEqual(readLink(origin + "/rentals/combos/test-unit" + query, {}, true), pair);
  for (const url of [
    href + "&rental=staff", href + "&utm_campaign=" + code, href + "&UTM_SOURCE=instagram",
    href.replace("facebook", "other"), href.replace("social", "email"), href + "0",
    origin + "/" + query, origin + ".invalid/booking" + query, href.replace("https:", "http:"),
  ]) assert.equal(readLink(url, {}, true), null);
  assert.equal(readLink(href, {}, false), null);
});

test("a choice cannot follow a different post, network, or withdrawn permission", () => {
  assert.deepEqual(socialPayload(pair, pair, true), { social_link: accepted });
  assert.deepEqual(socialPayload(pair, pair, false), {});
  assert.deepEqual(socialPayload(null, pair, true), {});
  assert.deepEqual(socialPayload(pair, null, true), {});
  assert.deepEqual(socialPayload(pair, { ...pair, source: "instagram" }, true), {});
  assert.deepEqual(socialPayload(pair, { ...pair, code: code.replace("a", "b") }, true), {});
});

test("browser and server independently honor privacy choices and disabled collection", () => {
  assert.equal(readLink(href, { globalPrivacyControl: true }, true), null);
  assert.equal(readLink(href, { doNotTrack: "1" }, true), null);
  const headers = new Headers({ origin });
  assert.deepEqual(validatedLink(accepted, headers, true), accepted);
  assert.equal(validatedLink(accepted, headers, false), null);
  for (const name of ["dnt", "sec-gpc"]) {
    assert.equal(validatedLink(accepted, new Headers({ origin, [name]: "1" }), true), null);
  }
  assert.equal(validatedLink(accepted, new Headers(), true), null);
  assert.equal(validatedLink(accepted, new Headers({origin: origin + ".invalid"}), true), null);
  for (const change of [{consent: false}, {consent: "true"}, {notice: "other"}, {email: "hidden"}]) {
    assert.equal(validatedLink({ ...accepted, ...change }, headers, true), null);
  }
});

test("the booking route forwards a link only after server validation behind its off-by-default switch", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const route = read("../../app/api/book/route.ts"), store = read("../supabase/booking-data.ts");
  assert.match(route, /validatedLink\(body\.social_link, req\.headers, process\.env\.JJX_DIRECT_SOCIAL === "1"\)/);
  assert.match(route, /insertPendingBooking\(socialLink \? \{ \.\.\.bookingInput, socialLink \} : bookingInput\)/);
  assert.equal(route.match(/social_link/g)?.length, 1);
  assert.match(store, /\.\.\.\(input\.socialLink \? \{ social_link: input\.socialLink \} : \{\}\)/);
  assert.match(read("./direct-social.ts"), /process\.env\.NEXT_PUBLIC_JJX_DIRECT_SOCIAL !== "1"/);
});
