"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  PartyInvitationCard,
  type PartyInvitationCardProps as Card,
} from "./PartyInvitationCard";
import {
  inspect,
  repair,
  type Facts,
  type Report,
} from "@/lib/facility-parties/invitations/quality";
import {
  sheetSize,
  type Paper,
} from "@/lib/facility-parties/invitations/print-size";
import { revealInvitationControl } from "./reveal-invitation-control";
import { defaultDesign } from "@/lib/facility-parties/invitations/details";

const button =
  "rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm font-bold text-sky-900 min-h-11";
export function QualityGate({
  card,
  original,
  revision,
  id,
  children,
  blocked = [],
  paper,
}: {
  card: Card;
  original?: Facts;
  revision?: string;
  id: string;
  children: ReactNode;
  blocked?: string[];
  paper?: Paper;
}) {
  const size = paper ? sheetSize(card.snapshot, paper) : undefined;
  const board = useRef<HTMLDivElement>(null);
  const [report, set] = useState<Report>(),
    [message, say] = useState(""),
    [busy, wait] = useState(true),
    [preview, show] = useState(false);
  const [request, run] = useState({ key: 0, ai: false });
  const [unavailable, setUnavailable] = useState("");
  const feedback = useRef<HTMLDivElement>(null);
  const comparison = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (preview && comparison.current) revealInvitationControl(comparison.current);
  }, [preview]);
  useEffect(() => {
    if ((request.key || message) && feedback.current) {
      feedback.current.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [request.key, busy, message]);
  const staff = !!revision && !!original;
  const repaired = {
    ...card,
    ...original,
    snapshot: {
      ...card.snapshot,
      details: {},
      design: defaultDesign,
      customHeadline: undefined,
      studio: repair(card.snapshot.studio),
    },
  };
  useEffect(() => {
    let disposed = false;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { measure } = await import("./measure");
        if (disposed || !board.current) return;
        const { o, canvas } = await measure(
          board.current,
          card.waiverUrl ?? "",
          size?.cardWidth,
        );
        if (disposed) return;
        let result = inspect(card, original ?? card, o);
        if (staff) {
          const res = await fetch(
            "/api/admin/facility/" + id + "/invitation/inspect",
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                revision,
                format: paper ?? "single",
                o,
                ai: request.ai,
                jpeg: canvas.toDataURL("image/jpeg", 0.94),
              }),
              signal: abort.signal,
            },
          );
          const data = await res.json();
          if (!res.ok)
            throw Error(data.error || "Inspection could not be saved.");
          result = data.result;
        }
        if (!disposed) set(result);
      } catch (e) {
        if (!disposed)
          say(
            staff && e instanceof Error
              ? e.message
              : "Unable to verify this picture and QR. Reload or contact Jumping Jax.",
          );
      } finally {
        if (!disposed) wait(false);
      }
    }, 200);
    return () => {
      disposed = true;
      clearTimeout(timer);
      abort.abort();
    };
  }, [request, id, revision, card, original, staff, paper, size?.cardWidth]);
  function check(ai = false) {
    wait(true);
    say("");
    show(false);
    setUnavailable("");
    set(undefined);
    run({ key: request.key + 1, ai });
  }
  async function fix() {
    wait(true);
    say("");
    try {
      const res = await fetch("/api/admin/facility/" + id + "/invitation", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          revision,
          details: {},
          design: defaultDesign,
          customHeadline: "",
          studio: repaired.snapshot.studio ?? null,
        }),
      });
      if (!res.ok) throw Error((await res.json()).error);
      window.location.reload();
    } catch (e) {
      say(e instanceof Error ? e.message : "Refresh and try again.");
      wait(false);
    }
  }
  const errors = [...new Set([...(report?.errors ?? []), ...blocked])];
  return (
    <>
      <div
        className="print:hidden"
        inert
        aria-hidden="true"
        style={{
          position: "fixed",
          left: -9000,
          top: 0,
          width: 576,
          pointerEvents: "none",
        }}
      >
        <div
          ref={board}
          data-release-board={id}
          style={
            size
              ? {
                  width: size.cardWidth + "in",
                  height: size.cardHeight + "in",
                  overflow: "hidden",
                }
              : undefined
          }
        >
          <PartyInvitationCard
            {...card}
            sheetMode={!!size}
            compact={!!size}
            sheetReadable={!!size}
          />
        </div>
      </div>
      <div ref={feedback} className="mx-auto my-2 max-w-3xl scroll-mt-20 text-sm text-slate-800 print:hidden">
        {busy ? (
          <p role="status">
            {request.ai
              ? "Reviewing the picture and wording…"
              : "Checking print layout and QR…"}
          </p>
        ) : message ? (
          <p role="alert">
            {message}{" "}
            <button className={button} onClick={() => check(request.ai)}>
              Retry
            </button>
          </p>
        ) : (
          errors.length > 0 && (
            <p
              role="alert"
              className="rounded-xl bg-amber-50 p-3 font-semibold text-amber-950"
            >
              Printing and sharing paused.{" "}
              {staff
                ? errors.join(" ")
                : "Please ask Jumping Jax to check this invitation."}{" "}
              <button className={button} onClick={() => check()}>
                Recheck
              </button>
            </p>
          )
        )}
        {staff && report && (
          <details
            className="my-3 rounded-2xl bg-white p-4 shadow-sm"
            open={errors.length > 0 || request.key > 0}
          >
            <summary className="cursor-pointer font-bold">
              Invitation inspection · {report.score}/100{" "}
              {report.vision ? "" : "· Layout only"}
            </summary>
            <div className="mt-3 space-y-3">
              {request.key > 0 && (
                <p role="status" className="rounded-lg bg-slate-100 p-3 font-semibold">
                  {request.ai
                    ? report.vision ? "AI review complete. See the findings below." : "AI review unavailable. Layout and QR checks finished. Try reviewing with AI again."
                    : "Inspection complete. Updated results are below."}
                </p>
              )}
              {[...report.passed, ...report.notes].map((t) => (
                <p key={t}>{t}</p>
              ))}
              <p>
                {size
                  ? "Four per sheet · " +
                    size.trimWidth.toFixed(2) +
                    " × " +
                    size.trimHeight.toFixed(2) +
                    " in"
                  : "Single invitation"}
              </p>
              <p>
                Estimated trim clearance {(report.margin * 100).toFixed(1)}% ·
                Sampled contrast{" "}
                {report.contrast === null
                  ? "unavailable"
                  : report.contrast + ":1"}{" "}
                · Artwork{" "}
                {report.resolution
                  ? report.resolution + " PPI at print size"
                  : "resolution unavailable"}
              </p>
              {report.vision ? (
                <>
                  {Object.entries(report.vision).map(
                    ([k, v]) =>
                      !Array.isArray(v) && (
                        <p key={k}>
                          <strong className="capitalize">{k}</strong> · {v}
                        </p>
                      ),
                  )}
                  {report.vision.issues.map((t) => (
                    <p key={t}>{t}</p>
                  ))}
                </>
              ) : (
                <p>
                  {request.ai
                    ? "AI review unavailable."
                    : "Visual review pending."}{" "}
                  Spelling, characters, themes, hidden age and originality need
                  review. AI review sends a card preview, including visible
                  party details, to the configured model.
                </p>
              )}
              <h3 className="font-bold">Five suggestions</h3>
              <ol className="list-decimal space-y-2 pl-5">
                {report.ideas.map((t) => (
                  <li key={t} className="py-1">
                    {t}{" "}
                    <button
                      className="min-h-10 font-semibold text-sky-800 underline"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const event = new CustomEvent("invitation-suggestion", {
                          cancelable: true,
                          detail: { id, text: t },
                        });
                        setUnavailable(window.dispatchEvent(event) ? t : "");
                      }}
                    >
                      Try with agent
                    </button>
                    {unavailable === t && (
                      <p role="alert">The agent isn’t ready. Finish any current request, then try again.</p>
                    )}
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2">
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => check(true)}
                >
                  Review with AI
                </button>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => check()}
                >
                  Inspect again
                </button>
                {!card.snapshot.approvedPrint && (
                  <button type="button" className={button} disabled={busy} aria-expanded={preview} onClick={() => show(!preview)}>
                    {preview ? "Undo preview" : "Preview automatic fixes"}
                  </button>
                )}
              </div>
              {preview && (
                <>
                  <p ref={comparison} tabIndex={-1}>
                    Restore booking details and standard wording, reset cropping
                    and colors, and replace custom layers with a safe layout.
                    The current version stays in the design library.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <h4 className="mb-2 font-semibold">Before</h4>
                      <PartyInvitationCard {...card} />
                    </div>
                    <div>
                      <h4 className="mb-2 font-semibold">After</h4>
                      <PartyInvitationCard {...repaired} />
                    </div>
                  </div>
                  <button
                    className={button}
                    disabled={busy}
                    onClick={() => void fix()}
                  >
                    Apply and inspect again
                  </button>
                </>
              )}
            </div>
          </details>
        )}
      </div>
      {report && !errors.length && !message && !busy ? (
        children
      ) : (
        <style>
          {
            "@media print{.invitation-print-document,[data-artboard],article{display:none!important}}"
          }
        </style>
      )}
    </>
  );
}
