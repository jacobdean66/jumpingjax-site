"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PartyInvitationCard, type PartyInvitationCardProps } from "./PartyInvitationCard";
import { FACILITY_INVITATION_VENUE as venue } from "@/lib/facility-parties/invitations/snapshot";
import { detailFields, detailKeys, type InvitationDetails } from "@/lib/facility-parties/invitations/details";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";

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
      panel.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }

  return <OpenEditor.Provider value={showEditor}>
    <section ref={panel} id="invitation-details" className="my-5 scroll-mt-4 rounded-2xl border border-sky-200 bg-white p-5 text-slate-950 print:hidden">
      <button type="button" aria-expanded={open} className="rounded-xl bg-sky-800 px-5 py-3 font-bold text-white" onClick={() => { setVisited(true); setOpen(!open); setSaved(false); }}>{open ? "Hide invitation details" : "Edit invitation details"}</button>
      {saved && <p role="status" className="mt-3 font-bold text-emerald-800">Invitation details saved.</p>}
      <p className="mt-2 text-sm text-slate-700">Edit the name, age, date, time, venue, RSVP and wording here. The reservation and QR destination stay the same.</p>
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
  const defaults = {
    childName: card.childName, childAge: card.childAge, dateLabel: card.dateLabel, timeLabel: card.timeLabel,
    customerPhone: card.customerPhone ?? "", contactLabel: "Party contact", venueName: venue.name,
    address: venue.address, venuePhone: card.snapshot.confirmedTheme ? "" : venue.phone,
    greeting: "You’re invited", ageLine: "", qrCaption: "Scan to check in as soon as you know you’re coming.",
  };
  const snapshot = { ...card.snapshot, details, customHeadline, approvedPrint: undefined };
  const needsPicture = invitationNeedsArtworkConfirmation(snapshot);

  async function save() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/facility/${bookingId}/invitation`, {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision, details, customHeadline }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      onClose(true);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your edits.");
    } finally { setBusy(false); }
  }

  return <form className="mt-5 grid gap-6 lg:grid-cols-2" onSubmit={event => { event.preventDefault(); if (!busy) void save(); }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {detailKeys.map(key => <label key={key} className="text-sm font-bold">{detailFields[key][0]}
          <input className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 font-normal"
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
          <input className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 font-normal" value={customHeadline} maxLength={100} onChange={event => setHeadline(event.target.value)} placeholder="Automatic • Use {name} and {age} for party details" />
        </label>
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <button type="submit" className="rounded-xl bg-sky-800 px-4 py-3 font-bold text-white">{busy ? "Saving…" : "Save invitation details"}</button>
          <button type="button" className="font-bold text-sky-800 underline" onClick={() => { setDetails({}); setHeadline(""); }}>Restore booking defaults</button>
          <button type="button" onClick={() => { setDetails(card.snapshot.details ?? {}); setHeadline(card.snapshot.customHeadline ?? ""); setError(""); onClose(false); }}>Cancel</button>
        </div>
        {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
      </fieldset>
      <div className="min-w-0">
        <h3 className="mb-2 font-bold">Invitation preview</h3>
        {card.snapshot.approvedPrint && <p className="mb-3 text-amber-900">Editing replaces the fixed print file with an editable layout. Restore defaults to use the original file.</p>}
        {needsPicture && <p className="mb-3 text-amber-900">Sample layout. Confirm a picture below before printing or sharing.</p>}
        <PartyInvitationCard {...card} {...details} snapshot={snapshot} layoutPreview />
      </div>
    </form>;
}
