"use client";
/* eslint-disable @next/next/no-img-element */
import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import {
  adviceSchema,
  type Advice,
} from "@/lib/facility-parties/invitations/correction";
import {
  layoutContext,
  previewEdits,
  focusPhoto,
} from "@/lib/facility-parties/invitations/visual-edits";
import type { Project } from "@/lib/facility-parties/invitations/studio";
import { opacityPreview } from "@/lib/facility-parties/invitations/command";
import { wantsCast } from "@/lib/facility-parties/invitations/cast";
import { InvitationInspiration, type CastHandle } from "./InvitationInspiration";
import type { ThemeDesign, ThemeSearchCandidate } from "@/lib/facility-parties/invitations/theme-search";
import { pictureReference } from "./useInvitationPicture";

type Turn = { message: string; advice: Advice; project?: Project };
export type AskHandle = { ask: (message: string) => Promise<void> };
type Props = {
  ref?: Ref<AskHandle>;
  onCommand?: (
    message: string,
    advice: Advice,
    signal: AbortSignal,
  ) => Promise<void>;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
  bookingId: string;
  theme: string;
  src?: string;
  project?: Project;
  selected?: number;
  photoIndex?: number;
  onEdit?: (p: Project) => void;
  onCastPreview?: (candidate: ThemeSearchCandidate) => void;
  onPicture?: (design: ThemeDesign) => void;
  onSearch?: (term: string) => void;
};
export function InvitationAssistant({
  ref,
  onCommand,
  onBusy,
  disabled,
  bookingId,
  theme,
  src,
  project,
  selected = -1,
  photoIndex = -1,
  onEdit,
  onPicture,
  onCastPreview,
  onSearch,
}: Props) {
  const [turns, setTurns] = useState<Turn[]>([]),
    [text, setText] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const reference = useRef<{ src: string; image: string } | null>(null);
  const img = useRef<HTMLImageElement>(null),
    pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const latest = turns.at(-1),
    advice = latest?.advice;
  const answer = useRef<HTMLDivElement>(null);
  const castRef = useRef<CastHandle>(null);
  const [creating, setCreating] = useState(false);
  const idea = text.trim() || latest?.message || "";
  const editsCard = !!onCommand;
  useEffect(() => {
    if (
      latest &&
      (!editsCard ||
        (!latest.advice.cover &&
          !latest.advice.artDirection &&
          latest.advice.opacity == null &&
          !latest.advice.changes.length &&
          !latest.advice.paper))
    )
      answer.current?.scrollIntoView({ block: "nearest" });
  }, [latest, editsCard]);
  useImperativeHandle(ref, () => ({ ask }));
  async function ask(message: string) {
    if (disabled || pending.current || creating || !message) return;
    if (wantsCast(message) && castRef.current) {
      setText(message);
      setError("");
      await castRef.current.find();
      return;
    }
    const ctrl = new AbortController();
    pending.current = ctrl;
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      const direct = onCommand && opacityPreview(message);
      if (direct) {
        await onCommand!(message, direct, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setTurns([...turns.slice(-3), { message, advice: direct, project }]);
        setText("");
        return;
      }
      if (src && reference.current?.src !== src) {
        const image = await pictureReference(src, 896);
        if (ctrl.signal.aborted) return;
        reference.current = { src, image };
      }
      const image = src ? reference.current?.image : undefined;
      const history = turns.slice(-4).map((t) => ({
        request: t.message,
        reply: [
          t.advice.reply,
          ...t.advice.suggestions.map((s, i) => i + 1 + ". " + s.subject),
        ].join("\n"),
      }));
      const response = await fetch(
        "/api/admin/facility/" +
          encodeURIComponent(bookingId) +
          "/invitation/correction",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            message,
            image,
            assistant: {
              theme,
              history,
              editCard: onCommand ? true : undefined,
              layout: project ? layoutContext(project, selected) : undefined,
            },
          }),
        },
      );
      const body = await response.json();
      if (!response.ok) throw Error(body.error || "The agent is unavailable.");
      const result = adviceSchema.safeParse(body.advice);
      if (!result.success)
        throw Error("The agent could not complete its suggestions. Try again.");
      if (ctrl.signal.aborted) return;
      if (onCommand)
        await onCommand(
          message,
          result.data,
          AbortSignal.any([ctrl.signal, AbortSignal.timeout(150000)]),
        );
      if (ctrl.signal.aborted) return;
      setTurns([...turns.slice(-3), { message, advice: result.data, project }]);
      setText("");
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(
          e instanceof Error ? e.message : "Unable to review this artwork.",
        );
    } finally {
      pending.current = null;
      setBusy(false);
      onBusy?.(false);
    }
  }
  function apply(point?: Advice["suggestions"][number]) {
    if (!project || !advice || !onEdit) return;
    try {
      if (point) {
        const photo = project.layers[photoIndex],
          picture = img.current;
        if (!photo || photo.locked || photo.hidden || !picture?.naturalWidth)
          throw Error("Show and unlock the picture, then try again.");
        const layers = project.layers.slice();
        layers[photoIndex] = focusPhoto(
          photo,
          point,
          picture.naturalWidth / picture.naturalHeight,
        );
        onEdit({ ...project, layers });
      } else onEdit(previewEdits(project, advice));
      setError("");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "This edit could not be previewed.",
      );
    }
  }
  return (
    <div className="inv-advice rounded-xl border border-sky-200 bg-sky-50 p-3 text-left text-sm text-slate-950">
      {src && (
        <div className="flex items-center gap-2">
          <img
            ref={img}
            src={src}
            className="h-14 w-16 shrink-0 rounded-lg bg-white object-contain"
            alt="Picture for the agent"
          />
          <span>Using this picture for your request</span>
        </div>
      )}
      {turns.length > 1 && (
        <details>
          <summary>Recent messages</summary>
          {turns.slice(0, -1).map((t, i) => (
            <div key={i}>
              <strong>{t.message}</strong>
              <p>{t.advice.reply}</p>
            </div>
          ))}
        </details>
      )}
      <div ref={answer} aria-live="polite">
        {advice && (
          <>
            <p className="my-2 font-bold">{latest?.message}</p>
            <p>{advice.reply}</p>
            {advice.suggestions.map((s, i) => (
              <div key={i} className="my-2 rounded-lg bg-white p-2">
                <b>
                  {i + 1}. {s.subject}
                </b>
                <p>{s.reason}</p>
                {onEdit && (
                  <button
                    type="button"
                    disabled={disabled || busy || creating}
                    onClick={() => apply(s)}
                  >
                    Preview focus
                  </button>
                )}
                {onSearch && (
                  <button
                    type="button"
                    disabled={disabled || busy || creating}
                    className="font-bold text-sky-800 underline"
                    onClick={() => onSearch(s.subject)}
                  >
                    Search for this subject
                  </button>
                )}
              </div>
            ))}
            {onSearch && advice.search && (
              <button
                type="button"
                className="font-bold text-sky-800 underline"
                onClick={() => onSearch(advice.search!)}
              >
                Search for {advice.search}
              </button>
            )}
            {!onCommand &&
              onEdit &&
              (advice.paper || advice.changes.length > 0) && (
                <button
                  type="button"
                  disabled={busy || project !== latest?.project}
                  onClick={() => apply()}
                >
                  Preview proposed edits
                </button>
              )}
          </>
        )}
      </div>
      <label className="mt-2 block font-bold">
        {latest
          ? "Follow up"
          : onCommand
            ? "Ask to edit the picture or the whole invitation"
            : "Ask about this invitation"}
        <textarea
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-base font-normal text-slate-950"
          rows={2}
          maxLength={800}
          disabled={disabled || busy || creating}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            onCommand
              ? "Change the characters and setting. Fill the whole card with the picture at 40% opacity."
              : src
                ? "What stands out? What would you change?"
                : "Describe the design you want"
          }
        />
      </label>
      {(onPicture || onCastPreview) && theme.trim() && (
        <InvitationInspiration key={JSON.stringify([theme, src])} theme={theme} castRef={castRef}
          castOnly={!!onCastPreview || !idea} source={src} onPreview={onCastPreview} prompt={idea} onBusy={setCreating}
          disabled={busy || disabled} onConfirmed={onPicture} />
      )}
      {onCommand && (
        <p className="mt-2 text-xs leading-5">
          Artwork changes generate one new image. Layout changes reuse the
          picture. Review before saving.
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          className="rounded-lg border border-sky-300 bg-white px-3 py-2 font-bold text-sky-900 disabled:opacity-50"
          type="button"
          disabled={disabled || busy || creating || !text.trim()}
          onClick={() => void ask(text.trim())}
        >
          {busy ? "Reviewing…" : "Ask agent"}
        </button>
        {src && (
          <button
            className="font-bold text-sky-800 underline"
            type="button"
            disabled={disabled || busy || creating}
            onClick={() =>
              void ask(
                "Suggest focal points for this invitation. " +
                  text.trim().slice(0, 745),
              )
            }
          >
            Suggest focal points
          </button>
        )}
        {busy && (
          <button type="button" onClick={() => pending.current?.abort()}>
            Cancel
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
