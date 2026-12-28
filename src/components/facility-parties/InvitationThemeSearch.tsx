"use client";

/* Search pictures come from arbitrary public sources; Next image optimization is intentionally not a remote proxy. */
/* eslint-disable @next/next/no-img-element */

import { InvitationAssistant } from "./InvitationAssistant";
import { useEffect, useRef, useState, useId } from "react";
import type { useInvitationPicture } from "./useInvitationPicture";
import { UsersRound, Palette, Images, Upload, ChevronRight } from "lucide-react";
import { InvitationInspiration, type CastHandle } from "./InvitationInspiration";
import type { ThemeDesign, ThemeSearchCandidate, ThemeSearchResult } from "@/lib/facility-parties/invitations/theme-search";
import { readThemeResponse } from "@/lib/facility-parties/invitations/theme-response";

const button = "rounded-xl bg-cyan-300 px-4 py-3 text-sm font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-50";

const paths = [
  ["characters", UsersRound, "Pick characters", "Choose who appears in a new picture.", "bg-indigo-100 text-indigo-800"],
  ["describe", Palette, "Describe a picture", "Make a new picture from your idea.", "bg-amber-100 text-amber-900"],
  ["search", Images, "Find a picture", "Look for pictures of your theme.", "bg-teal-100 text-teal-900"],
  ["upload", Upload, "Use my own picture", "Choose a file from this device.", "bg-sky-100 text-sky-900"],
] as const;
type Path = typeof paths[number][0];

