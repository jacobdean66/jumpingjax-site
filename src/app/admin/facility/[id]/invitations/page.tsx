import { albumPrintSetting } from "@/lib/facility-parties/memories/print-setting";
import { envelopeParty } from "@/lib/facility-parties/invitations/envelope";
import {sheetSize} from "@/lib/facility-parties/invitations/print-size";
import {InvitationDownloadButton} from "@/components/facility-parties/InvitationDownloadButton";
import { QualityGate } from "@/components/facility-parties/QualityGate";
import { DashboardAccess } from "@/app/facility-parties/guest-list/DashboardAccess";
import "./invitations.css";
import { CalendarDays } from "lucide-react";
import { invitationRevision } from "@/lib/facility-parties/invitations/admin-save";
import type { InvitationDetails } from "@/lib/facility-parties/invitations/details";
import Link from "next/link";
import { resolveApprovedPrint } from "@/lib/facility-parties/invitations/approved-print";

import {
  AdminAuthError,
  AdminHeader,
  AdminNav,
  AdminShell,
} from "@/app/admin/_components";
import { PrintButton } from "@/app/admin/PrintButton";
import "@fontsource/fredoka/latin-700.css";
import { PrintRun, PrintControls, RunSheet } from "@/components/facility-parties/PrintRun";
import { printedPartyUrl } from "@/lib/facility-parties/printed-party";
import { PartyInvitationCard } from "@/components/facility-parties/PartyInvitationCard";
import { InvitationAgentLink } from "@/components/facility-parties/InvitationAgentLink";
import { verifyAdminAccess } from "@/lib/admin/session";
import {
  buildFacilityWaiverInvitationUrl,
  buildQrCodeImageUrl,
  invitationTemplateLabel,
  formatInvitationDeliveryPreferences,
  normalizeInvitationDeliveryPreferences,
  normalizeInvitationQuantity,
  normalizeInvitationTemplateId,
} from "@/lib/facility-parties/invitations";
import { runInvitationAgent } from "@/lib/facility-parties/invitations/agent";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import { AdminInvitationEditor } from "@/components/facility-parties/AdminInvitationEditor";
import { correctionRequestSchema } from "@/lib/facility-parties/invitations/correction";
import { buildInvitationEmailDraft } from "@/lib/facility-parties/invitations/content";
import {
  facilityInvitationShareUrl,
  facilityInvitationSheetShareUrl,
  resolveEditorSnapshot,
} from "@/lib/facility-parties/invitations/snapshot";
import { CANONICAL_PRODUCTION_SITE_URL } from "@/lib/site-url";
import { createServiceRoleClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ edit?: string; layout?: string; token?: string; correction?: string; theme?: string }>;
};

type FacilityInvitationRow = {
  id: string;
  status: string | null;
  customer_name: string | null;
  email: string | null;
  phone: string | null;
  readable_date: string | null;
  readable_time: string | null;
  party_label: string | null;
  parent_name: string | null;
  child_name: string | null;
  child_age: string | null;
  party_theme: string | null;
  invitation_delivery_preference: string | null;
  invitation_template_id: string | null;
  invitation_quantity: number | null;
  invitation: unknown;
  balloon_colors: string | null;
  table_cloth_colors: string | null;
};

function clean(value: string | null | undefined): string {
  return value?.trim() || "";
}

