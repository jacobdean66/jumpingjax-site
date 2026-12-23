import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import JSZip from "jszip";
import { PartyInvitationCard } from "../../../components/facility-parties/PartyInvitationCard";
import { invitationSnapshotFromChoice } from "./snapshot";
import { buildFullInvitationEmailHtml } from "./email-html";
import { buildEditableInvitationPptx } from "./editable-pptx";
import { contrastRatio } from "./contrast";
import { invitationPalette } from "./invitation-palette";

test("light reference colors remain accents while lettering contrasts on screen and paper", () => {
  for (const primary of ["#FFFF00", "#FE89D2", "#FFFFFF", "#123456"]) {
    const palette = invitationPalette({ primary, secondary: "#00FF00", pattern: "stars" })!;
    assert.equal(palette.primary, primary);
    for (const background of [palette.paper, palette.wash, "#ffffff"]) {
      assert.ok(contrastRatio(palette.ink, background) >= 4.5);
    }
  }
});

test("inspired preview, email and all four editable copies carry the selected palette", async context => {
  const inspiration = { primary: "#813CCB", secondary: "#E745B2", pattern: "burst" as const };
  const snapshot = invitationSnapshotFromChoice("Arcade", 1, 0, "", {
    id: "art", label: "Arcade", originalQuery: "Arcade", confirmedAt: new Date().toISOString(),
    description: "Arcade art", imagePath: "/api/facility/invitations/artwork/" + "a".repeat(64),
    imageUrl: "https://example.com/image.png", sourceUrl: "https://example.com/arcade", inspiration,
  });
  const input = { snapshot, childName: "Example", childAge: "8", dateLabel: "Friday", timeLabel: "4 PM" };
  const markup = renderToStaticMarkup(createElement(PartyInvitationCard, input));
  assert.match(markup, /data-inspiration="burst"/);
  const email = buildFullInvitationEmailHtml({ ...input, siteUrl: "https://example.com", plainText: "Invitation" });
  const env = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"];
  const original = env.map(key => process.env[key]);
  context.after(() => env.forEach((key, index) => {
    if (original[index] == null) delete process.env[key]; else process.env[key] = original[index];
  }));
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
  const bytes = await readFile("public/invitation-library/themes/princess-royal/princess.png");
  context.mock.method(globalThis, "fetch", async () => new Response(bytes, { headers: { "content-type": "image/png" } }));
  const pptx = await JSZip.loadAsync(await buildEditableInvitationPptx({ ...input, invitationQuantity: 4, qrUrl: "https://example.com/qr" }));
  const slide = await pptx.file("ppt/slides/slide1.xml")!.async("text");
  assert.equal(slide.split("Check in as soon").length - 1, 4);
  const shapes = Array.from(slide.matchAll(/<a:off x="\d+" y="(\d+)"\s*\/><a:ext cx="\d+" cy="(\d+)"\s*\/>/g));
  assert.ok(shapes.length > 4);
  for (const shape of shapes) {
    assert.ok(Number(shape[1]) + Number(shape[2]) <= 8.5 * 914400, "The four-up slide must fit the paper.");
  }
  for (const color of [inspiration.primary, inspiration.secondary]) {
    assert.ok(markup.includes(color));
    assert.ok(email.includes(color));
    assert.ok(slide.split(color.slice(1)).length > 4);
  }
});
