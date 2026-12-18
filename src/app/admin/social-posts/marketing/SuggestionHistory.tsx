"use client";
import { createContext, useContext, useSyncExternalStore } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import "./history.css";

// Keep each owner's suggestions in this tab. The in-memory copy also works when
// private browsing or a full storage quota prevents writes.
export const SuggestionScope = createContext("marketing");
export function SuggestionOwner({
  scope,
  children,
}: {
  scope: string;
  children: React.ReactNode;
}) {
  return (
    <SuggestionScope.Provider value={scope}>
      {children}
    </SuggestionScope.Provider>
  );
}
const cache = new Map<string, readonly unknown[]>();
const empty: readonly never[] = [];
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
function read(key: string): readonly unknown[] {
  const cached = cache.get(key);
  if (cached) return cached;
  let values: readonly unknown[] = empty;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "[]");
    if (Array.isArray(saved)) values = saved;
  } catch {}
  cache.set(key, values);
  return values;
}
function store(key: string, entries: readonly unknown[]) {
  cache.set(key, entries);
  try {
    if (entries.length) sessionStorage.setItem(key, JSON.stringify(entries));
    else sessionStorage.removeItem(key);
  } catch {}
  listeners.forEach((fn) => fn());
}
export function useSuggestions<T>(field: string) {
  const key =
    "jjx.suggestions.v1." +
    JSON.stringify([useContext(SuggestionScope), field]);
  const entries = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => empty,
  ) as readonly T[];
  function append(...values: T[]) {
    const all = [...read(key), ...values];
    store(key, all);
    return all.length - 1;
  }
  return { entries, append, clear: () => store(key, empty) };
}
export function HistoryNav({
  index,
  count,
  onMove,
  label = "Suggestion history",
}: {
  index: number;
  count: number;
  onMove: (index: number) => void;
  label?: string;
}) {
  if (count < 2) return null;
  return (
    <div className="jjx-history" role="group" aria-label={label}>
      <button type="button" disabled={index <= 0} onClick={() => onMove(0)}>
        <ChevronsLeft size={16} />
        First
      </button>
      <button
        type="button"
        aria-label="Previous set"
        title="Previous set"
        disabled={index <= 0}
        onClick={() => onMove(index - 1)}
      >
        <ChevronLeft size={19} />
      </button>
      <span role="status">
        {index + 1} / {count}
      </span>
      <button
        type="button"
        aria-label="Next set"
        title="Next set"
        disabled={index >= count - 1}
        onClick={() => onMove(index + 1)}
      >
        <ChevronRight size={19} />
      </button>
      <button
        type="button"
        disabled={index >= count - 1}
        onClick={() => onMove(count - 1)}
      >
        Latest
        <ChevronsRight size={16} />
      </button>
    </div>
  );
}
