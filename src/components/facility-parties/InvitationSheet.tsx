import { SheetQrProvider } from "./InvitationQrSource";
import {
  sheetSize,
  type Paper,
} from "@/lib/facility-parties/invitations/print-size";
import { PartyInvitationCard } from "@/components/facility-parties/PartyInvitationCard";
import { InvitationArtworkRequired } from "./InvitationArtworkRequired";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import { normalizeInvitationQuantity } from "@/lib/facility-parties/invitations";
import { INVITATION_AGENT_STANDARD } from "@/lib/facility-parties/invitations/agent";
import type { InvitationSnapshot } from "@/lib/facility-parties/invitations/snapshot";

export type InvitationSheetPaper = Paper;

export function InvitationSheet({
  snapshot,
  childName,
  childAge,
  customerPhone,
  dateLabel,
  timeLabel,
  qrUrl,
  waiverUrl,
  invitationQuantity = 4,
  paperSize = "letter",
  dense = false,
  sheets,
  back,
}: {
  snapshot: InvitationSnapshot;
  childName: string;
  childAge: string;
  customerPhone?: string;
  dateLabel: string;
  timeLabel: string;
  qrUrl?: string;
  waiverUrl?: string;
  invitationQuantity?: number;
  paperSize?: InvitationSheetPaper;
  dense?: boolean;
  sheets?: number;
  back?: { guestUrl: string; image: string };
}) {
  if (invitationNeedsArtworkConfirmation(snapshot))
    return <InvitationArtworkRequired themeText={snapshot.sourceText} />;
  const quantity = dense
    ? 4
    : sheets
      ? sheets * 4
      : normalizeInvitationQuantity(invitationQuantity);
  const pageCount = (quantity / 4) * (back ? 2 : 1);
  const {
    gap,
    legal,
    portrait,
    pageWidth,
    pageHeight,
    safeMargin,
    canvasWidth,
    canvasHeight,
    bleed,
    trimWidth,
    trimHeight,
  } = sheetSize(snapshot, paperSize);
  return (
    <SheetQrProvider href={waiverUrl} vector={!!snapshot.studio}>
      <div
        className={
          dense ? "w-full" : "invitation-print-document grid gap-6 print:block"
        }
        data-invite-count={String(quantity)}
        data-print-layout={
          portrait
            ? `${paperSize}-portrait-full-page`
            : legal
              ? "legal-landscape-exact-4x6"
              : "letter-landscape-full-page"
        }
        data-invitation-format={
          portrait
            ? `${canvasWidth / 2}x${canvasHeight / 2}-portrait`
            : legal
              ? "6x4-landscape"
              : `${trimWidth}x${trimHeight}-landscape`
        }
        data-agent-print-treatment={INVITATION_AGENT_STANDARD.version}
        data-agent-theme-source={INVITATION_AGENT_STANDARD.themeSource}
        data-print-safe-margin={`${safeMargin}in`}
        data-print-bleed={`${bleed}in`}
        data-cut-lines={
          sheets || INVITATION_AGENT_STANDARD.showCutLines ? "true" : "false"
        }
      >
        {!dense ? (
          <style>{`@media print {
          @page { size: ${pageWidth}in ${pageHeight}in; margin: 0; }
          html, body {
            width: ${pageWidth}in !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body main {
            width: ${pageWidth}in !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body main section:has(.invitation-print-document) {
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .invitation-print-document {
            display: block !important;
            width: ${pageWidth}in !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .invitation-print-page {
            box-sizing: border-box !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            width: ${pageWidth}in !important;
            height: ${pageHeight}in !important;
            margin: 0 !important;
            overflow: hidden !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .invitation-print-canvas {
            flex: 0 0 auto !important;
            width: ${canvasWidth + bleed * 2}in !important;
            height: ${canvasHeight + bleed * 2}in !important;
          }
          .invitation-print-grid {
            gap: ${gap}in !important;
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            grid-template-rows: repeat(2, minmax(0, 1fr)) !important;
          }
          .invitation-print-page,
          .invitation-print-page * {
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }
          .invitation-print-page { break-after: page; page-break-after: always; }
          .invitation-print-page:last-child { break-after: auto; page-break-after: auto; }
        }`}</style>
        ) : null}
        {Array.from({ length: pageCount }, (_, pageIndex) => (
          <div
            key={pageIndex}
            className={
              dense
                ? "invitation-print-page relative mx-auto flex w-full items-center justify-center overflow-hidden bg-white"
                : "invitation-print-page relative mx-auto flex w-full items-center justify-center overflow-hidden bg-white shadow-sm print:max-w-none print:shadow-none"
            }
            style={{
              aspectRatio: `${pageWidth} / ${pageHeight}`,
              maxWidth: `${pageWidth}in`,
            }}
            data-side={back && pageIndex % 2 ? "back" : "front"}
            data-print-page={String(pageIndex + 1)}
            data-print-page-count={String(pageCount)}
            data-print-dense={dense ? "true" : "false"}
          >
            <div
              className="invitation-print-canvas relative overflow-hidden bg-white"
              style={{
                width: `${(canvasWidth / pageWidth) * 100}%`,
                height: `${(canvasHeight / pageHeight) * 100}%`,
              }}
            >
              {(sheets || INVITATION_AGENT_STANDARD.showCutLines) &&
              !(back && pageIndex % 2) ? (
                <>
                  <div className="pointer-events-none absolute inset-x-0 top-1/2 z-30 border-t border-dashed border-slate-500 print:border-black" />
                  <div className="pointer-events-none absolute inset-y-0 left-1/2 z-30 border-l border-dashed border-slate-500 print:border-black" />
                </>
              ) : null}
              <div
                className="invitation-print-grid grid h-full w-full grid-cols-2 grid-rows-2"
                style={{
                  columnGap: `${(100 * gap) / canvasWidth}%`,
                  rowGap: `${(100 * gap) / canvasHeight}%`,
                }}
              >
                {Array.from({ length: 4 }, (_, index) => (
                  <div
                    key={index}
                    className="min-h-0 min-w-0 overflow-hidden"
                    data-invite-instance={
                      back && pageIndex % 2 ? undefined : "true"
                    }
                  >
                    {back && pageIndex % 2 ? (
                      <div
                        className="flex h-full flex-col items-center justify-center text-center font-bold text-indigo-950"
                        style={{
                          containerType: "size",
                          fontFamily: "Fredoka, sans-serif",
                        }}
                      >
                        <p
                          style={{
                            fontSize: "min(7cqw, 9cqh)",
                            lineHeight: 1.2,
                          }}
                          className="text-pink-700"
                        >
                          ★ Who’s coming? ★
                        </p>
                        <p
                          style={{
                            fontSize: "min(4.5cqw, 6cqh)",
                            lineHeight: 1.2,
                            margin: "2cqh 0",
                          }}
                        >
                          Go here to see the guest list
                          <br />
                          and who’s checked in!
                        </p>
                        <a
                          href={back.guestUrl}
                          className="text-indigo-800"
                          style={{
                            fontSize:
                              back.guestUrl.split("/").pop()!.length > 27
                                ? "min(3.65cqw, 5cqh)"
                                : "min(4.7cqw, 6cqh)",
                            overflowWrap: "anywhere",
                            maxWidth: "96%",
                            lineHeight: 1.15,
                          }}
                        >
                          {back.guestUrl
                            .replace("https://", "")
                            .replace(/[^/]+$/, "")}
                          <br />
                          {back.guestUrl.split("/").pop()}
                        </a>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={back.image}
                          data-guest-qr="true"
                          alt="Scan for the party guest list"
                          style={{ width: "min(33cqw, 35cqh)" }}
                        />
                        <p style={{ fontSize: "min(3.6cqw, 4.5cqh)" }}>
                          RSVP to view the list
                        </p>
                      </div>
                    ) : (
                      <PartyInvitationCard
                        snapshot={snapshot}
                        childName={childName}
                        childAge={childAge}
                        customerPhone={customerPhone}
                        dateLabel={dateLabel}
                        timeLabel={timeLabel}
                        compact
                        qrUrl={qrUrl}
                        waiverUrl={waiverUrl}
                        previewScale={dense}
                        sheetReadable={dense}
                        sheetMode
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </SheetQrProvider>
  );
}
