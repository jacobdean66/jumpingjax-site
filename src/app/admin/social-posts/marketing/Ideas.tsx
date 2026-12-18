"use client";
import { useEffect, useRef, useState, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { five, type Kind, type Context } from "@/lib/social-posts/idea-deck";
import { HistoryNav, useSuggestions } from "./SuggestionHistory";
import "./ideas.css";
export const IdeaContext = createContext<Context>({});
type Choice = ReturnType<typeof five>[number];
let fallback = Math.floor(Math.random() * 80);
// Only a rotating counter is stored. Photo names, copy and prompts stay out of storage.
export function advance(kind: Kind) {
  const key = "jjx.five." + kind;
  try {
    const raw = localStorage.getItem(key);
    const n = raw === null ? fallback : Number(raw) || 0;
    localStorage.setItem(key, String((n + 1) % 240));
    return n;
  } catch {
    return fallback++;
  }
}
export default function Ideas({
  kind,
  value = "",
  change,
  max = 1600,
  context,
  label,
  scene,
  button,
}: {
  kind: Kind;
  value?: string;
  change?: (v: string) => void;
  max?: number;
  context?: Context;
  label?: string;
  scene?: (row: Choice) => void;
  button?: string;
}) {
  const inherited = useContext(IdeaContext);
  const source = { ...inherited, ...context };
  // Replay the original inputs, even when the owner has changed the theme.
  const trail = useSuggestions<{ context: Context; seed: number }>(
    "picker." + [kind, label, button].join("."),
  );

  const [rows, set] = useState<Choice[]>([]),
    [picked, pick] = useState<string[]>([]),
    [index, update] = useState(0);
  const c = trail.entries[index]?.context || source;
  const box = useRef<HTMLDialogElement>(null),
    list = useRef<HTMLDivElement>(null);
  function refresh() {
    const seed = advance(kind);
    update(trail.append({ context: source, seed }));
    set(five(kind, source, seed));
    list.current?.scrollTo(0, 0);
  }
  function revisit(i: number) {
    const original = trail.entries[i];
    if (!original) return;
    update(i);
    set(five(kind, original.context, original.seed));
    list.current?.scrollTo(0, 0);
  }
  useEffect(() => {
    if (rows.length && !box.current?.open) box.current?.showModal();
  }, [rows]);
  const multi = [
    "Direction",
    "Caption",
    "Setting",
    "Action",
    "Reaction",
    "Motion",
    "Narration",
  ].includes(kind);
  const join = " ";
  const selected = picked.join(join);
  const combined = [value.trim(), selected].filter(Boolean).join(join);
  function close() {
    box.current?.close();
    set([]);
    pick([]);
  }
  function apply(v: string) {
    change?.(v);
    close();
  }
  return (
    <>
      <button
        className="jjx-five"
        type="button"
        aria-haspopup="dialog"
        onClick={refresh}
      >
        {button || "5 ideas"}
        <span className="sr-only"> for {label || kind}</span>
      </button>
      {!!rows.length &&
        createPortal(
          <dialog
            ref={box}
            aria-label={(label || kind) + " ideas"}
            className="jjx-ideas"
            onCancel={close}
          >
            <header>
              <strong>{label || kind} · 5 ideas</strong>
              <button type="button" onClick={close}>
                Close
              </button>
            </header>
            <section>
              <span>
                {[
                  c.theme,
                  c.venue || c.product || c.campaign?.replaceAll("-", " "),
                ]
                  .filter(Boolean)
                  .join(" · ") || "Jumping Jax"}
              </span>
              <button type="button" onClick={refresh}>
                ↻ Refresh 5
              </button>
            </section>
            <HistoryNav
              index={index}
              count={trail.entries.length}
              onMove={revisit}
            />
            <div ref={list} className="jjx-options">
              <p role="status">
                Set {index + 1} ·{" "}
                {multi
                  ? "Pick one or mix several. Refresh keeps your picks."
                  : "Choose a suggestion to use it."}
              </p>
              {rows.map((row, i) => {
                const active = picked.includes(row.text);
                return (
                  <article key={i}>
                    <button
                      type="button"
                      aria-pressed={multi ? active : undefined}
                      onClick={() => {
                        if (kind === "Scene" && scene) {
                          scene(row);
                          close();
                          return;
                        }
                        if (!multi) {
                          apply(row.text);
                          return;
                        }
                        pick(
                          active
                            ? picked.filter((x) => x !== row.text)
                            : [...picked, row.text],
                        );
                      }}
                    >
                      <b>
                        {active ? "✓ " : i + 1 + ". "}
                        {kind === "Scene" || kind === "Direction"
                          ? row.title
                          : row.option}
                      </b>
                      {["Scene", "Direction"].includes(kind) && (
                        <span>{row.preview}</span>
                      )}
                      {row.example && <span>{row.example}</span>}
                    </button>
                    {kind === "Direction" && (
                      <div>
                        {[
                          ["Action", row.action],
                          ["Camera", row.lens],
                          ["Ending", row.finish],
                        ]
                          .slice(0, c.image ? 2 : 3)
                          .map(([k, v]) => (
                            <button
                              type="button"
                              title={v}
                              key={k}
                              aria-pressed={picked.includes(v)}
                              onClick={() =>
                                pick(
                                  picked.includes(v)
                                    ? picked.filter((x) => x !== v)
                                    : [...picked, v],
                                )
                              }
                            >
                              {k}
                            </button>
                          ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            {picked.length > 0 && (
              <footer>
                <p>{selected}</p>
                <div>
                  <button type="button" onClick={() => pick([])}>
                    Clear
                  </button>
                  {!!value.trim() && (
                    <button
                      type="button"
                      disabled={combined.length > max}
                      onClick={() => apply(combined)}
                    >
                      Add to mine
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selected.length > max}
                    onClick={() => apply(selected)}
                  >
                    {value.trim() ? "Replace" : "Use"} · {picked.length}
                  </button>
                </div>
                {combined.length > max && (
                  <small>
                    Limit {max} characters. Shorten the selection or existing
                    text.
                  </small>
                )}
              </footer>
            )}
          </dialog>,
          document.body,
        )}
    </>
  );
}
