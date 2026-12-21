import type { Metadata } from "next";
import { PaymentHub } from "@/components/payments/PaymentHub";

export const metadata: Metadata = {
  title: "Payments",
  robots: { index: false, follow: false },
  description: "Securely pay a Jumping Jax facility deposit or get rental payment help.",
};

type Props = {
  searchParams?: Promise<{
    booking?: string;
  }>;
};

export default async function PaymentsPage({ searchParams }: Props) {
  const resolved = await searchParams;
  const bookingId = resolved?.booking?.trim() || null;
  return (
    <main className="min-h-screen bg-[#f5f7f9] px-4 py-10 text-slate-950 sm:px-6 sm:py-14">
      <PaymentHub bookingId={bookingId} />
    </main>
  );
}
