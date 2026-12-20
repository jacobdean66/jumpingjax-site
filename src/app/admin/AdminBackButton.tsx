"use client";

import { useRouter } from "next/navigation";

export function AdminBackButton({ label = "Back", compact = false, className }: { label?: string; compact?: boolean; className?: string }) {
  const router = useRouter();

  return (
    <button
      type="button"
      onClick={() => {
        if (window.frameElement?.hasAttribute("data-station") &&
          !window.frameElement.dispatchEvent(new Event("station-back", { cancelable: true }))) return;
        router.back();
      }}
      className={className ?? (compact
        ? "inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-center text-[11px] font-black leading-tight text-slate-700 hover:bg-slate-50"
        : "inline-flex min-h-8 items-center justify-center rounded-xl border border-slate-200 bg-white px-2 py-2 text-center text-[11px] font-black leading-tight text-slate-700 hover:bg-slate-50")}
    >
      {label}
    </button>
  );
}
