"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export default function DeskLink() {
  const [status, set] = useState<{
    live: number;
    open: number;
    limited: boolean;
  }>();
  useEffect(() => {
    let stopped = false;
    async function refresh() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/admin/receptionist/desk?counts=1", {
          cache: "no-store",
        });
        if (!res.ok) throw Error();
        const d = await res.json();
        if (!stopped) set(d);
      } catch {
        if (!stopped) set(undefined);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 font-bold text-blue-950">
      <Link href="/admin/receptionist">Agent &amp; Receptionist ↗</Link>
      {status ? (
        <span>
          <Link href="/admin/receptionist#live">{status.live} live</Link> ·{" "}
          <Link href="/admin/receptionist#follow-ups">
            {status.open} follow-ups
          </Link>
          {status.limited ? " (latest 500)" : ""}
        </span>
      ) : (
        <Link href="/admin/receptionist">Open inbox</Link>
      )}
    </div>
  );
}
