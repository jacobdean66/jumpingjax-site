import type { InvitationSnapshot } from "./snapshot";
import { INVITATION_AGENT_STANDARD } from "./agent";

export type Paper = "legal" | "letter";

// Physical geometry in inches, shared by print CSS and the inspection render.
export function sheetSize(snapshot: InvitationSnapshot, paperSize: Paper) {
  const legal = paperSize === "legal";
  const portrait =
    Boolean(snapshot.approvedPrint) ||
    (!snapshot.studio &&
      !snapshot.confirmedTheme &&
      (snapshot.themeId === "princess-royal" ||
        snapshot.themeId === "racing-cars"));
  const pageWidth = portrait ? 8.5 : legal ? 14 : 11;
  const pageHeight = portrait ? (legal ? 14 : 11) : 8.5;
  const safeMargin =
    snapshot.approvedPrint || snapshot.confirmedTheme
      ? 0.25
      : INVITATION_AGENT_STANDARD.printSafeMarginInches;
  const canvasWidth = legal && !portrait ? 12 : pageWidth - safeMargin * 2;
  const canvasHeight = legal && !portrait ? 8 : pageHeight - safeMargin * 2;
  const bleed =
    snapshot.approvedPrint || snapshot.confirmedTheme || legal ? 0 : 0.125;

  const width = (canvasWidth + bleed * 2) / 2;
  const height = (canvasHeight + bleed * 2) / 2;
  const cardWidth = snapshot.approvedPrint ? width * (1 - 0.024305556) : width;
  const cardHeight = snapshot.approvedPrint
    ? height * (1 - 0.018518519)
    : height;
  return {
    legal,
    portrait,
    pageWidth,
    pageHeight,
    safeMargin,
    canvasWidth,
    canvasHeight,
    bleed,
    cardWidth,
    cardHeight,
    trimWidth: cardWidth - bleed,
    trimHeight: cardHeight - bleed,
  };
}
