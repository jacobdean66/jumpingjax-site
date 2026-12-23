import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { photoDrafts } from "./photo-drafts.ts";
import { resolveSocialPostMediaPreviewState } from "./social-post-media-preview.ts";
import { getRentalBySlug, rentalDetailPath } from "../../data/rentals.ts";

test("each preset supplies a real image and a matching destination", () => {
  assert.ok(photoDrafts.length > 1);
  assert.equal(new Set(photoDrafts.map(d => d.image)).size, photoDrafts.length);
  for (const item of photoDrafts) {
    const image = new URL(item.image);
    assert.ok(existsSync("public" + image.pathname));
    assert.equal(resolveSocialPostMediaPreviewState({ media_type: "image", media_url: item.image }).kind, "image_ready");
    if (item.focus === "facility-parties") {
      assert.ok(item.caption.endsWith("/facility-parties"));
      continue;
    }
    const rental = getRentalBySlug(item.caption.split("/").at(-1)!);
    assert.ok(rental);
    assert.equal(rental.imageSrc, image.pathname);
    assert.ok(item.caption.endsWith(rentalDetailPath(rental)));
    assert.ok(item.caption.includes("$" + rental.startingPrice));
  }
});
