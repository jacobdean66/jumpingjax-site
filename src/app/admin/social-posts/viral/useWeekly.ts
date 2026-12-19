import { useEffect, useState, useRef } from "react";
import { postLink } from "@/lib/viral/profiles";
import type { Activity, Snapshot } from "@/lib/viral/week";

type Report = Snapshot & { profiles: { name: string; urls: string[] }[] };
const storageKey = "jjx.competitor.read.v1";
function restore(): string[] {
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(entries)
      ? entries.filter((key) => typeof key === "string")
      : [];
  } catch {
    return [];
  }
}
function key(p: Activity) {
  return (postLink(p.account, p.url)?.url || p.url)
    .replace(/youtube\.com\/shorts\/([\w-]+)/, "youtube.com/watch?v=$1")
    .replace(/\/$/, "");
}
export function useWeekly(version?: string) {
  const [report, set] = useState<Report>();
  const [busy, loading] = useState(true);
  const [failed, fail] = useState(false);
  const [read, update] = useState<string[]>(restore);
  const [request, check] = useState(0);
  const manual = useRef(false);
  useEffect(() => {
    if (!version) return;
    let last = 0;
    let controller: AbortController | undefined;
    async function load(force = false) {
      if (controller || document.hidden) return;
      controller = new AbortController();
      const signal = controller.signal;
      last = Date.now();
      try {
        const r = await fetch("/api/social-posts/viral", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "weeklyActivity", refresh: force }),
          signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
        });
        if (!r.ok) throw Error();
        const v = await r.json();
        if (!Array.isArray(v.posts) || !v.profiles) throw Error();
        if (!signal.aborted) {
          set(v);
          fail(false);
        }
      } catch {
        if (!signal.aborted) fail(true);
      } finally {
        if (!signal.aborted) loading(false);
        controller = undefined;
      }
    }
    const sync = (e: StorageEvent) => {
      if (e.key === storageKey || e.key === null) update(restore());
    };
    const resume = () => {
      if (Date.now() - last >= 60000) void load();
    };
    const timer = setInterval(() => void load(), 300000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("storage", sync);
    void load(manual.current);
    manual.current = false;
    return () => {
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("storage", sync);
    };
  }, [version, request]);
  const seen = new Set(read);
  const unread = (p: Activity) => !seen.has(key(p));
  function mark(posts: Activity[]) {
    const next = [...new Set([...restore(), ...read, ...posts.map(key)])].slice(
      -3000,
    );
    update(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Session-only when browser storage is disabled. */
    }
  }
  return {
    report,
    failed,
    busy,
    mark,
    unread,
    count: report?.posts.filter(unread).length || 0,
    refresh: () => {
      loading(true);
      manual.current = true;
      check((n) => n + 1);
    },
  };
}
