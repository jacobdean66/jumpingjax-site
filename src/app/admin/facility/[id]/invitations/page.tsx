import { EditInvitationButton, InvitationDetailsEditor } from "@/components/facility-parties/InvitationDetailsEditor";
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
import { InvitationSheet } from "@/components/facility-parties/InvitationSheet";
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
import { InvitationCorrectionEditor } from "@/components/facility-parties/InvitationCorrectionEditor";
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
  )}/invitations?layout=single${tokenQuery}`;
  const sheetHref = `/admin/facility/${encodeURIComponent(
    data.id,
  )}/invitations?layout=sheet${tokenQuery}`;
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

  const editor = <InvitationDetailsEditor key={data.id} initiallyOpen={resolvedSearch?.edit === "details"} bookingId={data.id} revision={revision} snapshot={storedSnapshot} {...original} waiverUrl={waiverUrl}>
    {needsNewPicture && <p role="alert" className="rounded-xl bg-amber-50 p-4 font-bold text-amber-950">The saved picture needs confirmation for this theme. You can edit the details now. Choose a picture below before printing or sharing.</p>}
    <InvitationCorrectionEditor key={JSON.stringify([data.id, correction.success ? correction.data.message : ""])} bookingId={data.id} initialRequest={correction.success ? correction.data.message : ""} snapshot={storedSnapshot} {...display} waiverUrl={waiverUrl} />
    <AdminInvitationEditor key={JSON.stringify([data.id, resolvedSearch?.theme])} bookingId={data.id} themeText={(typeof resolvedSearch?.theme === "string" && resolvedSearch.theme.trim().slice(0, 160)) || clean(data.party_theme)} {...display} snapshot={storedSnapshot} waiverUrl={waiverUrl} />
    {!needsNewPicture && !invitationNeedsArtworkConfirmation(storedSnapshot) && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <h2 className="text-xl font-black text-slate-950">Saved invitation</h2>
      <EditInvitationButton />
    </div>}
  </InvitationDetailsEditor>;
  if (needsNewPicture || invitationNeedsArtworkConfirmation(agentResult.snapshot)) return <AdminShell><AdminHeader eyebrow="Facility Invitations" title={`${clean(data.child_name) || "Birthday"} invitations`} /><AdminNav token="" role={auth.role} active="facility" />{editor}<Link href={`/admin/facility#booking-${encodeURIComponent(data.id)}`} className="font-bold text-sky-700 underline">Back to party</Link></AdminShell>;

  return (
    <AdminShell>
      <AdminHeader
        eyebrow="Facility Invitations"
        title={`${clean(data.child_name) || "Birthday"} invitations`}
      >
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/api/facility/invitations/${encodeURIComponent(data.id)}/editable`}
            download
            className="rounded-full bg-sky-600 px-4 py-2 text-sm font-black text-white hover:bg-sky-700"
          >
            Download editable invitations
          </Link>
          <PrintButton
            label="Print invitations"
            invitation={{
              sourceText: clean(data.party_theme),
              bookingId: data.id,
            }}
          />
          <InvitationAgentLink
            href={singleHref}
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
            invitationAction="view-sheet"
            invitationTheme={agentResult.snapshot.sourceText}
            bookingId={data.id}
            optionIndex={agentResult.snapshot.optionIndex}
            alternatesUsed={agentResult.snapshot.alternatesUsed}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-50"
          >
            4-up sheet
          </InvitationAgentLink>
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
          <Link
            href={`/admin/facility/${encodeURIComponent(data.id)}/guest-list`}
            className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-black text-white hover:bg-emerald-700"
          >
            Guest list
          </Link>
          <Link
            href={`/admin/facility#booking-${encodeURIComponent(data.id)}`}
            className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-black text-slate-700 hover:bg-slate-50"
          >
            Back to facility
          </Link>
        </div>
      </AdminHeader>
      <AdminNav token="" role={auth.role} active="facility" />

      {editor}

      <style>{`
        @media print {
          @page {
            size: ${layout === "single" ? "6in 4in" : "11in 8.5in"};
            margin: 0;
          }
        }
      `}</style>

      <section className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 print:hidden">
        <div className="grid gap-3 text-sm font-semibold text-slate-700 sm:grid-cols-2 lg:grid-cols-6">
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
            {storedSnapshot.confirmedTheme ? ['Spotlight', 'Portrait', 'Banner'][storedSnapshot.optionIndex % 3] : invitationTemplateLabel(templateId)}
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
      </section>

      <section className={layout === "single" ? "mx-auto mt-6 max-w-xl print:mt-0" : "mt-6 print:mt-0"}>
        {layout === "single" ? (
          <PartyInvitationCard
            snapshot={storedSnapshot}
            {...display}
            waiverUrl={waiverUrl}
            qrUrl={qrUrl}
          />
        ) : (
          <InvitationSheet
            snapshot={storedSnapshot}
            {...display}
            waiverUrl={waiverUrl}
            qrUrl={qrUrl}
            invitationQuantity={invitationQuantity}
          />
        )}
      </section>
    </AdminShell>
  );
}
