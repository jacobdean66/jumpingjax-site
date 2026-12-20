import test from "node:test";
import assert from "node:assert/strict";
import { chooseMode, proposal, repeatedCheck, cleanText } from "./work.ts";
test("questions stay questions, requests prepare bounded review panels", () => {
  assert.equal(chooseMode("Can I add inventory myself?"), "ask");
  assert.equal(chooseMode("Add a rental for $250"), "catalog");
  assert.equal(chooseMode("Change the homepage heading"), "copy");
  assert.equal(chooseMode("Fix the broken button"), "repair");
  assert.equal(chooseMode("The inventory page won't load"), "repair");
  assert.equal(chooseMode("Nothing happens when clicking the save button"), "repair");
  assert.equal(chooseMode("The page is no longer broken"), "ask");
  assert.equal(chooseMode("Build a tool for calls"), "tool");
  assert.equal(
    proposal("repair", {
      pagePath: "https://other.invalid",
      expectedText: "title",
      description: "fix live",
    }),
    null,
  );
  assert.equal(
    proposal("copy", { field: "contactPhone", replacement: "test" }),
    null,
  );
  assert.equal(
    proposal("tool", { name: "unsafe", prompt: "check", checks: ["shell"] }),
    null,
  );
  assert.ok(
    proposal("tool", {
      name: "Counts",
      prompt: "Count calls",
      checks: ["calls"],
    }),
  );
  assert.ok(!cleanText.safeParse("5551239876").success);
  assert.equal(
    repeatedCheck("Inventory totals", ["inventory", "check listings"]),
    "inventory",
  );
  assert.equal(
    repeatedCheck("Inventory totals", ["calls", "website"]),
    undefined,
  );
});
