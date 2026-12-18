"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export default function DeskLink() {
  const [status, set] = useState("Open inbox");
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
        if (!stopped)
          set(
            d.live +
              " live · " +
              d.open +
              " follow-ups" +
              (d.limited ? " (latest 500)" : ""),
          );
      } catch {
        if (!stopped) set("Counts unavailable");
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
    <Link
      className="my-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 font-bold text-blue-950"
      href="/admin/receptionist"
    >
      <span>Receptionist</span>
      <span>{status} ↗</span>
    </Link>
  );
}
