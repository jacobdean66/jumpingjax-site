"use client";

/* eslint-disable @next/next/no-img-element */
import { InvitationCast, type CastList } from "./InvitationCast";
import { wantsCast } from "@/lib/facility-parties/invitations/cast";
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
  return readThemeResponse(response);
}

/** Remount on a new theme or picture. A late response can never confirm an older design. */
export type CastHandle = { find: () => Promise<void> };
export function InvitationInspiration({ input, theme, onConfirmed, prompt, disabled, onBusy, castRef, source, onPreview, castOnly }: {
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
  const [missing, setMissing] = useState<string[]>();
  const [cast, setCast] = useState<CastList | null>(null);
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
  const description = (input?.description ?? prompt ?? "").trim() || (cast ? "Group portrait for a birthday invitation" : "");
  const [lastDescription, setLastDescription] = useState(description);
  if (description !== lastDescription) {
    setLastDescription(description);
    setCandidate(null);
  }
  function changeCast(next: CastList | null) {
    setCast(next);
    setCandidate(null);
    setError("");
  }
  useImperativeHandle(castRef, () => ({find: () => run("cast")}));
  const ready = Boolean(theme.trim() && description && description.length <= 800 && (!cast || cast.selected.length) && !busy && !disabled);

  async function run(action: NonNullable<typeof busy>, file?: File) {
    if (action === "generate" && !cast && wantsCast(description)) action = "cast";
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
        changeCast({ names: [], sources: [], selected: [] });
        const result = await postArtwork(endpoint, { action, theme: theme.trim() }, signal);
        if (!signal.aborted) changeCast({ names: result.names, sources: result.sources, selected: result.names });
        return;
      }
      if (action === "checkCast" && candidate?.imagePath && cast) {
        const reference = await pictureReference(candidate.imagePath);
        const result = await postArtwork(endpoint, { action, reference, theme: theme.trim(), cast: cast.selected }, signal);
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
        ? [...missing, ...cast.selected.filter(name => !missing.includes(name))]
        : cast?.selected;
      const path = repair ? candidate?.imagePath : input?.picture?.url ?? source;
      const reference = path ? await pictureReference(path) : undefined;
      signal.throwIfAborted();
      const artworkUrl = file && URL.createObjectURL(file);
      let artwork;
      try { artwork = artworkUrl ? await pictureReference(artworkUrl, 1400) : undefined; }
      finally { if (artworkUrl) URL.revokeObjectURL(artworkUrl); }
      let result: Preview = await postArtwork(endpoint, {
        action, theme: theme.trim(), description, reference,
        ...(action === "generate" ? { requestId: crypto.randomUUID(), cast: selectedNames } : { artwork }),
      }, signal);
      while ("ticket" in result) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        signal.throwIfAborted();
        result = await postArtwork(endpoint, { action: "status", ticket: result.ticket }, signal);
      }
      if (!signal.aborted) {
        setMissing(undefined);
        if (result.candidate.selectionToken !== candidate?.selectionToken) setLoaded(false);
        setCandidate(result.candidate);
      }
    } catch (cause) {
      if (pending.current === controller && !controller.signal.aborted) setError(signal.aborted ? "The preview timed out. Your design instructions are still here." :
        cause instanceof Error ? cause.message : "Couldn’t create a preview. Please try again.");
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(null); }
    }
  }

  return <div className="mt-4 border-t border-white/20 pt-4">
    {!cast && <button className="mb-2 min-h-11 rounded-xl bg-indigo-700 px-3 py-2 font-bold text-white" type="button"
      disabled={!!busy || disabled || !theme.trim()} onClick={() => void run("cast")}>Find characters in {theme}</button>}
    {cast && busy !== "cast" && <InvitationCast cast={cast} change={changeCast} disabled={!!busy || !!disabled} />}
    {input ? <><label className="block text-sm font-bold">Describe your design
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
      <p className="mt-2 text-xs">Creates one new preview from “{theme}” and your description. Leave out personal details.</p>
      {description.length > 800 && <p role="alert">Shorten your combined details to 800 characters or fewer.</p>}
    </>}
    {busy && <p role="status" className="mt-3 text-sm font-bold">{busy === "checkCast" ? "Checking each character…" : busy === "cast" ? "Looking up characters…" : busy === "generate" ? "Creating your artwork…" : busy === "style" ? "Preparing your colors and artwork…" : "Confirming your artwork…"}
      <button type="button" className="ml-3 underline" onClick={() => { pending.current?.abort(); pending.current = null; setBusy(null); }}>Cancel</button>
    </p>}
    {error && <p role="alert" className="mt-3 text-rose-200">{error}</p>}
    {candidate && <div className="mt-4 rounded-xl bg-white p-3 text-slate-950">
      <p className="font-bold">Artwork preview · {candidate.label}</p>
      <img key={candidate.selectionToken} src={candidate.imagePath} alt="Proposed invitation artwork" className="my-3 max-h-80 w-full object-contain"
        onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setError("The preview could not load."); }} />
      {cast && <p className="mb-2">Check the picture for {cast.selected.join(", ")} before approving.</p>}
      {cast && <div className="mb-3">
        <button type="button" className="min-h-11 font-bold text-indigo-800" disabled={!ready || !loaded}
          onClick={() => void run("checkCast")}>Check characters with AI</button>
        {missing && <p role="status">{missing.length ? "Couldn’t verify " + missing.join(", ") + ". Generate another version to prioritize these characters." : "AI recognized every selected character. Please double-check before saving."}</p>}
      </div>}
      {candidate.inspiration && <p className="mb-3 flex items-center gap-2 text-sm">
        <span className="size-5 rounded-full border" style={{ backgroundColor: candidate.inspiration.primary }} />
        <span className="size-5 rounded-full border" style={{ backgroundColor: candidate.inspiration.secondary }} />
        Invitation accents · {candidate.inspiration.pattern}
      </p>}
      <button type="button" className={button} disabled={!ready || !loaded} onClick={() => void run("confirm")}>Use this design</button>
    </div>}
  </div>;
}
