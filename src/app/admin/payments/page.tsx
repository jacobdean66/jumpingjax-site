import { Suspense } from "react";
import Link from "next/link";
import { AdminNav } from "@/app/admin/_components";
import { AdminTokenGate } from "@/app/admin/AdminTokenGate";
import { Checkout } from "./Checkout";
import { Detail, Records } from "@/components/payments/DeskControls";
import { ArrowUpRight } from "lucide-react";
import "./desk.css";
import { MobilePaymentsSection } from "@/components/payments/MobilePaymentsSection";
import { SwipeSimpleCsvImport } from "@/components/payments/SwipeSimpleCsvImport";
import { verifyAdminAccess } from "@/lib/admin/session";
import { loadRecentPayments } from "@/lib/payments/store";
import {
  formatCents,
  paymentDateLabel,
  swipeReviewLabel,
} from "@/lib/payments/booking-payments";
import { createServiceRoleClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Props = {
  searchParams?: Promise<{
    edge?: string;
    view?: string;
    token?: string;
    mobilePage?: string;
    page?: string;
  }>;
};

export default async function AdminPaymentsPage({ searchParams }: Props) {
  const resolved = await searchParams;
  const token = resolved?.token ?? "";
  const auth = await verifyAdminAccess(token);

  if (!auth.ok) {
    return (
      <main className="min-h-screen bg-slate-100 px-4 py-10 text-slate-950">
        <section className="mx-auto max-w-3xl rounded-md border border-rose-200 bg-white p-6 shadow-sm">
          <p className="text-xs font-black uppercase text-rose-700">
            Jumping Jax Admin
          </p>
          <h1 className="mt-3 text-3xl font-black">Staff sign in</h1>
          {auth.reason === "invalid_token" ? (
            <div className="mt-6">
              <AdminTokenGate />
            </div>
          ) : null}
        </section>
      </main>
    );
  }

  const tabs = [
    ["checkout", "Checkout"],
    ["mobile", "Mobile"],
    ["recent", "Recent"],
    ["match", "Match"],
    ["reports", "Reports"],
  ];
  const requested =
    resolved?.view ??
    (resolved?.mobilePage !== undefined
      ? "mobile"
      : resolved?.page !== undefined
        ? "recent"
        : "checkout");
  const view = tabs.some(([id]) => id === requested) ? requested : "checkout";
  const page = Math.max(
    0,
    Math.min(
      10000,
      Number.parseInt(
        (view === "mobile" ? resolved?.mobilePage : resolved?.page) ?? "0",
        10,
      ) || 0,
    ),
  );
  return (
    <main className="pd">
      <div className="pd-wrap">
        <AdminNav token="" role={auth.role} active="payments" />
        <header>
          <h1>Payments</h1>
          <nav aria-label="Payment tools">
            {tabs.map(([id, label]) => (
              <Link
                key={id}
                prefetch={false}
                aria-current={id === view ? "page" : undefined}
                href={
                  id === "checkout"
                    ? "/admin/payments"
                    : "/admin/payments?view=" + id
                }
              >
                {label}
              </Link>
            ))}
          </nav>
        </header>
        <Suspense
          key={view + page}
          fallback={<p role="status">Loading payments…</p>}
        >
          {view === "checkout" ? (
            <Checkout />
          ) : view === "mobile" ? (
            <MobilePaymentsSection
              last={resolved?.edge === "last"}
              page={page}
            />
          ) : view === "recent" ? (
            <Recent last={resolved?.edge === "last"} page={page} />
          ) : view === "match" ? (
            <Match />
          ) : (
            <section className="pd-reports">
              <div>
                <h2>SwipeSimple reports</h2>
                <p>
                  Use SwipeSimple for official totals, refunds and adjustments.
                  Transactions don’t sync automatically.
                </p>
                <a
                  href="https://swipesimple.com/transactions"
                  target="_blank"
                  rel="noreferrer"
                >
                  Transaction history <ArrowUpRight size={16} />
                </a>
                <a
                  href="https://swipesimple.com/companies/428590/reporting?topic=transaction"
                  target="_blank"
                  rel="noreferrer"
                >
                  Daily reports <ArrowUpRight size={16} />
                </a>
              </div>
              {auth.role === "owner" ? (
                <div>
                  <h2>Reconcile payments</h2>
                  <p>
                    Upload an exported transaction report to compare receipts
                    with booking payments.
                  </p>
                  <Detail
                    label="Import SwipeSimple report"
                    trigger="Import CSV"
                  >
                    <SwipeSimpleCsvImport />
                  </Detail>
                </div>
              ) : null}
            </section>
          )}
        </Suspense>
      </div>
    </main>
  );
}

async function Recent({ page, last }: { page: number; last: boolean }) {
  const recent = await loadRecentPayments(page);
  const href = (n: number) => "/admin/payments?view=recent&page=" + n;
  return (
    <section className="pd-records">
      <h2>Recent purchases</h2>
      <p>
        Booking amounts exclude card fees. Select a payment for payer and
        receipt details.
      </p>
      <Records
        last={last}
        offset={page * 50}
        previous={page ? href(page - 1) + "&edge=last" : undefined}
        next={recent.length === 50 ? href(page + 1) : undefined}
        rows={recent.map((entry) => ({
          id: entry.id,
          name: entry.customerName,
          amount: formatCents(entry.amountCents),
          info:
            (entry.status === "posted"
              ? "Recorded"
              : entry.status + " · Not credited") +
            " · " +
            paymentDateLabel(entry.paidAt) +
            " · " +
            entry.paymentMethod,
          details: (
            <article key={entry.id} className="py-4">
              <div className="flex flex-wrap justify-between gap-2">
                <Link
                  className="font-bold text-blue-800 underline"
                  href={entry.bookingHref}
                >
                  {entry.customerName}
                  {entry.childName ? ` · ${entry.childName}` : ""}
                </Link>
                <strong>
                  {formatCents(entry.amountCents)}{" "}
                  {entry.status === "posted" ? "applied" : "not credited"}
                </strong>
              </div>
              <p className="mt-1 text-sm">
                Paid by:{" "}
                <strong>{entry.payerName || "Payer not recorded"}</strong> ·{" "}
                {paymentDateLabel(entry.paidAt)} · {entry.paymentMethod}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {entry.bookingKind} · {entry.paymentPurpose} ·{" "}
                {entry.status === "posted"
                  ? "Recorded"
                  : `${entry.status} — not credited`}
                {entry.processorReference
                  ? ` · Receipt ${entry.processorReference}`
                  : ""}
                {entry.processingFeeCents
                  ? ` · Fee ${formatCents(entry.processingFeeCents)}`
                  : ""}
              </p>
            </article>
          ),
        }))}
      />
    </section>
  );
}

async function Match() {
  const { data: unlinked, error } = await createServiceRoleClient()
    .from("swipesimple_transaction_imports")
    .select(
      "transaction_id,transaction_number,amount_cents,payer_name,paid_at,review_note,invoice_number,reference",
    )
    .is("payment_entry_id", null)
    .ilike("result", "approved")
    .ilike("transaction_type", "sale")
    .order("paid_at", { ascending: false })
    .limit(100);
  return (
    <section className="pd-records">
      <h2>Receipts awaiting a party match</h2>
      <p>
        Uncredited sales only. Verify the invoice or customer contact before
        recording on a party card. Never match by name or amount alone.
      </p>
      {error ? (
        <p role="alert">Review history is unavailable. Please retry.</p>
      ) : !unlinked?.length ? (
        <p>No imported receipts awaiting a match.</p>
      ) : (
        <Records
          rows={unlinked.map((row) => ({
            id: row.transaction_id,
            name: row.payer_name || "Payer unavailable",
            amount: formatCents(row.amount_cents),
            info: swipeReviewLabel(row) + " · " + paymentDateLabel(row.paid_at),
            details: (
              <article key={row.transaction_id}>
                <strong>{row.payer_name || "Payer unavailable"}</strong> ·{" "}
                {formatCents(row.amount_cents)} charged ·{" "}
                {swipeReviewLabel(row)} · {paymentDateLabel(row.paid_at)}
                <br />
                <a
                  className="text-blue-800 underline"
                  href={`https://swipesimple.com/transactions/${encodeURIComponent(row.transaction_id)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Receipt {row.transaction_number}
                </a>
                {row.invoice_number ? ` · Invoice ${row.invoice_number}` : ""}
                {row.reference ? ` · ${row.reference}` : ""}
                {row.review_note ? <p>{row.review_note}</p> : null}
              </article>
            ),
          }))}
        />
      )}
    </section>
  );
}
