import { z } from "zod";
import { themeImagePathSchema } from "./theme-search";
const between = (a: number, b: number) => z.number().min(a).max(b);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
export const fonts = [
  "Arial",
  "Georgia",
  "Impact",
  "Courier New",
  "Trebuchet MS",
  "Verdana",
  "Comic Sans MS",
  "Times New Roman",
] as const;
const points = z
  .array(z.tuple([between(-3000, 3000), between(-3000, 3000)]))
  .max(900);
const layerSchema = z
  .object({
    kind: z.enum([
      "text",
      "photo",
      "logo",
      "image",
      "box",
      "ellipse",
      "star",
      "banner",
      "bubble",
      "ink",
    ]),
    x: between(-1200, 1200),
    y: between(-800, 800),
    w: between(4, 2400),
    h: between(4, 1600),
    rotation: between(-180, 180).default(0),
    opacity: between(0, 1).default(1),
    text: z.string().max(320).default(""),
    src: themeImagePathSchema.optional(),
    fill: color.default("#15234b"),
    end: color.optional(),
    stroke: color.default("#ffffff"),
    outline: between(0, 24).default(0),
    shadow: z.enum(["none", "shadow", "glow"]).default("none"),
    font: z.enum(fonts).default("Arial"),
    size: between(8, 320).default(54),
    spacing: between(-5, 30).default(0),
    curve: between(-150, 150).default(0),
    bold: z.boolean().default(true),
    italic: z.boolean().default(false),
    align: z.enum(["start", "middle", "end"]).default("middle"),
    hidden: z.boolean().default(false),
    locked: z.boolean().default(false),
    flip: z.boolean().default(false),
    zoom: between(1, 5).default(1),
    panX: between(-1, 1).default(0),
    panY: between(-1, 1).default(0),
    brightness: between(0, 3).default(1),
    contrast: between(0, 3).default(1),
    saturation: between(0, 3).default(1),
    exposure: between(-2, 2).default(0),
    blur: between(0, 16).default(0),
    sharp: between(0, 1).default(0),
    cover: z.boolean().optional(),
    stretch: z.boolean().default(false),
    points: points.optional(),
    erasures: z
      .array(z.object({ points, width: between(1, 160), restore: z.boolean() }))
      .max(80)
      .optional(),
  })
  .strict();
export const studioSchema = z
  .object({
    version: z.literal(1),
    paper: color,
    gradient: color.optional(),
    layers: z.array(layerSchema).min(1).max(80),
  })
  .strict()
  .refine(
    (p) => JSON.stringify(p).length < 120000,
    "Too many brush strokes. Remove some or simplify your drawing.",
  );
export type Project = z.infer<typeof studioSchema>;
export type Layer = z.infer<typeof layerSchema>;
export function layer(kind: Layer["kind"], props: Partial<Layer> = {}): Layer {
  return layerSchema.parse({ kind, x: 400, y: 310, w: 340, h: 130, ...props });
}
export function isStarterMat(l: Layer, i: number) {
  return (
    i === 0 &&
    l.kind === "ellipse" &&
    !l.locked &&
    l.x === 710 &&
    l.y === 40 &&
    l.w === 450 &&
    l.h === 450 &&
    l.opacity === 0.8 &&
    l.fill === "#ffffff"
  );
}

export function fitPictureToCard(p: Project, index: number, saveInk: boolean): Project {
  const picture = p.layers[index];
  if (!picture || picture.locked || !["photo", "image"].includes(picture.kind)) return p;
  const background = {
    ...picture,
    x: 0, y: 0, w: 1200, h: 800,
    rotation: 0, zoom: 1, panX: 0, panY: 0,
    cover: true, stretch: false, hidden: false,
    opacity: saveInk ? 0.3 : 1,
  };
  const rest = p.layers.filter((item, i) =>
    i !== index && !(picture.kind === "photo" && isStarterMat(item, i))
  );
  return {
    ...p,
    ...(saveInk ? { paper: "#ffffff", gradient: undefined } : {}),
    layers: [background, ...rest],
  };
}

