import Link from "next/link";
import { Records } from "./DeskControls";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { formatCents } from "@/lib/payments/booking-payments";
import { MobilePaymentForm } from "./MobilePaymentForm";

type Entry = {
  payment_purpose: string;
  id: string;
  booking_kind: "facility" | "rental";
  booking_id: string;
  status: string;
};
type Receipt = {
  payment_purpose: string | null;
  id: string;
  processor_reference: string;
  payer_name: string;
  paid_at: string;
  amount_cents: number;
  processing_fee_cents: number;
  entry: Entry | null;
};
type Booking = {
  id: string | number;
  customer_name: string;
  start_time?: string;
  event_date?: string;
};

export async function MobilePaymentsSection({
  page = 0,
  last = false,
}: {
  page?: number;
  last?: boolean;
}) {
  const db = createServiceRoleClient();
  const { data, error } = await db
    .from("mobile_payment_receipts")
    .select(
      "id,processor_reference,payer_name,paid_at,amount_cents,processing_fee_cents,payment_purpose,entry:booking_payment_entries(payment_purpose,id,booking_kind,booking_id,status)",
    )
    .order("paid_at", { ascending: false })
    .order("id")
    .range(page * 50, page * 50 + 50);
  const receipts = (data ?? []) as unknown as Receipt[];
  const bookings = new Map<string, { name: string; href: string }>();
  await Promise.all(
    (["facility", "rental"] as const).map(async (kind) => {
      const ids = [
        ...new Set(
          receipts.flatMap((r) =>
            r.entry?.booking_kind === kind ? [r.entry.booking_id] : [],
          ),
        ),
      ];
      if (!ids.length) return;
      const { data: rows } = await db
        .from(kind === "facility" ? "facility_bookings" : "bookings")
        .select(
          kind === "facility"
            ? "id,customer_name,start_time"
            : "id,customer_name,event_date",
        )
        .in("id", ids);
      for (const row of (rows ?? []) as unknown as Booking[]) {
        const date = row.start_time
          ? new Intl.DateTimeFormat("en-CA", {
              timeZone: "America/New_York",
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
            }).format(new Date(row.start_time))
          : row.event_date?.slice(0, 10);
        bookings.set(`${kind}:${row.id}`, {
          name: row.customer_name,
          href: `/admin/${kind === "facility" ? "facility" : "rentals"}?status=all${date ? `&from=${date}&to=${date}` : ""}#booking-${row.id}`,
        });
      }
    }),
  );

  const href = (n: number) => "/admin/payments?view=mobile&mobilePage=" + n;
  return (
    <section className="pd-records" id="mobile-payments">
      <h2>Mobile payments</h2>
      {error ? (
        <p role="alert">
          History unavailable. Retry before recording a payment.
        </p>
      ) : (
        <>
          <p>
            Record approved SwipeSimple app receipts here. Check SwipeSimple for
            later refunds or voids.
          </p>
          <MobilePaymentForm />
          <Records
            last={last}
            offset={page * 50}
            previous={page ? href(page - 1) + "&edge=last" : undefined}
            next={receipts.length > 50 ? href(page + 1) : undefined}
            rows={receipts.slice(0, 50).map((receipt) => {
              const entry = receipt.entry;
              const purpose =
                entry?.payment_purpose ??
                receipt.payment_purpose ??
                (receipt.amount_cents === 5000 ? "deposit" : null);
              const booking = entry
                ? bookings.get(`${entry.booking_kind}:${entry.booking_id}`)
                : null;

              return {
                id: receipt.id,
                name: receipt.payer_name,
                amount: formatCents(
                  receipt.amount_cents + receipt.processing_fee_cents,
                ),
                info:
                  receipt.processor_reference +
                  " · " +
                  new Date(receipt.paid_at).toLocaleDateString("en-US", {
                    timeZone: "America/New_York",
                  }),
                details: (
                  <article key={receipt.id} className="py-4">
                    <div className="flex flex-wrap justify-between gap-2">
                      <strong>{receipt.payer_name}</strong>
                      <strong>
                        {formatCents(
                          receipt.amount_cents + receipt.processing_fee_cents,
                        )}{" "}
                        charged
                      </strong>
                    </div>
                    <p className="mt-1 break-words text-sm text-slate-600">
                      {new Intl.DateTimeFormat("en-US", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "America/New_York",
                      }).format(new Date(receipt.paid_at))}{" "}
                      ET · Transaction {receipt.processor_reference}
                    </p>
                    <p className="mt-1 text-sm">
                      {formatCents(receipt.amount_cents)} before fee ·{" "}
                      {formatCents(receipt.processing_fee_cents)} card fee
                      {purpose ? ` · ${purpose}` : ""}
                    </p>
                    {entry ? (
                      <p className="mt-1 text-sm">
                        {booking ? (
                          <Link
                            className="font-bold text-blue-800 underline"
                            href={booking.href}
                          >
                            {booking.name} ·{" "}
                            {entry.booking_kind === "facility"
                              ? "Facility party"
                              : "Rental"}
                          </Link>
                        ) : (
                          `Booking ${entry.booking_id}`
                        )}{" "}
                        ·{" "}
                        {entry.status === "posted"
                          ? "Included in booking payments"
                          : `${entry.status} — not credited`}
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-slate-500">
                        No booking linked. To apply it to a booking later,
                        record the same transaction number on that booking.
                      </p>
                    )}
                  </article>
                ),
              };
            })}
          />
        </>
      )}
    </section>
  );
}
