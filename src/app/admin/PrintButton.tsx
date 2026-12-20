"use client";

import { useState, useRef, useEffect } from "react";
import { requestBrowserPrint } from "@/lib/browser-print";

import { notifyInvitationAgent } from "@/lib/facility-parties/invitations/agent-client";

export function PrintButton({
  label,
  invitation,
  choosePrinter = false,
  autoPrint = false,
  orientation,
}: {
  label: string;
  invitation?: {
    sourceText: string;
    optionIndex?: number;
    alternatesUsed?: number;
    bookingId?: string;
  };
  choosePrinter?: boolean;
  autoPrint?: boolean;
  orientation?: "portrait" | "landscape";
}) {
  const [printBlocked, setPrintBlocked] = useState(false);
  const [edgePrintUrl, setEdgePrintUrl] = useState<string | null>(null);
  const [assetError, setAssetError] = useState("");

  const control = useRef<HTMLButtonElement>(null);
  const started = useRef(false);
  useEffect(() => {
    if (!autoPrint) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      const sheet = document.querySelector(".invitation-print-document");
      const images = Array.from(sheet?.querySelectorAll<HTMLImageElement>("img") ?? []);
      if (started.current || ++attempts > 150) {
        window.clearInterval(timer);
        if (!started.current) setAssetError("Check that all pages loaded, then choose Print.");
        return;
      }
      if (!sheet || !images.length || images.some(image => !image.complete || !image.naturalWidth) || document.fonts?.status === "loading") return;
      window.clearInterval(timer);
      control.current?.click();
    }, 200);
    return () => window.clearInterval(timer);
  }, [autoPrint]);
  const button = (
    <button
      ref={control}
      type="button"
      onClick={() => {
        if (invitation?.bookingId) {
          const sheet = document.querySelector(".invitation-print-document");
          const codes = (sheet ?? document).querySelectorAll('img[data-invitation-qr="true"]');
          const images = Array.from((sheet ?? document).querySelectorAll<HTMLImageElement>(sheet ? "img" : 'img[data-invitation-qr="true"]'));
          const missing = images.find(image => !image.complete || image.naturalWidth === 0);
          if (!codes.length || missing) {
            setAssetError((missing?.alt || "Party QR code") + " hasn’t loaded. Wait a moment or reload the page before printing.");
            return;
          }
          if (sheet && document.fonts?.status === "loading") {
            setAssetError("The invitation fonts are loading. Try printing again in a moment.");
            return;
          }
        }
        started.current = true;
        setAssetError("");
        if (invitation) {
          notifyInvitationAgent({
            action: "print",
            ...invitation,
          });
        }

        setPrintBlocked(false);
        setEdgePrintUrl(null);
        requestBrowserPrint(() => {
          setPrintBlocked(true);
          if (choosePrinter) setEdgePrintUrl(`microsoft-edge:${window.location.href}`);
        });
      }}
      aria-haspopup={choosePrinter ? "dialog" : undefined}
      title={
        choosePrinter
          ? `Open printer selection${orientation ? ` in ${orientation} layout` : ""}`
          : undefined
      }
      data-print-dialog={choosePrinter ? "printer-picker" : undefined}
      data-print-orientation={orientation}
      className="rounded-full bg-slate-950 px-4 py-2 text-sm font-black text-white"
    >
      {label}
    </button>
  );

  if (!choosePrinter && !assetError && !printBlocked) return button;

  return (
    <span className="inline-flex max-w-full flex-col items-start gap-2">
      {button}
      {choosePrinter && invitation && (
        <span className="max-w-sm text-sm font-medium text-slate-700 print:hidden">
          On iPhone, tap Printer in the print dialog to see AirPrint printers on your Wi-Fi network.
        </span>
      )}
      {assetError ? <span role="alert" className="max-w-md rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950">{assetError}</span> : null}
      {printBlocked ? (
        <span
          role="status"
          className="max-w-md rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950 print:hidden"
        >
          If the print dialog did not open, try Share → Print in Safari on iPhone. On a computer, press Ctrl+P (Windows) or Command+P (Mac) to choose a printer. You can also open this page in Microsoft Edge and print there.{" "}
          {edgePrintUrl ? (
            <a className="underline" href={edgePrintUrl}>
              Open in Microsoft Edge
            </a>
          ) : null}
          The printable is already formatted{orientation ? ` for ${orientation}` : ""}.
        </span>
      ) : null}
    </span>
  );
}
