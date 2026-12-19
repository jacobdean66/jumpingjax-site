"use client";
import { useRef, useState, useEffect, useEffectEvent } from "react";
import { createPortal } from "react-dom";
import { TrendingUp, X, RefreshCw } from "lucide-react";
import {
  categoryOf,
  filterTrends,
  trendBrief,
  type Snapshot,
} from "@/lib/viral/plays";
import { HistoryNav, useSuggestions } from "../marketing/SuggestionHistory";
import "../marketing/themes.css";
import "./trending.css";

export default function Trending() {
  const lists = useSuggestions<Snapshot>("trending");
  const [index, setIndex] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const [choice, choose] = useState<number | null>(null);
  const [busy, loading] = useState(false);
  const [notice, tell] = useState("");
  const [mounted, mount] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = index ?? lists.entries.length - 1;
  const list = lists.entries[current];
  const signals = list?.signals || [];
  const [category, group] = useState("");
  const [source, select] = useState("");
  const [query, search] = useState("");
  const categories = [...new Set(signals.map(categoryOf))].sort();
  const subset = filterTrends(signals, category, "", "");
  const sources = [...new Set(subset.map((r) => r.source))].sort();
  const rows = filterTrends(subset, "", source, query);
  function reset() {
    group("");
    select("");
    search("");
    setPage(0);
    choose(null);
  }
  const start = page * 4;
  const row = choice === null ? undefined : rows[choice];
  const brief = trendBrief(row?.key);
  function move(i: number) {
    reset();
    setIndex(i);
    setPage(0);
    choose(null);
    tell("");
  }
  const [available, offer] = useState<Snapshot | null>(null);
  const latest = lists.entries.at(-1);
  const check = useEffectEvent(async () => {
    if (!dialog.current?.open || document.hidden || busy || !latest) return;
    try {
      const response = await fetch("/api/social-posts/viral", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "trendCache", peek: true }),
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) offer(await response.json());
    } catch {
      /* Keep the current list while offline. */
    }
  });
  const [opened, open] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const run = () => void check();
    const timer = setInterval(run, 900000);
    document.addEventListener("visibilitychange", run);
    const first = setTimeout(run, 100);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [opened]);
  async function refresh(cached = false) {
    if (busy) return;
    loading(true);
    tell("");
    try {
      const r = await fetch("/api/social-posts/viral", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: cached ? "trendCache" : "trending" }),
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw Error();
      const data: Snapshot = await r.json();
      if (!data.signals.length) {
        tell(
          "No fresh matches. " +
            (data.unavailable.length
              ? "Unavailable sources — " + data.unavailable.join(", ") + ". "
              : "") +
            (list ? "Keeping the previous list." : "Try again later."),
        );
        return;
      }
      move(lists.append(data));
    } catch {
      tell(
        "Couldn’t check the charts. " +
          (list ? "Keeping the previous list." : "Try again."),
      );
    } finally {
      loading(false);
    }
  }
  function show() {
    mount(true);
    requestAnimationFrame(() => {
      dialog.current?.showModal();
      open(true);
    });
    if (!list) void refresh(true);
    else if (!list.signals.some((r) => r.category)) void refresh();
  }
  const base = "/admin/social-posts";
  const link = "?trend=" + row?.key;
  return (
    <>
      <button type="button" className="trend-open" onClick={show}>
        <TrendingUp size={21} />
        What’s trending? · 4 at a time
      </button>
      <small>
        Browse charts, sports standings and local events by category. Updated
        every 6 hours.
      </small>
      {mounted &&
        createPortal(
          <dialog
            className="jjx-themes trend-picker"
            ref={dialog}
            onClose={() => {
              choose(null);
              open(false);
            }}
            aria-label="Trending now"
          >
            <div className="theme-top">
              <h2>What’s trending?</h2>
              <button
                aria-label="Close trends"
                onClick={() => dialog.current?.close()}
              >
                <X size={20} />
              </button>
            </div>
            {row && brief ? (
              <div className="trend-detail">
                <button onClick={() => choose(null)}>← Back to trends</button>
                <p>
                  {categoryOf(row)} · {row.source} · {row.metric}
                </p>
                <h2>{row.title}</h2>
                <a href={row.url} target="_blank" rel="noopener noreferrer">
                  See original source ↗
                </a>
                <h2>{brief.name}</h2>
                <p>{brief.text}</p>
                <a className="trend-go" href={base + link}>
                  Use in Quick Ad →
                </a>
                <a className="trend-go" href={base + "/studio" + link}>
                  Creative Studio
                </a>
                <a
                  className="trend-go"
                  href={base + "/studio" + link + "&event=1"}
                >
                  Event Journey
                </a>
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(brief.text);
                      tell("Direction copied.");
                    } catch {
                      tell("Select the direction above to copy it.");
                    }
                  }}
                >
                  Copy direction
                </button>
                <p>No render starts until you approve it.</p>
              </div>
            ) : (
              <>
                <div className="theme-pages">
                  <p>
                    {list
                      ? "Checked " +
                        new Date(list.checked).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "Checking sources…"}
                  </p>
                  <button disabled={busy} onClick={() => refresh()}>
                    <RefreshCw size={15} />
                    {busy ? "Checking…" : "Check now"}
                  </button>
                </div>
                {available?.signals.length &&
                latest &&
                available.checked > latest.checked ? (
                  <button
                    disabled={busy}
                    onClick={() => move(lists.append(available))}
                  >
                    Updated charts available →
                  </button>
                ) : null}
                {list && (
                  <>
                    <div className="trend-filters">
                      <label>
                        Category
                        <select
                          aria-label="Category"
                          value={category}
                          onChange={(e) => {
                            group(e.target.value);
                            select("");
                            setPage(0);
                          }}
                        >
                          <option value="">All ({signals.length})</option>
                          {categories.map((c) => (
                            <option key={c} value={c}>
                              {c} (
                              {
                                signals.filter((r) => categoryOf(r) === c)
                                  .length
                              }
                              )
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Source
                        <select
                          aria-label="Source"
                          value={source}
                          onChange={(e) => {
                            select(e.target.value);
                            setPage(0);
                          }}
                        >
                          <option value="">All ({sources.length})</option>
                          {sources.map((c) => (
                            <option key={c} value={c}>
                              {c} ({subset.filter((r) => r.source === c).length}
                              )
                            </option>
                          ))}
                        </select>
                      </label>
                      <div>
                        <input
                          type="search"
                          aria-label="Search trends"
                          placeholder="Search trends or party ideas"
                          value={query}
                          onChange={(e) => {
                            search(e.target.value);
                            setPage(0);
                          }}
                        />
                        {(query || category || source) && (
                          <button onClick={reset}>Clear</button>
                        )}
                      </div>
                    </div>
                    {!rows.length ? (
                      <p role="status">
                        No matches. Clear filters or try a different search.
                      </p>
                    ) : (
                      <>
                        <div className="theme-list" aria-live="polite">
                          {rows.slice(start, start + 4).map((signal, i) => (
                            <button
                              key={signal.source + signal.title + signal.url}
                              onClick={() => {
                                tell("");
                                choose(start + i);
                              }}
                            >
                              <small>
                                {categoryOf(signal)} · {signal.source} ·{" "}
                                {signal.metric}
                              </small>
                              <strong>{signal.title}</strong>
                              <span>{trendBrief(signal.key)?.hook}</span>
                              <i>Use →</i>
                            </button>
                          ))}
                        </div>
                        <div className="theme-pages">
                          <button disabled={!page} onClick={() => setPage(0)}>
                            First
                          </button>
                          <button
                            disabled={!page}
                            onClick={() => setPage(page - 1)}
                          >
                            Back
                          </button>
                          <span role="status">
                            {start + 1}–{Math.min(start + 4, rows.length)} of{" "}
                            {rows.length}
                          </span>
                          <button
                            disabled={start + 4 >= rows.length}
                            onClick={() => setPage(page + 1)}
                          >
                            {start + 4 >= rows.length ? "End" : "Next 4"}
                          </button>
                        </div>
                      </>
                    )}
                    {lists.entries.length > 1 && (
                      <details>
                        <summary>
                          Earlier lists · {current + 1} of{" "}
                          {lists.entries.length}
                        </summary>
                        <HistoryNav
                          index={current}
                          count={lists.entries.length}
                          onMove={move}
                          label="Earlier trend lists"
                        />
                      </details>
                    )}
                    {list.unavailable.length > 0 && (
                      <p>Unavailable · {list.unavailable.join(", ")}</p>
                    )}
                  </>
                )}
              </>
            )}
            {notice && <p role="status">{notice}</p>}
          </dialog>,
          document.body,
        )}
    </>
  );
}
