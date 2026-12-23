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
  const gap = 0.125;
  const canvasWidth = legal && !portrait ? 12 + gap : pageWidth - safeMargin * 2;
  const canvasHeight = legal && !portrait ? 8 + gap : pageHeight - safeMargin * 2;
  const bleed =
    snapshot.approvedPrint || snapshot.confirmedTheme || legal ? 0 : 0.125;

  const width = (canvasWidth + bleed * 2) / 2;
  const height = (canvasHeight + bleed * 2) / 2;
  const cardWidth = width - gap / 2;
  const cardHeight = height - gap / 2;
  return {
    gap,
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
    trimWidth: legal && !portrait ? 6 : canvasWidth / 2,
    trimHeight: legal && !portrait ? 4 : canvasHeight / 2,
  };
}
