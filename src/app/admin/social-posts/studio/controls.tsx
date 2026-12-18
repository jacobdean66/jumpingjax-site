"use client";
import Themes from "../marketing/Themes";
import Ideas from "../marketing/Ideas";
import type { Kind } from "@/lib/social-posts/idea-deck";
import { useId, useEffect, useRef, useState } from "react";
import { Download, Mic, Pause, Play, Square } from "lucide-react";
import { download, type Shot, type Mark, type Point } from "./project";
import { ctx, draw, mark, plate, type Plate, W, H } from "./art";

export function Select({
  label,
  value,
  list,
  change,
}: {
  label: string;
  value: string;
  list: readonly string[];
  change: (v: string) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => change(e.target.value)}>
        {Array.from(
          new Set([...(list.includes(value) ? [] : [value]), ...list]),
        ).map((x) => (
          <option key={x} value={x}>
            {x || "None"}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Field({
  label,
  value,
  change,
  max = 160,
  multi = false,
  placeholder = "",
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  max?: number;
  multi?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const kind: Kind | undefined =
    (
      {
        "Other prop": "Prop",
        "Describe the ad": "Direction",
        "Direct the action": "Action",
        "Reaction or payoff": "Reaction",
        "Setting & atmosphere": "Setting",
        "Inflatable motion & details": "Motion",
        "Social caption": "Caption",
        "Narration script": "Narration",
        "Opening hook": "Hook",
        "Action text": "Hook",
        "Call to action": "Ending",
        "Location & event details": "Setting",
        Action: "Action",
        Reaction: "Reaction",
      } as Record<string, Kind>
    )[label] || (/^Scene .* text$/.test(label) ? "Hook" : undefined);
  const props = {
    value,
    maxLength: max,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      change(e.target.value),
  };
  if (kind || label === "Ad theme")
    return (
      <div>
        <div className="jjx-field">
          <label htmlFor={id}>{label}</label>
          {kind ? (
            <Ideas
              kind={kind}
              label={label}
              value={value}
              change={change}
              max={max}
            />
          ) : (
            <Themes value={value} change={change} max={max} />
          )}
        </div>
        {multi ? (
          <textarea id={id} rows={2} {...props} />
        ) : (
          <input id={id} {...props} />
        )}
      </div>
    );
  return (
    <label>
      {label}
      {multi ? <textarea rows={2} {...props} /> : <input {...props} />}
    </label>
  );
}
export function Upload({
  label,
  accept = "image/jpeg,image/png,image/webp",
  change,
}: {
  label: string;
  accept?: string;
  change: (f: File) => void;
}) {
  return (
    <label className="upload">
      {label}
      <input
        aria-label={label}
        type="file"
        accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) change(f);
        }}
      />
    </label>
  );
}
export function BlobView({
  file,
  type,
}: {
  file: Blob;
  type: "audio" | "image" | "video";
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const src = URL.createObjectURL(file);
    const el = ref.current?.firstElementChild;
    if (el) el.setAttribute("src", src);
    return () => {
      if (el instanceof HTMLMediaElement) {
        el.pause();
        el.removeAttribute("src");
        el.load();
      }
      URL.revokeObjectURL(src);
    };
  }, [file, type]);
  return (
    <span ref={ref} className="blob">
      {type === "audio" ? (
        <audio controls />
      ) : type === "video" ? (
        <video controls playsInline />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="Finished post" />
      )}
    </span>
  );
}
export function Results({ files }: { files: Blob[] }) {
  return (
    <div className="results">
      {files.map((file, i) => (
        <div key={i}>
          <BlobView
            file={file}
            type={file.type === "video/mp4" ? "video" : "image"}
          />
          <button
            onClick={() =>
              download(
                file,
                "jumping-jax-" +
                  (i + 1) +
                  (file.type === "video/mp4" ? ".mp4" : ".jpg"),
              )
            }
          >
            <Download size={16} />
            Download {file.type === "video/mp4" ? "MP4" : "card " + (i + 1)}
          </button>
        </div>
      ))}
    </div>
  );
}
export function Recorder({
  save,
  error,
}: {
  save: (v: File) => void;
  error: (v: string) => void;
}) {
  const recording = useRef<MediaRecorder | null>(null);
  const [active, set] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  async function click() {
    if (recording.current?.state === "recording") {
      recording.current.stop();
      return;
    }
    try {
      const source = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = source;
      if (!live.current) {
        source.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = new MediaRecorder(source);
      recording.current = rec;
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      rec.onstop = () => {
        source.getTracks().forEach((t) => t.stop());
        if (live.current) {
          set(false);
          if (parts.length)
            save(new File(parts, "Voiceover", { type: rec.mimeType }));
        }
      };
      rec.start();
      set(true);
      setTimeout(() => {
        if (rec.state === "recording") rec.stop();
      }, 30000);
    } catch {
      stream.current?.getTracks().forEach((t) => t.stop());
      error("Microphone unavailable. Upload a voice track instead.");
    }
  }
  return (
    <button onClick={click}>
      {active ? (
        <>
          <Square size={15} />
          Stop &amp; use
        </>
      ) : (
        <>
          <Mic size={15} />
          Record voice
        </>
      )}
    </button>
  );
}

export function Stage({
  shot,
  file,
  backdrop,
  bg,
  tool,
  size,
  edit,
  change,
  error,
  disabled,
}: {
  shot: Shot;
  file: Blob;
  backdrop: string;
  bg?: Blob;
  tool: string;
  size: number;
  edit: boolean;
  change: (v: Partial<Shot>) => void;
  error: (v: string) => void;
  disabled: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    stroke = useRef<Mark | null>(null),
    [playing, play] = useState(false),
    [time, seek] = useState(0.32);
  const [layer, setLayer] = useState<Plate>();
  const { marks, material, still, source } = shot;
  useEffect(() => {
    let active = true;
    plate(
      still ?? source ?? file,
      { marks, material } as Shot,
      still ? "Original" : backdrop,
      bg,
    )
      .then((data) => {
        if (active) setLayer(data);
      })
      .catch(() => {
        if (active)
          error("Photo could not be decoded. Use a JPEG, PNG or WebP.");
      });
    return () => {
      active = false;
    };
  }, [file, marks, material, still, source, bg, backdrop, error]);
  useEffect(() => {
    if (!layer || !canvas.current) return;
    const c = ctx(canvas.current);
    let frame = 0,
      last = 0;
    const start = performance.now();
    function tick(now: number) {
      if (now - last > 40 || !frame) {
        last = now;
        if (!stroke.current)
          draw(
            c,
            layer!,
            shot,
            playing ? ((now - start) / (shot.seconds * 1000)) % 1 : time,
            undefined,
            edit,
          );
      }
      if (playing) frame = requestAnimationFrame(tick);
    }
    tick(start);
    return () => cancelAnimationFrame(frame);
  }, [shot, layer, playing, time, edit]);
  function pos(e: React.PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    ];
  }
  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!edit || disabled || !layer) return;
    const [x, y] = pos(e);
    if (tool === "Effect") {
      change({ x, y });
      return;
    }
    if (tool === "Start" || tool === "End") {
      change(tool === "Start" ? { from: [x, y] } : { to: [x, y] });
      seek(tool === "Start" ? 0 : 1);
      play(false);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = { points: [[x, y]], op: tool, size };
    mark(ctx(e.currentTarget), stroke.current, "#63ffde88");
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const m = stroke.current;
    if (!m || m.points.length >= 600) return;
    m.points.push(pos(e));
    mark(
      ctx(e.currentTarget),
      { ...m, points: m.points.slice(-2) },
      "#63ffde88",
    );
  }
  function end() {
    const m = stroke.current;
    stroke.current = null;
    if (m) change({ marks: [...marks, m] });
  }
  return (
    <div className="stage">
      {shot.clip && !edit ? (
        <BlobView type="video" file={shot.clip} />
      ) : (
        <>
          <canvas
            aria-label="Shot preview and painting area"
            ref={canvas}
            width={W}
            height={H}
            style={{
              touchAction: edit ? "none" : "pan-y",
              cursor: edit ? "crosshair" : "default",
            }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          />
          <button
            className="play"
            aria-label={playing ? "Pause preview" : "Play preview"}
            onClick={() => play(!playing)}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          {!playing && (
            <input
              className="seek"
              aria-label="Scrub shot"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={time}
              onChange={(e) => seek(+e.target.value)}
            />
          )}
        </>
      )}
    </div>
  );
}
