"use client";

import { useState } from "react";
import { requestBrowserPrint } from "@/lib/browser-print";

import { notifyInvitationAgent } from "@/lib/facility-parties/invitations/agent-client";

export function PrintButton({
  label,
  invitation,
  choosePrinter = false,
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
  orientation?: "portrait" | "landscape";
}) {
  const [printBlocked, setPrintBlocked] = useState(false);
  const [edgePrintUrl, setEdgePrintUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);

  const button = (
    <button
      type="button"
      onClick={() => {
        if (invitation?.bookingId) {
          const codes = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-invitation-qr="true"]'));
          const backs = Array.from(document.querySelectorAll<HTMLImageElement>('img[data-guest-qr="true"], img[data-back-logo]'));
          if (!codes.length || [...codes, ...backs].some(code => !code.complete || code.naturalWidth === 0)) {
            setQrError(true);
            return;
          }
        }
        setQrError(false);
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

  if (!choosePrinter && !qrError && !printBlocked) return button;

  return (
    <span className="inline-flex max-w-full flex-col items-start gap-2">
      {button}
      {choosePrinter && invitation && (
        <span className="max-w-sm text-sm font-medium text-slate-700 print:hidden">
          On iPhone, tap Printer in the print dialog to see AirPrint printers on your Wi-Fi network.
        </span>
      )}
      {qrError ? <span role="alert" className="max-w-md rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950">The party QR code has not loaded. Wait a moment or reload this page, then try printing again.</span> : null}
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
