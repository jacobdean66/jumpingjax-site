import { ArtworkLinks } from "@/components/facility-parties/ArtworkLinks";
import { ArtworkDrafts } from "@/components/facility-parties/ArtworkDrafts";
import { QuickInvitation } from "./QuickInvitation";
import Link from "next/link";
import type { loadPartyTaskBookings } from "@/lib/admin/operations";
import { invitationCorrectionHref } from "@/lib/facility-parties/invitations/correction";
import { facilityDepositStatus } from "@/lib/payments/booking-payments";
import { StatusBadge } from "../_components";

const pageSize = 4;
const partyDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });

type PickerProps = {
  bookings: Awaited<ReturnType<typeof loadPartyTaskBookings>>;
  error: boolean;
  q: string;
  view: "past" | "upcoming";
  correction: string;
  page?: string;
};

export function InvitationPicker({ bookings, error, q, view, correction, page }: PickerProps) {
  const pages = Math.ceil(bookings.length / pageSize);
  const requested = Number(page);
  const current = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, pages)) : 1;
  const start = (current - 1) * pageSize;
  const visible = bookings.slice(start, start + pageSize);

  function pageHref(target: number) {
    const params = new URLSearchParams({ view, page: String(target) });
    if (q) params.set("q", q);
    if (correction) params.set("correction", correction);
    return `?${params}#parties`;
  }

  return <>
    {correction && <p className="mb-3 rounded-xl bg-indigo-50 p-3 text-sm wrap-anywhere"><strong>Invitation Agent correction:</strong> {correction}<br />Choose the party below. Your request will carry over to its invitation.</p>}
    {!correction && <ArtworkDrafts />}
    <label htmlFor="party-search" className="mb-2 block text-lg font-bold">Find a party</label>
    <form className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
      {correction && <input type="hidden" name="correction" value={correction} />}
      <input id="party-search" aria-label="Find a party by child, parent, customer, phone or date" name="q" defaultValue={q} type="search" placeholder="Name, phone or party date" className="col-span-2 min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base sm:col-span-1" />
      <select aria-label="Party dates" name="view" defaultValue={view} className="min-h-11 min-w-0 rounded-xl border border-slate-300 bg-white px-2 text-base font-semibold">
        <option value="upcoming">Today & future</option>
        <option value="past">Past parties</option>
      </select>
      <button className="min-h-11 rounded-xl bg-sky-800 px-4 text-base font-bold text-white hover:bg-sky-900">Find party</button>
    </form>
    <section id="parties" aria-label="Matching facility parties" className="mt-5 scroll-mt-2">
      {error ? <p role="alert" className="rounded-xl bg-amber-50 p-3">Party records could not load. Please retry.</p>
        : !visible.length ? <p className="p-3 font-semibold">No parties match these filters. Try another name or date range.</p>
        : <>
          {pages > 1 && <nav aria-label="Party pages" className="mb-2 flex flex-wrap items-center justify-between gap-1 text-sm font-bold">
            <a href={current > 1 ? pageHref(current - 1) : undefined} aria-disabled={current === 1} className="inline-flex min-h-11 items-center px-2 text-sky-800 aria-disabled:text-slate-500">← Previous</a>
            <span>{start + 1}–{start + visible.length} of {bookings.length}</span>
            <a href={current < pages ? pageHref(current + 1) : undefined} aria-disabled={current === pages} className="inline-flex min-h-11 items-center px-2 text-sky-800 aria-disabled:text-slate-500">Next →</a>
          </nav>}
          {!correction && <p className="mb-3 text-slate-700">Change artwork to keep the layout, or choose New version for a fresh layout with the same party details.</p>}
          <div className="grid gap-4 md:grid-cols-2">
            {visible.map(booking => {
              const deposit = facilityDepositStatus(booking.paymentEntries, booking.depositPaidOverride);
              const active = !["cancelled", "canceled", "rejected"].includes(booking.status);
              const id = encodeURIComponent(booking.id);
              const invite = `/admin/facility/${id}/invitations`;
              return <article key={booking.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 wrap-anywhere">
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <h2 className="text-xl font-black">{booking.childName || booking.customerName}</h2>
                  <StatusBadge status={booking.status} />
                </div>
                <p className="text-base font-semibold">{booking.readableDate || partyDate.format(new Date(booking.startTime))} · {booking.readableTime || "Time not set"}</p>
                <p className="text-sm text-slate-600">
                  {booking.childName && booking.childName !== booking.customerName && `${booking.customerName} · `}
                  <span className={deposit === "paid" ? "text-emerald-800" : "text-amber-800"}>{deposit === "paid" ? "Deposit paid" : deposit === "review" ? "Deposit needs verification" : "Deposit not paid"}</span>
                </p>
                <div className="mt-4 grid gap-2 font-bold">
                  <Link href={correction ? invitationCorrectionHref(correction, booking.id) : invite} prefetch={false}
                    className="inline-flex min-h-12 items-center justify-center rounded-xl bg-sky-900 px-4 text-lg text-white hover:bg-sky-950">
                    {correction ? "Correct invitation" : "Edit invitation"}
                  </Link>
                  {active && !correction && <ArtworkLinks id={booking.id} />}
                  {active && !correction && <Link href={`${invite}?edit=details#invitation-details`} prefetch={false}
                    className="inline-flex min-h-12 items-center justify-center rounded-xl border border-sky-700 bg-white px-2 text-center text-sky-900">
                    Edit name, date or wording
                  </Link>}
                </div>
                {active && !correction && <QuickInvitation id={booking.id} />}
                <div className="mt-2 font-bold">
                  <details className="open:basis-full">
                    <summary className="cursor-pointer py-3 text-sky-800">Booking details</summary>
                    <p className="text-xs font-normal text-slate-600">Booking #{booking.id}</p>
                    <Link href={`/admin/facility?view=${view}#booking-${id}`} className="inline-flex min-h-11 items-center text-sky-800 underline">View party details</Link>
                  </details>
                </div>
              </article>;
            })}
          </div>
        </>}
    </section>
  </>;
}
