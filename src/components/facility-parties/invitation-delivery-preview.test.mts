import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { InvitationDeliveryPreview } from "./InvitationDeliveryPreview.tsx";
import { InvitationSheet } from "./InvitationSheet.tsx";
import { PartyInvitationCard } from "./PartyInvitationCard.tsx";
import { AdminShell } from "../../app/admin/_components.tsx";
import { PrintButton } from "../../app/admin/PrintButton.tsx";
import { buildInvitationSnapshot } from "../../lib/facility-parties/invitations/snapshot.ts";

const snapshot = buildInvitationSnapshot("Sonic");
const formFields = {
  snapshot,
  childName: "Milo",
  childAge: "6",
  customerPhone: "864-555-0100",
  dateLabel: "Friday, Oct 3",
  timeLabel: "4:00 PM - 5:30 PM",
};

test("generic invitation layouts show the edited greeting and birthday line without repeating the default age", () => {
  for (const [optionIndex, greeting] of ["You’re invited", "Your VIP pass", "Party alert"].entries()) {
    const render = (details?: { greeting: string; ageLine: string }) =>
      renderToStaticMarkup(createElement(PartyInvitationCard, { ...formFields, snapshot: { ...snapshot, optionIndex, details } }));
    const original = render();
    assert.ok(original.includes(greeting));
    assert.match(original, /Milo is turning 6!/);
    const edited = render({ greeting: "Join the party!", ageLine: "Level {age} unlocked!" });
    assert.match(edited, /Join the party!/);
    assert.match(edited, /Milo/);
    assert.match(edited, /Level 6 unlocked!/);
    assert.doesNotMatch(edited, /is turning|\{age\}/);
  }
});

test("confirmed invitations keep party headings in print and fit four cards within printer margins", () => {
  const confirmedSnapshot = {...snapshot, confirmedTheme: {
    id: "sonic", label: "Sonic", description: "Sonic the Hedgehog",
    imageUrl: "https://example.com/sonic.png", sourceUrl: "https://example.com/sonic",
    imagePath: `/api/facility/invitations/artwork/${"a".repeat(64)}`,
    originalQuery: "Sonic", confirmedAt: "2026-10-14T00:00:00Z",
  }};
  const html = renderToStaticMarkup(createElement(InvitationSheet, {
    ...formFields, snapshot: confirmedSnapshot, invitationQuantity: 8,
  }));
  assert.equal(countMatches(html, 'data-invite-instance="true"'), 8);
  assert.equal(countMatches(html, '<div class="confirmed-invitation-heading">'), 8);
  assert.doesNotMatch(html, /<header/);
  assert.match(html, /width: 10.5in !important/);
  assert.match(html, /height: 8in !important/);
  const bodyRule = html.match(/html, body\s*\{[^}]+\}/)?.[0] ?? '';
  assert.doesNotMatch(bodyRule, /height:|overflow:/);
});

function countMatches(html: string, needle: string): number {
  return html.split(needle).length - 1;
}

test("invitation print control opens printer selection in landscape mode", () => {
  const html = renderToStaticMarkup(
    createElement(PrintButton, {
      label: "Choose printer & print landscape",
      choosePrinter: true,
      orientation: "landscape",
    }),
  );

  assert.match(html, /Choose printer &amp; print landscape/);
  assert.match(html, /data-print-dialog="printer-picker"/);
  assert.match(html, /data-print-orientation="landscape"/);
  assert.match(html, /aria-haspopup="dialog"/);
});

