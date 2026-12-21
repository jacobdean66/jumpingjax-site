import Link from "next/link";

export function PaymentHub() {
  return (
    <section className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-8 text-slate-950">
      <h1 className="text-3xl font-black">Online payments are paused</h1>
      <p className="mt-4 leading-relaxed">
        For a party deposit, rental or other payment, contact Jumping Jax with your booking number.
        Please do not send card details by email or text.
      </p>
      <Link href="/contact" className="mt-6 inline-flex min-h-12 items-center rounded-md bg-emerald-800 px-5 font-bold text-white">
        Contact Jumping Jax
      </Link>
    </section>
  );
}
