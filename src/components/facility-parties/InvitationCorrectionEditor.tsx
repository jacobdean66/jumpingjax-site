"use client";
import { revealInvitationControl } from "./reveal-invitation-control";
import {InvitationCommandBar} from "./InvitationCommandBar";
import {wantsCardEdit} from "@/lib/facility-parties/invitations/command";
import { InvitationAssistant,type AskHandle } from "./InvitationAssistant";
import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useInvitationPicture, pictureReference } from "./useInvitationPicture";
import { InvitationThemeSearch } from "./InvitationThemeSearch";
import { PartyInvitationCard, type PartyInvitationCardProps } from "./PartyInvitationCard";
import type { ThemeDesign } from "@/lib/facility-parties/invitations/theme-search";
import { invitationSnapshotFromChoice } from "@/lib/facility-parties/invitations/snapshot";
import type { InvitationCorrectionPlan } from "@/lib/facility-parties/invitations/correction";

export function InvitationCorrectionEditor({ bookingId, savedRevision,selection,original, initialRequest = "", onInspire, onPicture, artwork, artworkLabel, ...card }: PartyInvitationCardProps & { savedRevision:string;selection?:ThemeDesign|null;original?:PartyInvitationCardProps; bookingId: string; initialRequest?: string; artwork?: string; artworkLabel?: string; onPicture?: (design: ThemeDesign) => void; onInspire: (file: File, description: string) => void }) {
  const router = useRouter();
  const upload = useInvitationPicture();
  const reference = useInvitationPicture();
  const [message, setMessage] = useState(initialRequest);
  const [plan, setPlan] = useState<InvitationCorrectionPlan | null>(null);
  const [headline, setHeadline] = useState(card.snapshot.customHeadline ?? "");
  const [optionIndex, setOptionIndex] = useState(card.snapshot.optionIndex);
  const [design, setDesign] = useState<ThemeDesign | null>(null);
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const candidate=useRef<HTMLDivElement>(null);
  const [suggested, setSuggested] = useState(false);
  const commands=useRef<AskHandle>(null);
  const field=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    function suggest(e:Event){
      const detail=(e as CustomEvent).detail;
      if (detail?.id !== bookingId || typeof detail.text !== "string" || !field.current || busy) return;
      e.preventDefault();
      if (message.trim() && message !== detail.text && !suggested &&
          !confirm("Replace your current request with this suggestion?")) return;
      setMessage(detail.text.slice(0, 800));
      setSuggested(true);
      setPlan(null);
      setError("");
      setSaved(false);
      revealInvitationControl(field.current);
    }
    window.addEventListener("invitation-suggestion",suggest);
    return ()=>window.removeEventListener("invitation-suggestion",suggest);
  },[bookingId,busy,message,suggested]);
  const lock = useRef(false);
  async function request(save: boolean) {
    if (lock.current||busy) return;
    if(!save&&commands.current&&!reference.picture&&wantsCardEdit(message)){
      setPlan(null);setError("");setSaved(false);setSuggested(false);
      field.current?.blur();
      document.getElementById("invitation-command-"+bookingId)?.scrollIntoView({block:"start"});
      await commands.current.ask(message.trim());
      return;
    }
    lock.current = true; setSuggested(false); setBusy(true); setError(""); setSaved(false);
    try {
      if(save){
        const {beforeApproval}=await import("./measure");
        await beforeApproval(candidate.current,{...card,snapshot:preview},original??card);
      }
      const source = reference.picture?.url ?? artwork;
      const image = !save && source ? await pictureReference(source) : undefined;
      const response = await fetch(`/api/admin/facility/${encodeURIComponent(bookingId)}/invitation/correction`, { method: save ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(save ? { baseRevision: revision, headline, optionIndex, sourceText: design?.sourceText ?? card.snapshot.sourceText, ...(design ? { confirmationToken: design.confirmationToken } : {}) } : { message: message.trim() || "Use this picture as the invitation artwork.", image }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The correction is unavailable. Please try again.");
      if (save) { setPlan(null); reference.clear(); upload.clear(); setSaved(true); router.refresh(); }
      else {
        upload.clear();
        if (reference.picture) {
          upload.choose(reference.picture.file);
          upload.setDescription(message);
        }
        setPlan(body.plan); setRevision(body.baseRevision); setDesign(null);
        setHeadline(body.plan.headline ?? card.snapshot.customHeadline ?? "");
        setOptionIndex(body.plan.optionIndex ?? card.snapshot.optionIndex);
        setQuery(body.plan.artworkQuery ?? card.snapshot.sourceText);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Please try again."); }
    finally { setBusy(false); lock.current = false; }
  }
  const preview = { ...invitationSnapshotFromChoice(design?.sourceText ?? card.snapshot.sourceText, optionIndex, 0, card.snapshot.colorHint, design?.theme ?? card.snapshot.confirmedTheme), details: card.snapshot.details, design:card.snapshot.design, customHeadline: headline };
  const pictureReady = Boolean(design || (!upload.picture && !plan?.artworkQuery && card.snapshot.confirmedTheme));
  const changed = headline !== (card.snapshot.customHeadline ?? "") || optionIndex !== card.snapshot.optionIndex || Boolean(design);
  return <section className="pb-5 print:hidden" aria-label="Invitation Agent corrections">
    <div id={"invitation-command-"+bookingId} className="scroll-mt-20">
    {artwork&&(selection||card.snapshot.confirmedTheme)?
      <InvitationCommandBar key={artwork} askRef={commands} card={card} original={original??card} bookingId={bookingId} theme={artworkLabel||selection?.sourceText||card.snapshot.sourceText} artwork={artwork} revision={savedRevision} selection={selection} onBusy={setBusy}/>:
      <InvitationAssistant onPicture={onPicture} key={artwork} bookingId={bookingId} theme={artworkLabel || card.snapshot.sourceText} src={artwork} />}
    </div>
    <details open={Boolean(initialRequest)}><summary className="cursor-pointer py-3 font-bold">Request wording, layout or artwork changes</summary>
    <a className="mt-3 inline-block font-bold text-sky-800 underline" href="#create-invitation">Add a picture or screenshot</a>
    {suggested && <p role="status" className="mt-3 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-950">Suggestion ready. Edit it or tap <strong>Ask Invitation Agent</strong> to review a proposed change.</p>}
    <label className="mt-4 block font-bold text-slate-900">What should change?<textarea ref={field} className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal" maxLength={800} rows={3} value={message} disabled={busy} onPaste={event => {
      if (reference.paste(event)) { setSuggested(false); setPlan(null); setDesign(null); setError(""); setSaved(false); }
    }} onChange={event => { setSuggested(false); setMessage(event.target.value); setPlan(null); setError(""); }} placeholder={'For example: Make the message friendlier, try the banner layout, and find a dinosaur picture.'} /></label>
    <p className="text-sm text-slate-600">Paste a picture here with Ctrl+V, ⌘V or Paste. The agent will see it when you ask.</p>
    {reference.error ? <p role="alert" className="text-rose-800">{reference.error}</p> : null}
    {reference.picture ? <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-slate-100 p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={reference.picture.url} alt="Pasted reference" className="h-28 w-32 object-contain" />
      <button type="button" className="rounded-xl bg-sky-800 px-4 py-3 font-bold text-white" disabled={busy} onClick={() => reference.picture && onInspire(reference.picture.file, message)}>Use as inspiration</button>
      <button type="button" disabled={busy} className="font-bold text-sky-800 underline" onClick={() => { reference.clear(); upload.clear(); setPlan(null); }}>Remove picture</button>
    </div> : null}
    {artwork&&wantsCardEdit(message)&&!reference.picture&&<p className="mt-2 text-xs">Picture changes may generate a new image. You’ll see a preview before saving.</p>}
    <button type="button" disabled={busy || (message.trim().length < 3 && !(reference.picture && !message.trim()))} onClick={() => void request(false)} className="mt-3 rounded-xl bg-indigo-800 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? "Working…" : "Ask Invitation Agent"}</button>
    {plan ? <div className="mt-5 space-y-4">
      <p className="whitespace-pre-wrap text-base leading-7 text-slate-800">{plan.explanation}</p>
      <label className="block font-bold">Invitation message<input className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal" value={headline} maxLength={100} disabled={busy} onChange={event => setHeadline(event.target.value)} placeholder="Leave blank to use the standard wording" /><span className="text-sm font-normal text-slate-600">Use {"{name}"} or {"{age}"} for the party’s saved details.</span></label>
      <label className="block font-bold">Layout<select className="ml-3 rounded-lg border border-slate-300 p-2" value={optionIndex} disabled={busy} onChange={event => setOptionIndex(Number(event.target.value))}>{["Spotlight", "Portrait", "Banner"].map((label, index) => <option key={label} value={index}>{label}</option>)}</select></label>
      {reference.picture || plan.artworkQuery || !card.snapshot.confirmedTheme ? <div><label className="block font-bold">Find the right picture<input className="mt-2 w-full rounded-xl border border-slate-300 p-3 font-normal" value={query} onPaste={event => { if (upload.paste(event)) setDesign(null); }} disabled={busy} maxLength={160} onChange={event => { setQuery(event.target.value); setDesign(null); }} /></label><InvitationThemeSearch uploadInput={upload} bookingId={bookingId} reference={artwork} key={query} query={query} design={design} onConfirmed={next => { setDesign(next); onPicture?.(next); }} onClear={() => setDesign(null)} /></div> : null}
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 font-semibold text-amber-900">Layout previews only. Any unconfirmed picture is a generic sample; confirm a matching picture before saving, printing, or sending.</p>
      <div className="grid gap-5 lg:grid-cols-2"><div><h3 className="mb-2 font-bold">Saved invitation</h3><PartyInvitationCard {...card} layoutPreview /></div><div ref={candidate}><h3 className="mb-2 font-bold">Correction preview</h3><PartyInvitationCard {...card} snapshot={preview} layoutPreview /></div></div>
      {!pictureReady ? <p className="font-semibold text-amber-800">Confirm the right picture above before saving the correction.</p> : null}
      <button type="button" disabled={busy || !pictureReady || !changed} onClick={() => void request(true)} className="rounded-xl bg-sky-800 px-5 py-3 font-bold text-white disabled:opacity-50">Approve and save correction</button>
      <p className="text-sm text-slate-600">Saving updates this invitation. It does not send messages or print anything.</p>
    </div> : null}
    {saved ? <p role="status" className="mt-3 font-semibold text-emerald-800">Your invitation correction was saved.</p> : null}
    {error ? <p role="alert" className="mt-3 font-semibold text-rose-800">{error}</p> : null}
    </details>
  </section>;
}
