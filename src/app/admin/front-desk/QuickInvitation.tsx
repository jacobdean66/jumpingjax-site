"use client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { QuickInfo } from "@/lib/facility-parties/invitations/quick-view";
import {
  quickQuantity,
  usableTheme,
} from "@/lib/facility-parties/invitations/quick";
import { sheetSize } from "@/lib/facility-parties/invitations/print-size";
import { printedBackDesign } from "@/lib/facility-parties/invitations/back";
import { envelopeParty } from "@/lib/facility-parties/invitations/envelope";
import { MemoriesSwitch } from "@/components/facility-parties/PartyMemories";
import { useAlbumWording } from "@/components/facility-parties/useAlbumWording";
import { PartyInvitationCard } from "@/components/facility-parties/PartyInvitationCard";
import { InvitationBack } from "@/components/facility-parties/InvitationBack";
import { encodeInvitationQr } from "@/components/facility-parties/InvitationQrSource";
import "@fontsource/fredoka/latin-700.css";

// Render at the printed card dimensions so fonts and QR codes scale together.
function CardPreview({
  size,
  children,
}: {
  size: ReturnType<typeof sheetSize>;
  children: ReactNode;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const width = size.cardWidth * 96;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / width),
    );
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div
      ref={frame}
      className="relative mt-1 overflow-hidden bg-white text-left font-normal shadow"
      style={{ aspectRatio: size.cardWidth / size.cardHeight }}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{
          width,
          height: size.cardHeight * 96,
          transform: `scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

const secondary =
  "min-h-12 rounded-xl border border-sky-200 bg-white px-3 text-sky-900 disabled:opacity-50";
export function QuickInvitation({ id }: { id: string }) {
  const url =
    "/api/admin/facility/" + encodeURIComponent(id) + "/invitation/quick";
  const [info, set] = useState<QuickInfo>();
  const [count, change] = useState<string>();
  const [open, toggle] = useState(false);
  const [saving, wait] = useState(false);
  const [theme, setTheme] = useState("");
  const [palette, pick] = useState("");
  const [error, warn] = useState("");
  const [retry, refresh] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data: QuickInfo = await res.json();
        if (controller.signal.aborted) return;
        set(data);
        warn("");
        if (data.busy) timer = setTimeout(load, 8000);
      } catch {
        if (!controller.signal.aborted)
          warn("Quick Print is unavailable. You can still open the editor.");
      }
    }
    void load();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, retry]);
  async function save(action: string, gender?: string) {
    wait(true);
    warn("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          theme: action === "theme" ? theme.trim() : undefined,
          gender,
          palette: palette || undefined,
          revision: info?.revision,
        }),
      });
      if (!res.ok) throw Error();
      set(await res.json());
      refresh((n) => n + 1);
      toggle(action !== "gender");
    } catch {
      warn("Couldn’t save. Refresh and retry.");
    } finally {
      wait(false);
    }
  }
  const ready = info && "view" in info ? info : undefined;
  const album = useAlbumWording(ready?.album);
  const view = ready?.view;
  const size = view && sheetSize(view.snapshot, "letter");
  const value = count ?? String(info?.quantity ?? 4);
  const rounded = quickQuantity(value);
  return (
    <section className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-base font-bold">
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="underline" onClick={() => refresh((n) => n + 1)}>
            Refresh
          </button>
        </p>
      )}
      {info ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{info.theme || "Theme not set"}</span>
            <select
              aria-label="Child’s gender"
              className="min-h-11 max-w-full rounded-lg border px-1"
              disabled={saving || info.busy}
              value={info.gender}
              onChange={(e) => void save("gender", e.target.value)}
            >
              <option disabled value="">
                Gender not set
              </option>
              <option>Boy</option>
              <option>Girl</option>
              <option>No preference</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              role="status"
              className={view ? "text-emerald-800" : "text-amber-900"}
            >
              {info.message}
            </span>
            <span className="rounded-full bg-sky-50 px-3 py-2 text-sky-900">
              <MemoriesSwitch id={id} compact />
            </span>
          </div>
          {info.needsTheme && (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (usableTheme(theme) && !saving && !info.busy)
                  void save("theme");
              }}
            >
              <input
                aria-label="Party theme"
                required
                maxLength={160}
                placeholder="Enter party theme"
                className="min-h-11 w-36 grow rounded-xl border border-slate-300 px-3 text-base"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
              />
              <button
                disabled={saving || info.busy || !usableTheme(theme)}
                className="min-h-12 rounded-xl bg-sky-800 px-3 text-white disabled:opacity-50"
              >
                Save &amp; Generate
              </button>
            </form>
          )}
          {(view || info.canGenerate) && (
            <>
              {view && <h3 className="pt-2 text-lg">Print saved copies</h3>}
              <form
                action={
                  "/admin/facility/invitations/" +
                  encodeURIComponent(id) +
                  "/quick"
                }
                target="_blank"
                className="flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  if (!rounded || !view || saving) e.preventDefault();
                  else change(String(rounded));
                }}
              >
                {view && (
                  <label className="text-base">
                    Copies
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max="200"
                      required
                      className="mt-1 block h-12 w-20 rounded-xl border border-slate-300 px-2 text-base"
                      value={value}
                      onChange={(e) => change(e.target.value)}
                      onBlur={() => {
                        if (rounded) change(String(rounded));
                      }}
                    />
                  </label>
                )}
                {!view && info.canGenerate && (
                  <button
                    type="button"
                    className="min-h-12 rounded-xl bg-sky-800 px-4 text-white disabled:opacity-50"
                    disabled={saving}
                    onClick={() => void save("generate")}
                  >
                    {saving ? "Starting…" : "Create picture automatically"}
                  </button>
                )}
                {view && (
                  <>
                    <input type="hidden" name="count" value={rounded ?? ""} />
                    <button
                      className="min-h-12 rounded-xl bg-sky-800 px-3 text-white disabled:opacity-40"
                      disabled={!view || !rounded || saving}
                    >
                      Quick Print
                    </button>
                    <button
                      type="button"
                      className={secondary}
                      disabled={!view}
                      aria-expanded={open}
                      aria-controls={"preview-" + id}
                      onClick={() => toggle(!open)}
                    >
                      {open ? "Hide preview" : "Preview"}
                    </button>
                  </>
                )}
              </form>
              {view && (
                <p
                  aria-live="polite"
                  className="text-base font-medium text-slate-700"
                >
                  {rounded
                    ? rounded +
                      " invitations · " +
                      rounded / 4 +
                      (rounded === 4 ? " sheet" : " sheets") +
                      " · 4 per sheet"
                    : "Enter a whole number from 1 to 200."}
                </p>
              )}
            </>
          )}
          {open && view && size && ready && (
            <div
              id={"preview-" + id}
              className="grid grid-cols-1 gap-3 rounded-xl bg-slate-100 p-2 text-center text-base"
            >
              <div>
                Front
                <CardPreview size={size}>
                  <PartyInvitationCard
                    {...view}
                    compact
                    sheetMode
                    sheetReadable
                  />
                </CardPreview>
              </div>
              <div>
                Back
                <CardPreview size={size}>
                  <InvitationBack
                    guestUrl={ready.guestUrl}
                    image={encodeInvitationQr(ready.guestUrl, true)}
                    design={printedBackDesign(view.snapshot.backDesign, album)}
                    party={envelopeParty(view.snapshot, view)}
                  />
                </CardPreview>
              </div>
            </div>
          )}
          {info.canGenerate && (
            <details>
              <summary className="cursor-pointer py-3 text-sky-800">
                Artwork options
              </summary>
              <div className="flex flex-wrap gap-2">
                <select
                  className="max-w-full rounded-lg border px-1"
                  aria-label="Artwork colors"
                  value={palette}
                  onChange={(e) => pick(e.target.value)}
                >
                  <option value="">Automatic colors</option>
                  <option value="Boy">Blue, green & red</option>
                  <option value="Girl">Pink, violet & teal</option>
                  <option value="No preference">Theme colors</option>
                </select>
                {view && (
                  <button
                    type="button"
                    className={secondary}
                    disabled={saving}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Replace this automatically generated picture with a new one?",
                        )
                      )
                        void save("generate");
                    }}
                  >
                    Regenerate
                  </button>
                )}
              </div>
            </details>
          )}
        </>
      ) : (
        !error && "Loading invitation…"
      )}
    </section>
  );
}
