import { test } from "node:test";
import assert from "node:assert/strict";
import { worlds } from "./creative";
import { five, stories, type Kind } from "./idea-deck";

import { evaluateEditedPromptCompliance } from "./agents/agent-compliance-gate";
import { shotPrompt } from "./marketing";
test("five choices on every refresh with no repeats between adjacent sets", () => {
  const fields: Kind[] = [
    "Campaign",
    "Scene",
    "Direction",
    "Title",
    "Caption",
    "Action",
    "Reaction",
    "Setting",
    "Motion",
    "Prop",
    "Narration",
    "Ending",
    "Hook",
    "Destination",
  ];
  for (const kind of fields) {
    let old: string[] = [];
    for (let turn = 0; turn < 40; turn++) {
      const choices = five(
        kind,
        { category: "facility", product: "Indoor party room" },
        turn,
      );
      assert.equal(choices.length, 5);
      const texts = choices.map((x) => x.text);
      assert.equal(
        new Set([...texts, ...old]).size,
        old.length + 5,
        kind + " at " + turn,
      );
      old = texts;
    }
  }
});
test("photo, room, campaign and theme materially change the directions", () => {
  const context = {
    category: "facility",
    product: "Indoor party room",
    campaign: "schools-daycares",
  };
  for (const row of five("Direction", { ...context, image: true }, 0)) {
    assert.match(row.direction, /One still photo/);
    assert.match(row.direction, /actual indoor room/);
    assert.doesNotMatch(row.direction, /bleachers/);
  }
  assert.match(
    five("Direction", { campaign: "church-events" }, 0)[0].direction,
    /church family night/,
  );
  assert.notEqual(
    five("Direction", context, 1)[0].text,
    five("Direction", { ...context, theme: stories[0][0] }, 1)[0].text,
  );
  assert.ok(
    five("Direction", { empty: true }, 1).every(
      (row) => !/(parent|child|guest)/i.test(row.direction),
    ),
  );
});
test("all scene concepts and caption hooks pass the draft checks", () => {
  for (let turn = 0; turn < 4; turn++)
    for (const [i, row] of five("Scene", {}, turn).entries()) {
      const campaignId = five("Campaign", {}, turn)[i].text;
      assert.ok(
        !["last-minute-availability", "customer-testimonials"].includes(
          campaignId,
        ),
      );
      const gate = evaluateEditedPromptCompliance({
        prompt: shotPrompt(row.direction, "Standard"),
        title: row.title,
        caption: row.caption,
        campaignId,
        posts: [],
      });
      assert.equal(gate.decision, "allow", row.title + " " + gate.summary);
    }
});
test("custom themes steer the five previews, including when a device reopens the picker", () => {
  const sports = five("Direction", { theme: "Friday night football" }, 1);
  const space = five("Direction", { theme: "Outer space" }, 1);
  assert.ok(sports.every((x, i) => x.preview !== space[i].preview));
  assert.match(sports.map((x) => x.preview).join(" "), /bleachers/);
  assert.match(space.map((x) => x.preview).join(" "), /porthole/);
});

test("100 distinct, readable themes reach both studios and work in combinations", () => {
  assert.equal(worlds.length, 100);
  for (const index of [0, 1, 2, 3])
    assert.equal(new Set(worlds.map((w) => w[index])).size, 100);
  for (const [name, , premise] of worlds) {
    const ads = five("Direction", { theme: name }, 0);
    assert.ok(
      ads.every((ad) => ad.direction.includes(premise)),
      name,
    );
    assert.ok(
      shotPrompt(
        "Creative theme — " + name + "\nA candid shot.",
        "Standard",
      ).includes(premise),
    );
  }
  const mixed = shotPrompt(
    "Creative theme — " +
      worlds[21][0] +
      " + " +
      worlds[22][0] +
      "\nWide shot.",
    "Standard",
  );
  assert.ok(mixed.includes(worlds[21][2]) && mixed.includes(worlds[22][2]));
});
