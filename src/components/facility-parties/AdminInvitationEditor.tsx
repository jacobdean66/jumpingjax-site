"use client";

import { useState } from "react";
import { EditInvitationButton } from "./InvitationDetailsEditor";
import { useRouter } from "next/navigation";
import { pictureReference, useInvitationPicture } from "./useInvitationPicture";
import { InvitationThemeSearch } from "./InvitationThemeSearch";
import { InvitationCorrectionEditor } from "./InvitationCorrectionEditor";
import { PartyInvitationCard } from "./PartyInvitationCard";
import type { ThemeDesign } from "@/lib/facility-parties/invitations/theme-search";
import { invitationSnapshotFromChoice, type InvitationSnapshot } from "@/lib/facility-parties/invitations/snapshot";

export function AdminInvitationEditor(props: {
  snapshot: InvitationSnapshot; bookingId: string; themeText: string; childName: string; childAge: string;
  initialRequest?: string;
  customerPhone: string; dateLabel: string; timeLabel: string; waiverUrl: string;
}) {
  const router = useRouter();
  const upload = useInvitationPicture();
  const [query, setQuery] = useState(props.themeText);
  const [design, setDesign] = useState<ThemeDesign | null>(null);
  const [optionIndex, setOptionIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loadingPicture, setLoadingPicture] = useState(false);
  const savedPicture = props.snapshot.confirmedTheme?.imagePath;

  function inspire(file: File, description: string) {
    if (!upload.choose(file)) return;
    setDesign(null); setSaved(false); setError("");
    upload.setInspire(true);
    upload.setDescription(description);
    document.getElementById("create-invitation")?.scrollIntoView({ block: "start" });
  }
  async function reusePicture() {
    if (!savedPicture || loadingPicture) return;
    setLoadingPicture(true);
    setError("");
    try {
      const jpeg = await pictureReference(savedPicture);
      const bytes = Uint8Array.from(atob(jpeg.split(",")[1]), c => c.charCodeAt(0));
      inspire(new File([bytes], "saved-reference.jpg", { type: "image/jpeg" }), "");
    } catch {
      setError("Couldn’t open the saved artwork. Paste or upload a reference picture instead.");
    } finally {
      setLoadingPicture(false);
    }
  }
  async function save() {
    if (!design || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/admin/facility/${encodeURIComponent(props.bookingId)}/invitation`, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceText: design.sourceText, confirmationToken: design.confirmationToken, optionIndex }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The invitation could not be saved. Please retry.");
      router.refresh(); setDesign(null); upload.clear(); setSaved(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The invitation could not be saved."); }
    finally { setBusy(false); }
  }
  return <>
  <InvitationCorrectionEditor {...props} key={props.initialRequest} onInspire={inspire} />
  <section id="create-invitation" className="my-6 rounded-2xl border border-slate-200 bg-white p-5 print:hidden" aria-label="Create party invitations">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-black text-slate-950">Create or change party invitations</h2>
      <EditInvitationButton />
    </div>
    <p className="mt-2 text-slate-700">Enter your theme, then paste or upload a picture. Use it as inspiration for new artwork or put it directly on the invitation.</p>
    {savedPicture && !upload.picture && !design && <button type="button" disabled={loadingPicture || busy}
      className="mt-3 font-bold text-sky-800 underline" onClick={() => void reusePicture()}>
      {loadingPicture ? "Opening saved picture…" : "Use saved picture as inspiration"}
    </button>}
    {saved && !upload.picture && !design && <p role="status" className="mt-3 font-bold text-emerald-800">Invitation saved to this party.</p>}
    <label className="mt-4 block font-bold text-slate-900" htmlFor="admin-invitation-theme">Party theme</label>
    <input id="admin-invitation-theme" className="mt-2 w-full rounded-xl border border-slate-300 p-3 text-slate-950" maxLength={160} value={query} onPaste={event => { if (upload.paste(event)) setDesign(null); }} disabled={busy} onChange={event => { setQuery(event.target.value); setDesign(null); setError(""); setSaved(false); }} />
    {!loadingPicture && <InvitationThemeSearch uploadInput={upload} key={query} query={query} design={design} onConfirmed={next => { setDesign(next); setOptionIndex(0); }} onClear={() => setDesign(null)} />}
    {design ? <>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {["Spotlight", "Portrait", "Banner"].map((label, index) => <div key={label} className="min-w-0">
          <label className="mb-2 flex items-center gap-2 font-bold text-slate-950"><input type="radio" name="invitation-layout" checked={optionIndex === index} disabled={busy} onChange={() => setOptionIndex(index)} />{label}</label>
          <PartyInvitationCard {...props} snapshot={{ ...invitationSnapshotFromChoice(design.sourceText, index, 0, "", design.theme), design: props.snapshot?.design, details: props.snapshot?.details, customHeadline: props.snapshot?.customHeadline }} />
        </div>)}
      </div>
      <button type="button" onClick={() => void save()} disabled={busy} className="mt-4 rounded-xl bg-sky-700 px-5 py-3 font-black text-white disabled:opacity-50">{busy ? "Saving invitation…" : "Save invitations to this party"}</button>
    </> : null}
    {error ? <p role="alert" className="mt-3 font-bold text-red-700">{error}</p> : null}
  </section>
  </>;
}
