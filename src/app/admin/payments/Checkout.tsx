import { ShieldCheck } from "lucide-react";

export function Checkout() {
  return (
    <section className="pd-checkout">
      <p className="pd-safe">
        <ShieldCheck size={18} />
        Online payment links are paused for all bookings. Use the POS for in-person payments.
        Check the booking balance and verify payment before recording it.
      </p>
    </section>
  );
}