export const palettes = [
  ["Ocean", "#effaff", "#c8ebff", "#063c69", "#007590"],
  ["Berry", "#fff3fc", "#fddbe9", "#592058", "#b01658"],
  ["Sunshine", "#fff9de", "#ffda86", "#492a19", "#9d3e09"],
  ["Night", "#1c2952", "#36275a", "#ffffff", "#ffd65a"],
];
export function starter(index = 0): Project {
  const [, paper, gradient, ink, accent] = palettes[index];
  const text = (
    value: string,
    y: number,
    size: number,
    width = 640,
    fill = ink,
  ) =>
    layer("text", {
      text: value,
      x: 50,
      y,
      w: width,
      h: size * 1.35,
      size,
      fill,
      align: "start",
    });
  return {
    version: 1,
    paper,
    gradient,
    layers: [
      layer("ellipse", {
        x: 710,
        y: 40,
        w: 450,
        h: 450,
        fill: "#ffffff",
        opacity: 0.8,
      }),
      layer("photo", { x: 730, y: 60, w: 410, h: 410 }),
      layer("logo", { x: 50, y: 35, w: 196, h: 94 }),
      text("{greeting}", 155, 36, 630, accent),
      text("{name}", 216, 96),
      text("{birthday}", 354, 48, 630, accent),
      text("{date}", 475, 42, 875),
      text("{time}", 536, 36, 875),
      text("{venue}", 604, 32, 880),
      text("{address}", 655, 29, 880),
      text("{contact}", 716, 32, 880, accent),
      layer("text", {
        text: "{qr}",
        x: 951,
        y: 747,
        w: 220,
        h: 30,
        size: 22,
        fill: ink,
      }),
      layer("star", {
        x: 605,
        y: 48,
        w: 78,
        h: 78,
        fill: "#ffb733",
        rotation: 12,
      }),
      layer("star", { x: 536, y: 110, w: 38, h: 38, fill: accent }),
    ],
  };
}
export function bounds(l: Layer) {
  const r = (l.rotation * Math.PI) / 180,
    c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r)),
    w = l.w * c + l.h * s,
    h = l.h * c + l.w * s;
  return { x: l.x + (l.w - w) / 2, y: l.y + (l.h - h) / 2, w, h };
}
export function warnings(p: Project) {
  const notes = new Set<string>();
  const boxes = p.layers
    .filter((l) => !l.hidden)
    .map((l) => ({ ...bounds(l), kind: l.kind }));
  for (const [i, b] of boxes.entries()) {
    if (b.kind !== "text") continue;
    if (b.x < 0 || b.y < 0 || b.x + b.w > 1200 || b.y + b.h > 800)
      notes.add("Text extends past the edge.");
    if (b.x + b.w > 950 && b.y + b.h > 520 && b.y < 740)
      notes.add("Text may be under the QR code.");
    if (
      boxes
        .slice(i + 1)
        .some(
          (a) =>
            a.kind === "text" &&
            a.x < b.x + b.w &&
            a.x + a.w > b.x &&
            a.y < b.y + b.h &&
            a.y + a.h > b.y,
        )
    )
      notes.add("Text boxes overlap.");
  }
  return [...notes];
}

// Geometry for strokes and masks is local to the layer, in canvas units.
export function resizeLayer(l: Layer, w: number, h: number): Partial<Layer> {
  const scaleX = w / l.w, scaleY = h / l.h;
  const scale = (points: number[][]) => points.map(([x, y]): [number, number] => [
    Math.max(-3000, Math.min(3000, x * scaleX)),
    Math.max(-3000, Math.min(3000, y * scaleY)),
  ]);
  return {
    w, h,
    ...(l.points && {points: scale(l.points)}),
    ...(l.erasures && {erasures: l.erasures.map(e => ({
      ...e, points: scale(e.points),
      width: Math.min(160, Math.max(1, e.width * Math.sqrt(scaleX * scaleY))),
    }))}),
  };
}
