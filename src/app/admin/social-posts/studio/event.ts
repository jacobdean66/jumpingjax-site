import { type EventScene, pausedPlay } from "@/lib/social-posts/event-scene";
import { type Product, actionsFor } from "@/lib/social-posts/creative";
import { type Project, type Shot, install, signature } from "./project";
import { surface, ctx, jpeg } from "./art";

export function startEvent(d: Project, p: Product): Project {
  const event: EventScene = {
    venue: p.category === "facility" ? "Indoor party room" : "School field day",
    weather: "Sunny",
    crowd: "Busy gathering",
    flow: "Walk between activities",
    notes: "",
    locationRef: "",
    mainZone: "Center",
    extras: [],
  };
  const hook = "Imagine your next event",
    cta = "Plan your day with Jumping Jax";
  const beat = {
    name: "Event",
    text: "",
    seconds: 5,
    cast: "Parents & children",
    role: "Participant",
    mood: "Excited",
    effect: "None",
    camera: "Pull back",
    action: actionsFor(p)[0],
    reaction: "Adults watch and cheer from the side",
    equipment: "Keep real equipment stationary.",
    environment: "Event venue",
  };
  const project = install(
    d,
    {
      ...d.idea,
      theme: "Live event",
      style: "Realistic",
      name: "Live event",
      hook,
      cta,
      voice: hook + ". " + cta,
      sound: "None",
      beats: [beat],
    },
    p,
  );
  return {
    ...project,
    shots: [{ ...project.shots[0], event, unit: p.slug }],
    backdrop: "Original",
    bg: undefined,
    goal: "Bookings",
    index: 0,
    format: "Reel",
    highQuality: true,
    caption:
      hook +
      ". " +
      cta +
      " → " +
      new URL(p.link).origin +
      "\n\nAI event concept. Equipment and setup shown are illustrative.",
  };
}
export function readyShot(
  d: Project,
  products: Product[],
  s: Shot,
  photo = false,
) {
  if (s.imported) return !!s.clip && !photo;
  const p = products.find((x) => x.slug === s.unit);
  if (!p || !s.still || !s.event) return false;
  const key = signature(d, p, s);
  return s.stillKey === key && (photo || (!!s.clip && s.clipKey === key));
}
export function moveScene(d: Project, to: number) {
  const shots = [...d.shots],
    current = shots.splice(d.index, 1)[0];
  shots.splice(to, 0, current);
  return { shots, index: to };
}
export function crowdSummary(e: EventScene) {
  return e.crowd === "Setup only"
    ? "Empty venue before guests arrive"
    : pausedPlay(e)
      ? "Play paused · guests under cover"
      : e.crowd + " · " + e.flow;
}
async function sheet(files: Blob[]) {
  const cols = files.length === 1 ? 1 : 2,
    rows = Math.ceil(files.length / cols);
  const w = 1200 / cols,
    h = files.length === 1 ? 900 : 1200 / rows;
  const c = surface(1200, h * rows),
    a = ctx(c);
  a.fillStyle = "white";
  a.fillRect(0, 0, c.width, c.height);
  for (const [j, file] of files.entries()) {
    const im = await createImageBitmap(file);
    const scale = Math.min(w / im.width, h / im.height);
    a.drawImage(
      im,
      (j % cols) * w + (w - im.width * scale) / 2,
      Math.floor(j / cols) * h + (h - im.height * scale) / 2,
      im.width * scale,
      im.height * scale,
    );
    im.close();
  }
  return jpeg(c, 0.8);
}
export async function eventReferences(
  d: Shot,
  products: Product[],
  load: (url: string, signal: AbortSignal) => Promise<Blob>,
  signal: AbortSignal,
) {
  const refs: Blob[] = [];
  if (!d.event) return refs;
  if (d.event.locationRef) {
    if (!d.venuePhoto) throw Error("Choose your venue photo again.");
    refs.push(await sheet([d.venuePhoto]));
  }
  const items = d.event.extras.filter((x) => x.reference);
  if (items.length) {
    const photos = await Promise.all(
      items.map((a) => {
        const product = products.find(
          (p) => p.slug === a.reference && p.title === a.name,
        );
        if (!product)
          throw Error("Select " + a.name + " again from the current catalog.");
        return load(product.url, signal);
      }),
    );
    refs.push(await sheet(photos));
  }
  if (refs.some((r) => r.size > 900000))
    throw Error("Choose a smaller venue image or fewer extras.");
  return refs;
}
