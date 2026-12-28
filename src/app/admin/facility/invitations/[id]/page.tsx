import { ArtworkLinks } from "@/components/facility-parties/ArtworkLinks";
import { albumPrintSetting } from "@/lib/facility-parties/memories/print-setting";
import { envelopeParty } from "@/lib/facility-parties/invitations/envelope";
import {sheetSize} from "@/lib/facility-parties/invitations/print-size";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PrintButton } from "@/app/admin/PrintButton";
import {
  AdminAuthError,
  AdminHeader,
  AdminNav,
  AdminShell,
} from "@/app/admin/_components";
import { PartyInvitationCard } from "@/components/facility-parties/PartyInvitationCard";
import "@fontsource/fredoka/latin-700.css";
import { PrintRun, PrintControls, RunSheet } from "@/components/facility-parties/PrintRun";
import { printedPartyUrl } from "@/lib/facility-parties/printed-party";
import { InvitationAgentLink } from "@/components/facility-parties/InvitationAgentLink";
import { verifyAdminAccess } from "@/lib/admin/session";
import {
  facilityInvitationPath,
  facilityInvitationSheetPath,
} from "@/lib/facility-parties/invitations/snapshot";
import { loadFacilityInvitationView } from "@/lib/facility-parties/invitations/load-invitation";
import { runInvitationAgent } from "@/lib/facility-parties/invitations/agent";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import { InvitationArtworkRequired } from "@/components/facility-parties/InvitationArtworkRequired";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ token?: string; sheet?: string }>;
};

export default async function AdminFacilityInvitationPage({
  params,
  searchParams,
}: Props) {
  const [{ id }, resolved] = await Promise.all([params, searchParams]);
  const token = resolved?.token ?? "";
  const auth = await verifyAdminAccess(token);
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;

  const view = await loadFacilityInvitationView(id);
  if (!view) notFound();
  const editDetails = (<>
    <ArtworkLinks id={view.bookingId} />
    <Link
      href={`/admin/facility/${encodeURIComponent(view.bookingId)}/invitations?edit=details#invitation-details`}
      prefetch={false}
      className="inline-flex items-center rounded-full bg-sky-800 px-4 py-2 text-sm font-black text-white hover:bg-sky-900"
    >
      Edit invitation details
    </Link>
  </>);
  if (invitationNeedsArtworkConfirmation(view.snapshot)) return (
    <AdminShell>
      <AdminHeader eyebrow="Facility Admin" title="Invitation picture needs confirmation" />
      <AdminNav token={token} role={auth.role} active="facility" />
      <div className="my-5 print:hidden">{editDetails}</div>
      <InvitationArtworkRequired themeText={view.snapshot.sourceText} bookingId={view.bookingId} />
    </AdminShell>
  );
  const size = sheetSize(view.snapshot, "letter");
  const backPreview = {
    album: await albumPrintSetting(view.bookingId),
    party: envelopeParty(view.snapshot, view),
    guestUrl: printedPartyUrl(view.bookingId, view.childName),
    ratio: size.cardWidth / size.cardHeight,
    design: view.snapshot.backDesign,
  };
  const sheet = resolved?.sheet === "1";
  const agentResult = runInvitationAgent({
    action: sheet ? "view-sheet" : "view-single",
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
    <AdminShell>
      <AdminHeader
        eyebrow="Facility Admin"
        title={sheet ? "Invitation print sheet" : "Invitation print view"}
      />
      <AdminNav token={token} role={auth.role} active="facility" />
      <div className="mt-5 flex flex-wrap gap-2 print:hidden">
        {editDetails}
        <PrintControls backPreview={backPreview} enabled={sheet}>
          <PrintButton choosePrinter
          label="Choose local printer & print"
          invitation={{
            sourceText: agentResult.snapshot.sourceText,
            optionIndex: agentResult.snapshot.optionIndex,
            alternatesUsed: agentResult.snapshot.alternatesUsed,
            bookingId: view.bookingId,
          }}
        />
          </PrintControls>
        <InvitationAgentLink
          href={`/admin/facility/invitations/${view.bookingId}${sheet ? "" : "?sheet=1"}`}
          invitationAction={sheet ? "view-single" : "view-sheet"}
          invitationTheme={agentResult.snapshot.sourceText}
          bookingId={view.bookingId}
          optionIndex={agentResult.snapshot.optionIndex}
          alternatesUsed={agentResult.snapshot.alternatesUsed}
          className="rounded-full bg-white px-4 py-2 text-sm font-black text-slate-950 ring-1 ring-slate-300"
        >
          {sheet ? "Single invitation" : "4-per-page sheet"}
        </InvitationAgentLink>
        <InvitationAgentLink
          href={facilityInvitationPath(view.bookingId)}
          invitationAction="view-single"
          invitationTheme={agentResult.snapshot.sourceText}
          bookingId={view.bookingId}
          className="rounded-full bg-white px-4 py-2 text-sm font-black text-slate-950 ring-1 ring-slate-300"
        >
          Guest share view
        </InvitationAgentLink>
        <InvitationAgentLink
          href={facilityInvitationSheetPath(view.bookingId)}
          invitationAction="view-sheet"
          invitationTheme={agentResult.snapshot.sourceText}
          bookingId={view.bookingId}
          className="rounded-full bg-white px-4 py-2 text-sm font-black text-slate-950 ring-1 ring-slate-300"
        >
          Guest 4-per-page
        </InvitationAgentLink>
      </div>
      <div className="mt-6 max-w-4xl print:mt-0 print:max-w-none">
        {sheet ? (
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
          />
        ) : (
          <div className="max-w-xl">
            <PartyInvitationCard
              snapshot={view.snapshot}
              childName={view.childName}
              childAge={view.childAge}
              customerPhone={view.customerPhone}
              dateLabel={view.dateLabel}
              timeLabel={view.timeLabel}
              qrUrl={view.qrUrl}
              waiverUrl={view.waiverUrl}
            />
          </div>
        )}
      </div>
    </AdminShell>
    </PrintRun>
  );
}
