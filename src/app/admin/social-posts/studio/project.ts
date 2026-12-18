import type { EventScene } from "@/lib/social-posts/event-scene";
import {
  type Product,
  type Learning,
  type Idea,
  type Angle,
  type Beat,
  goals,
  suggest,
} from "@/lib/social-posts/creative";
export type Point = [number, number];
export type Mark = { op: string; size: number; points: Point[] };
export type Shot = Beat & {
  event?: EventScene;
  venuePhoto?: File;
  unit?: string;
  imported?: string;

  material: string;
  marks: Mark[];
  x: number;
  y: number;
  scale: number;
  from: Point;
  to: Point;
  actor: string;
  still?: Blob;
  clip?: Blob;
  source?: Blob;
  stillKey?: string;
  clipKey?: string;
  original?: boolean;
};
export type Pending = {
  i: number;
  id: string;
  still: boolean;
  signature: string;
};
export type Project = {
  highQuality?: boolean;
  slug: string;
  angle: number;
  custom: Record<string, Angle[]>;
  features: string;
  warning: string;
  adultOK: boolean;
  approved: boolean;
  goal: string;
  world: number;
  variant: number;
  brief: string;
  idea: Idea;
  shots: Shot[];
  index: number;
  format: string;
  backdrop: string;
  bg?: Blob;
  music?: File;
  voice?: File;
  volume: number;
  caption: string;
  history: Learning[];
  pending?: Pending;
  renders: Blob[];
  draft?: string;
  mode: string;
  selected: string;
  notes: string;
};
export function shot(b: Beat): Shot {
  return {
    ...b,
    material: "Original",
    marks: [],
    x: 0.5,
    y: 0.38,
    scale: 1,
    actor: "Off",
    from: [0.28, 0.6],
    to: [0.6, 0.69],
  };
}
export function install(d: Project, idea: Idea, p: Product): Project {
  return {
    ...d,
    idea,
    shots: idea.beats.map(shot),
    index: Math.min(1, idea.beats.length - 1),
    music: undefined,
    voice: undefined,
    caption:
      idea.hook +
      "\n\n" +
      idea.cta +
      " → " +
      p.link +
      "\n\nIllustration of play. Check the listing for actual equipment.",
    draft: undefined,
    renders: [],
  };
}
export function fresh(p: Product): Project {
  const idea = suggest(p, goals[0], -1, 0, [], []);
  return install(
    {
      slug: p.slug,
      goal: goals[0],
      world: -1,
      variant: 0,
      angle: 0,
      custom: {},
      features: "",
      warning: "",
      adultOK: false,
      approved: false,
      brief: "",
      idea,
      shots: [],
      index: 1,
      format: "Reel",
      backdrop: "Original",
      volume: 40,
      history: [],
      caption: "",
      renders: [],
      mode: "Surprise me",
      selected: "",
      notes: "",
    },
    idea,
    p,
  );
}
export function brief(d: Project, p: Product, s: Shot) {
  const {
    name,
    action,
    reaction,
    camera,
    cast,
    role,
    mood,
    effect,
    environment,
    equipment,
    text,
    seconds,
  } = s;
  return {
    event: s.event,
    product: p.title.slice(0, 160),
    category: p.category,
    features: d.features,
    theme: d.idea.theme,
    style: d.idea.style,
    adultOK: d.adultOK,
    beat: {
      name,
      action,
      reaction,
      camera,
      cast,
      role,
      mood,
      effect,
      environment,
      equipment,
      text,
      seconds,
    },
  };
}
export function signature(d: Project, p: Product, s: Shot) {
  const b = brief(d, p, s);
  return JSON.stringify({
    ...b,
    beat: { ...b.beat, text: "", seconds: 0 },
    angle: d.angle,
    material: s.material,
    marks: s.marks,
    x: s.x,
    y: s.y,
    backdrop: d.backdrop,
  });
}
export function metric(d: Project, p: Product): Learning {
  return (
    d.history.find(
      (x) =>
        x.title === p.title && x.goal === d.goal && x.theme === d.idea.theme,
    ) ?? {
      title: p.title,
      theme: d.idea.theme,
      goal: d.goal,
      success: 0,
      failure: 0,
      spend: 0,
      vote: 0,
      inquiries: 0,
      responses: 0,
      views: 0,
      used: 0,
    }
  );
}
export function track(d: Project, p: Product, values: Partial<Learning>) {
  const prev = metric(d, p);
  return {
    ...d,
    history: [
      { ...prev, ...values },
      ...d.history.filter((x) => x !== prev),
    ].slice(0, 250),
  };
}
export type Store = Awaited<ReturnType<typeof openProject>>;
export async function openProject(owner: string) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("jjx-studio-" + owner, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("work");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  return {
    read: () =>
      new Promise<Project | undefined>((resolve, reject) => {
        const r = db.transaction("work").objectStore("work").get("current");
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
    save: (d: Project) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction("work", "readwrite");
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore("work").put(d, "current");
      }),
    close: () => db.close(),
  };
}
export function fileURL(blob: Blob) {
  const url = URL.createObjectURL(blob);
  return { url, free: () => URL.revokeObjectURL(url) };
}
export function download(blob: Blob, name: string) {
  const link = document.createElement("a"),
    source = fileURL(blob);
  link.href = source.url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(source.free, 60000);
}
