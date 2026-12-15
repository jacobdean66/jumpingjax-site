"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import type {
  ThemeDesign,
  ThemeSearchCandidate,
} from "@/lib/facility-parties/invitations/theme-search";
import { pictureReference, useInvitationPicture } from "./useInvitationPicture";
import { InvitationThemeSearch } from "./InvitationThemeSearch";
import { postArtwork } from "./InvitationInspiration";

type Art = { path: string; label: string; design?: ThemeDesign };
type Track = {
  history: Art[];
  text: string;
  ideas: string[];
  previous: string[];
  preview?: ThemeSearchCandidate;
};
const blank = (): Track => ({ history: [], text: "", ideas: [], previous: [] });
const artOf = (design: ThemeDesign): Art => ({
  path: design.theme.imagePath,
  label: design.theme.label,
  design,
});
const latest = (track: Track) => track.history.at(-1);
const button =
  "min-h-11 rounded-xl bg-white px-3 py-2 text-sm font-bold text-indigo-800 ring-1 ring-inset ring-indigo-200 disabled:opacity-50";
const primary =
  "min-h-12 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
const endpoint = "/api/admin/facility/invitation-artwork/inspire";
function Picker({
  bookingId,
  onAccept,
}: {
  bookingId: string;
  onAccept: (d: ThemeDesign) => void;
}) {
  const upload = useInvitationPicture();
  const [query, setQuery] = useState("");
  return (
    <div>
      <label className="block font-bold">
        Find a theme
        <input
          className="mt-1 w-full rounded-xl border bg-white p-3 text-base font-normal"
          placeholder="Theme or character"
          value={query}
          maxLength={160}
          onPaste={upload.paste}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <InvitationThemeSearch
        forScene
        key={query}
        bookingId={bookingId}
        query={query}
        design={null}
        onConfirmed={onAccept}
        onClear={upload.clear}
        uploadInput={upload}
      />
    </div>
  );
}

