import { albumPrintSetting } from "@/lib/facility-parties/memories/print-setting";
import { envelopeParty } from "@/lib/facility-parties/invitations/envelope";
import {sheetSize} from "@/lib/facility-parties/invitations/print-size";
import { QualityGate } from "@/components/facility-parties/QualityGate";
import { notFound } from "next/navigation";
import Link from "next/link";

import "@fontsource/fredoka/latin-700.css";
import { PrintRun, PrintControls, RunSheet } from "@/components/facility-parties/PrintRun";
import { printedPartyUrl } from "@/lib/facility-parties/printed-party";
import { InvitationDownloadButton } from "@/components/facility-parties/InvitationDownloadButton";
import { PrintButton } from "@/app/admin/PrintButton";
import { loadFacilityInvitationView } from "@/lib/facility-parties/invitations/load-invitation";
import { runInvitationAgent } from "@/lib/facility-parties/invitations/agent";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import { InvitationArtworkRequired } from "@/components/facility-parties/InvitationArtworkRequired";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ paper?: string }>;
};

export default async function FacilityInvitationSheetPage({ params, searchParams }: Props) {
  const [{ id }, resolvedSearch] = await Promise.all([params, searchParams]);
  const paperSize = resolvedSearch?.paper === "legal" ? "legal" : "letter";
  const view = await loadFacilityInvitationView(id);
  if (!view) notFound();
  if (invitationNeedsArtworkConfirmation(view.snapshot)) return <main className="min-h-screen bg-white px-4 py-6"><InvitationArtworkRequired themeText={view.snapshot.sourceText} /></main>;
  const {portrait,trimWidth,trimHeight}=sheetSize(view.snapshot,paperSize);
  const size = sheetSize(view.snapshot, paperSize);
  const backPreview = {
    album: await albumPrintSetting(view.bookingId),
    party: envelopeParty(view.snapshot, view),
    guestUrl: printedPartyUrl(view.bookingId, view.childName),
    ratio: size.cardWidth / size.cardHeight,
    design: view.snapshot.backDesign,
  };
  const agentResult = runInvitationAgent({
    action: "view-sheet",
    sourceText: view.snapshot.sourceText,
    confirmedTheme: view.snapshot.confirmedTheme,
    colorHint: view.snapshot.colorHint,
    optionIndex: view.snapshot.optionIndex,
    alternatesUsed: view.snapshot.alternatesUsed,
    bookingId: view.bookingId,
    approvedPrint: view.snapshot.approvedPrint,
  });

  return (
    <PrintRun quantity={view.invitationQuantity}>
    <main className="min-h-screen bg-white px-4 py-6 text-slate-950">
<QualityGate key={paperSize} paper={paperSize} card={view} id={view.bookingId} blocked={view.releaseErrors}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.16em] text-pink-700">
            Printable birthday invitations
          </p>
          <p className="mt-1 text-sm font-bold text-slate-700">
            {view.snapshot.approvedPrint ? "Approved invitation · Letter portrait · four per sheet" : paperSize === "legal"
              ? "Legal landscape · four exact 4 × 6 invitations"
              : `Letter landscape · four ${trimWidth} × ${trimHeight} inch invitations`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/facility-parties/invitations/${encodeURIComponent(view.bookingId)}/sheet?paper=letter`}
            className={`rounded-full px-4 py-2 text-sm font-black ${paperSize === "letter" ? "bg-emerald-600 text-white" : "bg-white text-slate-950 ring-1 ring-slate-300"}`}
          >
            Fill Letter sheet
          </Link>
          <Link
            href={`/facility-parties/invitations/${encodeURIComponent(view.bookingId)}/sheet?paper=legal`}
            className={`rounded-full px-4 py-2 text-sm font-black ${paperSize === "legal" ? "bg-emerald-600 text-white" : "bg-white text-slate-950 ring-1 ring-slate-300"}`}
          >
            Exact 4 × 6 on Legal
          </Link>
          <InvitationDownloadButton bookingId={view.bookingId} label="Download invitations now" className="rounded-full bg-sky-600 px-4 py-2 text-sm font-black text-white hover:bg-sky-700 disabled:opacity-60" />
          <PrintControls paper={paperSize === "legal" ? "Legal" : "Letter"} backPreview={backPreview}><PrintButton
            label="Choose local printer & print"
            choosePrinter
            orientation={portrait ? "portrait" : "landscape"}
            invitation={{
              sourceText: agentResult.snapshot.sourceText,
              optionIndex: agentResult.snapshot.optionIndex,
              alternatesUsed: agentResult.snapshot.alternatesUsed,
              bookingId: view.bookingId,
            }}
          /></PrintControls>
        </div>
      </div>
      <p className="mb-4 text-sm font-bold text-slate-600 print:hidden">
        Keep {portrait ? "Portrait" : "Landscape"} selected in the print dialog.
        {view.snapshot.confirmedTheme ? " White backgrounds save ink while keeping your character picture and RSVP QR code." : ""}
      </p>
</QualityGate>
      <RunSheet album={backPreview.album} guestUrl={backPreview.guestUrl}
        snapshot={view.snapshot}
        childName={view.childName}
        childAge={view.childAge}
        customerPhone={view.customerPhone}
        dateLabel={view.dateLabel}
        timeLabel={view.timeLabel}
        qrUrl={view.qrUrl}
        waiverUrl={view.waiverUrl}
        invitationQuantity={view.invitationQuantity}
        paperSize={paperSize}
      />
    </main>
    </PrintRun>
  );
}