function mailtoLink(input: {
  details?: InvitationDetails;
  email: string | null;
  childName: string;
  childAge: string;
  customerPhone: string;
  date: string;
  time: string;
  themeText: string;
  invitationUrl: string;
  printableUrl: string;
  waiverUrl: string;
}): string | null {
  const email = clean(input.email);
  if (!email) return null;
  const { subject, body } = buildInvitationEmailDraft({
    ...input.details,
    childName: input.childName,
    childAge: input.childAge,
    customerPhone: input.customerPhone,
    dateLabel: input.date,
    timeLabel: input.time,
    themeText: input.themeText,
    invitationUrl: input.invitationUrl,
    printableUrl: input.printableUrl,
    waiverUrl: input.waiverUrl,
  });
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`;
}

export default async function FacilityInvitationsPage({
  params,
  searchParams,
}: Props) {
  const resolvedParams = await params;
  const resolvedSearch = await searchParams;
  const auth = await verifyAdminAccess(resolvedSearch?.token ?? "");
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;

  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("facility_bookings")
    .select(
      "id, status, customer_name, email, phone, readable_date, readable_time, party_label, parent_name, child_name, child_age, party_theme, invitation_delivery_preference, invitation_template_id, invitation_quantity, invitation, balloon_colors, table_cloth_colors",
    )
    .eq("id", resolvedParams.id)
    .maybeSingle<FacilityInvitationRow>();

  if (error) throw new Error(error.message);

  if (!data) {
    return (
      <AdminShell>
        <AdminHeader eyebrow="Facility Invitations" title="Party not found" />
        <AdminNav token="" role={auth.role} active="facility" />
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <p className="font-bold">This facility party could not be found.</p>
        </div>
      </AdminShell>
    );
  }

  const waiverUrl = buildFacilityWaiverInvitationUrl({
    siteUrl: CANONICAL_PRODUCTION_SITE_URL,
    bookingId: data.id,
    partyDate: data.readable_date,
  });
  const qrUrl = buildQrCodeImageUrl(waiverUrl, 240);
  const preferences = normalizeInvitationDeliveryPreferences(
    data.invitation_delivery_preference,
  );
  const templateId = normalizeInvitationTemplateId(data.invitation_template_id);
  const invitationQuantity = normalizeInvitationQuantity(data.invitation_quantity);
  const layout = resolvedSearch?.layout === "single" ? "single" : "sheet";
  const tokenQuery = resolvedSearch?.token
    ? `&token=${encodeURIComponent(resolvedSearch.token)}`
    : "";
  const singleHref = `/admin/facility/${encodeURIComponent(
    data.id,
  )}/invitations?layout=single${tokenQuery}#saved-invitation`;
  const sheetHref = `/admin/facility/${encodeURIComponent(
    data.id,
  )}/invitations?layout=sheet${tokenQuery}#saved-invitation`;
  const { snapshot: storedSnapshot, needsNewPicture } = resolveEditorSnapshot({
    partyTheme: data.party_theme,
    stored: data.invitation,
    colorHint: `${clean(data.balloon_colors)} ${clean(data.table_cloth_colors)}`,
  });
  storedSnapshot.approvedPrint = needsNewPicture || storedSnapshot.confirmedTheme ? undefined : resolveApprovedPrint(data.invitation, {
    bookingId: data.id, childName: clean(data.child_name) || "Birthday Star", childAge: clean(data.child_age),
    customerPhone: clean(data.phone), dateLabel: clean(data.readable_date), timeLabel: clean(data.readable_time),
    themeText: clean(data.party_theme), rsvpUrl: waiverUrl,
  });
  const revision = invitationRevision(data.invitation);
  const original = {
    childName: clean(data.child_name) || "Birthday Star", childAge: clean(data.child_age),
    customerPhone: clean(data.phone), dateLabel: clean(data.readable_date), timeLabel: clean(data.readable_time),
  };
  const display = { ...original, ...storedSnapshot.details };
  const emailHref = mailtoLink({
    email: data.email, details: storedSnapshot.details, ...display,
    date: display.dateLabel, time: display.timeLabel,
    themeText: clean(data.party_theme),
    invitationUrl: facilityInvitationShareUrl(CANONICAL_PRODUCTION_SITE_URL, data.id),
    printableUrl: facilityInvitationSheetShareUrl(CANONICAL_PRODUCTION_SITE_URL, data.id),
    waiverUrl,
  });
  const agentResult = runInvitationAgent({
    action: layout === "single" ? "view-single" : "view-sheet",
    sourceText: storedSnapshot.sourceText,
    confirmedTheme: storedSnapshot.confirmedTheme,
    colorHint: storedSnapshot.colorHint,
    optionIndex: storedSnapshot.optionIndex,
    alternatesUsed: storedSnapshot.alternatesUsed,
    bookingId: data.id,
    approvedPrint: storedSnapshot.approvedPrint,
  });
  agentResult.snapshot.customHeadline = storedSnapshot.customHeadline;
  const correction = correctionRequestSchema.safeParse({ message: resolvedSearch?.correction });

  const size = sheetSize(storedSnapshot, "letter");
  const backPreview = {
    album: await albumPrintSetting(data.id),
    party: envelopeParty(storedSnapshot, display),
    guestUrl: printedPartyUrl(data.id, display.childName),
    ratio: size.cardWidth / size.cardHeight,
    design: storedSnapshot.backDesign,
  };
  const editor = <div className="invite-home mx-auto max-w-3xl print:hidden">
    <div className="flex items-center justify-between gap-2 text-sm font-bold text-sky-800">
      <Link className="inline-flex min-h-11 items-center gap-2" href="/admin/front-desk/invitations"><span aria-hidden>←</span> Invitations</Link>
      <Link className="inline-flex min-h-11 items-center" href={`/admin/facility#booking-${encodeURIComponent(data.id)}`}>View party</Link>
    </div>
    <div className="mb-5 mt-3">
      <h1 className="text-3xl font-black tracking-tight break-words text-slate-950">{display.childName}</h1>
      <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-600"><CalendarDays size={16} aria-hidden/>{[display.dateLabel,display.timeLabel].filter(Boolean).join(" · ")}</p>
    </div>
    {needsNewPicture && <p role="alert" className="mb-4 border-l-2 border-amber-500 pl-3 text-sm text-slate-700">Choose a new picture to match the party theme.</p>}
    <AdminInvitationEditor backPreview={backPreview} key={JSON.stringify([data.id,resolvedSearch?.edit,resolvedSearch?.theme])} bookingId={data.id} revision={revision}
      artworkOnly={resolvedSearch?.edit === "artwork"}
      newVersion={resolvedSearch?.edit === "new"}
      initiallyOpen={resolvedSearch?.edit==="details"} startSearch={Boolean(resolvedSearch?.theme || needsNewPicture || resolvedSearch?.edit === "artwork" || resolvedSearch?.edit === "new")}
      initialRequest={correction.success ? correction.data.message : ""} themeText={(typeof resolvedSearch?.theme === "string" && resolvedSearch.theme.trim().slice(0,160)) || clean(data.party_theme)}
      {...original} snapshot={storedSnapshot} waiverUrl={waiverUrl} />
  </div>;
  const menu = <details className="mx-auto mt-5 max-w-3xl text-sm print:hidden">
    <summary className="cursor-pointer py-3 font-bold text-slate-700">Dashboard menu</summary>
    <AdminNav token="" role={auth.role} active="facility" />
  </details>;
  if (needsNewPicture || invitationNeedsArtworkConfirmation(agentResult.snapshot)) return <AdminShell>{editor}{menu}</AdminShell>;

  return (
    <PrintRun quantity={invitationQuantity}>
    <AdminShell>
      {editor}
      <section id="saved-invitation" className="invite-actions scroll-mt-20 mx-auto mt-5 max-w-3xl print:hidden">
        <h2 className="mb-3 text-lg font-bold text-slate-950">Saved invitation</h2>
<QualityGate key={revision+layout} paper={layout==="single"?undefined:"letter"} id={data.id} revision={revision} original={original} card={{snapshot:storedSnapshot,...display,qrUrl,waiverUrl}}>
        <div className="invite-print-row grid grid-cols-2 gap-2 sm:grid-cols-3">
          <PrintControls bookingId={data.id} backPreview={backPreview} enabled={layout === "sheet"}>
          <PrintButton choosePrinter
            label="Choose local printer & print"
            invitation={{
              sourceText: clean(data.party_theme),
              bookingId: data.id,
            }}
          />
          </PrintControls>
          <InvitationAgentLink
            href={singleHref}
            aria-current={layout==="single"?"page":undefined}
            invitationAction="view-single"
            invitationTheme={agentResult.snapshot.sourceText}
            bookingId={data.id}
            optionIndex={agentResult.snapshot.optionIndex}
            alternatesUsed={agentResult.snapshot.alternatesUsed}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-50"
          >
            Single invite
          </InvitationAgentLink>
          <InvitationAgentLink
            href={sheetHref}
            aria-current={layout==="sheet"?"page":undefined}
            invitationAction="view-sheet"
            invitationTheme={agentResult.snapshot.sourceText}
            bookingId={data.id}
            optionIndex={agentResult.snapshot.optionIndex}
            alternatesUsed={agentResult.snapshot.alternatesUsed}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-50"
          >
            4-up sheet
          </InvitationAgentLink>
        </div>
        <details className="mt-2">
          <summary className="cursor-pointer py-3 text-sm font-bold text-sky-800">{emailHref ? "Download, email & guest list" : "Download & guest list"}</summary>
          <div className="flex flex-wrap items-center gap-2">
          <InvitationDownloadButton bookingId={data.id} className="rounded-full bg-sky-700 px-4 py-2 text-sm font-bold text-white" label="Download invitations" />
          {emailHref ? (
            <InvitationAgentLink
              href={emailHref}
              invitationAction="email"
              invitationTheme={agentResult.snapshot.sourceText}
              bookingId={data.id}
              className="rounded-full bg-sky-500 px-4 py-2 text-sm font-black text-white hover:bg-sky-600"
            >
              Email link
            </InvitationAgentLink>
          ) : null}
</div></details></QualityGate>
<div className="mt-3 flex flex-wrap gap-2">          <Link
            href={`/admin/facility/${encodeURIComponent(data.id)}/guest-list`}
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-700"
          >
            Guest list
          </Link>
          <DashboardAccess booking={data.id}/>
          </div>
      </section>
      <style>{`
        @media print {
          @page {
            size: ${layout === "single" ? "6in 4in" : "11in 8.5in"};
            margin: 0;
          }
        }
      `}</style>

      <details className="mx-auto max-w-3xl print:hidden"><summary className="cursor-pointer py-3 text-sm font-bold text-slate-700">Delivery and party information</summary>
        <div className="grid gap-3 text-sm font-semibold text-slate-700 sm:grid-cols-3">
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Customer
            </span>
            {clean(data.customer_name) || "Guest"}
          </p>
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Party
            </span>
            {clean(data.party_label) || "Facility party"}
          </p>
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Preference
            </span>
            {formatInvitationDeliveryPreferences(preferences)}
          </p>
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Design
            </span>
            {storedSnapshot.studio ? "Custom design" : storedSnapshot.confirmedTheme ? ['Spotlight', 'Portrait', 'Banner'][storedSnapshot.optionIndex % 3] : invitationTemplateLabel(templateId)}
          </p>
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Theme
            </span>
            {clean(data.party_theme) || "Classic birthday"}
          </p>
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Quantity
            </span>
            {invitationQuantity} invitations · {invitationQuantity / 4} {invitationQuantity === 4 ? "sheet" : "sheets"}
          </p>
          <p>
            <span className="block text-xs font-black uppercase text-slate-500">
              Waiver link
            </span>
            <Link className="text-sky-700 underline" href={waiverUrl}>
              Open waiver
            </Link>
          </p>
        </div>
        {preferences.includes("office_pickup") ? (
          <p className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-bold text-orange-950">
            Customer asked to pick these up at the office when they pay the deposit.
          </p>
        ) : null}
      </details>

      <section className={layout === "single" ? "mx-auto mt-6 max-w-xl print:mt-0" : "mt-6 print:mt-0"}>
        {layout === "single" ? (
          <PartyInvitationCard
            snapshot={storedSnapshot}
            {...display}
            waiverUrl={waiverUrl}
            qrUrl={qrUrl}
          />
        ) : (
          <RunSheet album={backPreview.album} guestUrl={backPreview.guestUrl}
            snapshot={storedSnapshot}
            {...display}
            waiverUrl={waiverUrl}
            qrUrl={qrUrl}
            invitationQuantity={invitationQuantity}
          />
        )}
      </section>
      {menu}
    </AdminShell>
    </PrintRun>
  );
}
