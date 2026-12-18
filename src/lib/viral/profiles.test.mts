import { test } from "node:test";
import assert from "node:assert/strict";
import { postLink, profileLink } from "./profiles.ts";
test("profile previews and saved links stay on the selected platform", () => {
  const profile = "https://instagram.com/example";
  assert.equal(
    profileLink(profile)?.frame,
    "https://www.instagram.com/example/embed/",
  );
  assert.ok(
    profileLink("https://facebook.com/example")?.frame.includes(
      "tabs=timeline",
    ),
  );
  assert.equal(
    postLink(profile, "https://www.instagram.com/p/abc/?igsh=hidden")?.url,
    "https://www.instagram.com/p/abc/",
  );
  for (const url of [
    "https://instagram.com.example.org/p/abc/",
    "https://facebook.com/example/posts/123",
    profile,
    "javascript:alert(1)",
  ])
    assert.equal(postLink(profile, url), undefined);
});