/** Parent keys this by query, so editing the theme invalidates every in-flight result. */
export function InvitationThemeSearch({ standalone, query, design, onConfirmed, onClear, uploadInput, bookingId, reference, forScene }: {
  standalone?: boolean; bookingId?: string; reference?: string; forScene?: boolean;
  uploadInput?: ReturnType<typeof useInvitationPicture>;
  query: string;
  design: ThemeDesign | null;
  onConfirmed: (design: ThemeDesign) => void;
  onClear: () => void;
}) {
  const [result, setResult] = useState<ThemeSearchResult | null>(null);
  const [selected, setSelected] = useState<ThemeSearchCandidate | null>(null);
  const [refinements, setRefinements] = useState<string[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [detail, setDetail] = useState("");
  const [loaded, setLoaded] = useState<string[]>([]);
  const [broken, setBroken] = useState<string[]>([]);
  const [busy, setBusy] = useState<"search" | "confirm" | null>(null);
  const [creating, setCreating] = useState(false);
  const [path, setPath] = useState<Path>();
  const castPicker = useRef<CastHandle>(null);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const detailId = useId();
  const detailInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => { sequence.current += 1; pending.current?.abort(); }, []);

  const picture = uploadInput?.picture;
  const focusSource = selected?.imagePath ?? reference;
  const guided = Boolean((bookingId || standalone) && uploadInput && !forScene);
  const visual = Boolean(bookingId && focusSource && (!guided || selected));
  const route = picture ? "upload" : path;
  const picker = useRef<HTMLInputElement>(null);

  async function upload() {
    if (!picture || busy) return;
    const ticket = ++sequence.current;
    const form = new FormData();
    form.set("picture", picture.file);
    form.set("theme", query.trim());
    form.set("confirmed", "true");
    setBusy("confirm"); setError(null);
    try {
      const next = await request("upload", form);
      if (ticket === sequence.current) { uploadInput?.clear(); onConfirmed(next); }
    } catch (cause) {
      if (ticket === sequence.current) setError(cause instanceof Error ? cause.message : "Upload failed. Try again.");
    } finally { if (ticket === sequence.current) setBusy(null); }
  }

  async function request(path: string, body: unknown) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setSlow(false);
    const review = setTimeout(() => { if (!controller.signal.aborted) setSlow(true); }, 10000);
    let timedOut = false;
    const deadline = setTimeout(() => { timedOut = true; controller.abort(); }, path === "search" ? 100000 : 50000);
    try {
      const response = await fetch(body instanceof FormData ? "/api/admin/facility/invitation-artwork" : `/api/facility/invitations/themes/${path}`, {
        method: "POST", signal: controller.signal,
        ...(body instanceof FormData ? { body } : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      });
      return await readThemeResponse(response);
    } catch (cause) {
      if (timedOut) throw new Error("The search took too long and was stopped. Your theme details are kept. Please retry or add a specific detail.");
      throw cause;
    } finally { clearTimeout(review); clearTimeout(deadline); }
  }

  async function search(interpretation?: string) {
    if(busy || creating)return;
    const ticket = ++sequence.current;
    const extra = interpretation || detail.trim();
    const nextDetails = extra ? [...new Set([...refinements, extra])].slice(-6) : refinements;
    setRefinements(nextDetails); setDetail("");
    setBusy("search"); setError(null); setSelected(null); setResult(null);
    try {
      const data: ThemeSearchResult = await request("search", { query, refinements: nextDetails, rejected });
      if (ticket !== sequence.current) return;
      setResult(data); setRefinements(nextDetails); setDetail(""); setLoaded([]); setBroken([]);
    } catch (cause) {
      if (ticket === sequence.current && !(cause instanceof Error && cause.name === "AbortError")) setError(cause instanceof Error ? cause.message : "Theme search couldn’t finish. Please try again.");
    } finally { if (ticket === sequence.current) setBusy(null); }
  }

  async function confirm() {
    if (!selected || !loaded.includes(selected.id) || broken.includes(selected.id) || busy) return;
    const ticket = ++sequence.current;
    setBusy("confirm"); setError(null);
    try {
      const next: ThemeDesign = await request("confirm", { selectionToken: selected.selectionToken, confirmed: true });
      if (ticket === sequence.current) onConfirmed(next);
    } catch (cause) {
      if (ticket === sequence.current && !(cause instanceof Error && cause.name === "AbortError")) setError(cause instanceof Error ? cause.message : "The picture couldn’t be saved. Please try another match.");
    } finally { if (ticket === sequence.current) setBusy(null); }
  }

  function reject() {
    if (selected) setRejected(previous => [...previous, selected.label].slice(-12));
    setSelected(null); setError(null);
    detailInput.current?.focus();
  }

  if (design) return (
    <div className="mt-3 rounded-xl border border-emerald-300/40 bg-emerald-950 p-4" data-theme-confirmed="true">
      <p className="text-sm font-bold text-emerald-100">Confirmed theme: {design.theme.label}</p>
      <p className="mt-1 text-sm text-slate-200">{design.theme.inspiration ? "Review the artwork and matching colors below before saving." : "Your invitations will use the picture you chose."}</p>
      <button type="button" className="mt-3 text-sm font-bold text-cyan-200 underline" onClick={onClear}>Change character or theme</button>
    </div>
  );

  function choose(next: Path) {
    setError(null);
    setPath(next);
    if (next === "characters") void castPicker.current?.find();
    if (next === "search" && !result) void search();
    if (next === "upload") picker.current?.click();
  }
  function home() {
    setPath(undefined);
    setError(null);
    setSelected(null);
    uploadInput?.clear();
  }
  const shown = selected ? [selected] : result?.candidates ?? [];
  return (
    <section className="mt-3 rounded-xl border border-cyan-300/30 bg-[#071326] p-4" aria-label="Find your invitation theme">
      {guided && !route && <>
        <h3 className="mb-3 text-xl font-black text-white">{query.trim() ? "How would you like to start?" : "First, enter a theme above"}</h3>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
          {paths.map(([id, Icon, title, hint, color]) => <button key={id} type="button" disabled={query.trim().length < 2}
            onClick={() => choose(id)} className="flex min-h-24 w-full items-center gap-3 rounded-2xl border-2 border-slate-200 bg-white p-4 text-left text-slate-950 shadow-sm hover:border-sky-600 focus-visible:outline-sky-700 disabled:opacity-60">
            <span className={"shrink-0 rounded-xl p-3 " + color}><Icon aria-hidden size={26}/></span>
            <span className="min-w-0 flex-1"><strong className="block text-lg leading-tight">{title}</strong>
              <span className="mt-1 block text-base font-normal leading-snug text-slate-600">{hint}</span></span>
            <ChevronRight className="shrink-0 text-slate-500" aria-hidden size={20}/>
          </button>)}
        </div>
      </>}
      {guided && query.trim() && (["characters", "describe"] as const).map(mode =>
        <div key={mode} hidden={route !== mode}>
          <InvitationInspiration guided={mode} theme={query} castRef={mode === "characters" ? castPicker : undefined}
            onBack={home} onBusy={setCreating} onConfirmed={onConfirmed}/>
        </div>)}
      {guided && (route === "search" || route === "upload") && <button type="button" className="min-h-12 font-bold text-cyan-100" disabled={creating || !!busy} onClick={home}>← Back to choices</button>}
      {!guided && <p className="text-sm text-slate-200">Search for a picture or add one from your device.</p>}
      <div hidden={guided && route !== "upload"}>
      {uploadInput && !query.trim() && <p className="mt-2 font-bold text-cyan-100">Enter a theme above to use a picture.</p>}
      {uploadInput ? <div className="mt-3 rounded-xl border border-dashed border-cyan-300 p-4 text-white"
        onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (!busy) uploadInput.choose(event.dataTransfer.files[0]); }}>
        {!query.trim() ? <p>Enter your party theme above to continue.</p> : null}
        <input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp" onChange={event => { if (!busy) uploadInput.choose(event.target.files?.[0]); event.target.value = ""; }} />
        <button type="button" className={button} disabled={!!busy} onClick={() => picker.current?.click()}>{picture ? "Replace picture" : "+ Add picture"}</button>
        <p className="mt-2 text-sm">Drop or paste a JPG, PNG or WebP up to 4 MB.</p>
        {uploadInput.error ? <p role="alert" className="text-rose-200">{uploadInput.error}</p> : null}
        {picture ? <>
          <img key={picture.url} className="my-3 h-48 w-full rounded-lg bg-white object-contain" src={picture.url} alt={uploadInput.inspire ? "Design reference" : "Your invitation picture"} onError={() => { uploadInput.clear(); setError("This picture could not be opened."); }} />
          <div className="flex flex-wrap items-center gap-3">
            {uploadInput.inspire ? <>
              <span className="font-bold text-cyan-100">Reference picture</span>
              <button type="button" className="text-sm underline" onClick={() => { uploadInput.setInspire(false); setError(null); }}>Back to picture options</button>
            </> : <>
              <button type="button" className={button} disabled={!!busy} onClick={() => { uploadInput.setInspire(true); setError(null); }}>Use as inspiration</button>
              <button type="button" className="rounded-xl border border-white/60 px-4 py-3 text-sm font-bold disabled:opacity-50" disabled={!!busy || !query.trim()} onClick={() => void upload()}>Use this picture</button>
            </>}
            <button type="button" className="text-sm underline" disabled={!!busy} onClick={() => { uploadInput.clear(); setError(null); }}>Remove</button>
          </div>
          {uploadInput.inspire && !busy ? <InvitationInspiration onBusy={setCreating} key={picture.url} input={uploadInput} theme={query} onConfirmed={onConfirmed} /> : null}
        </> : null}
      </div> : null}
      </div>
      <div hidden={guided && route !== "search" && route !== "upload"}>
      {!picture && (!guided || route === "search") && (!result || !result.candidates.length) && !selected ? <button type="button" className={`${button} mt-3`} disabled={creating || Boolean(busy) || query.trim().length < 2} onClick={() => void search()}>{result ? "Search again" : "Search theme pictures"}</button> : null}
      <div aria-live="polite">
        {busy ? <p className="mt-3 text-sm font-bold text-cyan-100">{busy === "search" ? slow ? "Checking saved artwork and matching pictures. The first search after a break may take a minute or two." : "Finding matching themes and pictures…" : "Preparing your picture…"}</p> : null}
        {busy ? <button type="button" className="mt-2 text-sm font-bold text-cyan-200 underline" onClick={() => { sequence.current += 1; pending.current?.abort(); setBusy(null); setSlow(false); }}>Cancel {busy === "search" ? "search" : "confirmation"}</button> : null}
        {error ? <p role="alert" className="mt-3 text-sm text-rose-200">{error}</p> : null}
        {!picture && result ? <p className="mt-4 font-bold text-white">{selected ? "Is this the right character or theme?" : result.candidates.length ? "Which picture matches the theme you want? Select a picture to check it, or add details below." : guided ? "No matching picture found. Add details below or go back to try another option." : result.question}</p> : null}
      </div>
      {!picture && (!guided || route === "search") && <>
      {result?.interpretations?.length ? <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {result.interpretations.map(interpretation => <button type="button" key={interpretation}
          className={button} disabled={Boolean(busy)} onClick={() => void search(interpretation)}>{interpretation}</button>)}
      </div> : null}
      <div className={`mt-3 grid gap-3 ${selected ? "" : "sm:grid-cols-2"}`}>
        {shown.map(candidate => (
          <div key={candidate.id} className="overflow-hidden rounded-xl border border-white/20 bg-white text-slate-950">
            <button type="button" disabled={Boolean(busy) || broken.includes(candidate.id) || !loaded.includes(candidate.id)} className="w-full text-left disabled:cursor-not-allowed" onClick={() => { setSelected(candidate); setError(null); }} aria-label={`Check ${candidate.label}`}>
              <img src={candidate.imagePath ?? candidate.imageUrl} alt={candidate.label} referrerPolicy="no-referrer" className="h-52 w-full bg-slate-50 object-contain" onLoad={() => setLoaded(previous => previous.includes(candidate.id) ? previous : [...previous, candidate.id])} onError={() => setBroken(previous => previous.includes(candidate.id) ? previous : [...previous, candidate.id])} />
              <span className="block px-3 pt-3 font-bold">{candidate.label}</span>
              <span className="block px-3 pb-3 text-sm">{candidate.description}</span>
            </button>
            {broken.includes(candidate.id) ? <p className="px-3 pb-3 text-sm text-red-700">This picture could not load. Choose another match or refine the search.</p> : null}
            <a href={candidate.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-block px-3 pb-3 text-xs text-sky-800 underline">Picture source</a>
          </div>
        ))}
      </div>
      {selected ? (
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={button} disabled={Boolean(busy) || broken.includes(selected.id) || !loaded.includes(selected.id)} onClick={() => void confirm()}>{forScene ? "Accept this theme" : "Yes, this is correct — make invitations"}</button>
          <button type="button" disabled={Boolean(busy)} className="rounded-xl border border-white/30 px-4 py-3 text-sm font-bold text-white" onClick={reject}>No, help me find it</button>
        </div>
      ) : null}
      {visual && <div className="mt-3"><InvitationAssistant key={focusSource} bookingId={bookingId!} theme={query} src={focusSource} onPicture={!forScene && selected ? onConfirmed : undefined} onSearch={term=>void search(term)}/></div>}
      {!visual && (result || refinements.length || error) ? (
        <div className="mt-4">
          <label className="block text-sm font-bold text-white" htmlFor={detailId}>What should I look for in “{query}”?</label>
          <input onPaste={uploadInput?.paste} ref={detailInput} id={detailId} value={detail} maxLength={300} disabled={Boolean(busy)} onChange={event => setDetail(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (!busy && detail.trim()) void search(); } }} placeholder="Describe a character, object or color" className="mt-2 w-full rounded-xl bg-white px-3 py-3 text-slate-950" />
          <button type="button" className={`${button} mt-3`} disabled={creating || Boolean(busy) || !detail.trim()} onClick={() => void search()}>Search with these details</button>
        </div>
      ) : null}
          {refinements.length ? <p className="mt-2 text-xs text-slate-300">Details so far: {refinements.join(" · ")} <button type="button" disabled={creating || !!busy} className="underline" onClick={()=>{setRefinements([]); setResult(null); setSelected(null); setRejected([]);setError(null);}}>Clear details</button></p> : null}
      </>}
      </div>
    </section>
  );
}
