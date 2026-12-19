"use client";

import { useState, useTransition } from "react";
import { saveDepositStatus } from "./deposit-action";

export function DepositEditor({ bookingId, override, status }: {
  bookingId: string;
  override: boolean | null;
  status: "paid" | "unrecorded" | "review";
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(value: boolean | null) {
    setError(null);
    startTransition(async () => {
      try {
        const message = await saveDepositStatus(bookingId, value);
        if (message) setError(message);
        else setEditing(false);
      } catch {
        setError("Could not confirm the change. Refresh to check the status.");
      }
    });
  }

  if (!editing) return (
    <button type="button" className="min-h-11 rounded-xl border border-sky-300 bg-sky-50 px-3 text-sm font-bold text-sky-900 print:hidden"
      onClick={() => { setError(null); setEditing(true); }}>
      Edit deposit{override != null ? " (manual)" : ""}
    </button>
  );

  const button = "min-h-11 rounded-lg border border-slate-300 bg-white px-3 font-bold disabled:opacity-50";
  return (
    <fieldset disabled={pending} className="rounded-xl bg-slate-50 p-3 text-sm text-slate-900 print:hidden">
      <legend className="font-bold">Deposit status</legend>
      <p>Changes the status only. Payments and balance stay the same.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {status !== "paid" && <button type="button" className={button} onClick={() => save(true)}>Mark paid</button>}
        {status !== "unrecorded" && <button type="button" className={button} onClick={() => save(false)}>Mark not paid</button>}
        {override != null && <button type="button" className={button} onClick={() => save(null)}>Use payment history</button>}
        <button type="button" className="px-2 underline" onClick={() => setEditing(false)}>Cancel</button>
      </div>
      {pending && <p role="status">Saving…</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
    </fieldset>
  );
}
