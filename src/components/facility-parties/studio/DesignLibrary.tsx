"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import type {
  LibraryRow,
  LibraryFrame,
} from "@/lib/facility-parties/invitations/design-library";
import type { Project } from "@/lib/facility-parties/invitations/studio";
import type { ThemeDesign } from "@/lib/facility-parties/invitations/theme-search";

export type SavedDesign = {
  picture?: ThemeDesign;
  studio?: Project;
  sources?: ThemeDesign[];
  meta: LibraryFrame;
  revision?: string;
  inspection?: { score: number; ideas?: string[] };
};
export async function library(
  booking: string,
  body: object,
  signal?: AbortSignal,
) {
  const res = await fetch(
    "/api/admin/facility/" +
      encodeURIComponent(booking) +
      "/invitation/library",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    },
  );
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Library unavailable.");
  return result;
}
const button =
  "min-h-11 rounded-xl bg-white px-3 py-2 text-sm font-bold text-indigo-900 ring-1 ring-inset ring-slate-300 disabled:opacity-50";
export function DesignLibrary({
  booking,
  open,
  remix,
}: {
  booking: string;
  remix?: (item: SavedDesign) => void;
  open: (item: SavedDesign) => void;
}) {
  const [visible, show] = useState(false),
    [items, set] = useState<LibraryRow[]>([]),
    [more, next] = useState(false),
    [page, go] = useState(0),
    [kind, category] = useState("all"),
    [search, find] = useState(""),
    [error, say] = useState(""),
    [revision, refresh] = useState(0),
    [busy, wait] = useState(false);
  const [selected, select] = useState<{ id: string; data: SavedDesign }>();
  useEffect(() => {
    if (!visible) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await library(
          booking,
          { action: "list", kind, search, page },
          ctrl.signal,
        );
        if (!ctrl.signal.aborted) {
          set(result.items);
          next(result.more);
          say("");
        }
      } catch {
        if (!ctrl.signal.aborted)
          say("Couldn’t load the library. Refresh to retry.");
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [visible, booking, revision, page, search, kind]);
  async function act(row: LibraryRow, action: string) {
    if (
      action === "delete" &&
      !confirm(
        "Delete this library entry? The current invitation stays unchanged.",
      )
    )
      return;
    wait(true);
    say("");
    try {
      const data = await library(booking, {
        action,
        id: row.id,
        favorite: !row.favorite,
        revision: selected?.data.revision,
      });
      if (action === "restore") {
        window.location.reload();
        return;
      }
      if (action === "open") select({ id: row.id, data });
      else {
        select(undefined);
        refresh((n) => n + 1);
      }
    } catch (e) {
      say(e instanceof Error ? e.message : "Try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <details
      onToggle={(e) => show(e.currentTarget.open)}
      className="my-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-950"
    >
      <summary className="cursor-pointer py-2 font-bold text-indigo-900">
        Design library &amp; draft recovery
      </summary>
      <p className="my-2">
        Reopen this party’s artwork and drafts, or apply a shared layout. Review
        the result before saving.
      </p>
      <input
        aria-label="Search designs"
        className="w-full rounded-xl border bg-white p-3 text-base"
        value={search}
        maxLength={100}
        onChange={(e) => {
          find(e.target.value);
          go(0);
        }}
        placeholder="Search designs"
      />
      <div className="my-2 flex flex-wrap gap-2">
        <select
          className="rounded-xl border bg-white px-3 text-base"
          aria-label="Category"
          value={kind}
          onChange={(e) => {
            category(e.target.value);
            go(0);
          }}
        >
          {Object.entries({
            all: "All designs",
            favorite: "Favorites",
            draft: "Drafts",
            version: "Saved versions",
            theme: "Themes",
            scene: "Scenes",
            layout: "Layouts",
            template: "Shared templates",
          }).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={button}
          onClick={() => refresh((n) => n + 1)}
        >
          Refresh
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!items.length && !error && <p>No designs shown.</p>}
      <fieldset disabled={busy} className="min-w-0">
        {items.map((row) => {
          const data = selected?.id === row.id ? selected.data : undefined;
          return (
            <div key={row.id} className="border-t py-3">
              <strong className="break-words">{row.title}</strong>
              <p className="mb-2 capitalize">
                {row.kind} · {new Date(row.updated_at).toLocaleString()}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  className={button}
                  type="button"
                  onClick={() => void act(row, "open")}
                >
                  Review
                </button>
                <button
                  className={button}
                  type="button"
                  aria-label="Favorite"
                  aria-pressed={row.favorite}
                  onClick={() => void act(row, "favorite")}
                >
                  {row.favorite ? "★" : "☆"}
                </button>
                <button
                  className={button}
                  type="button"
                  onClick={() => void act(row, "duplicate")}
                >
                  Duplicate
                </button>
                <button
                  className={button}
                  type="button"
                  onClick={() => void act(row, "delete")}
                >
                  Delete
                </button>
              </div>
              {data && (
                <div className="my-2 space-y-2 break-words">
                  {data.picture && (
                    <img
                      alt={data.picture.sourceText}
                      className="h-40 w-full object-contain"
                      src={data.picture.theme.imagePath}
                    />
                  )}
                  {data.studio && (
                    <p>{data.studio.layers.length} editable layers</p>
                  )}
                  {data.meta.prompt && <p>{data.meta.prompt}</p>}
                  {data.meta.ideas?.map((idea) => (
                    <p key={idea}>{idea}</p>
                  ))}
                  {data.inspection && (
                    <details>
                      <summary>
                        Last inspection · {data.inspection.score}/100
                      </summary>
                      {data.inspection.ideas?.map((t) => (
                        <p key={t}>{t}</p>
                      ))}
                    </details>
                  )}
                  {row.kind === "version" && data.revision && (
                    <button
                      type="button"
                      className={button}
                      onClick={() => {
                        if (
                          confirm(
                            "Replace the current invitation with this saved version? Unsaved edits will be lost.",
                          )
                        )
                          void act(row, "restore");
                      }}
                    >
                      Restore this version
                    </button>
                  )}
                  {data.picture && remix && (
                    <button
                      type="button"
                      className={button}
                      onClick={() => remix(data)}
                    >
                      Continue remix
                    </button>
                  )}
                  {data.studio || data.picture ? (
                    <button
                      type="button"
                      className={button}
                      onClick={() => open(data)}
                    >
                      Open in designer
                    </button>
                  ) : (
                    <p>
                      Standard layout without editable layers or confirmed
                      artwork.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </fieldset>
      {page > 0 && (
        <button type="button" className={button} onClick={() => go(page - 1)}>
          Previous
        </button>
      )}
      {more && (
        <button type="button" className={button} onClick={() => go(page + 1)}>
          Next
        </button>
      )}
    </details>
  );
}
