"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { confirmedThemeSchema, type ThemeDesign } from "@/lib/facility-parties/invitations/theme-search";
import { readThemeResponse } from "@/lib/facility-parties/invitations/theme-response";
import { invitationSnapshotFromChoice } from "@/lib/facility-parties/invitations/snapshot";
import { InvitationThemeSearch } from "./InvitationThemeSearch";
import { PartyInvitationCard } from "./PartyInvitationCard";
import { useInvitationPicture } from "./useInvitationPicture";

// Only warm on entry. Leaving an idle editor open must never keep a GPU running.
let lastWarm = 0;
function warmOnEntry() {
  const now = Date.now();
  if (now - lastWarm < 60000) return;
  lastWarm = now;
  void fetch("/api/admin/facility/invitation-artwork/warm", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{}",
  }).catch(() => {});
}

const key = "jjx.invitation.artwork.v1";
const draft = z.object({
  theme: confirmedThemeSchema,
  sourceText: z.string().min(1).max(160),
  confirmationToken: z.string().min(1).max(18000),
});
const button = "min-h-11 rounded-xl bg-indigo-700 px-4 py-2 font-bold text-white disabled:opacity-50";

function readDrafts(): ThemeDesign[] {
  return z.array(draft).parse(JSON.parse(localStorage.getItem(key) ?? "[]"));
}

// Confirmations last one day. Reconfirm older artwork through the normal
// authenticated upload checks, using only the validated first-party image path.
async function reopen(item: ThemeDesign): Promise<ThemeDesign> {
  if (Date.now() - Date.parse(item.theme.confirmedAt) < 23 * 3600000) return item;
  const image = await fetch(item.theme.imagePath);
  if (!image.ok) throw Error("Couldn’t load the saved picture. Choose another picture.");
  const body = new FormData();
  body.set("theme", item.sourceText);
  body.set("confirmed", "true");
  body.set("picture", await image.blob(), "artwork.png");
  return draft.parse(await readThemeResponse(await fetch("/api/admin/facility/invitation-artwork", {method:"POST", body})));
}

export function ArtworkDrafts({ onUse }: { onUse?: (picture: ThemeDesign) => void }) {
  const [items, setItems] = useState<ThemeDesign[]>([]);
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<ThemeDesign | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const upload = useInvitationPicture();
  const choosingForParty = Boolean(onUse);
  useEffect(() => {
    if (choosingForParty) warmOnEntry();
  }, [choosingForParty]);
  useEffect(() => {
    function refresh() {
      try { setItems(readDrafts()); }
      catch { setError("Saved artwork is unavailable in this browser."); }
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  function update(item: ThemeDesign, remove = false) {
    try {
      const others = readDrafts().filter(d => d.theme.imagePath !== item.theme.imagePath);
      const next = remove ? others : [item, ...others];
      localStorage.setItem(key, JSON.stringify(next));
      setItems(next);
      setError("");
      if (!remove) setPreview(null);
    } catch { setError("Couldn’t update artwork. Check browser storage and try again."); }
  }

  async function choose(item: ThemeDesign) {
    if (!onUse) {
      setQuery(item.sourceText);
      setPreview(item);
      return;
    }
    setBusy(true);
    setError("");
    try { onUse(await reopen(item)); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn’t open artwork."); }
    finally { setBusy(false); }
  }

  if (onUse && !items.length && !error) return null;
  return <details className="my-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-slate-950" open={choosingForParty} onToggle={event => { if (!choosingForParty && event.currentTarget.open) warmOnEntry(); }}>
    <summary className="cursor-pointer py-2 font-bold text-indigo-900">
      {onUse ? "Use saved artwork" : "Start from scratch without a party"}
      {items.length > 0 && ` · ${items.length} saved`}
    </summary>
    <div className={!onUse && items.length ? "grid items-start gap-5 lg:grid-cols-2" : ""}>
    {!onUse && <div className="min-w-0">
      <p className="mb-3 text-sm">Choose artwork now. Add the name, date and time when you pick a party.</p>
      {preview ? <>
        <PartyInvitationCard key={preview.theme.imagePath} childName="Name" childAge="" dateLabel="Party date" timeLabel="Time"
          snapshot={invitationSnapshotFromChoice(preview.sourceText, 0, 0, "", preview.theme)} />
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className={button} onClick={() => update(preview)}>Save artwork in this browser</button>
          <button type="button" className="min-h-11 font-bold" onClick={() => setPreview(null)}>Change artwork</button>
        </div>
      </> : <>
        <label className="block font-bold">Invitation theme
          <input className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 font-normal" maxLength={160}
            placeholder="For example, space rockets" value={query} onPaste={upload.paste} onChange={e => setQuery(e.target.value)} />
        </label>
        <InvitationThemeSearch standalone key={query} query={query} design={null} uploadInput={upload} onClear={() => setPreview(null)} onConfirmed={setPreview} />
      </>}
    </div>}
    <div className="min-w-0">
    {error && <p role="alert" className="py-2 text-red-800">{error}</p>}
    {!!items.length && <>
      <p className="mt-4 text-sm font-semibold">Saved in this browser. {onUse ? "Choose a picture to preview it on this invitation." : "Choose Change artwork or New version on a party below to use it."}</p>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {items.map(item => <div key={item.theme.imagePath} className="rounded-xl bg-white p-2 text-center">
          <button type="button" disabled={busy} className="w-full font-bold break-words text-indigo-900" onClick={() => void choose(item)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="mb-2 h-24 w-full object-contain" src={item.theme.imagePath} alt="" />
            {item.sourceText}
          </button>
          {!onUse && <div className="flex flex-wrap justify-center gap-x-3">
            <a className="inline-flex min-h-11 items-center text-sm font-bold text-indigo-900 underline" href={item.theme.imagePath} download={item.sourceText + ".png"}>Download PNG</a>
            <button type="button" className="min-h-11 text-sm underline" onClick={() => {
            if (confirm("Remove this artwork from this browser? Saved invitations won’t change.")) update(item, true);
          }}>Remove</button></div>}
        </div>)}
      </div>
      {busy && <p role="status">Opening artwork…</p>}
    </>}
    </div>
    </div>
  </details>;
}
