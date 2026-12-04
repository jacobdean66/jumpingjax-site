"use client";

import { useState } from "react";
import { requestBrowserPrint } from "@/lib/browser-print";

export function PrintAgreementButton() {
  const [printUnavailable, setPrintUnavailable] = useState(false);
  return (
    <span className="inline-flex max-w-full flex-col items-start gap-2 print:hidden">
      <button type="button" onClick={() => {
        setPrintUnavailable(false);
        requestBrowserPrint(() => setPrintUnavailable(true));
      }} className="rounded-full bg-slate-950 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800 print:hidden">
        Print agreement &amp; receipt
      </button>
      {printUnavailable && (
        <span role="status" className="max-w-md rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-bold text-amber-950">
          If the print dialog did not open, press Ctrl+P (Windows) or Command+P (Mac), or open this agreement in Microsoft Edge. Choose a printer or Save as PDF.
        </span>
      )}
    </span>
  );
}
