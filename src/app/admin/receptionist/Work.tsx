"use client";
import {
  useState,
  useSyncExternalStore,
  useRef,
  useEffect,
  useImperativeHandle,
  type Ref,
} from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { post } from "./PhoneLink";
import {
  toolSchema,
  type Tool,
  type Note,
  type Work,
} from "@/lib/receptionist/desk/work";
import "../inventory/inventory.css";
const Repair = dynamic(() =>
  import("../agents/CodeRepairClient").then((m) => m.CodeRepairClient),
);
const Editor = dynamic(() =>
  import("../inventory/InventoryItemForm").then((m) => m.InventoryItemForm),
);

function jpeg(source: CanvasImageSource, w: number, h: number) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1800 / Math.max(w, h));
  canvas.width = Math.max(1, w * scale);
  canvas.height = Math.max(1, h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx || !w || !h) throw Error();
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const q of [0.87, 0.7, 0.5]) {
    const data = canvas.toDataURL("image/jpeg", q);
    if (data.length <= 1000000) return data;
  }
  throw Error();
}
const subscribe = () => () => {};
export function useBrowserFeature(check: () => boolean) {
  return useSyncExternalStore(subscribe, check, () => false);
}
export type Sharing = "off" | "live" | "paused";
export type LiveScreen = { frame: () => string; stop: () => void };
export function Screen({
  liveRef,
  notify,
  screen,
  set,
  busy,
}: {
  liveRef: Ref<LiveScreen>;
  notify: (live: Sharing) => void;
  screen: string;
  set: (s: string) => void;
  busy: boolean;
}) {
  const [error, tell] = useState(""),
    [loading, lock] = useState(false);
  const video = useRef<HTMLVideoElement>(null),
    source = useRef<MediaStream | null>(null),
    version = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const supported = useBrowserFeature(
    () => typeof navigator.mediaDevices?.getDisplayMedia === "function",
  );
  const [mode, sharing] = useState<Sharing>("off");
  const [starting, startingVideo] = useState(false);
  const live = mode !== "off";
  function update(state: Sharing) {
    sharing(state);
    notify(state);
  }
  function toggle() {
    const track = source.current?.getVideoTracks()[0];
    if (!track || track.readyState !== "live") return stop();
    track.enabled = mode === "paused";
    update(track.enabled ? "live" : "paused");
    tell("");
  }
  function stop() {
    version.current++;
    const old = source.current;
    source.current = null;
    old?.getTracks().forEach((t) => t.stop());
    if (video.current) video.current.srcObject = null;
    startingVideo(false);
    update("off");
    lock(false);
  }
  useEffect(
    () => () => {
      version.current++;
      source.current?.getTracks().forEach((t) => t.stop());
      notify("off");
    },
    [notify],
  );
  function frame() {
    const el = video.current;
    if (
      !el ||
      !source.current?.getVideoTracks()[0]?.enabled ||
      source.current.getVideoTracks()[0]?.readyState !== "live" ||
      el.readyState < 2
    )
      throw Error("Sharing ended. Select a screen again.");
    return jpeg(el, el.videoWidth, el.videoHeight);
  }
  useImperativeHandle(liveRef, () => ({ frame, stop }));
  async function attach(file?: File, continuous = false) {
    stop();
    const current = version.current;
    lock(true);
    tell("");
    set("");
    try {
      if (file) {
        if (
          file.size > 15000000 ||
          !/^image\/(png|jpeg|webp|heic|heif)$/i.test(file.type)
        )
          throw Error();
        const url = URL.createObjectURL(file);
        try {
          const image = new window.Image();
          image.src = url;
          await image.decode();
          if (current === version.current)
            set(jpeg(image, image.naturalWidth, image.naturalHeight));
        } finally {
          URL.revokeObjectURL(url);
        }
      } else {
        startingVideo(true);
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
        if (current !== version.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        source.current = stream;
        stream.getVideoTracks()[0].addEventListener(
          "ended",
          () => {
            if (current === version.current) {
              stop();
              tell("Screen sharing ended.");
            }
          },
          { once: true },
        );
        const el = video.current!;
        el.srcObject = stream;
        el.muted = true;
        const play = el.play();
        // Safari may resolve play before a usable frame has arrived.
        let failed = false;
        void play.catch(() => {
          failed = true;
        });
        for (let i = 0; i < 160 && !failed; i++) {
          if (current !== version.current) return;
          if (
            !el.paused &&
            el.readyState >= 2 &&
            el.videoWidth &&
            el.videoHeight
          )
            break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        if (current !== version.current) return;
        if (failed || el.paused || el.readyState < 2 || !el.videoWidth)
          throw Error();
        startingVideo(false);
        if (continuous) update("live");
        else {
          set(frame());
          stop();
        }
      }
    } catch (e) {
      if (current === version.current) {
        stop();
        tell(
          file
            ? "Couldn’t open this image. Choose a PNG or JPEG under 15 MB."
            : e instanceof DOMException && e.name === "NotAllowedError"
              ? "Sharing was cancelled or blocked. Allow sharing when prompted or choose a screenshot."
              : "Screen sharing couldn’t start here. Try Safari on iOS 27 or later, or choose a screenshot.",
        );
      }
    } finally {
      if (current === version.current) lock(false);
    }
  }
  return (
    <details
      className="work-box"
      onToggle={(e) => {
        if (!e.currentTarget.open) stop();
      }}
    >
      <summary>
        Show Jax my screen{" "}
        {mode === "paused"
          ? "· Paused"
          : live
            ? "· Live"
            : screen
              ? "· Attached"
              : ""}
      </summary>
      <p>
        {supported
          ? "Send shares one fresh frame during live preview. Jax doesn’t record video."
          : "This browser can’t share a live screen. Take a screenshot, then choose it from Photos. For a live Jumping Jax page, use Computer control above."}{" "}
        Hide private details first. Screenshot replies stay out of saved chats.
      </p>
      <input
        hidden
        ref={picker}
        aria-label="Screenshot"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
        disabled={busy || loading || live}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void attach(f);
          e.target.value = "";
        }}
      />
      {!live && !starting && (
        <>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => picker.current?.click()}
          >
            {screen ? "Replace screenshot" : "Choose screenshot"}
          </button>
          {supported && (
            <>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => void attach()}
              >
                Capture one frame
              </button>
              <button
                type="button"
                disabled={busy || loading}
                onClick={() => void attach(undefined, true)}
              >
                Start live preview
              </button>
            </>
          )}
        </>
      )}
      {(live || starting) && (
        <div role="status">
          {starting
            ? "Waiting for screen sharing…"
            : mode === "paused"
              ? "Paused · Send shares text only. Your browser is still connected."
              : "Live · Send shares one frame"}
        </div>
      )}
      {live && (
        <button type="button" onClick={toggle}>
          {mode === "paused" ? "▶ Resume sharing" : "Ⅱ Pause sharing"}
        </button>
      )}
      {(live || starting) && (
        <button
          type="button"
          className="jax-stop"
          onClick={() => {
            stop();
            tell("");
          }}
        >
          Stop sharing
        </button>
      )}
      <video
        ref={video}
        muted
        playsInline
        autoPlay
        style={{
          display: live || starting ? "block" : "none",
          opacity: mode === "paused" ? 0 : 1,
          height: mode === "paused" ? 0 : undefined,
        }}
      />
      {screen && (
        <>
          <a href={screen} download="preview.jpg">
            <Image
              unoptimized
              alt="Screenshot preview"
              width={320}
              height={320}
              src={screen}
            />
          </a>
          <button type="button" disabled={busy} onClick={() => set("")}>
            Remove screenshot
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
type Run = (tool: Tool) => void;
async function library(request: object) {
  const r = await post({ action: "library", ...request });
  if (r.error || !Array.isArray(r.entries))
    throw Error(r.error || "Memory unavailable.");
  return r.entries as Note[];
}
export function Notebook({ run, busy }: { run: Run; busy: boolean }) {
  const [entries, show] = useState<Note[]>([]),
    [body, write] = useState(""),
    [phone, share] = useState(false),
    [status, tell] = useState(""),
    [saving, lock] = useState(false);
  async function update(data: {
    op: string;
    id?: number;
    kind?: string;
    body?: string;
    phone?: boolean;
  }) {
    lock(true);
    tell("");
    try {
      const rows = await library(data);
      show(rows);
      if (data.op === "remember") {
        write("");
        share(false);
        tell("Saved for your login.");
      }
      if (data.op === "discard") tell("Removed.");
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <details
      className="work-box"
      onToggle={(e) => {
        if (e.currentTarget.open) void update({ op: "library" });
      }}
    >
      <summary>Memory &amp; my tools</summary>
      <p>
        Save a correction or preference for future chats on your devices. Keep
        private details out. Deleting a chat leaves these notes intact. On a
        paired call, say “Save a dashboard note” followed by the note, then
        confirm.
      </p>
      <textarea
        aria-label="Correction or preference"
        maxLength={240}
        placeholder="For example, show weekend availability first."
        rows={2}
        value={body}
        onChange={(e) => write(e.target.value)}
      />
      <label>
        <input
          type="checkbox"
          checked={phone}
          onChange={(e) => share(e.target.checked)}
        />{" "}
        Also use on my paired coaching calls (latest six shared notes)
      </label>
      <div className="line">
        <button
          disabled={saving || !body.trim()}
          onClick={() => update({ op: "remember", kind: "note", body, phone })}
        >
          Save note
        </button>
        <button disabled={saving} onClick={() => update({ op: "library" })}>
          Refresh list
        </button>
      </div>
      <small role="status">{status}</small>
      {entries.map((e) => {
        let tool: Tool | undefined;
        if (e.kind === "tool")
          try {
            tool = toolSchema.parse(JSON.parse(e.body));
          } catch {}
        return (
          <div key={e.id} className="sol-item">
            {tool ? (
              <>
                <strong>{tool.name}</strong>
                <p>{tool.prompt}</p>
                <button disabled={busy} onClick={() => run(tool)}>
                  Run checks
                </button>
              </>
            ) : (
              <p>
                {e.body} ·{" "}
                {e.phone ? "Dashboard and paired phone" : "Dashboard"}
              </p>
            )}
            <button
              disabled={saving}
              onClick={() => {
                if (confirm("Remove this saved entry?"))
                  void update({ op: "discard", id: e.id });
              }}
            >
              Remove
            </button>
          </div>
        );
      })}
    </details>
  );
}
export function Proposal({
  work,
  run,
  busy,
}: {
  work: Work;
  run: Run;
  busy: boolean;
}) {
  const [status, tell] = useState(""),
    [done, finish] = useState(false),
    [locked, lock] = useState(false);
  const { catalog, repair, copy, tool } = work;
  const [replacement, edit] = useState(copy?.replacement ?? "");
  async function apply(undo = false) {
    lock(true);
    tell("");
    try {
      if (tool) {
        await library({ op: "remember", kind: "tool", tool });
        finish(true);
        tell("Checks passed. Open Memory & my tools to run it again.");
      }
      if (copy) {
        const result = await post({
          action: "publish",
          copy: {
            field: copy.field,
            replacement: undo ? copy.before : replacement,
          },
          before: undo ? replacement : copy.before,
          revision: undo ? revision : copy.revision,
        });
        if (!result.verified) throw Error("Save not verified.");
        finish(true);
        setRevision(undo ? "" : result.revision);
        tell(
          undo
            ? "Original text restored."
            : "Saved and verified in Website Settings.",
        );
      }
    } catch (e) {
      tell((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const [revision, setRevision] = useState("");
  if (catalog)
    return (
      <details className="work-box">
        <summary>Review rental · {catalog.title}</summary>
        <p>
          Choose photos in Photos. Confirm pricing and website visibility before
          saving.
        </p>
        <div className="stock">
          <Editor token="" draft={catalog} cancelHref="/admin/receptionist" />
        </div>
      </details>
    );
  if (repair)
    return (
      <details className="work-box">
        <summary>Review repair · {repair.pagePath}</summary>
        <Repair draft={repair} />
      </details>
    );
  return (
    <div className="sol-item">
      {copy && (
        <>
          <strong>
            Website text · {copy.field.replace(/([A-Z])/g, " $1")}
          </strong>
          <p>Current wording</p>
          <p>{copy.before}</p>
          <textarea
            aria-label="Proposed wording"
            disabled={done || locked}
            value={replacement}
            maxLength={550}
            onChange={(e) => edit(e.target.value)}
          />
          {!done ? (
            <button
              disabled={
                locked || !replacement.trim() || replacement === copy.before
              }
              onClick={() => {
                if (confirm("Publish this wording on the live website?"))
                  void apply();
              }}
            >
              Publish wording
            </button>
          ) : (
            revision && (
              <button disabled={locked} onClick={() => void apply(true)}>
                Restore previous wording
              </button>
            )
          )}
        </>
      )}
      {tool && (
        <>
          <strong>{tool.name}</strong>
          <p>{tool.prompt}</p>
          <p>Checks · {tool.checks.join(", ")}</p>
          <button disabled={busy} onClick={() => run(tool)}>
            Try once
          </button>
          <button disabled={done || locked} onClick={() => apply()}>
            Test and install
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </div>
  );
}
