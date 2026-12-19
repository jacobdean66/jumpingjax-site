"use client";
import { useEffect, useRef, useState, useMemo } from "react";
import type { EnvelopeParty } from "@/lib/facility-parties/invitations/envelope";
import { createPortal } from "react-dom";
import {
  backSchema,
  printedBackDesign,
  editableBackDesign,
  backColors,
  defaultBack,
  type BackDesign,
} from "@/lib/facility-parties/invitations/back";
import { useAlbumWording, type AlbumSetting } from "./useAlbumWording";
import { InvitationBack } from "./InvitationBack";
import { encodeInvitationQr } from "./InvitationQrSource";

export type BackPreview = {
  album?: AlbumSetting;
  guestUrl: string;
  ratio: number;
  party?: EnvelopeParty;
  design?: BackDesign;
};
type Props = BackPreview & { onApply?: (value: BackDesign) => void };

export function BackDialog(props: Props) {
  const enabled = useAlbumWording(props.album);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={
          props.onApply
            ? "studio-back"
            : "min-h-11 rounded-xl border border-sky-700 bg-white px-3 py-2 text-sm font-bold text-sky-900"
        }
        onClick={() => setOpen(true)}
      >
        {props.onApply ? "View and edit back side" : "View back side"}
      </button>
      {open &&
        createPortal(
          <BackPanel
            {...props}
            design={printedBackDesign(props.design, enabled)}
            albumEnabled={enabled}
            close={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

function BackPanel({
  guestUrl,
  ratio,
  design = defaultBack,
  albumEnabled,
  party,
  onApply,
  close,
}: Props & { albumEnabled: boolean; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(design);
  const image = useMemo(() => encodeInvitationQr(guestUrl, true), [guestUrl]);
  const result = backSchema.safeParse(draft);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Invitation back side"
      onCancel={close}
      onKeyDown={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[94vw] max-w-lg overflow-auto overscroll-contain rounded-2xl bg-slate-50 p-4 text-slate-950 shadow-xl backdrop:bg-slate-950/60 print:hidden"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Invitation back</h2>
        <button
          type="button"
          onClick={close}
          className="min-h-11 px-2 font-bold text-sky-800"
        >
          {onApply ? "Cancel" : "Close"}
        </button>
      </div>
      <div
        className="mx-auto my-3 overflow-hidden rounded-lg border border-slate-200 shadow-sm"
        style={{
          aspectRatio: ratio,
          width: "100%",
          maxWidth: `min(100%, ${ratio * 45}dvh)`,
        }}
      >
        <InvitationBack
          party={party}
          guestUrl={guestUrl}
          image={image}
          design={draft}
        />
      </div>
      {onApply && (
        <div className="grid gap-3 text-sm font-semibold">
          <label>
            Back design
            <select
              className="ml-2 rounded-lg border bg-white p-2 text-base"
              value={draft.layout ?? "envelope"}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  layout: e.target.value === "simple" ? "simple" : "envelope",
                })
              }
            >
              <option value="envelope">Envelope</option>
              <option value="simple">Simple</option>
            </select>
          </label>
          <label>
            Heading
            <input
              className="block w-full rounded-lg border bg-white p-2 text-base"
              value={draft.heading}
              maxLength={30}
              onChange={(e) => setDraft({ ...draft, heading: e.target.value })}
            />
          </label>
          <label>
            Message
            <textarea
              rows={2}
              className="block w-full rounded-lg border bg-white p-2 text-base"
              value={draft.message}
              maxLength={80}
              onChange={(e) => setDraft({ ...draft, message: e.target.value })}
            />
          </label>
          <label>
            Accent color
            <select
              className="ml-2 rounded-lg border bg-white p-2 text-base"
              value={draft.color}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  color: e.target.value as BackDesign["color"],
                })
              }
            >
              <option value="Auto">Match front</option>
              {Object.keys(backColors).map((color) => (
                <option key={color}>{color}</option>
              ))}
            </select>
          </label>
          {!result.success && (
            <p role="alert">
              Enter a heading and message using one line each, without angle
              brackets.
            </p>
          )}
          <p className="font-normal">
            The link and QR code stay with this party. Apply your changes, then
            tap Save in the designer to save both sides.
          </p>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              className="min-h-11 text-sky-800"
              onClick={() =>
                setDraft(printedBackDesign(defaultBack, albumEnabled))
              }
            >
              Reset to default
            </button>
            <button
              type="button"
              disabled={!result.success}
              onClick={() => {
                if (result.success) {
                  onApply(editableBackDesign(result.data, albumEnabled));
                  close();
                }
              }}
              className="min-h-11 rounded-xl bg-indigo-700 px-4 font-bold text-white disabled:opacity-50"
            >
              Apply changes
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
