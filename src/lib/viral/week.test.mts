import { test } from "node:test";
import assert from "node:assert/strict";
import { week, recent, uploads } from "./week.ts";
const now = Date.parse("2026-12-18T19:00:00Z");
const base = {
  account: "https://instagram.com/sample",
  url: "https://www.instagram.com/p/example/",
  title: "Example",
  published: new Date(now - week).toISOString(),
};
test("uses a rolling seven days, excludes future and undated posts, validates links and sorts latest first", () => {
  const latest = {
    ...base,
    published: new Date(now).toISOString(),
    url: "https://instagram.com/reel/today/",
  };
  assert.deepEqual(
    recent(
      [
        base,
        base,
        { ...base, url: "https://bad.example/p/example/" },
        latest,
        ...[
          "",
          new Date(now + 1).toISOString(),
          new Date(now - week - 1).toISOString(),
        ].map((published, i) => ({ ...base, published, url: base.url + i })),
      ],
      now,
    ),
    [latest, base],
  );
});
test("public uploads use publish date rather than update time and deduplicate Shorts", () => {
  const account = "https://youtube.com/channel/UCexample";
  const xml =
    '<feed xmlns="atom"><uri>https://youtube.com/channel/UCexample</uri><entry><yt:channelId>UCexample</yt:channelId><yt:videoId>0123456789A</yt:videoId><title>Slides &amp; foam</title><published>' +
    base.published +
    '</published><updated>2027-01-01</updated><media:statistics views="45"/></entry></feed>';
  const [p] = uploads(xml, account, "UCexample");
  assert.equal(p.views, 45);
  assert.equal(p.title, "Slides & foam");
  assert.equal(p.published, base.published);
  assert.equal(
    recent(
      [p, { ...p, url: "https://www.youtube.com/shorts/0123456789A" }],
      now,
    ).length,
    1,
  );
  assert.throws(() => uploads("<html>Login</html>", account, "UCexample"));
});
