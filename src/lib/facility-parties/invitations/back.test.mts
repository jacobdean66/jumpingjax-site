import { jsx } from "react/jsx-runtime";
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { backSchema, defaultBack } from "./back";
import { resolveInvitationSnapshot } from "./snapshot";
import { InvitationSheet } from "../../../components/facility-parties/InvitationSheet";
import {
  PrintControls,
  PrintRun,
} from "../../../components/facility-parties/PrintRun";

const guestUrl = "https://example.com/party/guest";
test("saved back wording reaches every printed back without changing its link", () => {
  const backDesign = {
    heading: "Come celebrate!",
    message: "See the party list",
    color: "Ocean",
  };
  const snapshot = resolveInvitationSnapshot({
    partyTheme: "Birthday",
    stored: { backDesign },
  });
  assert.deepEqual(snapshot.backDesign, backDesign);
  const html = renderToStaticMarkup(
    createElement(InvitationSheet, {
      snapshot,
      childName: "Test",
      childAge: "6",
      dateLabel: "Saturday",
      timeLabel: "2 pm",
      sheets: 2,
      back: { guestUrl, image: "/qr.svg" },
    }),
  );
  for (const text of [
    "Come celebrate!",
    "See the party list",
    guestUrl,
    "#0369a1",
  ])
    assert.equal(html.split(text).length - 1, 8);
});
test("reject links, invalid colors, blank or oversized wording in the back design", () => {
  for (const change of [
    { guestUrl },
    { color: "red" },
    { heading: " " },
    { message: "x".repeat(81) },
  ])
    assert.equal(
      backSchema.safeParse({ ...defaultBack, ...change }).success,
      false,
    );
});
test("the sheet picker includes a separate preview button", () => {
  const html = renderToStaticMarkup(
     jsx(PrintRun, {
      quantity: 4,
      children: jsx(PrintControls, {
        children: "Print",
        backPreview: { guestUrl, ratio: 1.5 },
      }),
    }),
  );
  assert.match(html, /View back side/);
});
