import { QualityGate } from "@/components/facility-parties/QualityGate";
import { HostGuestListClient } from "./HostGuestListClient";
import { hasHostGuestListAccess } from "@/lib/facility-parties/host-guest-list";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { loadBookingPaymentMap } from "@/lib/payments/store";
import {
  projectBookingPaymentStatus,
  formatCents,
} from "@/lib/payments/booking-payments";
import { loadFacilityInvitationView } from "@/lib/facility-parties/invitations/load-invitation";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import {
  facilityInvitationPath,
  facilityInvitationSheetPath,
} from "@/lib/facility-parties/invitations/snapshot";
import { PartyInvitationCard } from "@/components/facility-parties/PartyInvitationCard";
import { InvitationShareActions } from "@/components/facility-parties/InvitationShareActions";
import { InvitationDownloadButton } from "@/components/facility-parties/InvitationDownloadButton";
import { DashboardAccess } from "./DashboardAccess";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Your party dashboard | Jumping Jax",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function HostGuestListPage({
  searchParams,
}: {
  searchParams: Promise<{ booking?: string; token?: string }>;
}) {
  const { booking: id = "", token = "" } = await searchParams;
  if (
    typeof id !== "string" ||
    typeof token !== "string" ||
    !hasHostGuestListAccess(id, token)
  )
    return <DashboardAccess />;
  const { data, error } = await createServiceRoleClient()
    .from("facility_bookings")
    .select("status,start_time,end_time,total")
    .eq("id", id)
    .in("status", ["confirmed", "approved", "pending"])
    .maybeSingle();
  if (error)
    return (
      <main className="p-8">
        Party details are temporarily unavailable. Please refresh.
      </main>
    );
  if (!data) return <DashboardAccess />;
  const [view, payments] = await Promise.all([
    loadFacilityInvitationView(id).catch(() => null),
    loadBookingPaymentMap("facility", [id]).catch(() => null),
  ]);
  const balance = payments
    ? projectBookingPaymentStatus(data.total, payments.get(id) ?? [])
        .balanceCents
    : null;
  const path = facilityInvitationPath(id);
  const link =
    "inline-flex min-h-11 items-center rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-bold text-sky-900";
  return (
    <HostGuestListClient
      key={id}
      bookingId={id}
      token={token}
      start={data.start_time}
      end={data.end_time}
      balance={balance === null ? null : formatCents(balance)}
    >
      <section className="rounded-3xl bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-xl font-black">Your invitation</h2>
        {!view || invitationNeedsArtworkConfirmation(view.snapshot) ? (
          <p>
            Your invitation preview isn’t available yet. Check back after the
            artwork is confirmed.
          </p>
        ) : (
          <>
<QualityGate card={view} id={view.bookingId} blocked={view.releaseErrors}>
            {data.status !== "pending" && (
              <InvitationShareActions
                guestPath={path}
                title={view.childName + " at Jumping Jax"}
                message={view.dateLabel + " · " + view.timeLabel}
              />
            )}

            <div className="flex flex-wrap gap-2">
              <InvitationDownloadButton
                bookingId={id}
                label="Download"
                className={link}
              />
              <a className={link} href={facilityInvitationSheetPath(id)}>
                Print invitations
              </a>
              <a className={link} href={path}>
                Guest view
              </a>
            </div>
</QualityGate>
            <details className="mt-2">
              <summary className="cursor-pointer py-3 font-bold text-sky-900">
                Preview invitation
              </summary>
              <PartyInvitationCard {...view} />
            </details>
          </>
        )}
      </section>
    </HostGuestListClient>
  );
}
