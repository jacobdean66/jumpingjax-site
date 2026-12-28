"use client";
import { useEffect, useRef, useState } from "react";

type Report = { id: string; done: boolean; posts: number; count: number; oldest: string | null; newest: string | null;
  skipped: number; duplicates: number; coverage: string;
  review: null | { recent: string; earlier: string; recentCount: number; earlierCount: number; idea: string; avoid: string[] } };

export default function PageHistory({ target, name }: { target: string; name: string }) {
  const active = useRef<AbortController | null>(null);
  const [facts, setFacts] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  async function scan() {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true); setError(""); setReport(null);
    try {
      let id: string | undefined;
      do {
        const response = await fetch("/api/admin/social-oauth/history", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal, cache: "no-store",
          body: JSON.stringify({ target, id, facts })
        });
        if (!response.ok) throw Error();
        const data: Report = await response.json();
        if (request.signal.aborted) return;
        setReport(data);
        if (data.done) return;
        id = data.id;
      } while (!request.signal.aborted);
    } catch {
      setError(request.signal.aborted ? "Stopped. No recommendation generated." : "Incomplete scan. Check Page access and try again.");
    } finally { active.current = null; setBusy(false); }
  }
  const review = report?.review;
  return <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800">
    <h3 className="text-lg font-bold">Learn from {name} on Facebook</h3>
    <p>Read available Page posts for tone and recurring subjects. This does not publish or read private messages.</p>
    <label className="mt-3 block font-semibold">Current services, locations and topics you approve
      <textarea className="mt-1 block w-full rounded-lg border p-3 font-normal" rows={3} maxLength={500}
        disabled={busy} value={facts} onChange={e => { setFacts(e.target.value); setReport(null); setError(""); }}
        placeholder="Use public facts only. Leave blank for a tone report." />
    </label>
    <button type="button" className="mt-3 min-h-12 rounded-full bg-slate-900 px-5 font-semibold text-white"
      onClick={() => busy ? active.current?.abort() : void scan()}>{busy ? "Stop scan" : "Analyze Page history"}</button>
    <div role="status" className="mt-3 space-y-3">
      {error && <p>{error}</p>}
      {busy && <p>Reading available posts…</p>}
      {report && <p>{report.posts} Page posts · {report.count} captions · {report.skipped} skipped · {report.duplicates} duplicates.
        {report.oldest && " " + report.oldest + " to " + report.newest + ". "} {report.coverage}</p>}
      {review && <><p><strong>Recent {review.recentCount}</strong> · {review.recent}</p>
        <p><strong>Earlier {review.earlierCount}</strong> · {review.earlier}</p>
        <p className="rounded-xl bg-teal-50 p-3"><strong>Next post idea</strong> · {review.idea}</p>
        {review.avoid.length > 0 && <p>Recently covered · {review.avoid.join(", ")}</p>}
        <p>Based on wording and recency. No engagement or sales ranking. Review before drafting.</p></>}
    </div>
  </section>;
}
