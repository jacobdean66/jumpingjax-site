"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import type {
  ThemeDesign,
  ThemeSearchCandidate,
} from "@/lib/facility-parties/invitations/theme-search";
import { pictureReference, useInvitationPicture } from "./useInvitationPicture";
import { InvitationThemeSearch } from "./InvitationThemeSearch";
import {library,type SavedDesign} from "./studio/DesignLibrary";
import { InvitationCast, type CastList } from "./InvitationCast";
import { themeCasts } from "@/lib/facility-parties/invitations/cast";
import { postArtwork } from "./InvitationInspiration";

type Art = { path: string; label: string; design?: ThemeDesign };
type Track = {
  history: Art[];
  cast?: CastList;
  text: string;
  ideas: string[];
  previous: string[];
  cinematic?: boolean;
  hideAge?: boolean;
  age?: string;
  concept?: string;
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
  restored,
  childAge,
  bookingId,
  onUse,
}: {
  source: Art;
  restored?:SavedDesign;
  childAge: string;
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

  const panel=useRef<HTMLDetailsElement>(null);
  const [opened,markOpened]=useState<SavedDesign>();
  if(restored?.picture&&restored!==opened){
   markOpened(restored);setSeen(source.path);
   const item=artOf(restored.picture);
   const recovered={...blank(),history:[item],cinematic:restored.meta.cinematic,hideAge:!!restored.meta.hiddenAge,age:restored.meta.hiddenAge?.toString(),previous:restored.meta.ideas??[]};
   if(restored.sources&&restored.sources.length>1){
    setTracks(restored.sources.map(d=>({...blank(),history:[artOf(d)]})));setMix(recovered);select(3);
   }else{setTracks([recovered]);setMix(blank());select(0)}
   pick(false);setError("");
  }
  useEffect(()=>{if(restored&&panel.current){panel.current.open=true;panel.current.scrollIntoView({block:"start"})}},[restored]);
  const allIdeas = useRef(new Set<string>());
  const combining = index === 3;
  const active = combining ? mix : tracks[index];
  const current = latest(active);
  const parts = tracks.map(latest).filter((a): a is Art => !!a);
  const ready = parts.length === tracks.length;
  const proposal = active.preview;
  const subjects = tracks.flatMap((track, i) => {
    const art = latest(track);
    return art && (combining || i === index) ? [{track, i, art}] : [];
  });
  const selected = subjects.flatMap(({track, art}) =>
    track.cast ? [{theme: art.label, names: track.cast.selected}] : []);
  const incomplete = selected.length > 0 && !themeCasts.safeParse(selected).success;
  function setCharacters(i: number, cast: CastList | null) {
    const reset = {ideas: [], previous: [], preview: undefined, concept: undefined};
    setTracks(old => old.map((track, j) => j === i ? {
      ...track, ...reset, cast: cast ?? undefined, text: track.ideas.includes(track.text) ? "" : track.text,
    } : track));
    setMix(old => ({...old, ...reset, text: old.ideas.includes(old.text) ? "" : old.text}));
    setError("");
  }
  async function findCharacters(i: number, theme: string) {
    if (pending.current) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setBusy("cast");
    setError("");
    try {
      const result = await postArtwork(endpoint, {action:"cast", theme},
        AbortSignal.any([ctrl.signal, AbortSignal.timeout(100000)]));
      ctrl.signal.throwIfAborted();
      setCharacters(i, {names: result.names, sources: result.sources, selected: []});
    } catch {
      if (!ctrl.signal.aborted) {
        setCharacters(i, {names: [], sources: [], selected: []});
        setError("Couldn’t load that cast. You can enter names manually.");
      }
    } finally {
      pending.current = null;
      setBusy("");
    }
  }
  const age =
    active.age ?? (/^[1-9]\d?$/.test(childAge.trim()) ? childAge.trim() : "");
  const missingAge = !!active.hideAge && !/^[1-9]\d?$/.test(age);
  function changeOptions(change: Partial<Track>) {
    update({
      ...change,
      previous:
        change.age !== undefined || change.hideAge !== undefined
          ? []
          : active.previous,
      ideas: [],
      preview: undefined,
      concept: undefined,
      text: active.ideas.includes(active.text) ? "" : active.text,
    });
  }
  // External designer changes start a new first theme unless already selected from this workspace.
  if ((!restored||restored===opened)&&source.path !== seen) {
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
    if(art.design)void library(bookingId,{action:"store",kind:combining?"scene":"theme",picture:art.design,
      prompt:active.concept||active.text,ideas:active.ideas,cinematic:active.cinematic,
      hiddenAge:active.hideAge&&!missingAge?Number(age):undefined,
      sources:(combining?parts:current?[current]:[]).map(a=>a.design??{saved:a.path})
    }).catch(()=>setError("Accepted here, but the library backup failed. Use in designer and save."));
    update({
      ...blank(),
      preview: undefined,
      concept: undefined,
      previous: active.previous,
      history: [...active.history, art],
      cast: current?.label === art.label ? active.cast : undefined,
    });
    if (!combining) setMix({ ...mix, text: "", ideas: [], preview: undefined });
    pick(false);
    setError("");
  }
  async function run(action: "ideas" | "generate" | "confirm" | "surprise") {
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
        ...(active.cinematic ? { cinematic: true } : {}),
        ...(active.hideAge ? { hiddenAge: Number(age) } : {}),
      };
      const theme = labels
        .map((l) => l.slice(0, Math.floor(150 / labels.length)))
        .join(" + ");
      const description =
        action === "surprise"
          ? "Take creative control. Find an unexpected story in the approved artwork and reinvent its setting and action while keeping every subject recognizable. Honor these optional directions: " +
            active.text.trim().slice(0, 600)
          : active.text.trim() ||
            (action === "generate" && current
              ? "Apply the chosen effects while preserving the approved scene and its subjects."
              : combining
                ? "Bring every theme together in a fresh, realistic birthday adventure."
                : "Invent an original birthday story using this artwork.");
      const body = { action, theme, reference, description, scene, cast: selected.length ? selected : undefined };
      let surprise: Partial<Track> = {};
      if (action === "ideas" || action === "surprise") {
        const { ideas }: { ideas: string[] } = await postArtwork(
          endpoint,
          { ...body, action: "ideas", previous: active.previous.slice(-25) },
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
        const previous = [...active.previous, ...ideas];
        if (action === "ideas") {
          update({ ideas, previous });
          return;
        }
        surprise = { ideas, previous, concept: ideas[0] };
        body.description = ideas[0];
        setBusy("generate");
      }
      let result = await postArtwork(
        endpoint,
        { ...body, action: "generate", requestId: crypto.randomUUID() },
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
      update({ concept: undefined, ...surprise, preview: result.candidate });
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
    <details ref={panel} className="my-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-slate-950">
      <summary className="cursor-pointer py-2 font-bold text-indigo-900">
        Remix artwork · Add up to 3 themes
      </summary>
      <p className="my-2">
        Pick characters for each theme, then combine your favorites. Find accepted artwork in the design library. Save your final choice in the designer.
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
              {latest(t) && <span className="block break-words text-xs">{latest(t)?.label}{t.cast ? " · " + t.cast.selected.length + " selected" : ""}</span>}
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
            {subjects.map(({track, i, art}) => <div key={i + art.path}>
              {track.cast ?
                <InvitationCast theme={art.label} cast={track.cast} disabled={!!busy}
                  change={next => setCharacters(i, next)} closeLabel="Use original subjects" />
                : <button type="button" className={button + " w-full"} onClick={() => void findCharacters(i, art.label)}>
                    Find characters in {art.label}
                  </button>}
            </div>)}
            {selected.length > 0 && <div className="rounded-xl bg-white p-3 text-sm">
              <strong>Characters in this scene</strong>
              {subjects.map(({track, i, art}) => <p key={i}><b>{art.label}</b> · {track.cast
                ? track.cast.selected.join(", ") || "Pick at least one character"
                : "Original picture subjects"}</p>)}
              {incomplete && selected.every(group => group.names.length) && <p role="alert">Select up to 150 characters in total.</p>}
            </div>}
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
            <div className="rounded-xl bg-white px-3 divide-y divide-indigo-100">
              <label className="flex items-center gap-3 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-indigo-700"
                  checked={!!active.cinematic}
                  onChange={(e) =>
                    changeOptions({ cinematic: e.target.checked })
                  }
                />
                <span>
                  <strong className="block">Cinematic mode</strong>Movie poster
                  lighting, depth and action
                </span>
              </label>
              <label className="flex items-center gap-3 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-indigo-700"
                  checked={!!active.hideAge}
                  onChange={(e) => changeOptions({ hideAge: e.target.checked })}
                />
                <span>
                  <strong className="block">Hidden surprises</strong>Hide the
                  birthday age in the scenery
                </span>
              </label>
              {active.hideAge && (
                <div className="py-3">
                  <label className="flex items-center justify-between gap-2 font-bold">
                    Age to hide
                    <input
                      inputMode="numeric"
                      placeholder="1–99"
                      className="w-20 rounded-lg border p-2 text-base"
                      maxLength={2}
                      value={age}
                      onChange={(e) =>
                        changeOptions({
                          age: e.target.value.replace(/[^0-9]/g, ""),
                        })
                      }
                    />
                  </label>
                  <p className="mt-1 text-xs">
                    {missingAge
                      ? "Enter an age from 1 to 99."
                      : "This number goes to the AI service for this artwork only. Check it in the preview."}
                  </p>
                </div>
              )}
            </div>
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
              disabled={missingAge || incomplete}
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
              disabled={
                missingAge || incomplete ||
                (!combining &&
                  !selected.length &&
                  !active.text.trim() &&
                  !active.cinematic &&
                  !active.hideAge)
              }
              onClick={() => void run("generate")}
            >
              {combining ? "Generate combined scene" : "Generate revision"}
            </button>
            <button
              type="button"
              className={button + " w-full"}
              disabled={missingAge || incomplete}
              onClick={() => void run("surprise")}
            >
              Surprise me
            </button>
            <p className="text-xs">
              Surprise me creates five new ideas and generates one preview from
              the agent’s top pick.
            </p>
            {proposal && (
              <div className="rounded-xl bg-white p-2">
                {active.concept && (
                  <p className="mb-2">
                    <strong>Agent’s pick</strong> · {active.concept}
                  </p>
                )}
                <img
                  key={proposal.selectionToken}
                  src={proposal.imagePath}
                  alt="New version"
                  className="max-h-80 w-full object-contain"
                  onLoad={(event) => {
                    setLoaded(proposal.selectionToken);
                    if (event.currentTarget.closest("details[open]"))
                      event.currentTarget.parentElement?.scrollIntoView({
                        block: "nearest",
                      });
                  }}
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
          {busy === "cast" ? "Finding characters…" : busy === "ideas" || busy === "surprise"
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
