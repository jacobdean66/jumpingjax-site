"use client";

import { ArtworkDrafts } from "@/components/facility-parties/ArtworkDrafts";
import { MemoriesSwitch } from "@/components/facility-parties/PartyMemories";
import { useState,useRef } from "react";
import { ImageIcon, Sparkles, ChevronDown } from "lucide-react";
import dynamic from "next/dynamic";
import { InvitationDetailsEditor } from "./InvitationDetailsEditor";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import { useRouter } from "next/navigation";
import { pictureReference, useInvitationPicture } from "./useInvitationPicture";
import { InvitationThemeSearch } from "./InvitationThemeSearch";
import {library,type SavedDesign} from "./studio/DesignLibrary";
import { InvitationScenes } from "./InvitationScenes";
import { InvitationCorrectionEditor } from "./InvitationCorrectionEditor";
import { PartyInvitationCard } from "./PartyInvitationCard";
import type { ThemeDesign } from "@/lib/facility-parties/invitations/theme-search";
import {
  invitationSnapshotFromChoice,
  type InvitationSnapshot,
} from "@/lib/facility-parties/invitations/snapshot";

const Studio = dynamic(() => import("./studio/Studio"), {
  ssr: false,
  loading: ({ error, retry }) => error
    ? <button type="button" className="min-h-12 font-bold text-sky-900 underline" onClick={retry}>Designer failed to load. Try again</button>
    : <p role="status" className="py-3">Loading invitation designer…</p>,
});

