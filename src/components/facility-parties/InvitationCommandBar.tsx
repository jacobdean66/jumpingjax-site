"use client";
import { useEffect, useMemo, useRef, useState, type Ref } from "react";
import { InvitationAssistant, type AskHandle } from "./InvitationAssistant";
import {
  PartyInvitationCard,
  type PartyInvitationCardProps as Card,
} from "./PartyInvitationCard";
import { pictureReference } from "./useInvitationPicture";
import { postArtwork } from "./InvitationInspiration";
import { library } from "./studio/DesignLibrary";
import {
  commandLayout,
  editableLayout,
  resolveCommand,
} from "@/lib/facility-parties/invitations/command";
import type { Advice } from "@/lib/facility-parties/invitations/correction";
import type { Project } from "@/lib/facility-parties/invitations/studio";
import type {
  ThemeDesign,
  ThemeSearchCandidate,
} from "@/lib/facility-parties/invitations/theme-search";

type Draft = {
  project?: Project;
  candidate?: ThemeSearchCandidate;
  prompt?: string;
};
const endpoint = "/api/admin/facility/invitation-artwork/inspire";
const button =
  "rounded-xl border border-sky-200 bg-white px-3 py-2 min-h-11 font-bold text-sky-900 disabled:opacity-50";
export function InvitationCommandBar({
  card,
  original,
  bookingId,
  revision,
  selection,
  artwork,
  theme,
  askRef,
  onBusy,
}: {
  card: Card;
  original: Card;
  bookingId: string;
  revision: string;
  selection?: ThemeDesign | null;
  artwork: string;
  theme: string;
  askRef: Ref<AskHandle>;
  onBusy: (busy: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(),
    [progress, status] = useState(""),
    [error, fail] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const preview = useRef<HTMLDivElement>(null),
    notice = useRef<HTMLDivElement>(null);
  const base = selection?.theme ?? card.snapshot.confirmedTheme;
  const project = useMemo(
    () => editableLayout(draft?.project ?? card.snapshot.studio),
    [draft?.project, card.snapshot.studio],
  );
  const path = draft?.candidate?.imagePath ?? artwork;
  const photo = project.layers.findIndex(
    (l) => l.kind === "photo" && !l.hidden,
  );
  const snapshot = {
    ...card.snapshot,
    sourceText: base?.label ?? card.snapshot.sourceText,
    confirmedTheme: base ? { ...base, imagePath: path } : undefined,
    studio: draft?.project,
    approvedPrint: undefined,
  };
  const hasDraft = !!draft;
  useEffect(() => {
    if (progress || error) notice.current?.scrollIntoView({ block: "center" });
    else if (hasDraft) preview.current?.scrollIntoView({ block: "nearest" });
  }, [progress, error, hasDraft]);
  async function propose(message: string, advice: Advice, signal: AbortSignal) {
    if (/^suggest focal points for this invitation/i.test(message)) return;
    const command = resolveCommand(message, advice);
    const layout = !!(
      command.changes.length ||
      command.paper ||
      command.cover ||
      command.opacity != null
    );
    const direction = command.artDirection?.trim();
    if (!direction && !layout) return;
    if (
      !base ||
      (!draft?.candidate && base.imagePath !== artwork && !direction)
    )
      throw Error("Choose and accept a main picture first.");
    fail("");
    const proposed = layout
      ? commandLayout(
          project,
          command,
          !!(draft?.project ?? card.snapshot.studio),
        )
      : (draft?.project ?? card.snapshot.studio);
    let candidate = draft?.candidate;
    if (direction) {
      status("Creating a new scene from your current picture…");
      try {
        const reference = await pictureReference(path, 640);
        signal.throwIfAborted();
        const wideCard = !!proposed?.layers.some(
          (l) => l.kind === "photo" && l.cover,
        );
        const scene = { mode: "revise", wideCard, labels: [theme], extra: [] };
        const description = [
          direction,
          wideCard
            ? "Compose for a wide card. Keep faces near the center-right and the left side quiet for separate text. Render vivid, fully opaque artwork without lettering."
            : "",
        ]
          .join(" ")
          .trim();
        let result = await postArtwork(
          endpoint,
          {
            action: "generate",
            theme,
            reference,
            description,
            scene,
            requestId: crypto.randomUUID(),
          },
          signal,
        );
        while (result.ticket) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          signal.throwIfAborted();
          result = await postArtwork(
            endpoint,
            { action: "status", ticket: result.ticket },
            signal,
          );
        }
        if (!result.candidate?.imagePath || !result.candidate.selectionToken)
          throw Error("The new image was incomplete. Please try again.");
        const img = new Image();
        img.src = result.candidate.imagePath;
        await img.decode();
        signal.throwIfAborted();
        candidate = result.candidate;
      } finally {
        status("");
      }
    }
    signal.throwIfAborted();
    setDraft({
      project: proposed,
      candidate,
      prompt: direction || draft?.prompt,
    });
  }
  async function save() {
    if (!draft || saving || editing) return;
    setSaving(true);
    onBusy(true);
    fail("");
    status("Checking the invitation and party QR…");
    try {
      const { beforeApproval } = await import("./measure");
      await beforeApproval(preview.current, { ...card, snapshot }, original);
      status("Saving the approved invitation…");
      const approved: ThemeDesign | null | undefined = draft.candidate
        ? await postArtwork(
            "/api/facility/invitations/themes/confirm",
            { selectionToken: draft.candidate.selectionToken, confirmed: true },
            AbortSignal.timeout(100000),
          )
        : selection;
      if (approved && approved.theme.imagePath !== path)
        throw Error("The approved picture changed. Please open a new preview.");
      const res = await fetch(
        "/api/admin/facility/" + bookingId + "/invitation",
        {
          method: approved ? "PUT" : "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            approved
              ? {
                  sourceText: approved.sourceText,
                  confirmationToken: approved.confirmationToken,
                  expectedRevision: revision,
                  optionIndex: card.snapshot.optionIndex,
                  studio: draft.project,
                }
              : {
                  revision,
                  studio: draft.project,
                  details: card.snapshot.details ?? {},
                  customHeadline: card.snapshot.customHeadline ?? "",
                },
          ),
        },
      );
      if (!res.ok)
        throw Error((await res.json()).error || "Could not save your preview.");
      if (approved && draft.candidate)
        await library(bookingId, {
          action: "store",
          kind: "theme",
          picture: approved,
          prompt: draft.prompt,
        }).catch(() => undefined);
      window.location.reload();
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "Unable to save. Retry from the preview.",
      );
      status("");
      setSaving(false);
      onBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <InvitationAssistant
        ref={askRef}
        bookingId={bookingId}
        theme={theme}
        src={path}
        project={project}
        photoIndex={photo}
        selected={photo}
        onCommand={propose}
        onCastPreview={candidate => setDraft({project: draft?.project ?? card.snapshot.studio, candidate})}
        onBusy={(value) => {
          setEditing(value);
          onBusy(value);
        }}
        disabled={saving}
        onEdit={(next) => setDraft({ ...draft, project: next })}
      />
      <div ref={notice} aria-live="polite">
        {progress && (
          <p role="status" className="py-2 font-semibold">
            {progress}
          </p>
        )}
        {error && (
          <p role="alert" className="py-2 font-semibold text-rose-800">
            {error}
          </p>
        )}
      </div>
      {draft && (
        <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-slate-950">
          <h3 className="font-bold">Invitation preview · unsaved</h3>
          <div ref={preview}>
            <PartyInvitationCard {...card} snapshot={snapshot} />
          </div>
          {draft.project && photo >= 0 && (
            <label className="block font-bold">
              Picture opacity ·{" "}
              {Math.round(project.layers[photo].opacity * 100)}%
              <input
                className="block min-h-11 w-full"
                type="range"
                min={5}
                max={100}
                disabled={editing || !!progress || project.layers[photo].locked}
                value={Math.round(project.layers[photo].opacity * 100)}
                onChange={(event) => {
                  const opacity = Number(event.target.value) / 100;
                  setDraft({
                    ...draft,
                    project: {
                      ...project,
                      layers: project.layers.map((l, i) =>
                        i === photo ? { ...l, opacity } : l,
                      ),
                    },
                  });
                }}
              />
            </label>
          )}
          <p>
            Ask for another change to refine this preview. Saving updates the
            invitation without sending it.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              className="min-h-11 rounded-xl bg-indigo-800 px-4 font-bold text-white disabled:opacity-50"
              type="button"
              disabled={editing || !!progress}
              onClick={() => void save()}
            >
              Approve and save invitation
            </button>
            <button
              className={button}
              type="button"
              disabled={editing || !!progress}
              onClick={() => {
                setDraft(undefined);
                fail("");
              }}
            >
              Discard preview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
