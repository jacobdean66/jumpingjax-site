"use client";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  actions,
  pose,
  freezeCue,
  type Actor,
} from "@/lib/social-posts/directed-scene";
import { kidSprite } from "@/lib/social-posts/party-cast";

const button =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold text-slate-800 aria-pressed:bg-indigo-800 aria-pressed:text-white";
function surface(w = 720, h = 1280) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d", { willReadFrequently: true })!;
}
async function load(src: string) {
  const pic = new Image();
  pic.crossOrigin = "anonymous";
  pic.src = src;
  await pic.decode();
  return pic;
}
function encode(c: HTMLCanvasElement, mime: string) {
  return new Promise<Blob>((ok, no) =>
    c.toBlob(
      (blob) => (blob ? ok(blob) : no(Error("Could not encode the layer."))),
      mime,
      0.94,
    ),
  );
}
// Compute one edge-aware illustration plate per style. A soft mask reveals only painted pixels.
function ink(base: HTMLCanvasElement, mode: string) {
  const ctx = surface();
  ctx.filter = "blur(1.6px)";
  ctx.drawImage(base, 0, 0);
  ctx.filter = "none";
  const pixels = ctx.getImageData(0, 0, 720, 1280),
    p = pixels.data;
  const light = new Uint8Array(p.length / 4);
  for (let i = 0; i < light.length; i++)
    light[i] = (p[4 * i] + 2 * p[4 * i + 1] + p[4 * i + 2]) / 4;
  for (let i = 721; i < light.length - 721; i++) {
    const edge =
      Math.abs(light[i - 1] - light[i + 1]) +
      Math.abs(light[i - 720] - light[i + 720]);
    const flat = mode === "Pastel" ? 32 : 48;
    for (let k = 0; k < 3; k++) {
      const tone = light[i] + (p[4 * i + k] - light[i]) * 1.34;
      p[4 * i + k] =
        edge > (mode === "Pastel" ? 72 : 38)
          ? [32, 24, 64][k]
          : mode === "Sketch"
            ? Math.round(light[i] / 40) * 40
            : Math.round(tone / flat) * flat + (mode === "Pastel" ? 31 : 0);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return ctx.canvas;
}

export default function SceneLayers({
  base,
  photo,
  room,
  visible,
}: {
  base: string;
  photo: string;
  room: boolean;
  visible: boolean;
}) {
  const screen = useRef<HTMLCanvasElement>(null),
    plate = useRef<CanvasRenderingContext2D | null>(null),
    original = useRef<HTMLCanvasElement | null>(null),
    colors = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState("Move"),
    [look, setLook] = useState("Comic"),
    [brush, width] = useState(65);
  const [cast, setCast] = useState<Actor[]>([]),
    [index, select] = useState(0),
    [seconds, length] = useState(10),
    [tick, seek] = useState(0),
    [playing, play] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [art, upload] = useState(""),
    [busy, wait] = useState(false),
    [message, say] = useState(""),
    [url, save] = useState(""),
    [ready, enable] = useState(false);
  const history = useRef<ImageData[]>([]),
    drag = useRef<{ x: number; y: number } | null>(null);
  const actor = cast[index];
  const [freeze, game] = useState(false),
    cue = freezeCue(seconds, tick / 20);
  function dance() {
    setCast(
      (["clap", "dance", "wave"] as const).map((action, i) => ({
        look: [2, 0, 5][i],
        action,
        x: [0.32, 0.52, 0.73][i],
        y: [0.57, 0.59, 0.56][i],
        size: 0.28,
        travel: 0,
        delay: 0,
      })),
    );
    game(true);
    setMode("Move");
    select(1);
    seek(0);
    play(true);
  }
  const update = (patch: Partial<Actor>) =>
    setCast((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const show = () => {
    if (screen.current && plate.current)
      screen.current.getContext("2d")!.drawImage(plate.current.canvas, 0, 0);
  };
  useEffect(() => {
    let live = true;
    const source = new URL(photo, location.origin);
    if (
      source.hostname === "jumpingjaxllc.com" ||
      source.hostname === "www.jumpingjaxllc.com"
    ) {
      source.host = location.host;
      source.protocol = location.protocol;
    }
    load(source.href)
      .then(async (pic) => {
        const c = surface(),
          scale = Math.min(720 / pic.width, 1280 / pic.height),
          w = pic.width * scale,
          h = pic.height * scale;
        c.fillStyle = "#102541";
        c.fillRect(0, 0, 720, 1280);
        c.drawImage(pic, (720 - w) / 2, (1280 - h) / 2, w, h);
        if (h <= 850) {
          const logo = await load("/logo.png");
          const lw = Math.min(380, (150 * logo.width) / logo.height);
          c.drawImage(
            logo,
            (720 - lw) / 2,
            (1280 - h) / 4 - (lw * logo.height) / logo.width / 2 - 24,
            lw,
            (lw * logo.height) / logo.width,
          );
          c.fillStyle = "white";
          c.textAlign = "center";
          c.font = "bold 38px sans-serif";
          c.fillText("Check your date", 360, 640 + h / 2 + (1280 - h) / 4 - 14);
          c.fillStyle = "#5df3cf";
          c.font = "bold 34px sans-serif";
          c.fillText(
            "JumpingJaxLLC.com",
            360,
            640 + h / 2 + (1280 - h) / 4 + 39,
          );
        }
        if (!live) return;
        original.current = c.canvas;
        plate.current = surface();
        plate.current.drawImage(c.canvas, 0, 0);
        show();
        enable(true);
      })
      .catch(
        () => live && say("Image could not load. Reopen this draft to retry."),
      );
    fetch(base + "/direct-clip", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (live && d.url) save(d.url);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [photo, base]);
  useEffect(() => {
    if (ready && original.current) colors.current = ink(original.current, look);
  }, [ready, look]);
  useEffect(() => {
    if (!visible) play(false);
  }, [visible]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => seek((t) => (t + 1) % (seconds * 20)), 50);
    return () => clearInterval(timer);
  }, [playing, seconds]);
  function mark(e: PointerEvent<HTMLCanvasElement>, first = false) {
    if (!ready || busy || (!first && !drag.current)) return;
    const rect = e.currentTarget.getBoundingClientRect(),
      x = Math.round(((e.clientX - rect.left) * 720) / rect.width),
      y = Math.round(((e.clientY - rect.top) * 1280) / rect.height);
    if (first) {
      e.currentTarget.setPointerCapture(e.pointerId);
      play(false);
      drag.current = { x, y };
      if (mode !== "Move") {
        history.current.push(plate.current!.getImageData(0, 0, 720, 1280));
        if (history.current.length > 6) history.current.shift();
      }
    }
    if (mode === "Move") {
      if (actor)
        update({
          x: Math.min(1, Math.max(0, x / 720)),
          y: Math.min(1, Math.max(0, y / 1280)),
        });
      return;
    }
    const c = plate.current!,
      prev = drag.current!;
    const pattern = c.createPattern(
      mode === "Erase" ? original.current! : colors.current!,
      "no-repeat",
    )!;
    c.strokeStyle = pattern;
    c.lineJoin = c.lineCap = "round";
    c.lineWidth = brush;
    c.beginPath();
    c.moveTo(prev.x, prev.y);
    c.lineTo(x + 0.01, y);
    c.stroke();
    drag.current = { x, y };
    show();
  }
  function add(sticker = false) {
    if (cast.length >= 5) return;
    setCast([
      ...cast,
      {
        look: cast.length,
        action: sticker
          ? "art"
          : (["jump", "clap", "dance", "wave", "shoot"] as const)[cast.length],
        x: [0.43, 0.68, 0.23, 0.55, 0.8][cast.length],
        y: room ? 0.58 : 0.76,
        size: room ? 0.25 : 0.35,
        travel: 0,
        delay: 0,
      },
    ]);
    select(cast.length);
    setMode("Move");
    play(false);
    seek(0);
  }
  async function file(image: File) {
    try {
      if (
        !["image/png", "image/jpeg", "image/webp"].includes(image.type) ||
        image.size > 12000000
      )
        throw Error();
      const blob = URL.createObjectURL(image);
      try {
        const pic = await load(blob),
          scale = Math.min(480 / pic.width, 720 / pic.height),
          c = surface(
            Math.round(pic.width * scale),
            Math.round(pic.height * scale),
          );
        c.drawImage(pic, 0, 0, c.canvas.width, c.canvas.height);
        upload(c.canvas.toDataURL());
        add(true);
        say("");
      } finally {
        URL.revokeObjectURL(blob);
      }
    } catch {
      say("Choose a PNG, JPEG or WebP under 12 MB.");
    }
  }
  async function render() {
    if (!plate.current || busy) return;
    wait(true);
    play(false);
    say("Rendering a private MP4…");
    try {
      const form = new FormData();
      form.append(
        "photo",
        await encode(plate.current.canvas, "image/jpeg"),
        "scene.jpg",
      );
      if (art) form.append("art", await (await fetch(art)).blob(), "layer.png");
      form.append("freeze", freeze ? "1" : "0");
      form.append("actors", JSON.stringify(cast));
      form.append("seconds", String(seconds));
      const response = await fetch(base + "/direct-clip", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(60000),
      });
      const result = await response.json();
      if (!response.ok || !result.url)
        throw Error(result.error || "No preview. Retry export.");
      save(result.url);
      setRendered(true);
      say("Private cut saved. Review motion before use.");
    } catch (e) {
      say(e instanceof Error ? e.message : "Render failed. Try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-3 p-2 sm:grid-cols-2">
      {url && (
        <details open={rendered || undefined} className="sm:col-span-2">
          <summary className="cursor-pointer py-3 font-bold">
            Watch saved private video
          </summary>
          <video
            key={url}
            src={url}
            controls
            playsInline
            className="max-h-[55svh] w-full"
          />
          <a className="underline" href={url} target="_blank" rel="noreferrer">
            Open MP4
          </a>
        </details>
      )}
      <div className="min-w-0">
        <div className="relative mx-auto aspect-[9/16] w-full max-w-[310px] overflow-hidden rounded-xl bg-slate-900">
          <canvas
            className="h-full w-full touch-none"
            aria-label="Paint the photo or place a character"
            ref={screen}
            width={720}
            height={1280}
            onPointerDown={(e) => mark(e, true)}
            onPointerMove={(e) => mark(e)}
            onLostPointerCapture={() => (drag.current = null)}
          />
          {freeze && (
            <div
              className="pointer-events-none absolute left-[7%] top-[19%] flex h-[8%] w-[86%] items-center justify-center rounded-full text-xl font-black"
              style={{
                background: cue.frozen ? "#ffcd38" : "#51f2cc",
                color: "#102541",
              }}
            >
              {cue.label}
            </div>
          )}
          {cast.map((a, i) => {
            const p = pose(
              a,
              freeze ? cue.time : tick / 20,
              freeze ? seconds - 1 : seconds,
            );
            return (
              <img
                key={i}
                alt=""
                draggable={false}
                className="pointer-events-none absolute object-contain"
                src={
                  a.action === "art"
                    ? art
                    : "data:image/svg+xml;charset=utf-8," +
                      encodeURIComponent(kidSprite(a.look, a.action, p.elapsed))
                }
                style={{
                  width: p.w / 7.2 + "%",
                  height: p.h / 12.8 + "%",
                  left: p.left / 7.2 + "%",
                  top: p.top / 12.8 + "%",
                  outline:
                    !playing && index === i && mode === "Move"
                      ? "1px dashed #00d9ff"
                      : "none",
                }}
              />
            );
          })}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={button}
            onClick={() => play(!playing)}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <input
            className="min-w-0 flex-1"
            aria-label="Preview time"
            type="range"
            min="0"
            max={seconds * 20 - 1}
            value={tick}
            onChange={(e) => {
              play(false);
              seek(+e.target.value);
            }}
          />
          {(tick / 20).toFixed(1)}s
        </div>
      </div>
      <fieldset
        disabled={busy || !ready}
        className="grid min-w-0 content-start gap-2"
      >
        {room && !cast.length && (
          <button type="button" className={button} onClick={dance}>
            Try Freeze Dance · 3 kids + music
          </button>
        )}
        {room && cast.length > 0 && (
          <label>
            <input
              type="checkbox"
              checked={freeze}
              onChange={(e) => game(e.target.checked)}
            />{" "}
            Freeze Dance cues + music on export
          </label>
        )}
        <div className="flex flex-wrap gap-1">
          {["Move", "Paint", "Erase"].map((m) => (
            <button
              type="button"
              key={m}
              className={button}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m}
            </button>
          ))}
        </div>
        {mode !== "Move" ? (
          <>
            <p>
              Brush over only the parts you want to change. Erase restores the
              original.
            </p>
            <div className="flex flex-wrap gap-1">
              {["Comic", "Pastel", "Sketch"].map((m) => (
                <button
                  type="button"
                  className={button}
                  aria-pressed={look === m}
                  key={m}
                  onClick={() => {
                    setLook(m);
                    setMode("Paint");
                  }}
                >
                  {m}
                </button>
              ))}
            </div>
            <label>
              Brush size{" "}
              <input
                type="range"
                min="10"
                max="200"
                value={brush}
                onChange={(e) => width(+e.target.value)}
              />
            </label>
            <button
              type="button"
              className={button}
              onClick={() => {
                const prev = history.current.pop();
                if (prev) {
                  plate.current!.putImageData(prev, 0, 0);
                  show();
                }
              }}
            >
              Undo stroke
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={button}
              disabled={cast.length >= 5}
              onClick={() => add()}
            >
              + Add kid
            </button>
            <label className="block">
              Add your own licensed character artwork
              <input
                aria-label="Character artwork"
                className="block w-full text-xs"
                type="file"
                accept="image/png,image/webp,image/jpeg"
                disabled={cast.length >= 5 || !!art}
                onChange={(e) => {
                  if (e.target.files?.[0]) void file(e.target.files[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-xs">
              Transparent PNG works best. Artwork moves as a single layer. Tap
              the picture to place the selected layer by its feet.
            </p>
            <div className="flex flex-wrap gap-1">
              {cast.map((a, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={index === i}
                  className={button}
                  onClick={() => select(i)}
                >
                  {a.action === "art" ? "Art" : "Kid " + (i + 1)}
                </button>
              ))}
            </div>
            {actor && (
              <>
                {actor.action !== "art" && (
                  <>
                    <label>
                      Action{" "}
                      <select
                        aria-label="Action"
                        className={button}
                        value={actor.action}
                        onChange={(e) =>
                          update({ action: e.target.value as Actor["action"] })
                        }
                      >
                        {actions
                          .filter((k) => k !== "art")
                          .map((k) => (
                            <option key={k} value={k}>
                              {k === "shoot" ? "Ball toss" : k}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className={button}
                      onClick={() => update({ look: (actor.look + 1) % 9 })}
                    >
                      Change kid
                    </button>
                  </>
                )}
                {(
                  [
                    ["size", "Size", 0.1, 0.72, 0.01],
                    ["travel", "Move across scene", -0.8, 0.8, 0.01],
                    ["delay", "Start after (seconds)", 0, 5, 0.25],
                  ] as const
                ).map(([k, label, min, max, step]) => (
                  <label key={k} className="grid">
                    {label} · {actor[k]}
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={actor[k]}
                      onChange={(e) => update({ [k]: +e.target.value })}
                    />
                  </label>
                ))}
                <button
                  type="button"
                  className={button}
                  onClick={() => {
                    if (actor.action === "art") upload("");
                    setCast(cast.filter((_, i) => i !== index));
                    select(0);
                  }}
                >
                  Remove layer
                </button>
              </>
            )}
          </>
        )}
        <label>
          Clip length{" "}
          <select
            aria-label="Clip length"
            className={button}
            value={seconds}
            onChange={(e) => {
              length(+e.target.value);
              seek(0);
            }}
          >
            {[10, 8, 6].map((n) => (
              <option value={n} key={n}>
                {n} seconds
              </option>
            ))}
          </select>
        </label>
        <a
          className="underline"
          download="scene.png"
          href="#"
          onClick={(e) =>
            (e.currentTarget.href = plate.current!.canvas.toDataURL())
          }
        >
          Download painted background
        </a>
        <button
          type="button"
          disabled={!cast.some((a) => a.action !== "art" || a.travel !== 0)}
          className="min-h-11 rounded-xl bg-indigo-800 text-white disabled:opacity-50"
          onClick={render}
        >
          Render private MP4 · free
        </button>
        <p className="text-xs">
          Add motion to export. Only the latest clip is saved. Layer edits last
          until you leave. Export sends your scene to the private renderer.
        </p>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
