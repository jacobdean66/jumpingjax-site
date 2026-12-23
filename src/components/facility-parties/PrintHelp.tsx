"use client";
import { useState } from "react";
import {
  centered,
  compensate,
  errors,
  shiftLabel,
  type PrintAdjustment,
} from "@/lib/facility-parties/invitations/print-adjustment";

const button =
  "min-h-11 rounded-xl border border-sky-300 bg-white px-3 py-2 font-bold text-sky-900";

export function PrintHelp({
  settings,
  setSettings,
  duplex,
  portrait,
  bookingId,
  paper,
}: {
  settings: PrintAdjustment;
  setSettings: (next: PrintAdjustment) => void;
  duplex: boolean;
  portrait: boolean;
  bookingId?: string;
  paper: string;
}) {
  const [open, toggle] = useState(false);
  const [selected, select] = useState<"front" | "back">("front");
  const [mm, step] = useState(1);
  const [missing, setMissing] = useState(false);
  const side = duplex ? selected : "front";
  const changed =
    settings.inset ||
    settings.front.x ||
    settings.front.y ||
    settings.back.x ||
    settings.back.y;
  const summary = `Front: ${shiftLabel(settings.front)}${duplex ? " · Back: " + shiftLabel(settings.back) : ""} · ${settings.inset ? "95%" : "100%"}`;
  return (
    <div className="w-full space-y-2">
      <button
        type="button"
        className={button + " w-full"}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open ? "Close print help" : "It printed wrong"}
      </button>
      {(open || !!changed) && <p role="status">{summary}</p>}
      {open && (
        <div className="space-y-3 rounded-xl border border-sky-200 bg-white p-3 font-medium">
          <h3 className="text-base font-bold">Invitation Agent · Print help</h3>
          <p>
            Choose {paper} paper, {portrait ? "portrait" : "landscape"}, one
            copy and actual size. Turn off headers and footers.{" "}
            {duplex && (
              <>
                For an upside-down back, try flipping on the{" "}
                {portrait ? "long" : "short"} edge.
              </>
            )}
          </p>
          <h4 className="font-bold">Which side printed off-center?</h4>
          <div className="flex flex-wrap gap-2">
            {(["front", "back"] as const).map((s) =>
              s === "back" && !duplex ? null : (
                <button
                  type="button"
                  key={s}
                  className={button + " capitalize aria-pressed:ring-2"}
                  aria-pressed={side === s}
                  onClick={() => select(s)}
                >
                  {s}
                </button>
              ),
            )}
            <label>
              Step{" "}
              <select
                className="min-h-11 rounded-lg border px-1 text-base"
                value={mm}
                onChange={(e) => step(Number(e.target.value))}
              >
                {[0.5, 1, 2].map((n) => (
                  <option key={n} value={n}>
                    {n} mm
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>
            Look at the {side} upright. Tap where it printed and we’ll move it
            the opposite way. Each tap adds one step, up to 5 mm.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(errors) as (keyof typeof errors)[]).map((error) => {
              const next = compensate(settings[side], error, mm);
              return (
                <button
                  key={error}
                  type="button"
                  className={button + " disabled:opacity-40"}
                  disabled={
                    next.x === settings[side].x && next.y === settings[side].y
                  }
                  onClick={() => setSettings({ ...settings, [side]: next })}
                >
                  {error}
                </button>
              );
            })}
          </div>
          <p className="font-bold" aria-live="polite">
            Correction for {side} · {shiftLabel(settings[side])}
          </p>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={settings.inset}
              onChange={(e) =>
                setSettings({ ...settings, inset: e.target.checked })
              }
            />
            Edges cut off? Shrink both sides to 95%
          </label>
          <p>
            Adjustments apply only to this print run. Check the print dialog
            preview for clipped edges.
          </p>
          <button
            type="button"
            className={button}
            onClick={() => setSettings(centered)}
          >
            Reset print settings
          </button>
          <details>
            <summary className="cursor-pointer py-2 font-bold">
              Missing artwork, text or QR code?
            </summary>
            <p>
              Check View back side and the front preview. If they look right,
              allow images to load and enable background graphics if available.
              If just one element is misplaced, leave the sheet centered and
              correct the design.
            </p>
            {bookingId && (
              <button
                type="button"
                className={button + " mt-2"}
                onClick={() => {
                  const event = new CustomEvent("invitation-suggestion", {
                    cancelable: true,
                    detail: {
                      id: bookingId,
                      text: "Check the invitation layout for clipped or overlapping elements. The part that printed incorrectly was: ",
                    },
                  });
                  setMissing(window.dispatchEvent(event));
                }}
              >
                Ask the Invitation Agent
              </button>
            )}
            {missing && (
              <p role="alert">
                Open Ask the Invitation Agent in the editor when it finishes
                loading.
              </p>
            )}
          </details>
          <p className="font-bold">Try one sheet before printing all copies.</p>
          <p>
            {duplex
              ? "Hold it up to a light and compare the center lines on both sides. "
              : "Check the center lines against the paper edges. "}
            Test sheets include alignment guides.
          </p>
          <button
            type="button"
            className={button + " w-full"}
            onClick={() => setSettings({ ...settings, test: !settings.test })}
          >
            {settings.test ? "Restore full quantity" : "Use one test sheet"}
          </button>
        </div>
      )}
    </div>
  );
}