export function AdminInvitationEditor(props: {
  snapshot: InvitationSnapshot;
  backPreview: import("./BackDialog").BackPreview;
  bookingId: string;
  themeText: string;
  childName: string;
  childAge: string;
  initialRequest?: string;
  revision: string;
  initiallyOpen?: boolean;
  startSearch?: boolean;
  newVersion?: boolean;
  artworkOnly?: boolean;
  customerPhone: string;
  dateLabel: string;
  timeLabel: string;
  waiverUrl: string;
}) {
  const router = useRouter();
  const upload = useInvitationPicture();
  const [fresh, setFresh] = useState(Boolean(props.newVersion));
  const [query, setQuery] = useState(fresh ? "" : props.themeText);
  const [design, setDesign] = useState<ThemeDesign | null>(null);
  const [optionIndex, setOptionIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [loadingPicture, setLoadingPicture] = useState(false);
  const preview=useRef<HTMLDivElement>(null);
  const display = { ...props, ...props.snapshot.details };
  const needsPicture = invitationNeedsArtworkConfirmation(props.snapshot);
  const [changingPicture, setSearching] = useState(Boolean(props.startSearch));
  const keepStandard = props.artworkOnly && !props.snapshot.studio;
  const searching = needsPicture || changingPicture;
  const savedPicture = fresh ? undefined : props.snapshot.confirmedTheme?.imagePath;
  const [reference, setReference] = useState<{path:string;label:string}>();
  const [restored,restore]=useState<SavedDesign>();
  const currentArt = reference?.path ?? design?.theme.imagePath ?? savedPicture;

  function inspire(file: File, description: string) {
    if (!upload.choose(file)) return;
    setSearching(true);
    setDesign(null);
    setSaved(false);
    setError("");
    upload.setInspire(true);
    upload.setDescription(description);
    requestAnimationFrame(() =>
      document
        .getElementById("create-invitation")
        ?.scrollIntoView({ block: "start" }),
    );
  }
  async function reusePicture() {
    if (!savedPicture || loadingPicture) return;
    setLoadingPicture(true);
    setError("");
    try {
      const jpeg = await pictureReference(savedPicture);
      const bytes = Uint8Array.from(atob(jpeg.split(",")[1]), (c) =>
        c.charCodeAt(0),
      );
      inspire(
        new File([bytes], "saved-reference.jpg", { type: "image/jpeg" }),
        "",
      );
    } catch {
      setError(
        "Couldn’t open the saved artwork. Paste or upload a reference picture instead.",
      );
    } finally {
      setLoadingPicture(false);
    }
  }
  const standard=design?{
                  ...invitationSnapshotFromChoice(
                    design.sourceText,
                    optionIndex,
                    0,
                    "",
                    design.theme,
                  ),
                  design: props.snapshot.design,
                  details: props.snapshot.details,
                  customHeadline: props.snapshot.customHeadline,
}:null;
  async function save() {
    if (!design || !standard || busy) return;
    setBusy(true);
    setError("");
    try {
      const {beforeApproval}=await import("./measure");
      await beforeApproval(preview.current,{...display,snapshot:standard},props);
      const response = await fetch(
        `/api/admin/facility/${encodeURIComponent(props.bookingId)}/invitation`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sourceText: design.sourceText,
            confirmationToken: design.confirmationToken,
            expectedRevision: props.revision,
            optionIndex,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "The invitation could not be saved. Please retry.",
        );
      finish();
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The invitation could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  function confirmPicture(next: ThemeDesign) {
    void library(props.bookingId,{action:"store",kind:"theme",picture:next}).catch(()=>setError("Library backup failed. Save in the designer."));
    setReference({path:next.theme.imagePath,label:next.theme.label});
    setDesign(next);
    setOptionIndex(keepStandard ? props.snapshot.optionIndex : 0);
    setSaved(false);
    setError("");
  }

  function finish() {
    setFresh(false);
    setReference(undefined);
    setDesign(null);
    upload.clear();
    setSaved(true);
    setSearching(false);
  }

  return (
    <div className="invite-workspace print:hidden">
      <h2 className="text-xl font-black text-slate-950">Edit invitation</h2>
      <p className="mt-1 mb-3 text-slate-700">Choose what to change. You can edit the wording before choosing a picture.</p>
      <InvitationDetailsEditor
        {...props}
        snapshot={
          design
            ? {
                ...props.snapshot,
                sourceText: design.sourceText,
                confirmedTheme: design.theme,
                approvedPrint: undefined,
                optionIndex,
              }
            : props.snapshot
        }
      />
      <details
        className="my-2 rounded-xl border border-sky-300 bg-sky-50 px-3"
        open={Boolean(props.initialRequest)}
      >
        <summary className="flex cursor-pointer items-center gap-2 py-4 font-bold text-slate-900">
          <Sparkles size={18} aria-hidden className="text-indigo-700" />
          Ask the Invitation Agent
          <ChevronDown className="ml-auto" size={18} aria-hidden />
        </summary>
        <InvitationCorrectionEditor
          {...display}
          original={props}
          selection={design}
          savedRevision={props.revision}
          key={props.revision+props.initialRequest}
          onInspire={inspire}
          onPicture={confirmPicture}
          artwork={currentArt}
          artworkLabel={reference?.label ?? design?.theme.label ?? query}
        />
      </details>
      <Studio
        autoOpen={!keepStandard}
        key={props.revision + (fresh ? "-new" : "")}
        {...display}
        snapshot={fresh ? { ...props.snapshot, studio: undefined, confirmedTheme: undefined, approvedPrint: undefined, sourceText: "" } : props.snapshot}
        selection={design}
        optionIndex={optionIndex}
        onSaved={finish}
        onRemix={item => {
          if (!item.picture) return;
          setReference({ path: item.picture.theme.imagePath, label: item.picture.sourceText });
          restore(item);
        }}
        onReference={setReference}
      />
      <section
        id="create-invitation"
        aria-label="Invitation artwork"
        className="mt-4 scroll-mt-4 border-t border-slate-200 py-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-950">
            <ImageIcon size={20} aria-hidden className="text-indigo-700" />
            {design
              ? "Selected picture"
              : searching
                ? "Choose a picture"
                : "Invitation artwork"}
          </h2>
          {!needsPicture && !design && (
            <button
              type="button"
              className="min-h-12 rounded-xl bg-sky-900 px-4 font-bold text-white"
              onClick={() => {
                if (searching && fresh) { setFresh(false); setQuery(props.themeText); }
                setSearching(!searching);
                setError("");
                setSaved(false);
              }}
            >
              {searching ? "Cancel" : savedPicture ? "Choose another picture" : "Add a picture"}
            </button>
          )}
        </div>
        {searching && !design && <>
          <p className="mt-2 text-sm text-slate-700">
            {fresh ? "New version starts with a fresh layout and the same party details." : "Your wording stays in place."}
            {" "}You can preview the picture before saving.
          </p>
        </>}
        {saved && (
          <p role="status" className="my-2 text-sm font-bold text-emerald-800">
            Invitation saved.
          </p>
        )}
        {searching && !design && (
          <div className="artwork-chooser mt-3 grid items-start gap-4 lg:grid-cols-2 lg:gap-7">
            <aside className="min-w-0 lg:order-last">
              <ArtworkDrafts onUse={confirmPicture} />
              <div className="hidden lg:block">
                <h3 className="mb-3 font-bold">{fresh || needsPicture ? "Party details" : "Current invitation"}</h3>
                {fresh || needsPicture
                  ? <p>{[display.childName, display.dateLabel, display.timeLabel].filter(Boolean).join(" · ")}</p>
                  : <PartyInvitationCard {...display} previewScale />}
              </div>
            </aside>
            <div className="min-w-0">
            <label
              className="mt-3 block text-sm font-bold text-slate-700"
              htmlFor="admin-invitation-theme"
            >
              Party theme
              <span className="mt-1 block font-normal">For specific characters, include the movie or show title.</span>
            </label>
            <input
              id="admin-invitation-theme"
              className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-base text-slate-950"
              placeholder="For example, space rockets"
              maxLength={160}
              value={query}
              onPaste={upload.paste}
              disabled={busy}
              onChange={(event) => {
                setQuery(event.target.value);
                setError("");
                setSaved(false);
              }}
            />
            {!loadingPicture && (
              <InvitationThemeSearch
                uploadInput={upload}
                key={query}
                query={query}
                design={null}
                bookingId={props.bookingId}
                reference={currentArt}
                onConfirmed={confirmPicture}
                onClear={() => setDesign(null)}
              />
            )}
            {savedPicture && !upload.picture && (
              <button
                type="button"
                disabled={loadingPicture || busy}
                className="mt-3 min-h-11 text-sm font-bold text-sky-800 underline"
                onClick={() => void reusePicture()}
              >
                {loadingPicture
                  ? "Opening saved picture…"
                  : "Use saved picture as inspiration"}
              </button>
            )}
            </div>
          </div>
        )}
        {(design || (!searching && savedPicture)) && (
          <div className="my-3 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={design?.theme.imagePath ?? savedPicture}
              alt="Invitation artwork"
              className="h-16 w-20 shrink-0 rounded-lg bg-white object-contain"
            />
            <div className="min-w-0 text-sm">
              <p className="font-bold break-words">
                {design?.theme.label ?? props.snapshot.confirmedTheme?.label}
              </p>
              {design && (
                <button
                  type="button"
                  disabled={busy}
                  className="min-h-11 font-bold text-sky-800 underline"
                  onClick={() => {
                    setDesign(null);
                    setSearching(true);
                    upload.clear();
                    setError("");
                  }}
                >
                  Change picture
                </button>
              )}
            </div>
          </div>
        )}
        {design && (fresh || !props.snapshot.studio) && (
          <details className="mt-3" open={keepStandard}>
            <summary className="cursor-pointer py-3 text-sm font-bold text-sky-800">
              {keepStandard ? "Preview and save artwork" : "Use a standard layout"}
            </summary>
            <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              {["Spotlight", "Portrait", "Banner"].map((name, i) => (
                <button
                  type="button"
                  key={name}
                  disabled={busy}
                  aria-pressed={optionIndex === i}
                  className="min-h-11 rounded-lg text-sm font-bold aria-pressed:bg-white aria-pressed:text-sky-800 aria-pressed:shadow-sm"
                  onClick={() => setOptionIndex(i)}
                >
                  {name}
                </button>
              ))}
            </div>
            <div ref={preview} className="mx-auto max-w-xl">
              <PartyInvitationCard
                {...display}
                snapshot={standard!}
              />
            </div>
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy}
              className="mt-4 rounded-xl bg-sky-800 px-5 py-3 font-bold text-white"
            >
              {busy ? "Saving…" : keepStandard ? "Save artwork" : "Save standard layout"}
            </button>
          </details>
        )}
        {currentArt && <InvitationScenes restored={restored} childAge={display.childAge} bookingId={props.bookingId} source={{path:currentArt,label:reference?.label ?? design?.theme.label ?? props.snapshot.confirmedTheme?.label ?? query,design:design?.theme.imagePath===currentArt?design:undefined}} onUse={confirmPicture}/>}
        {error && (
          <p role="alert" className="mt-3 font-bold text-red-700">
            {error}
          </p>
        )}
      </section>
      <MemoriesSwitch id={props.bookingId}/>
    </div>
  );
}
