"use client";

/* eslint-disable @next/next/no-img-element */
import { InvitationCast, type CastList } from "./InvitationCast";
import { castNames, themeCasts, wantsCast } from "@/lib/facility-parties/invitations/cast";
import { useImperativeHandle, type Ref, useEffect, useRef, useState } from "react";
import type { ThemeDesign, ThemeSearchCandidate } from "@/lib/facility-parties/invitations/theme-search";
import { readThemeResponse } from "@/lib/facility-parties/invitations/theme-response";
import { pictureReference, type useInvitationPicture } from "./useInvitationPicture";

const endpoint = "/api/admin/facility/invitation-artwork/inspire";
const button = "rounded-xl bg-cyan-300 px-4 py-3 text-sm font-black text-slate-950 disabled:opacity-50";
type Preview = { ticket: string } | { candidate: ThemeSearchCandidate };

export async function postArtwork(path: string, body: unknown, signal: AbortSignal) {
  const response = await fetch(path, {
    method: "POST", headers: { "content-type": "application/json" }, signal, body: JSON.stringify(body),
  });
  try {
    return await readThemeResponse(response);
  } catch (error) {
    if (error instanceof Error) Object.assign(error, { status: response.status });
    throw error;
  }
}

/** Remount on a new theme or picture. A late response can never confirm an older design. */
export type CastHandle = { find: () => Promise<void> };
export function InvitationInspiration({ guided, onBack, input, theme, onConfirmed, prompt, disabled, onBusy, castRef, source, onPreview, castOnly }: {
  guided?: "characters" | "describe";
  onBack?: () => void;
  castRef?: Ref<CastHandle>;
  source?: string;
  castOnly?: boolean;
  onPreview?: (candidate: ThemeSearchCandidate) => void;
  onBusy?: (busy: boolean) => void;
  prompt?: string;
  disabled?: boolean;
  input?: ReturnType<typeof useInvitationPicture>;
  theme: string;
  onConfirmed?: (design: ThemeDesign) => void;
}) {
  const [step, setStep] = useState<"names" | "scene" | "preview">(guided === "characters" ? "names" : "scene");
  const [sceneText, setSceneText] = useState("");
  const [ticket, setTicket] = useState("");
  const [missing, setMissing] = useState<string[]>();
  const [cast, setCast] = useState<CastList | null>(null);
  const [others, setOthers] = useState<(CastList & {theme: string})[]>([]);
  const [newTheme, setNewTheme] = useState("");
  const groups = cast ? [{...cast, theme: theme.trim()}, ...others] : [];
  const selected = groups.map(group => ({theme: group.theme, names: group.selected}));
  const multi = selected.length > 1;
  const selection = multi ? selected : cast?.selected;
  const duplicate = groups.some(group => group.theme.toLowerCase() === newTheme.trim().toLowerCase());
  const total = selected.reduce((n, group) => n + group.names.length, 0);
  const [candidate, setCandidate] = useState<ThemeSearchCandidate | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<"checkCast" | "cast" | "generate" | "style" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const other = useRef<HTMLInputElement>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!busy || !onBusy) return;
    onBusy(true);
    return () => onBusy(false);
  }, [busy, onBusy]);
  const description = guided
    ? sceneText.trim() || (cast ? "Group portrait for a birthday invitation" : theme.trim())
    : (input?.description ?? prompt ?? "").trim() || (cast ? "Group portrait for a birthday invitation" : "");
  const [lastDescription, setLastDescription] = useState(description);
  if (description !== lastDescription) {
    setLastDescription(description);
    setTicket("");
    setCandidate(null);
  }
  function changeCast(next: CastList | null) {
    setCast(next);
    setTicket("");
    if (!next) {
      setOthers([]);
      setNewTheme("");
    }
    setMissing(undefined);
    setCandidate(null);
    setError("");
  }
  function editOther(i: number, next: CastList | null) {
    setOthers(next ? others.map((group, j) => j === i ? {...group, ...next} : group) : others.filter((_, j) => j !== i));
    changeCast(cast);
  }
  const ready = Boolean(theme.trim() && description && description.length <= 800 && (!cast || (multi ? themeCasts.safeParse(selected).success : cast.selected.length)) && !busy && !disabled);

  async function run(action: NonNullable<typeof busy>, file?: File, additional = false, selectAll = true) {
    if (!guided && action === "generate" && !cast && wantsCast(description)) action = "cast";
    if (pending.current || disabled || !theme.trim() || (action !== "cast" && (!ready || (input && !input.picture)))) return;
    if (file && (file.size > 4 * 1024 * 1024 || !["image/png","image/jpeg","image/webp"].includes(file.type))) {
      setError("Choose a JPG, PNG or WebP up to 4 MB.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)]);
    setBusy(action); setError("");
    try {
      if (action === "cast") {
        const label = additional ? newTheme.trim() : theme.trim();
        if (additional && (!label || duplicate || groups.length >= 3)) return;
        // An empty selection disables generation. Commit only after lookup succeeds.
        const result = await postArtwork(endpoint, { action, theme: label }, signal);
        if (!signal.aborted) {
          if (!Array.isArray(result.names) || !result.names.length)
            throw new Error("No characters found. Try another theme or enter names yourself.");
          const list = { names: result.names, sources: result.sources ?? [], selected: selectAll ? result.names : [] };
          if (additional) {
            setOthers([...others, {...list, theme: label}]);
            setNewTheme("");
            changeCast(cast);
          } else changeCast(list);
        }
        return;
      }
      if (action === "checkCast" && candidate?.imagePath && cast) {
        const reference = await pictureReference(candidate.imagePath);
        const result = await postArtwork(endpoint, { action, reference, theme: theme.trim(), cast: selection }, signal);
        if (!signal.aborted) setMissing(result.missing);
        return;
      }
      if (action === "confirm" && candidate && loaded) {
        if (onPreview) {
          onPreview(candidate);
          changeCast(null);
          return;
        }
        const design: ThemeDesign = await postArtwork("/api/facility/invitations/themes/confirm", {
          selectionToken: candidate.selectionToken, confirmed: true,
        }, signal);
        if (!signal.aborted) onConfirmed?.(design);
        return;
      }
      const repair = action === "generate" && cast && candidate && missing?.length;
      const selectedNames = repair && missing && cast
        ? multi ? selected.map(group => ({
            ...group, names: [...group.names].sort((a, b) =>
              Number(missing.includes(b + " (" + group.theme + ")")) - Number(missing.includes(a + " (" + group.theme + ")")))
          }))
          : [...missing, ...cast.selected.filter(name => !missing.includes(name))]
        : selection;
      const path = repair ? candidate?.imagePath : input?.picture?.url ?? source;
      const reference = path ? await pictureReference(path) : undefined;
      signal.throwIfAborted();
      const artworkUrl = file && URL.createObjectURL(file);
      let artwork;
      try { artwork = artworkUrl ? await pictureReference(artworkUrl, 1400) : undefined; }
      finally { if (artworkUrl) URL.revokeObjectURL(artworkUrl); }
      let result: Preview = action === "generate" && ticket
        ? { ticket }
        : await postArtwork(endpoint, {
        action, theme: theme.trim(), description, reference,
        ...(action === "generate" ? { requestId: crypto.randomUUID(), cast: selectedNames } : { artwork }),
      }, signal);
      while ("ticket" in result) {
        signal.throwIfAborted();
        setTicket(result.ticket);
        await new Promise(resolve => setTimeout(resolve, 2000));
        signal.throwIfAborted();
        result = await postArtwork(endpoint, { action: "status", ticket: result.ticket }, signal);
      }
      if (!signal.aborted) {
        setMissing(undefined);
        if (result.candidate.selectionToken !== candidate?.selectionToken) setLoaded(false);
        setTicket("");
        setCandidate(result.candidate);
        setStep("preview");
      }
    } catch (cause) {
      if (pending.current === controller && action === "generate" && cause instanceof Error && "status" in cause &&
          (cause.status === 400 || cause.status === 422)) setTicket("");
      if (pending.current === controller && !controller.signal.aborted) setError(signal.aborted ? "The preview timed out. Your design instructions are still here." :
        cause instanceof Error ? cause.message : "Couldn’t create a preview. Please try again.");
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(null); }
    }
  }

  const picker = useRef<HTMLDivElement>(null);
  useImperativeHandle(castRef, () => ({find: async () => {
    if (!cast) await run("cast", undefined, false, !guided);
    if (!guided) picker.current?.scrollIntoView({block: "nearest"});
  }}));

  const showNames = !guided || step === "names";
  const showPreview = !guided || step === "preview";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (guided) heading.current?.focus({ preventScroll: true });
    if (guided) heading.current?.scrollIntoView({block: "nearest"});
  }, [guided, step]);

  function back() {
    setError("");
    if (step === "preview") setStep("scene");
    else if (step === "scene" && guided === "characters") setStep("names");
    else onBack?.();
  }
  return <div ref={picker} className={guided ? "rounded-2xl bg-white p-3 text-base text-slate-950" : "mt-4 border-t border-white/20 pt-4"}>
    {guided && <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="min-h-12 font-bold text-sky-800" disabled={!!busy} onClick={back}>← Back</button>
        <span className="font-semibold text-slate-600">Step {step === "names" ? 1 : step === "scene" ? (guided === "characters" ? 2 : 1) : (guided === "characters" ? 3 : 2)} of {guided === "characters" ? 3 : 2}</span>
      </div>
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-black outline-none">{step === "names" ? "Who should be in the picture?" : step === "scene" ? "What should the picture look like?" : "Do you like this picture?"}</h3>
      {step === "scene" && <div className="mt-3">
        <p className="rounded-xl bg-sky-50 p-3 text-sky-950"><strong>{theme}</strong>{cast && <><br/>{castNames(selection ?? []).join(", ")}</>}</p>
        <label className="mt-4 block font-bold">Describe the scene (optional)
          <textarea className="mt-2 block w-full rounded-xl border border-slate-300 bg-white p-3 text-base font-normal text-slate-950" rows={3}
            value={sceneText} maxLength={800} disabled={!!busy} onChange={event => { setSceneText(event.target.value); setError(""); }}
            placeholder="For example, swimming together near a pink coral castle" />
        </label>
        <p className="my-3">You can skip this. Please leave out personal details.</p>
      </div>}
    </>}
    {showNames && <>
    {!cast && !busy && <button className="mb-2 min-h-11 rounded-xl bg-indigo-700 px-3 py-2 font-bold text-white" type="button"
      disabled={!!busy || disabled || !theme.trim()} onClick={() => void run("cast", undefined, false, wantsCast(description))}>Find characters in {theme}</button>}
    {!cast && !busy && (error || guided) && theme.trim() && <button type="button" className="block min-h-11 font-bold underline"
      disabled={!!busy || disabled} onClick={() => { setError(""); changeCast({ names: [], sources: [], selected: [] }); }}>
      Enter character names yourself
    </button>}
    {cast && <div>
      <InvitationCast theme={theme} cast={cast} change={changeCast} disabled={!!busy || !!disabled}
        closeLabel={guided ? "" : multi ? "Close all casts" : "Close cast"} />
      {others.map((group, i) => <InvitationCast key={group.theme} theme={group.theme} cast={group}
        change={next => editOther(i, next)} disabled={!!busy || !!disabled} closeLabel="Remove theme" />)}
      {groups.length < 3 && <details><summary className="cursor-pointer py-3 font-bold">Include another theme</summary><fieldset className="mb-3 min-w-0" disabled={!!busy || !!disabled}>
        <label className="block font-bold">Add another theme
          <input value={newTheme} maxLength={160} placeholder="Enter a show, game or movie"
            className="mt-1 block w-full rounded-lg border bg-white p-2 text-base font-normal text-slate-950"
            onChange={event => setNewTheme(event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
        </label>
        {duplicate && <p>That theme is already in your list.</p>}
        <button type="button" className="mt-2 min-h-11 rounded-xl bg-indigo-700 px-3 font-bold text-white disabled:opacity-50"
          disabled={!newTheme.trim() || duplicate} onClick={() => void run("cast", undefined, true, false)}>
          Add theme and find characters
        </button>
      </fieldset></details>}
      {(!guided || multi) && <div className="mb-3 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-950">
        <strong>Selected characters · {total}</strong>
        {selected.map(group => <p key={group.theme}><b>{group.theme}</b> · {group.names.join(", ") || "Pick at least one character"}</p>)}
        {total > 150 && <p role="alert">Select up to 150 characters across all themes.</p>}
      </div>}
    </div>}
    {guided && cast && <button type="button" className={button + " sticky bottom-2 w-full shadow-md"} disabled={!ready} onClick={() => setStep("scene")}>
      {total ? "Next · Describe the picture" : "Choose at least one name"}
    </button>}
    </>}
    {guided ? step === "scene" && !busy && <>
      {candidate && <button type="button" className={button + " mb-3 w-full"} onClick={() => setStep("preview")}>View last picture</button>}
      <button type="button" className={candidate ? "min-h-12 w-full font-bold text-sky-800" : button + " w-full"} disabled={!ready} onClick={() => void run("generate")}>
        {ticket ? "Check my preview again" : candidate ? "Make another picture" : "Show me a preview"}
      </button>
      {ticket && <button type="button" className="mt-2 min-h-12 font-bold text-sky-800" onClick={() => {setTicket(""); setError("");}}>Start over with the same choices</button>}
      <p className="mt-2 text-center">Nothing is saved to a party yet.</p>
    </> : input ? <><label className="block text-sm font-bold">Describe your design
      <textarea className="mt-2 block w-full rounded-xl bg-white p-3 font-normal text-slate-950" rows={3}
        maxLength={800} disabled={!!busy} value={input.description} onPaste={input.paste}
        onChange={event => { input.setDescription(event.target.value); setCandidate(null); setError(""); }}
        placeholder="Keep the purple and pink sky. Show the Loot Llama and the Battle Bus together, with comic bursts." />
    </label>
    <p className="mt-2 text-sm text-slate-200">Create new artwork for {theme.trim() || "your theme"} using the picture as a guide. Your reference and description go to the image service when you generate.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" className={button} disabled={!ready} onClick={() => void run("generate")}>{candidate ? "Generate another version" : "Generate new artwork"}</button>
      <button type="button" className="text-sm font-bold text-cyan-100 underline disabled:opacity-50" disabled={!ready || !!cast} onClick={() => other.current?.click()}>Style a different picture</button>
      <input hidden ref={other} type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ""; if (file) void run("style", file);
      }} />
    </div>
    <p className="mt-2 text-xs text-slate-300">Have your own artwork? Choose “Style a different picture” to keep it intact and use the reference colors and your description for the invitation accents.</p>
    </> : (!castOnly || cast) && <>
      <button type="button" className={button} disabled={!ready} onClick={() => void run("generate")}>
        {candidate ? "Generate another version" : cast ? "Preview selected characters" : "Generate artwork from idea"}
      </button>
      <p className="mt-2 text-xs">Creates one new preview from “{groups.map(group => group.theme).join(" + ") || theme}” and your description. Leave out personal details.</p>
      {description.length > 800 && <p role="alert">Shorten your combined details to 800 characters or fewer.</p>}
    </>}
    {busy && <p role="status" className="mt-3 text-base font-bold">{busy === "checkCast" ? "Checking each character…" : busy === "cast" ? "Looking up characters…" : busy === "generate" ? "Creating your artwork…" : busy === "style" ? "Preparing your colors and artwork…" : "Confirming your artwork…"}
      <button type="button" className="ml-3 underline" onClick={() => { pending.current?.abort(); pending.current = null; setBusy(null); }}>Cancel</button>
    </p>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-rose-900">{ticket && guided && step === "scene" ? "The picture didn’t load. Check the same preview again without creating a new one." : error}</p>}
    {showPreview && candidate && <div className="mt-4 rounded-xl bg-white p-3 text-slate-950">
      {!guided && <p className="font-bold">Artwork preview · {candidate.label}</p>}
      <img key={candidate.selectionToken} src={candidate.imagePath} alt="Proposed invitation artwork" className="my-3 max-h-80 w-full object-contain"
        onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setError("The preview could not load."); }} />
      {cast && <p className="mb-2 rounded-xl bg-sky-50 p-3"><strong>You chose {total}</strong> · {castNames(selection ?? []).join(", ")}</p>}
      {cast && <details className="mb-3"><summary className="cursor-pointer py-3 font-bold text-sky-800">Check for missing characters</summary>
        <button type="button" className="min-h-11 font-bold text-indigo-800" disabled={!ready || !loaded}
          onClick={() => void run("checkCast")}>Check characters with AI</button>
        {missing && <p role="status">{missing.length ? "Couldn’t verify " + missing.join(", ") + ". Generate another version to prioritize these characters." : "AI recognized every selected character. Please double-check before saving."}</p>}
      </details>}
      {!guided && candidate.inspiration && <p className="mb-3 flex items-center gap-2 text-sm">
        <span className="size-5 rounded-full border" style={{ backgroundColor: candidate.inspiration.primary }} />
        <span className="size-5 rounded-full border" style={{ backgroundColor: candidate.inspiration.secondary }} />
        Invitation accents · {candidate.inspiration.pattern}
      </p>}
      <button type="button" className={button} disabled={!ready || !loaded} onClick={() => void run("confirm")}>{guided ? "Try this on the invitation" : "Use this design"}</button>
      {guided && <button type="button" disabled={!!busy} className="mt-2 block min-h-12 font-bold text-sky-800" onClick={back}>Change the picture</button>}
    </div>}
  </div>;
}