test("printer control has a visible fallback when an in-app browser blocks printing", async () => {
  const source = await readFile(
    new URL("../../app/admin/PrintButton.tsx", import.meta.url),
    "utf8",
  );

  const helper = await readFile(new URL("../../lib/browser-print.ts", import.meta.url), "utf8");
  assert.match(source, /requestBrowserPrint\(/);
  assert.match(helper, /beforeprint/);
  assert.match(source, /microsoft-edge:/);
  assert.match(source, /press Ctrl\+P.*to choose a printer/);
});

test("all three delivery option previews render distinct modes", () => {
  const printHtml = renderToStaticMarkup(
    createElement(InvitationDeliveryPreview, {
      preference: "print",
      active: true,
      ...formFields,
    }),
  );
  const emailHtml = renderToStaticMarkup(
    createElement(InvitationDeliveryPreview, {
      preference: "email",
      active: false,
      ...formFields,
    }),
  );
  const pickupHtml = renderToStaticMarkup(
    createElement(InvitationDeliveryPreview, {
      preference: "office_pickup",
      active: false,
      ...formFields,
    }),
  );

  assert.match(printHtml, /data-preview-mode="print-sheet"/);
  assert.match(printHtml, /data-invite-count="4"/);
  assert.equal(countMatches(printHtml, "data-invite-instance"), 4);
  assert.match(printHtml, /data-print-preview="readable"/);
  assert.match(printHtml, /data-sheet-readable="true"/);
  assert.equal(countMatches(printHtml, 'data-invitation-brand="jumping-jax"'), 4);
  assert.equal(countMatches(printHtml, 'data-logo-treatment="light-print"'), 4);
  assert.equal(countMatches(printHtml, 'data-invitation-size="ink-saver-sheet-cell"'), 4);
  assert.equal(countMatches(printHtml, 'data-source-theme-treatment="speedster-blue"'), 4);
  assert.equal(countMatches(printHtml, 'data-agent-print-treatment="light-ink-full-page-borderless-v3"'), 5);
  assert.equal(countMatches(printHtml, 'data-agent-theme-source="customer-party-theme"'), 5);
  assert.equal(countMatches(printHtml, 'data-approved-theme-artwork="true"'), 0);
  assert.equal(countMatches(printHtml, 'src="\/logo.png"'), 4);
  assert.match(printHtml, /Milo/);
  assert.match(printHtml, /Letter/);
  assert.match(printHtml, /light-ink/);
  assert.match(printHtml, /Selected/);

  assert.match(emailHtml, /data-preview-mode="email-single"/);
  assert.match(emailHtml, /Full invitation email/);
  assert.match(emailHtml, /data-invite-count="1"/);
  assert.equal(countMatches(emailHtml, 'data-invitation-brand="jumping-jax"'), 0);
  assert.equal(countMatches(emailHtml, 'data-logo-treatment="transparent"'), 0);
  assert.equal(countMatches(emailHtml, "data-invite-instance"), 1);
  assert.match(emailHtml, /Milo/);
  assert.match(emailHtml, /Friday, Oct 3/);
  assert.match(emailHtml, /Tap to choose/);

  assert.match(pickupHtml, /data-preview-mode="office-pickup"/);
  assert.match(pickupHtml, /data-pickup-treatment="print-ready"/);
  assert.match(pickupHtml, /Print-ready/);
  assert.match(pickupHtml, /Receive in person/);
  assert.match(pickupHtml, /data-invite-count="1"/);
  assert.equal(countMatches(pickupHtml, 'data-invitation-brand="jumping-jax"'), 0);
  assert.equal(countMatches(pickupHtml, 'data-logo-treatment="transparent"'), 0);
});

test("selecting a preference surfaces selected state without changing snapshot fields", () => {
  const html = renderToStaticMarkup(
    createElement(InvitationDeliveryPreview, {
      preference: "email",
      active: true,
      ...formFields,
    }),
  );
  assert.match(html, /data-selected="true"/);
  assert.match(html, /data-delivery-preference="email"/);
  assert.match(html, /data-theme-id="gamer-neon"/);
  assert.match(html, /data-source-theme-treatment="speedster-blue"/);
  assert.match(html, /turning 6/);
});

test("printable sheets enforce the approved light-ink Letter standard", () => {
  const sheetHtml = renderToStaticMarkup(
    createElement(InvitationSheet, {
      ...formFields,
      qrUrl: "/test-party-qr.png",
      waiverUrl: "https://example.com/waiver",
      invitationQuantity: 12,
    }),
  );
  assert.match(sheetHtml, /data-print-layout="letter-landscape-full-page"/);
  assert.match(sheetHtml, /data-agent-print-treatment="light-ink-full-page-borderless-v3"/);
  assert.match(sheetHtml, /data-agent-theme-source="customer-party-theme"/);
  assert.match(sheetHtml, /data-invitation-format="5.5x4.25-landscape"/);
  assert.match(sheetHtml, /data-print-safe-margin="0in"/);
  assert.match(sheetHtml, /data-print-bleed="0.125in"/);
  assert.match(sheetHtml, /data-cut-lines="false"/);
  assert.match(sheetHtml, /size: 11in 8\.5in/);
  assert.match(sheetHtml, /width: 11in !important/);
  assert.match(sheetHtml, /height: 8.5in !important/);
  assert.match(sheetHtml, /width: 11.25in !important/);
  assert.match(sheetHtml, /height: 8.75in !important/);
  assert.match(sheetHtml, /data-invite-count="12"/);
  assert.equal(countMatches(sheetHtml, "data-print-page="), 3);
  assert.equal(countMatches(sheetHtml, "data-invite-instance"), 12);
  assert.equal(countMatches(sheetHtml, 'data-theme-id="gamer-neon"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-invitation-brand="jumping-jax"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-logo-treatment="light-print"'), 12);
  assert.equal(countMatches(sheetHtml, 'src="\/logo.png"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-approved-theme-artwork="true"'), 0);
  assert.equal(countMatches(sheetHtml, 'data-theme-artwork-source="agent-light-treatment"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-invitation-size="ink-saver-sheet-cell"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-invitation-qr="true"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-qr-size="large"'), 12);
  assert.equal(countMatches(sheetHtml, 'data-child-name-age="true"'), 12);
  assert.equal(countMatches(sheetHtml, "Milo"), 12);
  assert.equal(countMatches(sheetHtml, "is turning 6!"), 12);
  assert.equal(countMatches(sheetHtml, "864-933-1420"), 12);
  assert.equal(countMatches(sheetHtml, "Party contact: 864-555-0100"), 12);
});

test("exact 4x6 mode stays available on Legal landscape paper", () => {
  const html = renderToStaticMarkup(
    createElement(InvitationSheet, {
      ...formFields,
      invitationQuantity: 4,
      paperSize: "legal",
    }),
  );

  assert.match(html, /data-print-layout="legal-landscape-exact-4x6"/);
  assert.match(html, /data-invitation-format="6x4-landscape"/);
  assert.match(html, /size: 14in 8\.5in/);
  assert.match(html, /width: 12\.125in !important/);
  assert.match(html, /height: 8\.125in !important/);
});

test("princess sheets use the royal portrait design and fill all of Letter paper", () => {
  const princessSnapshot = buildInvitationSnapshot("princess");
  const html = renderToStaticMarkup(
    createElement(InvitationSheet, {
      ...formFields,
      snapshot: princessSnapshot,
      invitationQuantity: 4,
    }),
  );

  assert.match(html, /data-print-layout="letter-portrait-full-page"/);
  assert.match(html, /data-invitation-format="4.25x5.5-portrait"/);
  assert.match(html, /size: 8.5in 11in/);
  assert.match(html, /width: 8.5in !important/);
  assert.match(html, /height: 11in !important/);
  assert.equal(countMatches(html, 'data-layout="royal-portrait"'), 4);
  assert.equal(countMatches(html, 'data-invitation-size="full-bleed-sheet-cell"'), 4);
  assert.equal(countMatches(html, 'src="\/invitations\/approved\/princess\/royal-portrait-v1.png"'), 4);
  assert.equal(countMatches(html, "864-933-1420"), 4);
  assert.equal(countMatches(html, "Party contact: 864-555-0100"), 4);
});

test("camouflage customer themes use a full-cell print background", () => {
  const html = renderToStaticMarkup(
    createElement(InvitationSheet, {
      ...formFields,
      snapshot: buildInvitationSnapshot("Camoflauge"),
      childName: "Carson Conyers",
      invitationQuantity: 4,
      qrUrl: "/test-party-qr.png",
    }),
  );

  assert.equal(countMatches(html, 'data-source-theme-treatment="camouflage"'), 4);
  assert.equal(countMatches(html, 'data-approved-theme-artwork="true"'), 4);
  assert.equal(countMatches(html, 'data-full-bleed-background="true"'), 4);
  assert.equal(countMatches(html, 'data-safe-footer="true"'), 4);
  assert.equal(countMatches(html, 'data-qr-print-safe="true"'), 4);
  assert.equal(
    countMatches(html, 'src="/invitations/approved/camouflage/print-light-v1.png"'),
    4,
  );
});

test("Transformers test sheets use the full-cell transforming-robots artwork", () => {
  const html = renderToStaticMarkup(
    createElement(InvitationSheet, {
      ...formFields,
      snapshot: buildInvitationSnapshot("Transformers"),
      childName: "Test Birthday",
      invitationQuantity: 4,
      qrUrl: "/test-party-qr.png",
    }),
  );

  assert.equal(countMatches(html, 'data-source-theme-treatment="transforming-robots"'), 4);
  assert.equal(countMatches(html, 'data-full-bleed-background="true"'), 4);
  assert.equal(countMatches(html, 'data-safe-footer="true"'), 4);
  assert.equal(countMatches(html, 'data-qr-print-safe="true"'), 4);
  assert.equal(
    countMatches(html, 'src="/invitations/approved/transforming-robots/print-light-v1.png"'),
    4,
  );
});

test("Cars movie requests require confirmed Pixar characters instead of generic racing cars", () => {
  const carsSnapshot = buildInvitationSnapshot("Cars movie theme");
  const html = renderToStaticMarkup(
    createElement(InvitationSheet, {
      ...formFields,
      snapshot: carsSnapshot,
      invitationQuantity: 4,
    }),
  );

  assert.match(html, /data-invitation-artwork="needs-confirmation"/);
  assert.match(html, /Cars movie theme/);
  assert.doesNotMatch(html, /<img|data-print-page=|storybook-portrait-v1\.png/);
});

test("admin print container removes dashboard padding around Letter sheets", () => {
  const html = renderToStaticMarkup(
    createElement(
      AdminShell,
      null,
      createElement(InvitationSheet, {
        ...formFields,
        invitationQuantity: 4,
      }),
    ),
  );

  assert.match(html, /width: 11in !important/);
  assert.match(html, /align-items: center !important/);
  assert.match(html, /justify-content: center !important/);
  assert.match(html, /height: 8.5in !important/);
  assert.match(html, /data-cut-lines="false"/);
  assert.doesNotMatch(html, /border-dashed/);
  assert.match(html, /print-color-adjust: exact !important/);
  assert.equal(countMatches(html, "data-print-page="), 1);
});

test("global print grid follows the selected paper canvas instead of forcing Legal dimensions", async () => {
  const css = await readFile(new URL("../../app/globals.css", import.meta.url), "utf8");
  const gridRule = css.match(/\.invitation-print-grid\s*\{[^}]+\}/s)?.[0] ?? "";

  assert.match(gridRule, /repeat\(2, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(gridRule, /6in|4in/);
});

test("public invitations expose native sharing with email and copy fallbacks", async () => {
  const source = await readFile(
    new URL("./InvitationShareActions.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /navigator\.share/);
  assert.match(source, /navigator\.clipboard\.writeText/);
  assert.match(source, /mailto:/);
  assert.match(source, /Share invitation/);
  assert.match(source, /Email invitation/);
  assert.match(source, /Copy link/);
});

test("staff sample uses the flowing card without exposing unconfirmed artwork to guests", () => {
  const props = { ...formFields, snapshot: buildInvitationSnapshot("Custom sailboat birthday"), qrUrl: "/check-in.png" };
  const sample = renderToStaticMarkup(createElement(PartyInvitationCard, { ...props, layoutPreview: true }));
  assert.match(sample, /confirmed-invitation-footer/);
  assert.match(sample, /href="#create-invitation"/);
  assert.doesNotMatch(sample, /aspect-\[3\/2\]|data-confirmed-theme-id/);
  for (const text of [props.childName, props.dateLabel, props.timeLabel, props.customerPhone, props.qrUrl]) {
    assert.ok(sample.includes(text), text);
  }
  const guest = renderToStaticMarkup(createElement(PartyInvitationCard, props));
  assert.doesNotMatch(guest, /confirmed-invitation-footer|check-in\.png/);
});
