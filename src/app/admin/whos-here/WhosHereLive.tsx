"use client";

import { useCallback, useEffect, useState } from "react";
import { DailyReportActivity } from "@/components/open-play/DailyReportActivity";
import type { DailyReport } from "@/lib/open-play/daily-report-client";

export function WhosHereLive({ initialReport }: { initialReport: DailyReport | null }) {
  const [report, setReport] = useState(initialReport);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/open-play/whos-here", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Unable to load attendance");
      const data = await response.json() as { report?: DailyReport };
      if (!data.report) throw new Error("Missing attendance report");
      setReport(data.report);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => { void refresh(); }, 0);
    const timer = window.setInterval(() => { void refresh(); }, 20000);
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return <>
    {error && <p role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 font-semibold text-amber-950">Live attendance could not update. Showing the last loaded list.</p>}
    {report ? <DailyReportActivity report={report} /> : <p className="rounded-xl bg-white p-6 font-semibold">Loading today&apos;s check-ins…</p>}
  </>;
}