export function InvitationScenes({
  source,
  bookingId,
  onUse,
}: {
  source: Art;
  bookingId: string;
  onUse: (d: ThemeDesign) => void;
}) {
  const [tracks, setTracks] = useState<Track[]>([
    { ...blank(), history: [source] },
  ]);
  const [mix, setMix] = useState(blank);
  const [index, select] = useState(0);
  const [picking, pick] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState("");
  const [seen, setSeen] = useState(source.path);
  const pending = useRef<AbortController | null>(null);

  const allIdeas = useRef(new Set<string>());
  const combining = index === 3;
  const active = combining ? mix : tracks[index];
  const current = latest(active);
  const parts = tracks.map(latest).filter((a): a is Art => !!a);
  const ready = parts.length === tracks.length;
  const proposal = active.preview;
  // External designer changes start a new first theme unless already selected from this workspace.
  if (source.path !== seen) {
    setSeen(source.path);
    if (![...tracks, mix].some((t) => latest(t)?.path === source.path)) {
      setTracks([
        { ...blank(), history: [...tracks[0].history, source] },
        ...tracks.slice(1),
      ]);
      setMix({ ...mix, text: "", ideas: [], preview: undefined });
      select(0);
      pick(false);
    }
  }
  useEffect(() => {
    return () => pending.current?.abort();
  }, [source.path]);
  function go(i: number) {
    select(i);
    pick(false);
    setError("");
  }
  function update(change: Partial<Track>) {
    if (combining) setMix({ ...mix, ...change });
    else
      setTracks(tracks.map((t, i) => (i === index ? { ...t, ...change } : t)));
  }
  function accept(art: Art) {
    update({
      ...blank(),
      previous: active.previous,
      history: [...active.history, art],
    });
    if (!combining) setMix({ ...mix, text: "", ideas: [], preview: undefined });
    pick(false);
    setError("");
  }
  async function run(action: "ideas" | "generate" | "confirm") {
    if (pending.current) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(150000)]);
    setBusy(action);
    setError("");
    try {
      if (action === "confirm" && proposal) {
        const design = await postArtwork(
          "/api/facility/invitations/themes/confirm",
          { selectionToken: proposal.selectionToken, confirmed: true },
          signal,
        );
        signal.throwIfAborted();
        accept(artOf(design));
        return;
      }
      const sources = combining ? parts : [current!];
      const refs = combining && current ? [current, ...parts] : sources;
      const labels = sources.map((a) => a.label);
      const [reference, ...extra] = await Promise.all(
        refs.map((a) => pictureReference(a.path, 640)),
      );
      const scene = {
        mode: combining ? (current ? "refine" : "combine") : "revise",
        labels,
        extra,
      };
      const theme = labels
        .map((l) => l.slice(0, Math.floor(150 / labels.length)))
        .join(" + ");
      const description =
        active.text.trim() ||
        (combining
          ? "Bring every theme together in a fresh, realistic birthday adventure."
          : "Invent an original birthday story using this artwork.");
      const body = { action, theme, reference, description, scene };
      if (action === "ideas") {
        const { ideas }: { ideas: string[] } = await postArtwork(
          endpoint,
          { ...body, previous: active.previous.slice(-25) },
          signal,
        );
        signal.throwIfAborted();
        const keys = ideas.map((i) =>
          i.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ""),
        );
        if (
          keys.length !== 5 ||
          new Set(keys).size !== 5 ||
          keys.some((k) => allIdeas.current.has(k))
        )
          throw Error("An idea repeated. Request five fresh ideas.");
        keys.forEach((k) => allIdeas.current.add(k));
        update({ ideas, previous: [...active.previous, ...ideas] });
        return;
      }
      let result = await postArtwork(
        endpoint,
        { ...body, requestId: crypto.randomUUID() },
        signal,
      );
      while (result.ticket) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        signal.throwIfAborted();
        result = await postArtwork(
          endpoint,
          { action: "status", ticket: result.ticket },
          signal,
        );
      }
      signal.throwIfAborted();
      setLoaded("");
      update({ preview: result.candidate });
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(
          signal.aborted
            ? "Timed out. Your accepted artwork is unchanged."
            : e instanceof Error
              ? e.message
              : "Try again.",
        );
    } finally {
      pending.current = null;
      setBusy("");
    }
  }
  return (
    <details className="my-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-slate-950">
      <summary className="cursor-pointer py-2 font-bold text-indigo-900">
        Remix artwork · Add up to 3 themes
      </summary>
      <p className="my-2">
        Edit each picture, then combine your favorites. Accepted versions stay
        here while this page is open. Save your final choice in the designer.
      </p>
      <fieldset disabled={!!busy} className="min-w-0 space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {tracks.map((t, i) => (
            <button
              type="button"
              key={i}
              className={
                button +
                " min-w-0 !px-1 aria-pressed:!ring-2 aria-pressed:!ring-indigo-700"
              }
              aria-pressed={i === index}
              onClick={() => go(i)}
            >
              {latest(t) && (
                <img
                  src={latest(t)?.path}
                  alt=""
                  className="mx-auto mb-1 h-14 w-full rounded-lg object-contain"
                />
              )}
              Theme {i + 1}
            </button>
          ))}
          {tracks.length < 3 && ready && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setTracks([...tracks, blank()]);
                go(tracks.length);
              }}
            >
              + Add theme
            </button>
          )}
        </div>
        {tracks.length > 1 && ready && (
          <button
            type="button"
            className={button + " w-full aria-pressed:!bg-indigo-100"}
            aria-pressed={combining}
            onClick={() => go(3)}
          >
            Combine {tracks.length} themes
          </button>
        )}
        {!combining && (picking || !current) && (
          <Picker
            key={index}
            bookingId={bookingId}
            onAccept={(d) => accept(artOf(d))}
          />
        )}
        <div className="flex flex-wrap gap-2">
          {!combining && current && (
            <button
              type="button"
              className={button}
              onClick={() => pick(!picking)}
            >
              {picking ? "Keep current picture" : "Replace theme"}
            </button>
          )}
          {index > 0 && !combining && (
            <button
              type="button"
              className={button}
              onClick={() => {
                setTracks(tracks.filter((_, i) => i !== index));
                if (current)
                  setMix(
                    tracks.length === 3
                      ? { ...mix, text: "", ideas: [], preview: undefined }
                      : blank(),
                  );
                go(0);
              }}
            >
              Remove theme
            </button>
          )}
        </div>
        {!picking && (current || combining) && (
          <>
            {current && (
              <div className="rounded-xl bg-white p-2">
                <img
                  className="max-h-60 w-full object-contain"
                  src={current.path}
                  alt={current.label}
                />
                <p className="pt-2 font-semibold break-words">
                  Accepted · {current.label}
                </p>
                {current.design && (
                  <button
                    type="button"
                    className={primary + " mt-2 w-full"}
                    onClick={() => onUse({ ...current.design! })}
                  >
                    Use in designer
                  </button>
                )}
              </div>
            )}
            {active.history.length > 1 && (
              <details>
                <summary className="cursor-pointer py-2 font-bold">
                  Earlier versions
                </summary>
                <div className="flex gap-2 overflow-auto">
                  {active.history.slice(0, -1).map((a, i) => (
                    <button
                      key={i}
                      type="button"
                      className={button + " shrink-0"}
                      onClick={() => accept(a)}
                    >
                      <img
                        className="h-16 w-20 object-contain"
                        src={a.path}
                        alt=""
                      />
                      Restore {i + 1}
                    </button>
                  ))}
                </div>
              </details>
            )}
            <label className="block font-bold">
              {current ? "What should change?" : "Imagine one scene"}
              <textarea
                className="mt-1 w-full rounded-xl border bg-white p-3 text-base font-normal"
                value={active.text}
                maxLength={800}
                onChange={(e) =>
                  update({ text: e.target.value, preview: undefined })
                }
                placeholder={
                  combining
                    ? "Let the agent surprise me"
                    : "Keep the pose and add a moonlit waterfall"
                }
              />
            </label>
            <button
              type="button"
              className={button + " w-full"}
              onClick={() => void run("ideas")}
            >
              {active.ideas.length ? "Five more ideas" : "Get 5 original ideas"}
            </button>
            {active.ideas.map((idea, i) => (
              <button
                type="button"
                className={
                  button + " block w-full text-left aria-pressed:!bg-indigo-100"
                }
                aria-pressed={active.text === idea}
                key={idea}
                onClick={() => update({ text: idea, preview: undefined })}
              >
                {i + 1}. {idea}
              </button>
            ))}
            <p className="text-xs">
              Ideas and previews send these pictures and directions to the AI
              service. Each preview generates one image.
            </p>
            <button
              type="button"
              className={primary + " w-full"}
              disabled={!combining && !active.text.trim()}
              onClick={() => void run("generate")}
            >
              {combining ? "Generate combined scene" : "Generate revision"}
            </button>
            {proposal && (
              <div className="rounded-xl bg-white p-2">
                <img
                  key={proposal.selectionToken}
                  src={proposal.imagePath}
                  alt="New version"
                  className="max-h-80 w-full object-contain"
                  onLoad={() => setLoaded(proposal.selectionToken)}
                  onError={() =>
                    setError("Preview unavailable. Please try again.")
                  }
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={primary}
                    disabled={loaded !== proposal.selectionToken}
                    onClick={() => void run("confirm")}
                  >
                    Accept version
                  </button>
                  <button
                    type="button"
                    className={button}
                    onClick={() => update({ preview: undefined })}
                  >
                    Discard preview
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </fieldset>
      {busy && (
        <p role="status" className="py-2 font-bold">
          {busy === "ideas"
            ? "Developing five ideas…"
            : busy === "confirm"
              ? "Accepting…"
              : "Creating preview…"}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => pending.current?.abort()}
          >
            Cancel
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="py-2 text-red-800">
          {error}
        </p>
      )}
    </details>
  );
}
