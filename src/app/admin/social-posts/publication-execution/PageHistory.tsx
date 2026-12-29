"use client";
import { useEffect, useRef, useState } from "react";

type Report = { id: string; done: boolean; posts: number; count: number; oldest: string | null; newest: string | null;
  skipped: number; duplicates: number; coverage: string; reasons: string[]; report: null | { page: { id: string } };
  review: null | { recent: string; earlier: string; recentCount: number; earlierCount: number; idea: string; avoid: string[] } };

export default function PageHistory({ target, name }: { target: string; name: string }) {
  const active = useRef<AbortController | null>(null);
  const [facts, setFacts] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [showText, setShowText] = useState(false);
  async function copy() {
    if (!report?.report) return;
    const text = JSON.stringify(report.report);
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Report copied. Paste it into Command Center.");
    } catch {
      // Phones and embedded browsers can refuse clipboard access. Offer the text to copy by hand.
      setShowText(true); setCopied("Automatic copy is unavailable. Press and hold the text below, choose Select all, then Copy.");
    }
  }
  useEffect(() => () => active.current?.abort(), []);
  async function scan() {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true); setError(""); setReport(null); setCopied(""); setShowText(false);
    try {
      let id: string | undefined;
      do {
        const response = await fetch("/api/admin/social-oauth/history", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal, cache: "no-store",
          body: JSON.stringify({ target, id, facts })
        });
        if (!response.ok) {
          const failed = await response.json().catch(() => null);
          if (!request.signal.aborted && typeof failed?.error === "string") setError(failed.error);
          return;
        }
        const data: Report = await response.json();
        if (request.signal.aborted) return;
        setReport(data);
        if (data.done) return;
        id = data.id;
      } while (!request.signal.aborted);
    } catch {
      setReport(null);
      setError(request.signal.aborted ? "Stopped. No recommendation generated." : "Incomplete scan. Check Page access and try again.");
    } finally { active.current = null; setBusy(false); }
  }
  const review = report?.review;
  return <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800">
    <h3 className="text-lg font-bold">Learn from {name} on Facebook</h3>
    <p>Read available Page posts for tone and recurring subjects. This does not publish or read private messages.</p>
    <label className="mt-3 block font-semibold">Current services, locations and topics you approve
      <textarea className="mt-1 block w-full rounded-lg border p-3 font-normal" rows={3} maxLength={500}
        disabled={busy} value={facts} onChange={e => { setFacts(e.target.value); setReport(null); setError(""); setCopied(""); setShowText(false); }}
        placeholder="Use public facts only. Leave blank for a tone report." />
    </label>
    <button type="button" className="mt-3 min-h-12 rounded-full bg-slate-900 px-5 font-semibold text-white"
      onClick={() => busy ? active.current?.abort() : void scan()}>{busy ? "Stop scan" : "Analyze Page history"}</button>
    <div role="status" className="mt-3 space-y-3">
      {error && <p>{error}</p>}
      {busy && <p>Reading available posts…</p>}
      {report && <p>{report.posts} Page posts · {report.count} captions · {report.skipped} skipped · {report.duplicates} duplicates.
        {report.oldest && " " + report.oldest + " to " + report.newest + ". "} {report.coverage} {report.reasons.join(" ")}</p>}
      {review && <><p><strong>Recent {review.recentCount}</strong> · {review.recent}</p>
        <p><strong>Earlier {review.earlierCount}</strong> · {review.earlier}</p>
        <p className="rounded-xl bg-teal-50 p-3"><strong>Next post idea</strong> · {review.idea}</p>
        {review.avoid.length > 0 && <p>Recently covered · {review.avoid.join(", ")}</p>}
        <p>Based on wording and recency. No engagement or sales ranking. Review before drafting.</p></>}
    </div>
    {!busy && report?.done && report.report && <div className="mt-3 space-y-2">
        <p>Facebook Page number <strong className="break-all">{report.report.page.id}</strong>. Command Center asks you to confirm this number.</p>
        <button type="button" className="min-h-12 rounded-full border border-slate-300 bg-white px-5 font-semibold text-slate-900"
          onClick={() => void copy()}>Copy report for Command Center</button>
        <p role="status">{copied || "Numbers and dates only. No captions, ideas or credentials."}</p>
        <div className="flex flex-wrap gap-3">
          <a className="inline-flex min-h-12 items-center underline"
            download={`page-style-${report.report.page.id}.json`}
            href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(report.report))}>
            Download report file
          </a>
          <button type="button" className="min-h-12 underline" aria-expanded={showText}
            onClick={() => setShowText(!showText)}>{showText ? "Hide report text" : "Show report text"}</button>
        </div>
        <p>In Command Center, open this business → Business DNA → Add or replace a Page report. Choose the file or paste the report text.</p>
        {showText && <label className="block font-semibold">Report text
          <textarea readOnly rows={6} value={JSON.stringify(report.report)} onFocus={e => e.currentTarget.select()}
            className="mt-1 block w-full rounded-lg border p-3 font-mono text-xs font-normal break-all" /></label>}
    </div>}
  </section>;
}
