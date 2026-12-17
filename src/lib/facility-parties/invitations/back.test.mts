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

import { envelopeParty, stampText } from "./envelope";

test("envelope follows the front, uses a first name and date, and leaves off party numbers", () => {
  const snapshot = resolveInvitationSnapshot({ partyTheme: "Birthday" });
  const party = envelopeParty(
    { ...snapshot, sourceText: "Ocean" },
    { childName: "Emma Smith", childAge: "7", dateLabel: "2027-06-14" },
  );
  assert.deepEqual(stampText(party), {
    name: "Emma’s",
    birthday: "7th Birthday",
    date: "June 14, 2027",
  });
  assert.deepEqual(party.accents, ["#055fac", "#0ebbad"]);
  for (const [age, ordinal] of [
    ["1", "1st"],
    ["2", "2nd"],
    ["3", "3rd"],
    ["11", "11th"],
    ["12", "12th"],
    ["13", "13th"],
    ["21", "21st"],
  ]) {
    assert.equal(
      stampText({ ...party, childAge: age }).birthday,
      ordinal + " Birthday",
    );
  }
  const render = (layout?: "simple" | "envelope") =>
    renderToStaticMarkup(
      createElement(InvitationSheet, {
        snapshot: {
          ...snapshot,
          backDesign: layout ? { ...defaultBack, layout } : undefined,
        },
        ...party,
        timeLabel: "3 pm",
        sheets: 1,
        back: { guestUrl, image: "/qr.svg" },
      }),
    );
  for (const html of [render(), render("envelope")]) {
    assert.equal(html.split("data-envelope-back=").length - 1, 4);
    assert.equal(html.split("data-back-logo=").length - 1, 4);
    assert.equal(html.split("7th Birthday").length - 1, 4);
    assert.doesNotMatch(html, /Party #|Party ID/i);
  }
  assert.doesNotMatch(render("simple"), /data-envelope-back=/);
});

import { printedBackDesign, editableBackDesign } from "./back";
import { RunSheet } from "../../../components/facility-parties/PrintRun";
test("the album switch updates all four invitation backs without overwriting custom wording", () => {
  const snapshot = resolveInvitationSnapshot({ partyTheme: "Birthday" });
  for (const enabled of [true, false]) {
    const html = renderToStaticMarkup(
      jsx(PrintRun, {
        quantity: 4,
        children: jsx(RunSheet, {
          snapshot,
          childName: "Emma",
          childAge: "7",
          dateLabel: "Saturday",
          timeLabel: "2 pm",
          guestUrl,
          album: { id: "test", enabled },
        }),
      }),
    );
    assert.equal(
      html.split("Guest list &amp; album").length - 1,
      enabled ? 4 : 0,
    );
    assert.equal(html.split(guestUrl).length - 1, 4);
    assert.deepEqual(
      editableBackDesign(printedBackDesign(defaultBack, enabled), enabled),
      defaultBack,
    );
  }
  const custom = {
    ...defaultBack,
    heading: "Celebrate!",
    message: "Join us for cake!",
  };
  assert.deepEqual(printedBackDesign(custom, true), custom);
});
