"use client";
import { useEffect, useState } from "react";
import type { Answer, Member } from "@/lib/facility-parties/household";
const person = (): Member => ({ first: "", last: "", role: "child" });
const blank: Answer = {
  decision: "attending",
  people: [person()],
  birthday_message: "",
  dietary_notes: "",
};
const field =
  "mt-1 w-full min-w-0 rounded-xl border border-slate-300 bg-white p-3 text-base font-normal";
const action =
  "min-h-11 rounded-xl bg-white px-3 py-2 font-bold text-sky-900 ring-1 ring-sky-200";
export function FamilyReply({
  booking,
  onUpdate,
}: {
  booking: string;
  onUpdate: () => void;
}) {
  const url =
    "/api/facility-party/response?booking=" + encodeURIComponent(booking);
  const [answer, set] = useState(blank);
  const [saved, save] = useState(false);
  const [busy, wait] = useState(true);
  const [feedback, say] = useState("");
  const [failed, fail] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(url, { cache: "no-store", signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw Error(body.error || "Please refresh.");
        if (body.answer) {
          save(true);
          set(body.answer);
        }
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) {
          fail(true);
          say(e.message);
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted) wait(false);
      });
    return () => ctrl.abort();
  }, [url]);
  function edit(change: Partial<Answer>) {
    set({ ...answer, ...change });
    say("");
  }
  function member(i: number, change: Partial<Member>) {
    edit({
      people: answer.people.map((p, j) => (i === j ? { ...p, ...change } : p)),
    });
  }
  async function send(cancel = false) {
    if (busy) return;
    wait(true);
    say("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...answer,
          decision: cancel ? "cancelled" : answer.decision,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body.error || "Please try again.");
      save(true);
      set(body.answer);
      onUpdate();
      say(
        cancel
          ? "RSVP cancelled."
          : body.answer.decision === "attending"
            ? "RSVP saved. Find or sign each guest’s waiver above to finish pre-check-in."
            : "Your reply has been saved.",
      );
    } catch (e) {
      say(e instanceof Error ? e.message : "Please try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="my-4 rounded-2xl bg-sky-50 p-3 text-sm text-slate-950">
      <summary className="min-h-11 cursor-pointer py-3 text-base font-black text-sky-900">
        {saved
          ? "Manage family RSVP · " + answer.decision
          : "Family RSVP · Attending, maybe or can’t come"}
      </summary>
      <p className="mb-3">
        List each guest once, using their waiver name. Return on this device to
        change your reply. Staff will confirm arrivals on party day.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <fieldset disabled={busy || failed} className="min-w-0 space-y-3">
          <label className="block font-bold">
            Your reply
            <select
              className={field}
              value={answer.decision}
              onChange={(e) =>
                edit({ decision: e.target.value as Answer["decision"] })
              }
            >
              {answer.decision === "cancelled" && (
                <option value="cancelled">Cancelled</option>
              )}
              <option value="attending">Attending</option>
              <option value="maybe">Maybe</option>
              <option value="declined">Can’t come</option>
            </select>
          </label>
          {answer.people.map((p, i) => (
            <div key={i} className="rounded-xl bg-white p-3">
              <div className="flex items-center justify-between">
                <strong>Guest {i + 1}</strong>
                {answer.people.length > 1 && (
                  <button
                    type="button"
                    className="min-h-11 font-bold text-red-800"
                    onClick={() =>
                      edit({ people: answer.people.filter((_, j) => j !== i) })
                    }
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["first", "last"] as const).map((k) => (
                  <label key={k}>
                    {k === "first" ? "First name" : "Last name"}
                    <input
                      className={field}
                      maxLength={50}
                      required
                      value={p[k]}
                      onChange={(e) => member(i, { [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <label className="mt-2 block">
                Guest type
                <select
                  className={field}
                  value={p.role}
                  onChange={(e) =>
                    member(i, { role: e.target.value as Member["role"] })
                  }
                >
                  <option value="child">Child</option>
                  <option value="adult">Adult</option>
                </select>
              </label>
            </div>
          ))}
          {answer.people.length < 20 && (
            <button
              type="button"
              className={action}
              onClick={() => edit({ people: [...answer.people, person()] })}
            >
              + Add sibling or adult
            </button>
          )}
          <label className="block font-bold">
            Birthday message (optional)
            <textarea
              className={field}
              maxLength={320}
              value={answer.birthday_message}
              onChange={(e) => edit({ birthday_message: e.target.value })}
            />
          </label>
          {answer.decision === "attending" && (
            <label className="block font-bold">
              Food allergies or dietary needs (optional)
              <textarea
                maxLength={500}
                className={field}
                value={answer.dietary_notes}
                onChange={(e) => edit({ dietary_notes: e.target.value })}
              />
            </label>
          )}
          <p>
            Messages and dietary notes are visible to the host and staff.
            Confirm important needs directly with the host.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={answer.decision === "cancelled"}
              className="min-h-11 rounded-xl bg-sky-800 px-4 font-bold text-white disabled:opacity-50"
            >
              Save RSVP
            </button>
            {saved && answer.decision !== "cancelled" && (
              <button
                type="button"
                className={action}
                onClick={() => {
                  if (window.confirm("Cancel this family RSVP?"))
                    void send(true);
                }}
              >
                Cancel RSVP
              </button>
            )}
          </div>
        </fieldset>
      </form>
      <p role="status" className="mt-2 font-semibold">
        {busy ? "Please wait…" : feedback}
      </p>
    </details>
  );
}
