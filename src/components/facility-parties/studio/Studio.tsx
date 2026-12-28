"use client";
/* eslint-disable @next/next/no-img-element */
import { useRef, useState, useEffect, type PointerEvent } from "react";
import { envelopeParty } from "@/lib/facility-parties/invitations/envelope";
import {MemoriesSwitch} from "../PartyMemories";
import {BackDialog, type BackPreview} from "../BackDialog";
import {DesignLibrary,library,type SavedDesign} from "./DesignLibrary";
import { useRouter } from "next/navigation";
import {
  fitPictureToCard,
  resizeLayer,
  fonts,
  studioSchema,
  starter,
  palettes,
  layer,
  warnings,
  type Project,
  type Layer,
} from "@/lib/facility-parties/invitations/studio";
import { invitationNeedsArtworkConfirmation } from "@/lib/facility-parties/invitations/artwork-policy";
import type { ThemeDesign } from "@/lib/facility-parties/invitations/theme-search";
import type { PartyInvitationCardProps } from "../PartyInvitationCard";
import { InvitationAssistant } from "../InvitationAssistant";
import { Artboard, photo, wording } from "./Artboard";
import { useInvitationPicture } from "../useInvitationPicture";
import { InvitationInspiration } from "../InvitationInspiration";
import { cutout, exportCard, template, download } from "./files";
import { readThemeResponse } from "@/lib/facility-parties/invitations/theme-response";
import "./studio.css";

