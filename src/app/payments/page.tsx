import type { Metadata } from "next";
import { PaymentHub } from "@/components/payments/PaymentHub";

export const metadata: Metadata = {
  title: "Payments",
  robots: { index: false, follow: false },
  description: "Contact Jumping Jax for help with payments.",
};

export default function PaymentsPage() {
  return (
    <main className="min-h-screen bg-[#f5f7f9] px-4 py-10 text-slate-950 sm:px-6 sm:py-14">
      <PaymentHub />
    </main>
  );
}
