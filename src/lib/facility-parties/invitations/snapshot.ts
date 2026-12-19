import { backSchema, type BackDesign } from "./back";
import { studioSchema,type Project } from "./studio";
import { designSchema, type InvitationDesign, detailsSchema, type InvitationDetails } from "./details";
import {
  clampInvitationOptionIndex,
  listInvitationOptions,
  matchInvitationTheme,
  MAX_INVITATION_ALTERNATE_LOADS,
  type InvitationMatch,
} from "./match-theme";
import { getInvitationTheme, type InvitationThemeDefinition } from "./theme-catalog";
import { confirmedThemeSchema, type ConfirmedInvitationTheme } from "./theme-search";

import type { ApprovedPrint } from "./approved-print";
import { invitationHeadlineSchema } from "./correction";

export const INVITATION_SNAPSHOT_VERSION = 1 as const;

export type InvitationSnapshot = InvitationMatch & {
  version: typeof INVITATION_SNAPSHOT_VERSION;
  approvedPrint?: ApprovedPrint;
  sourceText: string;
  optionIndex: number;
  alternatesUsed: number;
  alternatesLocked: boolean;
  colorHint: string;
  confirmedTheme?: ConfirmedInvitationTheme;
  customHeadline?: string;
  details?: InvitationDetails;
  design?: InvitationDesign;
  studio?: Project;
  backDesign?: BackDesign;
};

export const FACILITY_INVITATION_VENUE = {
  name: "Jumping Jax",
  address: "559 Beaudrot Rd, Greenwood, SC",
  phone: "864-933-1420",
} as const;

export {
  clampInvitationOptionIndex,
  listInvitationOptions,
  MAX_INVITATION_ALTERNATE_LOADS,
} from "./match-theme";

export function invitationSnapshotFromChoice(
  sourceText: string,
  optionIndex: unknown = 0,
  alternatesUsed: unknown = 0,
  colorHint = "",
  confirmedTheme?: ConfirmedInvitationTheme,
): InvitationSnapshot {
  const trimmed = sourceText.trim();
  const index = clampInvitationOptionIndex(optionIndex);
  const used = clampInvitationOptionIndex(alternatesUsed);
  const options = listInvitationOptions(trimmed);
  const chosen = options[index] ?? options[0] ?? matchInvitationTheme(trimmed);
  return {
    version: INVITATION_SNAPSHOT_VERSION,
    sourceText: trimmed,
    ...chosen,
    optionIndex: index,
    alternatesUsed: used,
    alternatesLocked: used >= MAX_INVITATION_ALTERNATE_LOADS,
    colorHint: colorHint.trim(),
    ...(confirmedTheme && confirmedTheme.label === trimmed ? {
      confirmedTheme,
      themeLabel: confirmedTheme.label,
      matchKind: "confirmed" as const,
      artworkSlot: `confirmed:${confirmedTheme.id}`,
    } : {}),
  };
}

export function buildInvitationSnapshot(
  sourceText: string,
  colorHint = "",
): InvitationSnapshot {
  return invitationSnapshotFromChoice(sourceText, 0, 0, colorHint);
}

export function advanceInvitationSnapshot(
  snapshot: InvitationSnapshot,
): InvitationSnapshot {
  if (
    snapshot.alternatesLocked ||
    snapshot.alternatesUsed >= MAX_INVITATION_ALTERNATE_LOADS
  ) {
    return {
      ...snapshot,
      alternatesUsed: MAX_INVITATION_ALTERNATE_LOADS,
      alternatesLocked: true,
    };
  }
  return invitationSnapshotFromChoice(
    snapshot.sourceText,
    snapshot.optionIndex + 1,
    snapshot.alternatesUsed + 1,
    snapshot.colorHint,
    snapshot.confirmedTheme,
  );
}

export function remainingInvitationAlternates(
  snapshot: InvitationSnapshot,
): number {
  return Math.max(0, MAX_INVITATION_ALTERNATE_LOADS - snapshot.alternatesUsed);
}

export function isInvitationSnapshot(value: unknown): value is InvitationSnapshot {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    row.version === INVITATION_SNAPSHOT_VERSION &&
    typeof row.themeId === "string" &&
    typeof row.themeLabel === "string" &&
    typeof row.styleFamily === "string" &&
    typeof row.artworkSlot === "string" &&
    typeof row.sourceText === "string"
  );
}

export class InvitationThemeMismatch extends Error {}

/** Keep the staff editor accessible without showing stale artwork or changing the stored selection. */
export function resolveEditorSnapshot(input: Parameters<typeof resolveInvitationSnapshot>[0]) {
  try {
    return { snapshot: resolveInvitationSnapshot(input), needsNewPicture: false };
  } catch (error) {
    if (!(error instanceof InvitationThemeMismatch)) throw error;
    const saved = input.stored as Partial<InvitationSnapshot>;
    const stored = { backDesign: saved.backDesign, details: saved.details, customHeadline: saved.customHeadline };
    return { snapshot: resolveInvitationSnapshot({ ...input, stored }), needsNewPicture: true };
  }
}

