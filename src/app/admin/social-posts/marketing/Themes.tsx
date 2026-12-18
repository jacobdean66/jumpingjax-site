"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { worlds } from "@/lib/social-posts/creative";
import { useSuggestions } from "./SuggestionHistory";
import "./themes.css";

const size = 4;
const pages = Math.ceil(worlds.length / size);
const key = "jjx.nextThemePage";

export default function Themes({
  value = "",
  change,
  single = false,
  max = 150,
}: {
  value?: string;
  change: (v: string) => void;
  single?: boolean;
  max?: number;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState(0);
  const history = useSuggestions<number>("themes");
  const [picked, pick] = useState<string[]>([]);
  const names = picked.join(" + ");
  const merged = Array.from(
    new Set(
      [...value.split(" + "), ...picked].map((v) => v.trim()).filter(Boolean),
    ),
  ).join(" + ");
  function go(to: number) {
    const index = (to + pages) % pages;
    setPage(index);
    try {
      localStorage.setItem(key, String((index + 1) % pages));
    } catch {
      /* Storage is optional. */
    }
  }
  function open() {
    let start = (page + 1) % pages;
    try {
      const raw = localStorage.getItem(key);
      const n = Number(raw);
      if (raw !== null && Number.isInteger(n) && n >= 0 && n < pages) start = n;
      else start = Math.floor(Math.random() * pages);
    } catch {
      /* Still browsable with private storage disabled. */
    }
    if (!history.entries.length) history.append(start);
    pick([]);
    go(start);
    ref.current?.showModal();
  }
  function applySelection(v: string) {
    change(v);
    ref.current?.close();
  }
  return (
    <>
      <button
        className="jjx-five"
        type="button"
        aria-haspopup="dialog"
        onClick={open}
      >
        {worlds.length} themes
      </button>
      {typeof document !== "undefined" &&
        createPortal(
          <dialog
            className="jjx-themes"
            ref={ref}
            aria-label="Creative themes"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                go(page + (e.key === "ArrowRight" ? 1 : -1));
              }
            }}
          >
            <div className="theme-top">
              <div>
                <h2>Creative themes</h2>
                <p aria-live="polite">
                  {page * size + 1}–{Math.min(worlds.length, (page + 1) * size)}{" "}
                  of {worlds.length} · {single ? "Choose one" : "Mix or match"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close themes"
                onClick={() => ref.current?.close()}
              >
                <X size={21} />
              </button>
            </div>
            <div className="theme-list">
              {worlds
                .slice(page * size, (page + 1) * size)
                .map(([name, , premise], i) => {
                  const active = single
                    ? value === name
                    : picked.includes(name);
                  return (
                    <button
                      type="button"
                      key={name}
                      aria-pressed={active}
                      onClick={() => {
                        if (single) {
                          applySelection(name);
                          return;
                        }
                        pick(
                          active
                            ? picked.filter((x) => x !== name)
                            : [...picked, name],
                        );
                      }}
                    >
                      <strong>{name}</strong>
                      <span>{premise}</span>
                      <i aria-hidden>
                        {active ? (
                          <Check size={16} />
                        ) : (
                          String(page * size + i + 1).padStart(2, "0")
                        )}
                      </i>
                    </button>
                  );
                })}
            </div>
            <div className="theme-pages">
              <button
                type="button"
                disabled={page === history.entries[0]}
                title="First themes shown in this tab"
                onClick={() => go(history.entries[0] ?? 0)}
              >
                First
              </button>
              <button type="button" onClick={() => go(page - 1)}>
                <ArrowLeft size={17} />
                Back
              </button>
              <span>
                {page + 1} / {pages}
              </span>
              <button type="button" onClick={() => go(page + 1)}>
                Next 4 <ArrowRight size={17} />
              </button>
            </div>
            {!!picked.length && (
              <div className="theme-use">
                <button type="button" onClick={() => pick([])}>
                  Clear
                </button>
                {value.trim() && (
                  <button
                    type="button"
                    disabled={merged.length > max}
                    onClick={() => applySelection(merged)}
                  >
                    Add to mine
                  </button>
                )}
                <button
                  type="button"
                  disabled={names.length > max}
                  onClick={() => applySelection(names)}
                >
                  {value.trim() ? "Replace" : "Use"} · {picked.length}
                </button>
                {merged.length > max && (
                  <small>Choose fewer themes to fit {max} characters.</small>
                )}
              </div>
            )}
          </dialog>,
          document.body,
        )}
    </>
  );
}
