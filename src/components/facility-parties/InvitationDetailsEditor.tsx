"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PartyInvitationCard, type PartyInvitationCardProps } from "./PartyInvitationCard";
import { FACILITY_INVITATION_VENUE as venue } from "@/lib/facility-parties/invitations/snapshot";
import { defaultDesign, type InvitationDesign, type DetailKey, detailFields, detailKeys, type InvitationDetails } from "@/lib/facility-parties/invitations/details";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";

const Studio=dynamic(()=>import("./studio/Studio"),{ssr:false});
const OpenEditor = createContext<(() => void) | null>(null);

export function EditInvitationButton() {
  const edit = useContext(OpenEditor);
  return edit ? <button type="button" className="rounded-full bg-sky-800 px-4 py-2 text-sm font-bold text-white print:hidden" onClick={edit}>Edit invitation details</button> : null;
}

type EditorProps = PartyInvitationCardProps & { bookingId: string; revision: string };

export function InvitationDetailsEditor({ initiallyOpen, children, ...props }: EditorProps & { initiallyOpen?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(Boolean(initiallyOpen));
  const [saved, setSaved] = useState(false);
  const [visited, setVisited] = useState(Boolean(initiallyOpen));
  const panel = useRef<HTMLElement>(null);

  function showEditor() {
    setVisited(true);
    setOpen(true);
    setSaved(false);
    requestAnimationFrame(() => {
      panel.current?.scrollIntoView({ block: "start" });
      panel.current?.querySelector("button")?.focus({ preventScroll: true });
    });
  }

  return <OpenEditor.Provider value={showEditor}>
    <section ref={panel} id="invitation-details" className="my-5 scroll-mt-4 rounded-2xl border border-sky-200 bg-white p-5 text-slate-950 print:hidden">
      <Studio key={props.revision} {...props} />
      <button type="button" aria-expanded={open} className="rounded-xl bg-sky-800 px-5 py-3 font-bold text-white" onClick={() => { setVisited(true); setOpen(!open); setSaved(false); }}>{open ? "Hide invitation details" : "Edit invitation details"}</button>
      {saved && <p role="status" className="mt-3 font-bold text-emerald-800">Invitation details saved.</p>}
      <p className="mt-2 text-sm text-slate-700">Changes here leave the reservation and QR destination unchanged.</p>
      {visited && <div hidden={!open}>
        <DetailsForm key={props.revision} {...props} onClose={success => {
          setSaved(success);
          setOpen(false);
          panel.current?.scrollIntoView({ block: "start" });
        }} />
      </div>}
    </section>
    {children}
  </OpenEditor.Provider>;
}

function DetailsForm({ bookingId, revision, onClose, ...card }: EditorProps & { onClose: (success: boolean) => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [details, setDetails] = useState<InvitationDetails>(card.snapshot.details ?? {});
  const [customHeadline, setHeadline] = useState(card.snapshot.customHeadline ?? "");
  const [design, setDesign] = useState(card.snapshot.design);
  const look = design ?? defaultDesign;
  const inputs = useRef(new Map<string, HTMLInputElement>());
  function editField(key: DetailKey | "headline") {
    const input = inputs.current.get(key);
    input?.focus({ preventScroll: true });
    input?.select();
    input?.scrollIntoView({ block: "center" });
  }
  const defaults = {
    childName: card.childName, childAge: card.childAge, dateLabel: card.dateLabel, timeLabel: card.timeLabel,
    customerPhone: card.customerPhone ?? "", contactLabel: "Party contact", venueName: venue.name,
    address: venue.address, venuePhone: card.snapshot.confirmedTheme ? "" : venue.phone,
    greeting: "You’re invited", ageLine: "", qrCaption: "Scan to check in as soon as you know you’re coming.",
  };
  const snapshot = { ...card.snapshot, design, details, customHeadline, approvedPrint: undefined };
  const needsPicture = invitationNeedsArtworkConfirmation(snapshot);

  async function save() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/facility/${bookingId}/invitation`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision, details, customHeadline, design: design ?? (card.snapshot.design ? null : undefined) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      onClose(true);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your edits.");
    } finally { setBusy(false); }
  }

  return <form className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-2" onSubmit={event => { event.preventDefault(); if (!busy) void save(); }}>
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {detailKeys.map(key => <label key={key} className="text-sm font-bold">{detailFields[key][0]}
          <input ref={input => { if (input) inputs.current.set(key, input); else inputs.current.delete(key); }} className="mt-1 w-full text-base rounded-lg border border-slate-300 p-2.5 font-normal"
            value={details[key] ?? defaults[key]} maxLength={detailFields[key][1]}
            required={Boolean(defaults[key]) && ["childName","dateLabel","timeLabel","venueName","address"].includes(key)}
            placeholder={key === "ageLine" ? "Automatic, e.g. is turning {age}!" : "Optional"}
            onChange={event => {
              const next = { ...details, [key]: event.target.value };
              if (event.target.value === defaults[key]) delete next[key];
              setDetails(next);
            }} />
        </label>)}
        <label className="text-sm font-bold sm:col-span-2">Headline
          <input ref={input => { if (input) inputs.current.set("headline", input); else inputs.current.delete("headline"); }} className="mt-1 w-full text-base rounded-lg border border-slate-300 p-2.5 font-normal" value={customHeadline} maxLength={100} onChange={event => setHeadline(event.target.value)} placeholder="Automatic • Use {name} and {age} for party details" />
        </label>
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <button type="submit" className="rounded-xl bg-sky-800 px-4 py-3 font-bold text-white">{busy ? "Saving…" : "Save invitation details"}</button>
          <button type="button" className="font-bold text-sky-800 underline" onClick={() => { setDesign(undefined); setDetails({}); setHeadline(""); }}>Restore booking defaults</button>
          <button type="button" onClick={() => { setDesign(card.snapshot.design); setDetails(card.snapshot.details ?? {}); setHeadline(card.snapshot.customHeadline ?? ""); setError(""); onClose(false); }}>Cancel</button>
        </div>
        {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
      </fieldset>
      <fieldset disabled={busy} className="order-first min-w-0 lg:sticky lg:top-4 lg:order-last">
        <h3 className="mb-2 font-bold">Invitation preview</h3>
        {!snapshot.studio && (needsPicture || snapshot.confirmedTheme) && <p className="mb-3 text-sm text-slate-700">Tap underlined text to edit it. Save your changes before choosing another picture.</p>}
        {card.snapshot.approvedPrint && <p className="mb-3 text-amber-900">Editing replaces the fixed print file with an editable layout. Restore defaults to use the original file.</p>}
        {needsPicture && <p className="mb-3 text-amber-900">Sample only. Choose and confirm a picture before printing or sharing.</p>}
        {!snapshot.studio && (needsPicture || snapshot.confirmedTheme) && <div className="mb-3 flex flex-wrap items-center gap-3 text-sm font-bold">
          <label>Title font
            <select className="ml-2 rounded-lg border p-2 text-base" value={look.font} onChange={e => setDesign({ ...look, font: e.target.value as InvitationDesign["font"] })}>
              <option value="inherit">Modern</option><option value="serif">Classic</option><option value="monospace">Typewriter</option>
            </select>
          </label>
          <label className="flex items-center gap-2">Color<input type="color" value={look.color} onChange={e => setDesign({ ...look, color: e.target.value })} /></label>
          {design && <button type="button" className="text-sky-800 underline" onClick={() => setDesign(undefined)}>Reset design</button>}
        </div>}
        <PartyInvitationCard {...card} {...details} snapshot={snapshot} layoutPreview onEditField={editField}
          onPan={needsPicture ? undefined : (x,y) => setDesign({ ...look, x, y })} />
        {!snapshot.studio && snapshot.confirmedTheme && !needsPicture && <div className="mt-3 grid gap-2 text-sm">
          <label className="grid gap-1 font-bold">Picture zoom {look.zoom}%
            <input type="range" min="100" max="300" value={look.zoom} onChange={e => setDesign({ ...look, zoom: Number(e.target.value) })} />
          </label>
          {look.zoom > 100 ? <>
            <p>Drag the picture to position it.</p>
            <details><summary>Adjust position with sliders</summary>
              {(["x","y"] as const).map(axis => <label key={axis} className="grid">{axis === "x" ? "Horizontal" : "Vertical"}
                <input type="range" min="-100" max="100" value={look[axis]} onChange={e => setDesign({ ...look, [axis]: Number(e.target.value) })} />
              </label>)}
            </details>
          </> : <p>Zoom in to drag the picture inside its frame.</p>}
        </div>}
      </fieldset>
    </form>;
}