export function resolveInvitationSnapshot(input: {
  partyTheme: string | null | undefined;
  stored?: unknown;
  colorHint?: string | null;
}): InvitationSnapshot {
  const snapshot = resolveBaseInvitationSnapshot(input);
  const saved = input.stored && typeof input.stored === "object" ? input.stored as Record<string, unknown> : {};
  const back = backSchema.safeParse(saved.backDesign);
  if (back.success) snapshot.backDesign = back.data;
  const studio = studioSchema.safeParse(saved.studio);
  if(studio.success) snapshot.studio=studio.data; else delete snapshot.studio;
  const design = designSchema.safeParse(saved.design);
  snapshot.design = design.success ? design.data : undefined;
  const details = detailsSchema.safeParse(saved.details);
  snapshot.details = details.success ? details.data : undefined;
  const headline = invitationHeadlineSchema.safeParse(saved.customHeadline);
  if (headline.success) snapshot.customHeadline = headline.data;
  return snapshot;
}

function resolveBaseInvitationSnapshot(input: {
  partyTheme: string | null | undefined;
  stored?: unknown;
  colorHint?: string | null;
}): InvitationSnapshot {
  const storedTheme = input.stored && typeof input.stored === 'object' && 'confirmedTheme' in input.stored
    ? (input.stored as { confirmedTheme: unknown }).confirmedTheme : undefined;
  if (storedTheme !== undefined) {
    const parsed = confirmedThemeSchema.safeParse(storedTheme);
    if (!parsed.success || parsed.data.label !== (input.partyTheme ?? '').trim()) {
      throw new InvitationThemeMismatch('The confirmed invitation picture needs attention. Please confirm the theme again; your saved selection has been preserved.');
    }
  }
  if (storedTheme !== undefined) {
    const saved = input.stored as Partial<InvitationSnapshot>;
    return invitationSnapshotFromChoice(confirmedThemeSchema.parse(storedTheme).label, saved.optionIndex, saved.alternatesUsed, input.colorHint || saved.colorHint || '', confirmedThemeSchema.parse(storedTheme));
  }
  const source = (input.partyTheme ?? "").trim();
  const colorHint = (input.colorHint ?? "").trim();
  if (isInvitationSnapshot(input.stored) && input.stored.sourceText === source) {
    const confirmed = confirmedThemeSchema.safeParse(input.stored.confirmedTheme);
    if (confirmed.success && confirmed.data.label === source) {
      return invitationSnapshotFromChoice(source, input.stored.optionIndex, input.stored.alternatesUsed, colorHint || input.stored.colorHint, confirmed.data);
    }
    const theme = getInvitationTheme(input.stored.themeId);
    const optionIndex = clampInvitationOptionIndex(
      input.stored.optionIndex ?? 0,
    );
    const alternatesUsed = clampInvitationOptionIndex(
      input.stored.alternatesUsed ?? 0,
    );
    return {
      ...input.stored,
      themeId: theme.id,
      themeLabel: theme.label,
      styleFamily: theme.family,
      artworkSlot: theme.artworkSlot,
      artworkKind: "approved",
      artworkVariant: clampInvitationOptionIndex(
        input.stored.artworkVariant ?? optionIndex,
      ),
      optionIndex,
      alternatesUsed,
      alternatesLocked:
        input.stored.alternatesLocked === true ||
        alternatesUsed >= MAX_INVITATION_ALTERNATE_LOADS,
      colorHint: colorHint || input.stored.colorHint || "",
    };
  }
  return buildInvitationSnapshot(source, colorHint);
}

export function invitationThemeForSnapshot(
  snapshot: InvitationSnapshot,
): InvitationThemeDefinition {
  return getInvitationTheme(snapshot.themeId);
}

export function facilityInvitationPath(bookingId: string): string {
  return `/facility-parties/invitations/${encodeURIComponent(bookingId)}`;
}

export function facilityInvitationSheetPath(bookingId: string): string {
  return `/facility-parties/invitations/${encodeURIComponent(bookingId)}/sheet`;
}

export function adminFacilityInvitationPath(bookingId: string): string {
  return `/admin/facility/invitations/${encodeURIComponent(bookingId)}`;
}

export function facilityInvitationShareUrl(
  siteUrl: string,
  bookingId: string,
): string {
  const base = siteUrl.replace(/\/$/, "");
  return `${base}${facilityInvitationPath(bookingId)}`;
}

export function facilityInvitationSheetShareUrl(
  siteUrl: string,
  bookingId: string,
): string {
  const base = siteUrl.replace(/\/$/, "");
  return `${base}${facilityInvitationSheetPath(bookingId)}`;
}