type Props = PartyInvitationCardProps & {
  bookingId: string;
  revision: string;
  backPreview?: BackPreview;
  selection?: ThemeDesign | null;
  autoOpen?: boolean;
  optionIndex?: number;
  onRemix?:(item:SavedDesign)=>void;
  onSaved?: () => void;
  onReference?: (value: {path:string;label:string}) => void;
};
type Frame = { p: Project; picture?: ThemeDesign; selected?: number };
type Point = [number, number];
const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(v, max));
const tools = [
  "Select",
  "Text",
  "Pictures",
  "Shapes",
  "Draw",
  "Layers",
  "Design",
  "Export",
];
const types = ["box", "ellipse", "star", "banner", "bubble"] as const;
const stickers = [
  "🎈",
  "🎂",
  "🎉",
  "🥳",
  "🎁",
  "✨",
  "🦄",
  "🦖",
  "🏆",
  "⚽",
  "🌈",
  "🚀",
  "👑",
  "💖",
  "🏁",
  "🎵",
];
function initial(props: Props) {
  if (props.snapshot.studio) return props.snapshot.studio;
  const p = starter();
  if (props.snapshot.customHeadline)
    p.layers[4].text = props.snapshot.customHeadline;
  return p;
}
export default function Studio(props: Props) {
  const [backDesign,setBackDesign] = useState(props.backPreview?.design);
  const modal = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [lastSelection, setLastSelection] = useState<ThemeDesign | null>(null);
  const [history, setHistory] = useState<Frame[]>(() => [
    { p: initial(props) },
  ]);
  const [at, go] = useState(0),
    [index, select] = useState(4),
    [tool, setTool] = useState("Select");
  const { p, picture } = history[at];
  const l = p.layers[index];
  const [busy, work] = useState(false),
    [message, say] = useState(""),
    [preview, show] = useState(false);
  const [grid, snap] = useState(false),
    [zoom, magnify] = useState(1),
    [brush, mode] = useState("Pencil"),
    [width, weight] = useState(12),
    [color, ink] = useState("#db2777");
  const [theme, label] = useState(props.snapshot.sourceText || "Birthday"),
    [tolerance, tune] = useState(50);
  const [templates, remember] = useState<string[]>([]);
  const input = useInvitationPicture();
  const stage = useRef<HTMLDivElement>(null);
  const card = {
    ...props,
    ...props.snapshot.details,
    snapshot: {
      ...props.snapshot,
      approvedPrint: undefined,
      ...(picture
        ? { confirmedTheme: picture.theme, sourceText: picture.sourceText }
        : {}),
    },
  };
  const needs = invitationNeedsArtworkConfirmation(card.snapshot);
  const mainPhoto = p.layers.findIndex(item => item.kind === "photo");
  const photoIndex = l?.kind === "image" ? index : mainPhoto;
  if (needs) card.snapshot.confirmedTheme = undefined;
  const ready =
    !needs &&
    (!photo(card) ||
      p.layers.some((a) => a.kind === "photo" && !a.hidden && a.opacity > 0));
  const src = l?.kind === "photo" ? photo(card) : l?.src;
  const [backup,setBackup]=useState("");
  const draftQueue=useRef(Promise.resolve());
  useEffect(()=>{
    if(!at&&history.length===1)return;
    const timer=setTimeout(()=>{
      draftQueue.current=draftQueue.current.then(async()=>{
        try{await library(props.bookingId,{action:"store",kind:"draft",studio:p,picture});
        setBackup("Draft backed up in Design library.")}
        catch{setBackup("Backup failed. Save before closing.")}
      });
    },800);
    return ()=>clearTimeout(timer);
  },[p,picture,props.bookingId,at,history.length]);
  // One pointer drag is one undo step, regardless of how many input events fire.
  const sliding = useRef<{element: HTMLInputElement; changed: boolean} | null>(null);
  function revisit(position: number) {
    const frame = history[position];
    if (!frame) return;
    sliding.current = null;
    select(frame.selected ?? (frame.p.layers[index] ? index : -1));
    go(position);
    say("");
  }
  function commit(next: Project, pic = picture, selected = index) {
    const stack = [
      ...history.slice(Math.max(0, at - 38), at),
      { ...history[at], selected: index },
      { p: next, picture: pic, selected },
    ];
    setHistory(stack);
    go(stack.length - 1);
    say("");
  }
  function replace(i: number, update: Partial<Layer>) {
    return {
      ...p,
      layers: p.layers.map((a, j) => {
        if (j !== i) return a;
        const resized = update.w || update.h ? resizeLayer(a, update.w ?? a.w, update.h ?? a.h) : {};
        return { ...a, ...resized, ...update };
      }),
    };
  }
  function patch(update: Partial<Layer>) {
    commit(replace(index, update));
  }
  function add(item: Layer) {
    if (p.layers.length >= 80) return say("80 layers reached.");
    commit({ ...p, layers: [...p.layers, item] }, picture, p.layers.length);
    select(p.layers.length);
    setTool("Select");
  }
  function fitPicture(saveInk: boolean) {
    commit(fitPictureToCard(p, index, saveInk), picture, 0);
    select(0);
  }
  function move(to: number) {
    const layers = p.layers.slice();
    layers.splice(index, 1);
    layers.splice(to, 0, l);
    commit({ ...p, layers }, picture, to);
    select(to);
  }
  function choose(t: string) {
    setTool(t);
    say("");
    if (t === "Design")
      try {
        remember(
          Object.keys(localStorage).filter((k) => k.startsWith("jjx-layout:")),
        );
      } catch {
        say("Device storage unavailable.");
      }
  }
  async function run(task: () => Promise<void>) {
    work(true);
    say("");
    try {
      await task();
    } catch (e) {
      say(e instanceof Error ? e.message : "Please try again.");
    } finally {
      work(false);
    }
  }
  async function save(clear = false) {
    if (!clear && !studioSchema.safeParse(p).success)
      return say(
        "Design is too large or invalid. Simplify the layers and try again.",
      );
    if(!clear&&ready){
      const {beforeApproval}=await import("../measure");
      await beforeApproval(stage.current,{...card,snapshot:{...card.snapshot,studio:p}},props);
    }
    const body =
      picture && !clear
        ? {
            confirmationToken: picture.confirmationToken,
            sourceText: picture.sourceText,
            optionIndex: props.optionIndex ?? props.snapshot.optionIndex,
            expectedRevision: props.revision,
            backDesign,
            studio: p,
          }
        : {
            revision: props.revision,
            details: props.snapshot.details ?? {},
            customHeadline: props.snapshot.customHeadline ?? "",
            studio: clear ? null : p,
            backDesign,
          };
    const response = await fetch(
      "/api/admin/facility/" +
        encodeURIComponent(props.bookingId) +
        "/invitation",
      {
        method: picture && !clear ? "PUT" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    await readThemeResponse(response);
    modal.current?.close();
    props.onSaved?.();
    say(
      clear
        ? "Standard layout restored."
        : ready
          ? "Invitation saved."
          : "Draft saved. Confirm a picture to share.",
    );
    router.refresh();
  }
  async function upload(file: File) {
    const body = new FormData();
    body.set("picture", file);
    body.set("theme", theme.trim());
    body.set("confirmed", "true");
    return (await readThemeResponse(
      await fetch("/api/admin/facility/invitation-artwork", {
        method: "POST",
        body,
      }),
    )) as ThemeDesign;
  }
  function applyPhoto(d: ThemeDesign, extra = false) {
    if (extra) add(layer("image", { src: d.theme.imagePath, w: 320, h: 320 }));
    else {
      const i = p.layers.findIndex((a) => a.kind === "photo");
      const layers = p.layers.slice();
      if (i < 0) layers.push(layer("photo", { x: 730, y: 60, w: 410, h: 410 }));
      else
        layers[i] = { ...layers[i], hidden: false, erasures: [], opacity: 1 };
      commit({ ...p, layers }, d, i < 0 ? layers.length - 1 : i);
      select(i < 0 ? layers.length - 1 : i);
      setTool("Select");
    }
    input.clear();
  }
  // Accept a new confirmation once, keeping the other layers and the undo stack.
  const selection = props.selection ?? null;
  if (selection !== lastSelection) {
    setLastSelection(selection);
    if (selection) {
      applyPhoto(selection);
      label(selection.sourceText);
      show(false);
      magnify(1);
    } else if (lastSelection) {
      setHistory(history.map(frame => frame.picture === lastSelection ? { p: frame.p } : frame));
      label(props.snapshot.sourceText || "Birthday");
    }
  }
  useEffect(() => {
    if (selection && props.autoOpen !== false && !modal.current?.open) modal.current?.showModal();
  }, [selection, props.autoOpen]);

  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<{
    start: Point;
    i: number;
    frame: Frame;
    scale: boolean;
    points: Point[];
    pinch?: number;
    zoom: number;
  } | null>(null);
  function down(e: PointerEvent<SVGSVGElement>) {
    if (preview || busy) return;
    const svg = e.currentTarget;
    svg.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, [e.clientX, e.clientY]);
    function distance() {
      const [a, b] = [...pointers.current.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    }
    if (pointers.current.size > 1) {
      if (gesture.current) gesture.current.pinch = distance();
      return;
    }
    const rect = svg.getBoundingClientRect();
    const point = (ev: { clientX: number; clientY: number }): Point => [
      Math.round(((ev.clientX - rect.left) * 1200) / rect.width),
      Math.round(((ev.clientY - rect.top) * 800) / rect.height),
    ];
    const start = point(e),
      target = e.target as Element;
    const draw = tool === "Draw",
      erase = draw && ["Erase", "Restore"].includes(brush);
    const i = draw
      ? index
      : Number(
          target.closest("[data-layer]")?.getAttribute("data-layer") ?? -1,
        );
    const item = p.layers[i];
    if (!draw) {
      select(i);
      choose(item?.kind === "photo" && !photo(card) ? "Pictures" : "Select");
    }
    if ((!draw || erase) && (!item || item.locked || item.hidden)) {
      if (erase) say("Select an unlocked layer first.");
      pointers.current.clear();
      return;
    }
    if (draw && !erase && p.layers.length >= 80) {
      pointers.current.clear();
      return say("80 layers reached.");
    }
    const g: NonNullable<typeof gesture.current> = {
      start,
      i,
      frame: history[at],
      scale: target.hasAttribute("data-scale"),
      points: [],
      zoom,
    };
    gesture.current = g;
    let latest = p;
    function update(ev: globalThis.PointerEvent) {
      if (!pointers.current.has(ev.pointerId)) return;
      pointers.current.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (g.pinch) {
        latest = p;
        if (pointers.current.size === 2)
          magnify(clamp((g.zoom * distance()) / g.pinch, 1, 3));
      } else {
        const [x, y] = point(ev),
          dx = x - start[0],
          dy = y - start[1];
        const round = (n: number) => (grid ? Math.round(n / 20) * 20 : n);
        if (draw) {
          if (g.points.length >= 900) return;
          if (erase) {
            const a = (-item.rotation * Math.PI) / 180,
              u = x - item.x - item.w / 2,
              v = y - item.y - item.h / 2;
            g.points.push([
              Math.round(
                (u * Math.cos(a) - v * Math.sin(a)) * (item.flip ? -1 : 1) +
                  item.w / 2,
              ),
              Math.round(u * Math.sin(a) + v * Math.cos(a) + item.h / 2),
            ]);
            latest = replace(i, {
              erasures: [
                ...(item.erasures ?? []),
                { points: [...g.points], width, restore: brush === "Restore" },
              ],
            });
          } else {
            g.points.push([clamp(x, 0, 1200), clamp(y, 0, 800)]);
            const xs = g.points.map((v) => v[0]),
              ys = g.points.map((v) => v[1]),
              left = Math.min(...xs),
              top = Math.min(...ys);
            const stroke = layer("ink", {
              x: left,
              y: top,
              w: Math.max(4, Math.max(...xs) - left),
              h: Math.max(4, Math.max(...ys) - top),
              fill: color,
              size: Math.max(8, width),
              opacity: brush === "Marker" ? 0.45 : 1,
              points: g.points.map(([u, v]) => [u - left, v - top]),
            });
            latest = { ...p, layers: [...p.layers, stroke] };
          }
        } else if (g.scale) {
          // Project the pointer movement onto the rotated layer axes.
          const angle = item.rotation * Math.PI / 180;
          const c = Math.cos(angle), s = Math.sin(angle);
          const w = clamp(round(item.w + dx*c + dy*s), 10, 2400);
          const h = clamp(round(item.h - dx*s + dy*c), 10, 1600);
          const dw = (w-item.w)/2, dh = (h-item.h)/2;
          latest = replace(i, {
            w, h,
            x: clamp(item.x + dw*(c-1) - dh*s,-1200,1200),
            y: clamp(item.y + dw*s + dh*(c-1),-800,800),
            size: clamp((item.size * h) / item.h, 8, 320),
          });
        } else
          latest = replace(i, {
            x: clamp(round(item.x + dx), Math.max(-1200, 12 - item.w), 1188),
            y: clamp(round(item.y + dy), Math.max(-800, 12 - item.h), 788),
          });
      }
      setHistory(history.map((a, j) => (j === at ? { ...a, p: latest } : a)));
    }
    function end(ev: globalThis.PointerEvent) {
      pointers.current.delete(ev.pointerId);
      if (pointers.current.size) return;
      svg.onpointermove = null;
      svg.onpointerup = null;
      svg.onpointercancel = null;
      gesture.current = null;
      if (!g.pinch && latest !== p && ev.type !== "pointercancel") {
        commit(latest, picture, draw && !erase ? p.layers.length : i);
        if (draw && !erase) select(p.layers.length);
      } else setHistory(history);
    }
    svg.onpointermove = update;
    svg.onpointerup = end;
    svg.onpointercancel = end;
    if (draw) update(e.nativeEvent);
  }
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (at && modal.current?.open) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [at]);
  function slider(
    key: keyof Layer,
    title: string,
    min: number,
    max: number,
    step = 1,
  ) {
    return (
      <label>
        {title} <output>{Number(Number(l[key]).toFixed(2))}</output>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Number(l[key])}
          aria-label={title}
          disabled={(key==="panX" || key==="panY") && l.zoom===1}
          onPointerDown={(e) => {
            sliding.current = {element:e.currentTarget,changed:false};
          }}
          onPointerUp={() => { sliding.current = null; }}
          onPointerCancel={() => { sliding.current = null; }}
          onBlur={() => { sliding.current = null; }}
          onChange={(e) => {
            const next = replace(index,{[key]:Number(e.target.value)});
            const drag = sliding.current;
            if (drag?.element === e.currentTarget && drag.changed) {
              setHistory(history.map((frame,i)=>i===at?{...frame,p:next}:frame));
            } else {
              if (drag?.element === e.currentTarget) drag.changed=true;
              commit(next);
            }
          }}
        />
      </label>
    );
  }
  function pick(title: string, value: string, set: (v: string) => void) {
    return (
      <label>
        {title}
        <input
          type="color"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    );
  }
  const notes = warnings(p);
  const textTools = (
    <>
      <button onClick={() => add(layer("text", { text: "Your text" }))}>
        + Add text
      </button>
      <p>Party fields update with the booking.</p>
      {[
        "name",
        "age",
        "birthday",
        "date",
        "time",
        "venue",
        "address",
        "contact",
        "qr",
        "greeting",
      ].map((key) => (
        <button
          key={key}
          onClick={() => add(layer("text", { text: "{" + key + "}" }))}
        >
          {key}
        </button>
      ))}
    </>
  );
  const inspector = !l ? (
    <p>Tap an object on the card or choose a layer.</p>
  ) : (
    <>
      <h3>{l.kind === "text" ? wording(card, l.text) || "Text" : l.kind}</h3>
      <button onClick={() => patch({ locked: !l.locked })}>
        {l.locked ? "Unlock" : "Lock"}
      </button>
      <button onClick={() => patch({ hidden: !l.hidden })}>
        {l.hidden ? "Show" : "Hide"}
      </button>
      {!l.locked && (
        <>
          {(l.kind === "photo" || l.kind === "image") && src && (
            <>
              <button onClick={() => fitPicture(false)}>Fit to card · 100%</button>
              <button onClick={() => fitPicture(true)}>Fit + save ink · 30%</button>
              <p>Fills the card behind the text. Edges may crop. Save ink uses white paper.</p>
            </>
          )}
          <button
            onClick={() =>
              add({
                ...l,
                x: Math.min(1180, l.x + 20),
                y: Math.min(780, l.y + 20),
                kind:
                  l.kind === "photo" && src?.startsWith("/api/")
                    ? "image"
                    : l.kind,
                ...(l.kind === "photo" && src?.startsWith("/api/")
                  ? { src }
                  : {}),
              })
            }
          >
            Duplicate
          </button>
          <button
            disabled={p.layers.length === 1}
            onClick={() => {
              commit({ ...p, layers: p.layers.filter((_, i) => i !== index) }, picture, -1);
              select(-1);
            }}
          >
            Delete
          </button>
          {l.kind === "text" && (
            <>
              <input
                aria-label="Layer text"
                maxLength={320}
                value={l.text}
                onChange={(e) => patch({ text: e.target.value })}
              />
              <select
                aria-label="Font"
                value={l.font}
                onChange={(e) =>
                  patch({ font: e.target.value as Layer["font"] })
                }
              >
                {fonts.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
              <button
                aria-pressed={l.bold}
                onClick={() => patch({ bold: !l.bold })}
              >
                Bold
              </button>
              <button
                aria-pressed={l.italic}
                onClick={() => patch({ italic: !l.italic })}
              >
                Italic
              </button>
              {(["start", "middle", "end"] as const).map((a, i) => (
                <button
                  key={a}
                  aria-pressed={l.align === a}
                  onClick={() => patch({ align: a })}
                >
                  {["Left", "Center", "Right"][i]}
                </button>
              ))}
              {slider("size", "Font size", 8, 320)}
              {slider("spacing", "Spacing", -5, 30)}
              {slider("curve", "Curve", -150, 150)}
              <p>Text shrinks to fit. Enlarge the box for bigger lettering.</p>
            </>
          )}
          {["photo", "logo", "image"].includes(l.kind) ? (
            <>
              {l.kind !== "logo" && <button onClick={() => choose("Pictures")}>
                Add or replace picture
              </button>}
              <button
                aria-pressed={l.stretch}
                onClick={() => patch({ stretch: !l.stretch })}
              >
                Stretch to fit
              </button>
              {slider("zoom", "Crop / zoom", 1, 5, 0.05)}
              {l.zoom===1 && <p>Increase Crop / zoom above 1 to pan the picture.</p>}
              {slider("panX", "Pan across", -1, 1, 0.02)}
              {slider("panY", "Pan vertically", -1, 1, 0.02)}
              {src && (
                <>
                  <label>
                    Background tolerance
                    <input
                      type="range"
                      min="5"
                      max="160"
                      value={tolerance}
                      onChange={(e) => tune(+e.target.value)}
                    />
                  </label>
                  <button
                    onClick={() =>
                      run(async () => {
                        input.choose(await cutout(src, tolerance));
                        choose("Pictures");
                      })
                    }
                  >
                    Remove plain background
                  </button>
                </>
              )}
              <details>
                <summary>Photo adjustments</summary>
                {slider("brightness", "Brightness", 0, 3, 0.05)}
                {slider("contrast", "Contrast", 0, 3, 0.05)}
                {slider("saturation", "Saturation", 0, 3, 0.05)}
                {slider("exposure", "Exposure", -2, 2, 0.1)}
                {slider("blur", "Blur", 0, 16, 0.5)}
                {slider("sharp", "Sharpness", 0, 1, 0.05)}
                <button onClick={() => patch({ saturation: 0 })}>
                  Black & white
                </button>
                <button
                  onClick={() =>
                    patch({
                      saturation: 1,
                      brightness: 1,
                      exposure: 0,
                      contrast: 1,
                      sharp: 0,
                      blur: 0,
                    })
                  }
                >
                  Reset adjustments
                </button>
              </details>
            </>
          ) : (
            <>
              {l.kind === "ink" && slider("size", "Stroke width", 8, 320)}
              {pick("Fill", l.fill, (fill) => patch({ fill }))}
              {pick("Gradient", l.end ?? l.fill, (end) => patch({ end }))}
              {l.end && (
                <button onClick={() => patch({ end: undefined })}>
                  Solid color
                </button>
              )}
              {"EyeDropper" in window && (
                <button
                  onClick={() =>
                    run(async () => {
                      const Eye = (
                        window as unknown as {
                          EyeDropper: new () => {
                            open: () => Promise<{ sRGBHex: string }>;
                          };
                        }
                      ).EyeDropper;
                      patch({ fill: (await new Eye().open()).sRGBHex });
                    })
                  }
                >
                  Eyedropper
                </button>
              )}
              {pick("Outline", l.stroke, (stroke) => patch({ stroke }))}
              {slider("outline", "Outline width", 0, 24)}
            </>
          )}
          {(["none", "shadow", "glow"] as const).map((s) => (
            <button
              key={s}
              aria-pressed={l.shadow === s}
              onClick={() => patch({ shadow: s })}
            >
              {s === "none" ? "No effect" : s}
            </button>
          ))}
          {slider("opacity", "Opacity", 0, 1, 0.01)}
          {slider("rotation", "Rotate", -180, 180)}
          <button aria-pressed={l.flip} onClick={() => patch({ flip: !l.flip })}>Flip</button>
          <button onClick={() => patch({ x: 600 - l.w / 2 })}>Center X</button>
          <button onClick={() => patch({ y: 400 - l.h / 2 })}>Center Y</button>
          <button disabled={index===p.layers.length-1} onClick={() => move(p.layers.length - 1)}>To front</button>
          <button disabled={index===0} onClick={() => move(0)}>To back</button>
          {slider("x", "X", -1200, 1200)}
          {slider("y", "Y", -800, 800)}
          {slider("w", "Width", 4, 2400)}
          {slider("h", "Height", 4, 1600)}
        </>
      )}
    </>
  );
  const panels: Record<string, React.ReactNode> = {
    Select: inspector,
    Text: textTools,
    Pictures: (
      <>
        <label>
          Party theme
          <input
            maxLength={160}
            value={theme}
            onChange={(e) => label(e.target.value)}
          />
        </label>
        <p>
          Paste a picture or upload a JPG, PNG or WebP up to 4 MB. Only use
          pictures approved for sharing.
        </p>
        <input
          aria-label="Upload picture"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            input.choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {input.error && <p role="alert">{input.error}</p>}
        {src && !input.picture && (
          <button
            onClick={() =>
              run(async () => {
                const res = await fetch(src);
                if (!res.ok) throw Error("Picture unavailable.");
                const blob = await res.blob();
                input.choose(
                  new File([blob], "picture.png", { type: blob.type }),
                );
              })
            }
          >
            Use selected picture for AI
          </button>
        )}
        {input.picture && (
          <>
            <img
              src={input.picture.url}
              alt="Upload preview"
              style={{ maxHeight: 155 }}
            />
            <button
              disabled={!theme.trim()}
              onClick={() =>
                run(async () => applyPhoto(await upload(input.picture!.file)))
              }
            >
              Confirm main picture
            </button>
            <button
              disabled={!theme.trim()}
              onClick={() =>
                run(async () =>
                  applyPhoto(await upload(input.picture!.file), true),
                )
              }
            >
              Add as extra layer
            </button>
            <button onClick={input.clear}>Cancel upload</button>
            <div className="studio-ai">
              <h3>AI artwork</h3>
              <InvitationInspiration
                key={theme + input.picture.url}
                input={input}
                theme={theme}
                onConfirmed={(d) => applyPhoto(d)}
              />
            </div>
          </>
        )}
      </>
    ),
    Shapes: (
      <>
        {types.map((kind) => (
          <button
            key={kind}
            onClick={() =>
              add(
                layer(kind, {
                  fill: "#f99736",
                  w: 220,
                  h: kind === "banner" ? 95 : 220,
                }),
              )
            }
          >
            {kind}
          </button>
        ))}
        <h3>Stickers</h3>
        {stickers.map((text) => (
          <button
            key={text}
            style={{ fontSize: 24 }}
            onClick={() =>
              add(layer("text", { text, size: 126, w: 155, h: 155 }))
            }
          >
            {text}
          </button>
        ))}
      </>
    ),
    Draw: (
      <>
        {["Pencil", "Brush", "Marker", "Erase", "Restore"].map((b, i) => (
          <button
            key={b}
            aria-pressed={b === brush}
            onClick={() => {
              mode(b);
              weight([8, 24, 46, 48, 48][i]);
            }}
          >
            {b}
          </button>
        ))}
        {pick("Ink", color, ink)}
        <label>
          Width {width}
          <input
            type="range"
            min="8"
            max="150"
            value={width}
            onChange={(e) => weight(+e.target.value)}
          />
        </label>
        <p>
          Erase and restore affect the selected layer only. Select the layer
          before brushing.
        </p>
      </>
    ),
    Layers: (
      <>
        <p>
          Top layers appear in front. The check-in code stays above all layers.
        </p>
        {p.layers
          .map((item, i) => (
            <div key={i} className="studio-row">
              <button aria-pressed={index === i} onClick={() => select(i)}>
                {item.locked ? "🔒 " : ""}
                {item.hidden ? "Hidden · " : ""}
                {item.text ? wording(card, item.text) || item.text : item.kind}
              </button>
              <button
                aria-label="Move forward"
                disabled={item.locked || i === p.layers.length - 1}
                onClick={() => {
                  const layers = p.layers.slice();
                  layers.splice(i, 1);
                  layers.splice(i + 1, 0, item);
                  commit({ ...p, layers }, picture, i + 1);
                  select(i + 1);
                }}
              >
                ↑
              </button>
              <button
                aria-label="Move backward"
                disabled={item.locked || !i}
                onClick={() => {
                  const layers = p.layers.slice();
                  layers.splice(i, 1);
                  layers.splice(i - 1, 0, item);
                  commit({ ...p, layers }, picture, i - 1);
                  select(i - 1);
                }}
              >
                ↓
              </button>
            </div>
          ))
          .reverse()}
        <button disabled={!l} onClick={() => choose("Select")}>Edit selected layer</button>
        {p.layers.filter((a) => !a.hidden && !a.locked).length >= 3 && (
          <button
            onClick={() => {
              const items = p.layers
                .filter((a) => !a.hidden && !a.locked)
                .sort((a, b) => a.y - b.y);
              const first = items[0],
                last = items.at(-1)!;
              const step = (last.y - first.y) / (items.length - 1);
              commit({
                ...p,
                layers: p.layers.map((a) =>
                  items.includes(a)
                    ? { ...a, y: first.y + items.indexOf(a) * step }
                    : a,
                ),
              });
            }}
          >
            Space unlocked layers vertically
          </button>
        )}
      </>
    ),
    Design: (
      <>
        {pick("Background", p.paper, (paper) => commit({ ...p, paper }))}
        {pick("Gradient", p.gradient ?? p.paper, (gradient) =>
          commit({ ...p, gradient }),
        )}
        <button onClick={() => commit({ ...p, gradient: undefined })}>
          Solid background
        </button>
        <h3>Starting layouts</h3>
        {palettes.map(([title, bg], i) => (
          <button
            style={{ background: bg, color: i === 3 ? "white" : "#15234b" }}
            key={title}
            onClick={() => {
              commit(starter(i), picture, 4);
              select(4);
            }}
          >
            {title}
          </button>
        ))}
        <h3>Design library</h3>
        <p>{backup}</p>
        <button onClick={()=>void run(async()=>{await library(props.bookingId,{action:"store",kind:"layout",studio:p,picture});say("Saved to this party’s library.")})}>Archive this version</button>
        <button onClick={()=>void run(async()=>{await library(props.bookingId,{action:"store",kind:"template",studio:p});say("Shared layout saved without pictures, drawings or custom text.")})}>Share clean layout with staff</button>
        <p>Shared templates contain shapes and booking placeholders only.</p>
        <h3>My templates</h3>
        <p>
          Saved on this device. Party fields adapt to the next booking. Extra
          photo layers are omitted. Remove private wording first.
        </p>
        <button
          onClick={() =>
            run(async () => {
              const name = prompt("Template name")?.trim();
              if (name) {
                const key = "jjx-layout:" + name;
                if (
                  localStorage.getItem(key) &&
                  !confirm("Replace this template?")
                )
                  return;
                localStorage.setItem(key, JSON.stringify(template(p)));
                choose("Design");
              }
            })
          }
        >
          Save template
        </button>
        {templates.map((key) => (
          <div key={key}>
            <button
              onClick={() =>
                run(async () => {
                  commit(
                    studioSchema.parse(JSON.parse(localStorage.getItem(key)!)), picture, -1,
                  );
                  select(-1);
                })
              }
            >
              {key.slice(11)}
            </button>
            <button
              aria-label="Delete template"
              onClick={() => {
                if (confirm("Delete this template?")) {
                  localStorage.removeItem(key);
                  choose("Design");
                }
              }}
            >
              ×
            </button>
          </div>
        ))}
        <details>
          <summary>Version history</summary>
          {history.map((_, i) => (
            <button aria-pressed={at === i} key={i} onClick={() => revisit(i)}>
              Version {i + 1}
            </button>
          ))}
        </details>
        {props.snapshot.studio && (
          <button
            onClick={() => {
              if (
                confirm(
                  "Remove the saved canvas and return to the standard layout?",
                )
              )
                void run(() => save(true));
            }}
          >
            Restore standard layout
          </button>
        )}
      </>
    ),
    Export: (
      <>
        <p>
          Export the current card. PowerPoint contains a single flattened slide.
          For four per page, save and use Print invitations.
        </p>
        {["png", "jpg", "pptx", "print"].map((f) => (
          <button
            key={f}
            disabled={!ready}
            onClick={() => run(async() => {
              const {measure}=await import("../measure");
              const {inspect}=await import("@/lib/facility-parties/invitations/quality");
              const {o,canvas}=await measure(stage.current!,card.waiverUrl??"");
              const report=inspect({...card,snapshot:{...card.snapshot,studio:p}},props,o);
              if(report.errors.length)throw Error(report.errors.join(" "));
              await exportCard(canvas, f, card.waiverUrl ?? "");
            })}
          >
            {f === "print" ? "Print / Save PDF" : f.toUpperCase()}
          </button>
        ))}
        <button
          onClick={() =>
            download(
              new Blob([JSON.stringify(p)], { type: "application/json" }),
              "json",
            )
          }
        >
          Download project
        </button>
        <label>
          Open project
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                void run(async () => {
                  if (file.size > 120000) throw Error("File too large.");
                  const parsed = studioSchema.safeParse(
                    JSON.parse(await file.text()),
                  );
                  if (!parsed.success) throw Error("Invalid project.");
                  commit(parsed.data, picture, -1);
                  select(-1);
                });
            }}
          />
        </label>
      </>
    ),
  };
  return (
    <>
      <button
        type="button"
        className={selection || !needs ? "mt-3 min-h-12 w-full rounded-xl bg-indigo-700 px-4 py-3 font-bold text-white hover:bg-indigo-800" : "mt-3 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-700"}
        onClick={() => {
          modal.current?.showModal();
          say("");
        }}
      >
        Open invitation designer
      </button>
      <DesignLibrary remix={props.onRemix} booking={props.bookingId} open={item=>{
        if(item.studio){commit(item.studio,item.picture??picture,-1);select(-1);setTool("Select");}
        else if(item.picture)applyPhoto(item.picture);
        if(item.picture)label(item.picture.sourceText);
        show(false);modal.current?.showModal();
      }}/>
      <dialog
        ref={modal}
        aria-label="Invitation designer"
        onClose={() => { if(picture)props.onReference?.({path:picture.theme.imagePath,label:picture.theme.label}); }}
        className="jjx-studio"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onPaste={(e) => {
          if (input.paste(e)) choose("Pictures");
        }}
        onKeyDown={(e) => {
          if (
            (e.ctrlKey || e.metaKey) &&
            e.key.toLowerCase() === "z" &&
            !(e.target instanceof HTMLInputElement)
          ) {
            e.preventDefault();
            revisit(clamp(at + (e.shiftKey ? 1 : -1), 0, history.length - 1));
          }
        }}
      >
        <fieldset disabled={busy}>
          <header>
            <strong>Invitation designer</strong>
            <button disabled={!at} onClick={() => revisit(at - 1)}>
              Undo
            </button>
            <button
              disabled={at >= history.length - 1}
              onClick={() => revisit(at + 1)}
            >
              Redo
            </button>
            <button aria-pressed={preview} onClick={() => show(!preview)}>
              {preview ? "Edit" : "Preview"}
            </button>
            {props.backPreview && <MemoriesSwitch id={props.bookingId} compact/>}
            {props.backPreview && <BackDialog {...props.backPreview} party={envelopeParty({...card.snapshot,studio:p},card)} design={backDesign} onApply={setBackDesign}/>}
            <button
              className="studio-save"
              disabled={!ready && !needs}
              onClick={() => {
                if (
                  !picture ||
                  confirm(
                    "Save this invitation and set the party theme to “" +
                      picture.sourceText +
                      "”?",
                  )
                )
                  void run(() => save());
              }}
            >
              {busy ? "Working…" : ready ? "Save" : "Save draft"}
            </button>
            <button
              aria-label="Close designer"
              onClick={() => modal.current?.close()}
            >
              ✕
            </button>
          </header>
          <main>
            {!preview && (
              <nav>
                {tools.map((t) => (
                  <button
                    key={t}
                    aria-pressed={tool === t}
                    onClick={() => choose(t)}
                  >
                    {t}
                  </button>
                ))}
              </nav>
            )}
            <section>
              <div className="studio-notice" role="status">
                {message || (backup.startsWith("Backup failed")?backup:"") ||
                  (!ready
                    ? "Confirm a visible main picture before sharing."
                    : notes.join(" ") ||
                      "Drag to move · Pull the blue corner to resize")}
              </div>
              <div className="studio-scroll">
                <div ref={stage} style={{ width: zoom * 100 + "%" }}>
                  <Artboard
                    card={card}
                    project={p}
                    editing={!preview}
                    selected={index}
                    onDown={down}
                    grid={grid && !preview}
                  />
                </div>
              </div>
              <footer>
                <button disabled={zoom<=1} onClick={() => magnify(Math.max(1, zoom - 0.25))}>
                  −
                </button>
                <button onClick={() => magnify(1)}>
                  {Math.round(zoom * 100)}%
                </button>
                <button disabled={zoom>=3} onClick={() => magnify(Math.min(3, zoom + 0.25))}>
                  +
                </button>
                <button disabled={preview} aria-pressed={grid} onClick={() => snap(!grid)}>
                  Snap
                </button>
                {!preview && <button type="button" aria-pressed={tool==="Agent"} onClick={()=>choose("Agent")}>Agent</button>}
              </footer>
            </section>
            {!preview && (
              <aside key={tool} hidden={tool==="Agent"}>
                <h2>{tool === "Select" ? "Properties" : tool}</h2>
                {panels[tool]}
              </aside>
            )}
            <aside hidden={preview || tool!=="Agent"}>
              <h2>Invitation Agent</h2>
              <p>Preview changes on the card. Undo to go back, or Save to keep them.</p>
              <InvitationAssistant key={src && l?.kind==="image" ? src : photo(card)}
                bookingId={props.bookingId} theme={card.snapshot.sourceText} src={l?.kind==="image"?src:photo(card)}
                onPicture={p.layers[photoIndex]?.locked ? undefined : design => {
                  if (l?.kind === "image") {
                    patch({src: design.theme.imagePath, erasures: []});
                    setTool("Select");
                  } else applyPhoto(design);
                }} project={p} selected={index} photoIndex={photoIndex} onEdit={next=>commit(next)}/>
            </aside>
          </main>
        </fieldset>
      </dialog>
    </>
  );
}
