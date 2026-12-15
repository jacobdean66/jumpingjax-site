"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PartyInvitationCard, type PartyInvitationCardProps } from "./PartyInvitationCard";
import { FACILITY_INVITATION_VENUE as venue } from "@/lib/facility-parties/invitations/snapshot";
import { detailFields, detailKeys, type InvitationDetails } from "@/lib/facility-parties/invitations/details";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";

export function InvitationDetailsEditor({ bookingId, revision, ...card }: PartyInvitationCardProps & { bookingId: string; revision: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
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
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your edits.");
    } finally { setBusy(false); }
  }

  return <section className="my-5 rounded-2xl border border-sky-200 bg-white p-5 text-slate-950 print:hidden">
    <button type="button" aria-expanded={open} className="rounded-xl bg-sky-800 px-5 py-3 font-bold text-white" onClick={() => setOpen(!open)}>Edit invitation details</button>
    <p className="mt-2 text-sm text-slate-700">Changes appear on the invitation and shared link. The reservation and QR destination stay the same.</p>
    {open && <form className="mt-5 grid gap-6 lg:grid-cols-2" onSubmit={event => { event.preventDefault(); if (!busy) void save(); }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-3 sm:grid-cols-2">
        {detailKeys.map(key => <label key={key} className="text-sm font-bold">{detailFields[key][0]}
          <input className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 font-normal"
            value={details[key] ?? defaults[key]} maxLength={detailFields[key][1]}
            required={["childName","dateLabel","timeLabel","venueName","address"].includes(key)}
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
          <button type="button" onClick={() => { setDetails(card.snapshot.details ?? {}); setHeadline(card.snapshot.customHeadline ?? ""); setError(""); setOpen(false); }}>Cancel</button>
        </div>
        {error && <p role="alert" className="text-red-700 sm:col-span-2">{error}</p>}
      </fieldset>
      <div className="min-w-0">
        <h3 className="mb-2 font-bold">Invitation preview</h3>
        {card.snapshot.approvedPrint && <p className="mb-3 text-amber-900">Editing replaces the fixed print file with an editable layout. Restore defaults to use the original file.</p>}
        {needsPicture && <p className="mb-3 text-amber-900">Sample layout. Confirm a picture below before printing or sharing.</p>}
        <PartyInvitationCard {...card} {...details} snapshot={snapshot} layoutPreview />
      </div>
    </form>}
  </section>;
}
