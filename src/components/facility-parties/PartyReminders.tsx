"use client";
import { useState } from "react";
import {
  reminders,
  type EventKey,
  type Prefs,
} from "@/lib/facility-parties/reminders/rules";
type Log = {
  event: EventKey;
  status: string;
  channel: string;
  created_at: string;
  reason?: string;
};
export function PartyReminders({
  id,
  host,
  staff,
  proof,
}: {
  id: string;
  host?: string;
  staff?: boolean;
  proof?: string;
}) {
  const [email, setEmail] = useState(""),
    [pin, setPin] = useState(""),
    [sent, setSent] = useState(false),
    [busy, wait] = useState(false),
    [enabled, enable] = useState(false),
    [status, say] = useState("");
  const [logs, show] = useState<Log[]>([]);
  const [prefs, set] = useState<Prefs>({
    events: Object.keys(reminders) as EventKey[],
    hour: 9,
  });
  async function run(action: string) {
    wait(true);
    say("");
    try {
      const res = await fetch("/api/facility-party/reminders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          id,
          host,
          proof,
          ...(["request", "confirm"].includes(action)
            ? {
                prefs,
                recipient: host ? undefined : email,
                pin: action === "confirm" ? pin : undefined,
              }
            : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body.error || "Please try later.");
      if (action === "log") {
        show(body.logs);
        if (!body.logs.length) say("No reminders sent yet.");
      }
      if (action === "get") {
        enable(!!body.prefs);
        if (body.prefs) set(body.prefs);
      }
      if (action === "request") {
        setSent(true);
        say("Enter the code sent to your email.");
      }
      if (action === "confirm" || action === "stop") {
        enable(action === "confirm");
        say(action === "stop" ? "Reminders off." : "Email reminders on.");
        setSent(false);
        setPin("");
      }
    } catch (e) {
      say(e instanceof Error ? e.message : "Try again.");
    } finally {
      wait(false);
    }
  }
  const button =
    "min-h-11 rounded-xl bg-sky-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
  if (proof)
    return (
      <section className="mx-auto my-6 max-w-md rounded-xl bg-white p-5">
        <h1 className="mb-3 text-xl font-black">Jumping Jax party reminders</h1>
        <button
          className={button}
          disabled={busy}
          onClick={() => void run("stop")}
        >
          Stop reminders for this party
        </button>
        <p role="status">{status}</p>
      </section>
    );
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void run(staff ? "log" : "get");
      }}
      className="my-3 rounded-2xl bg-white p-4 text-sm text-slate-950 shadow-sm"
    >
      <summary className="cursor-pointer py-2 text-base font-bold">
        {staff ? "Reminder delivery history" : "Email reminders"}
      </summary>
      {staff ? (
        <>
          {logs.map((l, i) => (
            <p key={i}>
              {new Date(l.created_at).toLocaleString()} · {reminders[l.event]} ·{" "}
              {l.channel} · {l.status} {l.reason}
            </p>
          ))}
          <button
            type="button"
            className={button}
            onClick={() => void run("log")}
          >
            Refresh
          </button>
        </>
      ) : (
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <p>
            {enabled
              ? "Reminders are on."
              : "Optional reminders for this party."}{" "}
            {host
              ? "Use the address on your booking."
              : "Only adults should sign up. Reply to the invitation so we can tailor your reminders."}
          </p>
          {enabled && (
            <button
              type="button"
              className={button}
              onClick={() => void run("stop")}
            >
              Turn off reminders
            </button>
          )}
          {sent ? (
            <label className="block">
              Verification code
              <input
                className="block w-full rounded-xl border p-3 text-base"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={pin}
                maxLength={6}
                onChange={(e) => setPin(e.target.value)}
              />
            </label>
          ) : (
            <>
              {!host && (
                <label className="block">
                  Email
                  <input
                    className="block w-full rounded-xl border p-3 text-base"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
              )}
              {Object.entries(reminders).map(([k, label]) => {
                const key = k as EventKey;
                return (
                  <label key={k} className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-5"
                      checked={prefs.events.includes(key)}
                      onChange={(e) =>
                        set({
                          ...prefs,
                          events: e.target.checked
                            ? [...prefs.events, key]
                            : prefs.events.filter((v) => v !== key),
                        })
                      }
                    />
                    {label}
                  </label>
                );
              })}
              <label className="block">
                Local delivery hour (Eastern)
                <select
                  className="ml-2 min-h-11 rounded-xl border px-3 text-base"
                  value={prefs.hour}
                  onChange={(e) =>
                    set({ ...prefs, hour: Number(e.target.value) })
                  }
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i + 7}>
                      {i + 7}:00
                    </option>
                  ))}
                </select>
              </label>
              <p>
                Party morning reminders start by 8 AM. Only relevant reminders
                are sent.
              </p>
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!prefs.events.length}
              className={button}
              onClick={() => void run(sent ? "confirm" : "request")}
            >
              {sent ? "Confirm email reminders" : "Email me a code"}
            </button>
            {sent && (
              <button
                type="button"
                className={button}
                onClick={() => setSent(false)}
              >
                Edit choices
              </button>
            )}
          </div>
        </fieldset>
      )}
      <p role="status" className="mt-2">
        {busy ? "Working…" : status}
      </p>
    </details>
  );
}
