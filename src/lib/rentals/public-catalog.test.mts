import assert from "node:assert/strict";
import { test } from "node:test";
import { inventoryRowToRental, mergeWebsiteRentals } from "./public-catalog";

const row = (slug: string, visible = true, active = true) => ({
  slug,
  category_id: "bounce-houses",
  title: slug,
  short_description: "",
  description: "",
  starting_price: 200,
  image_src: "/rental.jpg",
  image_alt: slug,
  age_recommendation: "3+",
  setup_requirements: ["Level ground"],
  public_visible: visible,
  is_active: active,
});

test("deleted code catalog item stays absent when no inventory row exists", () => {
  assert.deepEqual(mergeWebsiteRentals([]), []);
  assert.deepEqual(mergeWebsiteRentals([row("still-approved")]).map((item) => item.slug), ["still-approved"]);
});

test("hidden, inactive, and deleted marker rows cannot appear in the public catalog", () => {
  const rentals = mergeWebsiteRentals([
    row("visible"),
    row("hidden", false),
    row("inactive", true, false),
    row("deleted", false, false),
  ]);
  assert.deepEqual(rentals.map((item) => item.slug), ["visible"]);
});

test("approved inventory is mapped and sorted for the website", () => {
  const rentals = mergeWebsiteRentals([row("zebra"), row("alpha")]);
  assert.deepEqual(rentals.map((item) => item.title), ["alpha", "zebra"]);
  assert.equal(inventoryRowToRental(row("alpha"))?.id, "bounce-houses/alpha");
});
