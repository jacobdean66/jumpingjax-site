"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Clip = {
  validUntil?: number;
  still?: string;
  id: string;
  engine: string;
  state: string;
  detail?: string;
  url?: string;
  reserve: number;
  seconds: number;
  quality: string;
  aspect: string;
  metrics?: { runtime_s: number; estimate: number };
  reviews?: Record<string, string>;
};
const active = (row: Clip) =>
  ["queued", "starting", "rendering", "reviewing", "canceling"].includes(
    row.state,
  );
const field =
  "min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white p-2 text-sm text-slate-900";
const action =
  "min-h-11 rounded-xl bg-indigo-800 p-2 font-semibold text-white disabled:opacity-50";
export default function ModalStudio({
  preferModal = false,
  base,
  token,
  blocked,
  original,
  legacy,
  canStart,
  room,
}: {
  preferModal?: boolean;
  base: string;
  token: string;
  blocked: boolean;
  original: string;
  legacy: React.ReactNode;
  canStart: boolean;
  room: boolean;
}) {
  const [engine, choose] = useState(preferModal ? "auto" : "replicate"),
    [quality, setQuality] = useState("economy"),
    [seconds, duration] = useState(5);
  const [aspect, shape] = useState("9:16"),
    [audio, sound] = useState(false),
    [exportHD, hd] = useState(false);
  const [history, save] = useState<Clip[]>([]),
    [engines, allow] = useState<string[]>([]),
    [current, select] = useState("");
  const [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [checked, confirm] = useState(false);
  const [before, toggle] = useState(false);
  const lock = useRef(false),
    request = useRef(""),
    last = useRef(""),
    sequence = useRef(0);
  const read = useCallback(
    async (action = "list", jobId?: string, checked = false) => {
      const version = ++sequence.current;
      const res = await fetch(base + "/modal-video", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action, jobId, checked }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Status unavailable.");
      if (version !== sequence.current) return;
      const rows: Clip[] = data.history;
      if (
        last.current &&
        rows.some((r) => r.id === last.current && r.state === "review") &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification("Jumping Jax video ready for review");
        } catch {}
      }
      last.current = rows.find(active)?.id || "";
      allow(data.engines);
      save((old) =>
        rows.map((item) => {
          const prev = old.find((x) => x.id === item.id);
          if (
            prev?.url &&
            item.url &&
            (prev.validUntil ?? 0) > Date.now() + 120000
          )
            return { ...item, url: prev.url, validUntil: prev.validUntil };
          return item;
        }),
      );
    },
    [base, token],
  );
  const running = history.find(active);
  const polling = !!running;
  const refresh = useCallback(
    () =>
      read().catch(() => {
        allow([]);
        warn("Unable to refresh Modal jobs. Check connection and retry.");
      }),
    [read],
  );
  useEffect(() => {
    const reload = () => {
      if (!lock.current) void refresh();
    };
    reload();
    const timer = setInterval(reload, polling ? 5000 : 60000);
    window.addEventListener("focus", reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", reload);
    };
  }, [refresh, polling]);
  const clip = history.find((h) => h.id === current) ?? history[0];
  const wan =
      engine === "wan" ||
      (engine === "auto" &&
        engines.includes("wan") &&
        !engines.includes("ltx")),
    ready = engines.includes(wan ? "wan" : "ltx");
  const width = wan
    ? quality === "high"
      ? 1280
      : 832
    : ({ economy: 768, standard: 1024, high: 1536 }[quality] ?? 768);
  const height = wan
    ? quality === "high"
      ? 704
      : 480
    : Math.ceil((width * 9) / 16 / 64) * 64;
  const dims =
    room || aspect === "16:9"
      ? [width, height]
      : aspect === "9:16"
        ? [height, width]
        : [height, height];
  const timings = history.filter(
    (h) =>
      h.engine === running?.engine &&
      h.quality === running?.quality &&
      h.seconds === running?.seconds &&
      h.metrics?.runtime_s,
  );
  async function act(kind: string) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      if (kind === "start") {
        request.current ||= crypto.randomUUID();
        const res = await fetch(base + "/generate-media", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            token,
            idempotencyKey: request.current,
            modal: {
              engine: wan ? "wan" : engine,
              quality,
              seconds: wan ? 5 : seconds,
              aspect,
              audio: wan ? false : audio,
              exportHD,
            },
          }),
          signal: AbortSignal.timeout(30000),
        });
        const data = await res.json();
        if (!res.ok) {
          request.current = "";
          throw Error(data.error || "Could not submit.");
        }
        request.current = "";
        confirm(false);
        select(data.jobId);
        toggle(false);
        await read();
      } else
        await read(kind, kind === "cancel" ? running?.id : clip?.id, checked);
      confirm(false);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Reconnect and check job history.");
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      {canStart && (
        <>
          <label className="font-bold">
            Video engine
            <select
              className={field}
              value={engine}
              disabled={busy}
              onChange={(e) => {
                choose(e.target.value);
                if (e.target.value === "wan") {
                  duration(5);
                  sound(false);
                }
              }}
            >
              <option value="replicate">Replicate · paid</option>
              <option value="auto">
                Modal Automatic{wan && engine === "auto" ? " · Wan 2.2" : ""}
              </option>
              <option disabled={!engines.includes("ltx")} value="ltx">
                LTX-2.5 · L40S
              </option>
              <option disabled={!engines.includes("wan")} value="wan">
                Wan 2.2 · A100
              </option>
            </select>
          </label>
          {engine === "replicate" ? (
            running ? (
              <p>
                Finish or cancel the current job before switching providers.
              </p>
            ) : (
              legacy
            )
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1">
                <select
                  aria-label="Quality"
                  className={field}
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                >
                  <option value="economy">Economy preview</option>
                  <option value="standard">Standard</option>
                  <option value="high">High quality</option>
                </select>
                <select
                  aria-label="Length"
                  className={field}
                  value={wan ? 5 : seconds}
                  onChange={(e) => duration(+e.target.value)}
                >
                  {[5, 10, 15].map((n) => (
                    <option key={n} disabled={wan && n > 5} value={n}>
                      {n} seconds
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Format"
                  className={field}
                  value={aspect}
                  onChange={(e) => shape(e.target.value)}
                >
                  {["9:16", "1:1", "16:9"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <label className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={exportHD}
                    onChange={(e) => hd(e.target.checked)}
                  />
                  1080 export
                </label>
              </div>
              {!wan && (
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={audio}
                    onChange={(e) => sound(e.target.checked)}
                  />
                  Ambient sound · no music
                </label>
              )}
              <p>
                {room ? "People layer" : "Render"} {dims.join("×")}
                {wan
                  ? " native"
                  : " · latent 2× from " + dims.map((n) => n / 2).join("×")}
                {exportHD ? " · scaled to HD" : ""}
              </p>
              <p>
                Reservation {wan ? "$2.80" : "$2.30"} including startup.{" "}
                {ready
                  ? ""
                  : "Check the remaining allowance and engine availability."}
              </p>
              {ready &&
                typeof window !== "undefined" &&
                "Notification" in window &&
                Notification.permission === "default" && (
                  <button
                    type="button"
                    className={field}
                    onClick={async () => {
                      try {
                        warn(
                          (await Notification.requestPermission()) === "granted"
                            ? "Page notifications enabled."
                            : "Notifications blocked by the browser.",
                        );
                      } catch {
                        warn("Notifications unavailable on this device.");
                      }
                    }}
                  >
                    Notify while this page is open
                  </button>
                )}
              <button
                type="button"
                className={action}
                disabled={busy || blocked || !!running || !ready}
                onClick={() => act("start")}
              >
                {busy
                  ? "Checking…"
                  : history.length
                    ? "Regenerate a new version"
                    : "Render on Modal"}
              </button>
            </>
          )}
        </>
      )}
      {running && (
        <div role="status">
          <progress className="w-full" />
          {running.state} · Safe to close
          {timings.length > 0 && (
            <p>
              Typical worker time{" "}
              {Math.round(
                timings.reduce((a, h) => a + (h.metrics?.runtime_s ?? 0), 0) /
                  timings.length,
              )}
              s
            </p>
          )}
          {running.state !== "canceling" && (
            <button
              type="button"
              className={field}
              disabled={busy}
              onClick={() => act("cancel")}
            >
              Cancel render
            </button>
          )}
        </div>
      )}
      {clip && (
        <>
          <select
            aria-label="Saved videos"
            className={field}
            value={clip.id}
            onChange={(e) => {
              select(e.target.value);
              confirm(false);
              toggle(false);
            }}
          >
            {history.map((h, i) => (
              <option key={h.id} value={h.id}>
                V{history.length - i} · {h.engine} · {h.seconds}s · {h.state}
              </option>
            ))}
          </select>
          {clip.metrics?.runtime_s != null && (
            <p>
              {Math.round(clip.metrics.runtime_s)}s on worker · estimated $
              {clip.metrics.estimate.toFixed(2)}
            </p>
          )}
          {clip.detail && <p role="status">{clip.detail}</p>}
          {clip.url && (
            <>
              {before ? (
                <img
                  className="h-[40svh] w-full object-contain"
                  src={clip.still || original}
                  alt="Approved still"
                />
              ) : (
                <video
                  key={clip.id}
                  className="h-[40svh] w-full rounded-xl bg-black object-contain"
                  controls
                  playsInline
                  src={clip.url}
                  onError={() =>
                    warn("Playback unavailable. Refresh the private link.")
                  }
                />
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={field}
                  onClick={() => toggle(!before)}
                >
                  {before ? "Show animation" : "Compare still"}
                </button>
                <a
                  className={field + " text-center"}
                  href={
                    clip.url +
                    (clip.url.includes("?") ? "&" : "?") +
                    "download=jax.mp4"
                  }
                  download
                >
                  Download
                </a>
              </div>
            </>
          )}
          {clip.reviews &&
            Object.entries(clip.reviews).map(([k, v]) => (
              <p key={k}>
                {k} · {v}
              </p>
            ))}
          {clip.state === "review" &&
            (!clip.still || clip.still === original) && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => confirm(e.target.checked)}
                  />{" "}
                  I verified faces, safe play, motion, location, equipment,
                  branding, rights and call to action.
                </label>
                <button
                  type="button"
                  className={action}
                  disabled={!checked || busy}
                  onClick={() => act("approve")}
                >
                  Approve private clip · no publishing
                </button>
              </>
            )}
        </>
      )}
      {error && (
        <div role="alert">
          {error}
          <button type="button" className={field} onClick={() => act("list")}>
            Refresh status
          </button>
        </div>
      )}
    </div>
  );
}
