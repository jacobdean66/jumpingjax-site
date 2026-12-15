"use client";
import { useState, type FormEvent } from "react";
export function DashboardAccess({ booking }: { booking?: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/facility-party/dashboard-access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          booking
            ? { booking }
            : { email: data.get("email"), date: data.get("date") },
        ),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) {
        setMessage(
          res.status === 429
            ? "Too many requests. Please try later."
            : body.error || "Please try again.",
        );
        return;
      }
      setMessage(
        booking
          ? "Host link sent or already sent in the last five minutes."
          : "If the details match an upcoming party, check the booking inbox and spam folder for your link.",
      );
    } catch {
      setMessage("Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={send}
      className={
        booking
          ? ""
          : "mx-auto mt-8 max-w-md space-y-4 rounded-3xl bg-white p-6 text-slate-950 shadow-md"
      }
    >
      {!booking && (
        <>
          <h1 className="text-2xl font-black">Find your party dashboard</h1>
          <p>
            Enter the email and date on your booking. We’ll send the private
            guest list link to the host.
          </p>
          <label className="block font-bold">
            Booking email
            <input
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              className="mt-1 block w-full rounded-xl border p-3 text-base"
            />
          </label>
          <label className="block font-bold">
            Party date
            <input
              name="date"
              type="date"
              required
              className="mt-1 block w-full min-w-0 rounded-xl border p-3 text-base"
            />
          </label>
        </>
      )}
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 rounded-full bg-sky-800 px-4 py-2 text-sm font-bold text-white"
      >
        {busy
          ? "Requesting…"
          : booking
            ? "Resend host dashboard"
            : "Email my dashboard link"}
      </button>
      <p role="status" className="mt-2 text-sm">
        {message}
      </p>
    </form>
  );
}
