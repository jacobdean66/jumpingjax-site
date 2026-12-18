"use client";
import {HistoryNav,useSuggestions} from "../marketing/SuggestionHistory";
import {pausedPlay} from "@/lib/social-posts/event-scene";
import {trendBrief} from "@/lib/viral/plays";
import Themes from "../marketing/Themes";
import {IdeaContext} from "../marketing/Ideas";
import { useCallback, useEffect, useRef, useState } from "react";
import { EventControls, type SavedClip } from "./EventControls";
import { startEvent, readyShot, eventReferences } from "./event";
import {SaveMedia} from "../marketing/SaveMedia";
import type {Item} from "@/lib/social-posts/marketing";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Camera,
  Clapperboard,
  Download,
  ImageIcon,
  Lightbulb,
  Paintbrush,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  ThumbsDown,
  Volume2,
  X,
} from "lucide-react";
import {
  actionsFor,
  categoryNames,
  people,
  goals,
  worlds,
  styles,
  effects,
  sounds,
  materials,
  moods,
  settings,
  music,
  cameras,
  roles,
  direction,
  briefSchema,
  type Product,
  type Idea,
} from "@/lib/social-posts/creative";
import {
  fresh,
  openProject,
  install,
  metric,
  track,
  signature,
  download,
  brief,
  type Shot,
  type Project,
  type Store,
  type Pending,
} from "./project";
import { plate, jpeg, surface, ctx } from "./art";
import { options, interpret, refine, fromAI } from "./ideas";
import {
  Stage,
  Select,
  Field,
  Upload,
  Recorder,
  Results,
  BlobView,
} from "./controls";
import { generateStudioTake, pollJob } from "../photo-journey/cinematic";
import { stories, story, supports } from "./stories";
import "./studio.css";

const api = "/api/social-posts/studio";
const tabs = ["Photo", "Ideas", "Direct", "Finish", "Results"];
const sub = ["People", "Action", "Art", "Camera", "Render"];
const filesOK = (f: File) => f.size <= 16000000;
async function request(form: FormData, signal: AbortSignal) {
  const r = await fetch(api, { method: "POST", body: form, signal });
  const json = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      json.error ||
        "Request interrupted. Check existing drafts before retrying.",
    );
  return json;
}
async function load(url: string, signal: AbortSignal) {
  const u = new URL(url, location.origin);
  if (u.origin !== location.origin && u.protocol !== "https:")
    throw Error("Invalid photo source.");
  const r = await fetch(u, { signal });
  if (!r.ok) throw Error("Couldn’t open this angle. Upload an original photo.");
  const blob = await r.blob();
  if (!blob.type.startsWith("image/")) throw Error("Choose an image.");
  return blob;
}
function asMessage(e: unknown) {
  return e instanceof Error ? e.message : "Could not complete the request.";
}
export default function Studio({
  products,
  owner,
  recent,
  initial, trend,
  events = false,
  clips = [], incoming,imports=false,preferences=[],
}: {
  events?: boolean; incoming?:Item;imports?:boolean;preferences?:{title:string;campaign?:string|null;vote:number;bookings:number}[];
  clips?: SavedClip[];
  products: Product[];
  owner: string;
  recent: string[];
  initial?: string; trend?:string;
}) {
  const first =
    products.find((x) => x.slug === initial || x.title === initial) ??
    (events
      ? products.find(
          (x) =>
            x.category === "bounce-houses" && !/tiger belly/i.test(x.title),
        )
      : undefined) ??
    products[0];
  const [work, set] = useState<Project>(() =>
    events ? startEvent(fresh(first), first) : fresh(first),
  );
  const [used,markUsed]=useState(false);
  const [zoom, enlarge] = useState(false);
  const [ready, init] = useState(false),
    [saveStatus, saving] = useState("Opening…"),
    [notice, tell] = useState(""),
    [busy, status] = useState("");
  const [tab, go] = useState(events ? "Place" : "Photo"),
    [toolPage, section] = useState("People"),
    [tool, chooseTool] = useState("Effect"),
    [size, resize] = useState(85),
    [filter, filterBy] = useState("All"),
    [q, search] = useState("");
  const [view, viewAs] = useState("Copy"),
    [approved, consent] = useState(false),
    [suggestions, displayIdeas] = useState<Idea[]>([]),
    [batch, chooseBatch]=useState(0),
    [ideaAt, select] = useState(0);
  const [photo, photoIs] = useState<Blob>(),
    [quality, qualityIs] = useState(""),
    [angles, loadAngles] = useState<{ url: string; label: string }[]>([]);
  const [analysis, describe] = useState<{ x: number; y: number }>();
  const db = useRef<Store | null>(null),
    task = useRef<AbortController | null>(null),
    panel = useRef<HTMLDivElement>(null),
    started = useRef(false);
  const d = work,
    p =
      products.find((r) => r.slug === (d.shots[d.index].unit ?? d.slug)) ??
      products[0],
    i = d.index,
    s = d.shots[i];
  const custom = d.custom[p.slug] ?? [];
  const angle = custom[d.angle - 1];
  const eventPhoto = events ? s.source : undefined;
  const url = d.selected || p.url;
  const locked = !!busy || !!d.pending;
  const duration = d.shots.reduce((a, b) => a + b.seconds, 0);
  const stats = metric(d, p);
  const activeIdea = suggestions[ideaAt];
  // Retain the output, including any paid analysis, without saving a photo or
  // invoking the provider again. Only offer plans for this rental and angle.
  const trail=useSuggestions<{slug:string;angle:number;ideas:Idea[]}>("plans");
  const batches=trail.entries.filter(x=>x.slug===p.slug&&x.angle===d.angle);
  function show(ideas:Idea[],product=p,angle=d.angle){
    if(ideas.length){
      chooseBatch(trail.entries.filter(x=>x.slug===product.slug&&x.angle===angle).length);
      trail.append({slug:product.slug,angle,ideas});
    }
    displayIdeas(ideas);
  }
  function revisit(index:number){
    const previous=batches[index];
    if(!previous)return;
    chooseBatch(index);
    displayIdeas(previous.ideas);
    select(0);
  }
  const art = tab === "Direct" && toolPage === "Art";
  const risk = !!(
    d.warning ||
    quality ||
    (!angle && !d.selected && /tiger belly|4-in-1/i.test(p.title))
  );
  const message = useCallback((text: string) => tell(text), []);
  useEffect(() => {
    let alive = true;
    openProject(events ? owner + "-event-journey" : owner)
      .then(async (store) => {
        if (!alive) {
          store.close();
          return;
        }
        db.current = store;
        const saved = await store.read();
        if (!alive) return;
        if (saved && (events || products.some((x) => x.slug === saved.slug))) {
          set(saved);
          if (saved.pending) {
            go(events ? "Render" : "Direct");
            section("Render");
          } else if (saved.renders.length && !incoming && !imports) {
            go("Finish");
            viewAs("Export");
          }
        }
        saving(saved ? "Restored" : "Autosave on");
        init(true);
      })
      .catch(() => {
        if (alive) {
          saving("Device save unavailable");
          init(true);
        }
      });
    return () => {
      alive = false;
      task.current?.abort();
      db.current?.close();
      db.current = null;
    };
  }, [owner, products, events, incoming, imports]);
  const persist = useCallback(async (next: Project) => {
    if (!db.current) return;
    saving("Saving…");
    try {
      await db.current.save(next);
      saving("Saved here");
    } catch {
      saving("Save failed");
      tell(
        "Your device could not save this edit. Download finished work before leaving.",
      );
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => void persist(work), 240);
    const flush = () => {
      clearTimeout(t);
      void persist(work);
    };
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [work, persist, ready]);
  useEffect(() => {
    if (!ready) return;
    const abort = new AbortController();
    const signal = abort.signal;
    async function get() {
      photoIs(undefined);
      qualityIs("");
      // Imported MP4s have no rental photo. Supply a neutral canvas to the compositor.
      async function placeholder(){
        const c=surface(2,2);
        ctx(c).fillRect(0,0,2,2);
        return jpeg(c);
      }
      const blob = s.imported
        ? await placeholder()
        : (eventPhoto ?? angle?.file ?? (await load(url, signal)));
      const im = await createImageBitmap(blob);
      if (!signal.aborted) {
        photoIs(blob);
        qualityIs(
          Math.max(im.width, im.height) < 650
            ? "Small source. A higher resolution original will give a sharper result."
            : "",
        );
      }
      im.close();
    }
    get().catch((e) => {
      if (!signal.aborted) tell(asMessage(e));
    });
    return () => abort.abort();
  }, [angle?.file, eventPhoto, s.imported, url, ready]);
  useEffect(() => {
    const abort = new AbortController();
    queueMicrotask(() => {
      if (!abort.signal.aborted) loadAngles([]);
    });
    if (ready && !events && p.slug !== "facility")
      fetch(
        api +
          "?category=" +
          encodeURIComponent(p.category) +
          "&slug=" +
          encodeURIComponent(p.slug),
        { signal: abort.signal },
      )
        .then((r) => r.json())
        .then((data) => {
          if (!abort.signal.aborted)
            loadAngles(
              (data.angles || []).filter(
                (a: { url: string }) => a.url !== p.url,
              ),
            );
        })
        .catch(() => {});
    return () => abort.abort();
  }, [ready, p, events]);
  useEffect(() => {
    panel.current?.scrollTo(0, 0);
  }, [tab, toolPage, view, ideaAt]);
  function patch(values: Partial<Project>, invalidate = true) {
    set((old) => ({
      ...old,
      ...(invalidate ? { renders: [], draft: undefined } : {}),
      ...values,
    }));
    if (invalidate) consent(false);
  }
  function change(v: Partial<Shot>) {
    patch({ shots: d.shots.map((r, j) => (i === j ? { ...r, ...v } : r)) });
  }
  function changeIdea(v: Partial<Idea>) {
    patch({ idea: { ...d.idea, ...v } });
  }
  function goto(t: string) {
    go(t);
    tell("");
    if (t === "Direct" && d.pending) section("Render");
  }
  function source(
    product: Product,
    n = 0,
    selected = "",
    customPhotos = d.custom,
  ) {
    if (locked) return;
    if (
      (d.renders.length ||
        d.shots.some((b) => b.still || b.clip || b.marks.length)) &&
      !confirm(
        "Switch source and clear the current shots and export? Download any takes you want to keep.",
      )
    )
      return;
    const next = fresh(product);
    const a = customPhotos[product.slug]?.[n - 1];
    set({
      ...next,
      custom: customPhotos,
      history: d.history,
      selected,
      angle: n,
      features: a?.features ?? "",
      approved: !!a?.approved,
      mode: d.mode,
      brief: d.brief,
      goal: d.goal,
      world: d.world,
    });
    describe(undefined);
    show([]);
    tell("");
    consent(false);
  }
  function angleInfo(v: Partial<Project>) {
    const updated = { ...d.custom };
    if (angle)
      updated[p.slug] = custom.map((a) =>
        a === angle
          ? {
              ...a,
              features: v.features ?? d.features,
              approved: v.approved ?? d.approved,
            }
          : a,
      );
    patch({ ...v, custom: updated }, false);
  }
  async function file(f: File, apply: (f: File) => void) {
    if (!filesOK(f)) {
      tell("Choose a file under 16 MB.");
      return;
    }
    try {
      if (f.type.startsWith("image/")) {
        const im = await createImageBitmap(f);
        im.close();
      }
      apply(f);
    } catch {
      tell("That image could not be decoded. Try a JPEG, PNG or WebP.");
    }
  }
  function run(label: string, job: (signal: AbortSignal) => Promise<void>) {
    if (task.current) return;
    const c = new AbortController();
    task.current = c;
    status(label);
    tell("");
    void job(c.signal)
      .catch((e) =>
        tell(
          c.signal.aborted
            ? "Stopped. Submitted provider work may still be billed."
            : asMessage(e),
        ),
      )
      .finally(() => {
        task.current = null;
        status("");
      });
  }
  function recommend(variant = d.variant, mode = d.mode) {
    const helped = mode === "Help me create";
    const match = interpret(d.brief, products, p);
    const product =
      helped &&
      match.found !== p &&
      confirm(
        "Use " +
          match.found.title +
          " for this brief? This replaces the current shot plan.",
      )
        ? match.found
        : p;
    const goal = helped ? match.goal : d.goal,
      world = helped && match.world >= 0 ? match.world : d.world;
    const next =
      product !== p
        ? {
            ...fresh(product),
            mode,
            brief: d.brief,
            custom: d.custom,
            history: d.history,
          }
        : d;
    if (product !== p) {
      describe(undefined);
    }
    const list = options(
      product,
      goal,
      world,
      variant,
      d.history,
      recent,
      next.adultOK,
      helped ? d.brief : "",
      next.features,
    );
    set({ ...next, goal, world, variant, mode });
    show(list,product,next.angle);
    select(0);
  }
  function accept(idea: Idea) {
    if (
      (d.shots.some((x) => x.still || x.clip || x.marks.length) ||
        d.renders.length) &&
      !confirm(
        "Replace the current shot plan and takes? Download anything you want to keep first.",
      )
    )
      return;
    const next = install(d, idea, p);
    if (analysis) next.shots = next.shots.map((s) => ({ ...s, ...analysis }));
    set(next);
    consent(false);
    show([]);
    section("Action");
    goto("Direct");
  }
  function feedback(idea: Idea, vote: number) {
    const temp = { ...d, idea };
    patch({ history: track(temp, p, { vote }).history }, false);
    tell(
      vote > 0
        ? "Added to your preferences."
        : "Marked as a pass. Showing another idea.",
    );
    if (vote < 0 && suggestions.length === 1) {
      show([]);
      tell("Marked as a pass.");
      return;
    }
    if (vote < 0) select((ideaAt + 1) % suggestions.length);
  }
  function assist() {
    if (
      !photo ||
      !confirm(
        "Send this photo, brief, rated asset titles and recent post titles to OpenAI for three ideas? This may incur a model charge. Confirm image rights and permission for everyone shown.",
      )
    )
      return;
    run("Reading the photo", async (signal) => {
      const form = new FormData();
      const bitmap = await createImageBitmap(photo);
      const c = surface(
        640,
        Math.max(
          1,
          Math.min(1280, Math.round((bitmap.height * 640) / bitmap.width)),
        ),
      );
      ctx(c).drawImage(bitmap, 0, 0, c.width, c.height);
      bitmap.close();
      form.set("media", await jpeg(c), "angle.jpg");
      form.set("mode", "assist");
      form.set("key", "studio-" + crypto.randomUUID());
      form.set("consent", "yes");
      form.set("title", p.title);
      form.set(
        "prompt",
        JSON.stringify({
          request: d.brief,
          theme: worlds[d.world]?.[0],
          goal: d.goal,
          adultConfirmed: d.adultOK,
          visible: d.features,
          product: p.description,
          age: p.age,
          libraryPreferences: preferences.slice(0,8),
          preferences: d.history
            .slice(0, 8)
            .map((x) => [x.theme, x.vote, x.inquiries]),
        }),
      );
      const data = await request(form, signal);
      const local = options(
        p,
        d.goal,
        d.world,
        0,
        d.history,
        recent,
        d.adultOK,
        d.brief,
        d.features,
      );
      const list: Idea[] = data.ideas.map(
        (r: Record<string, string>, j: number) => fromAI(r, local[j % 3]),
      );
      const b = await plate(photo, s, "Original", undefined, true);
      describe({
        x: b.bounds.x + data.x * b.bounds.width,
        y: b.bounds.y + data.y * b.bounds.height,
      });
      angleInfo({
        features: data.features,
        warning: data.warning,
        approved: data.warning ? false : d.approved,
      });
      show(list);
      select(0);
      tell(data.warning || data.features);
    });
  }
  const take = useCallback(
    async (signal: AbortSignal, still: boolean, resume?: Pending) => {
      if (!photo && !resume) throw Error("Choose a photo first.");
      const shotIndex = resume?.i ?? i,
        part = d.shots[shotIndex],
        details = brief(d, p, part);
      if (!briefSchema.safeParse(details).success)
        throw Error("Review the shot fields before rendering.");
      const key = resume?.signature ?? signature(d, p, part);
      const phase = still ? "still" : "action";
      const save = async (id: string | null) => {
        const next = {
          ...d,
          pending: id ? { id, i: shotIndex, still, signature: key } : undefined,
        };
        set(next);
        await persist(next);
      };
      let blob;
      try {
        if (resume) blob = await pollJob(resume.id, phase, status, signal);
        else {
          const references =
            still && events
              ? await eventReferences(part, products, load, signal)
              : [];
          const base = await plate(
            still
              ? (part.source ?? photo!)
              : (part.still ?? part.source ?? photo!),
            part,
            !still && part.still ? "Original" : d.backdrop,
            d.bg,
          );
          const input = await jpeg(base.out, 0.82);
          if (input.size > 900000)
            throw Error(
              "The opening image is too large. Try a smaller original.",
            );
          blob = await generateStudioTake(
            input,
            details,
            still,
            status,
            signal,
            save,
            references,
          );
        }
      } catch (e) {
        if (!signal.aborted) tell("Use free recovery first.");
        throw e;
      }
      const next = track(
        {
          ...d,
          pending: undefined,
          renders: [],
          draft: undefined,
          shots: d.shots.map((x, j) =>
            j !== shotIndex
              ? x
              : still
                ? { ...x, still: blob, clip: undefined, stillKey: key }
                : { ...x, clip: blob, clipKey: key },
          ),
        },
        p,
        { spend: stats.spend + (still ? 0.039 : 0.3) },
      );
      set(next);
      await persist(next);
      consent(false);
      tell(
        still
          ? "Opening ready. Check equipment, poses and faces before animating."
          : "Clip ready. Play this take before exporting.",
      );
    },
    [d, i, p, persist, photo, stats.spend, events, products],
  );
  useEffect(() => {
    if (ready && d.pending && !started.current && !task.current) {
      started.current = true;
      const pending = d.pending;
      run("Reconnecting", (signal) => take(signal, pending.still, pending));
    }
  }, [ready, d.pending, take]);
  function paid(still: boolean) {
    if (!d.approved || locked) return;
    if (events && !still && !readyShot(d, products, s, true)) return;
    if (
      !confirm(
        "Approve one " +
          (still
            ? "opening image (~$0.04)"
            : "five-second action clip (~$0.30)") +
          " via Replicate? This sends the shot and directions" +
          (events && still
            ? ", including selected rental and venue reference photos"
            : "") +
          ", replacing the current take if successful. Confirm consent for all people including guardians for minors, usage rights and equipment limits.",
      )
    )
      return;
    started.current = true;
    run("Submitting shot", (signal) => take(signal, still));
  }
  function exportAd() {
    if (!photo || locked || (events && !exportReady)) return;
    if (
      d.format === "Reel" &&
      d.shots.some(
        (x) => !x.clip && x.cast !== "Nobody" && x.actor === "Off",
      ) &&
      !confirm(
        "Some shots have no video or cartoon actor. Those shots will use only the photo, local camera and effects. Export anyway?",
      )
    )
      return;
    run("Preparing export", async (signal) => {
      const { compose } = await import("./produce");
      const renders = await compose(d, photo, signal, status);
      signal.throwIfAborted();
      patch({ renders, draft: undefined }, false);
      consent(false);
      tell("Export ready. Review it before saving a draft.");
    });
  }
  function saveDraft() {
    if (!approved || !d.renders.length) return;
    if (
      !confirm(
        "Upload this export to public media storage and save a draft? Nothing will be published to social channels.",
      )
    )
      return;
    run("Saving draft", async (signal) => {
      const form = new FormData();
      form.set("mode", d.format.toLowerCase());
      form.set("consent", "yes");
      form.set(
        "title",
        events
          ? "Event Journey · " +
              (d.format === "Photo"
                ? s.event?.venue
                : d.shots.length + " scenes")
          : (d.idea.theme + " · " + p.title).slice(0, 155),
      );
      form.set("goal", d.goal);
      form.set("caption", d.caption);
      form.set(
        "prompt",
        d.shots
          .map((b) =>
            [
              b.name,
              b.action,
              b.reaction,
              b.camera,
              b.equipment,
              b.event
                ? [
                    b.event.venue,
                    b.event.weather,
                    b.event.notes,
                    b.event.crowd,
                    ...b.event.extras.map((a) => a.name),
                  ].join(" ")
                : b.environment,
              b.text,
            ].join(" · "),
          )
          .join("\n"),
      );
      d.renders.forEach((f, j) =>
        form.append(
          "media",
          f,
          "studio-" + j + (d.format === "Reel" ? ".mp4" : ".jpg"),
        ),
      );
      const r = await request(form, signal);
      if (!r.id) throw Error("No saved draft returned.");
      set(track({ ...d, draft: r.id }, p, { used: stats.used + 1 }));
      tell(r.warning || "Saved to Social Posts drafts.");
    });
  }
  const wanted = products.find(
    (x) => x.slug === initial || x.title === initial,
  );
  const visible = products.filter(
    (x) =>
      (filter === "All" ||
        (categoryNames[x.category] || x.category) === filter) &&
      x.title.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const safeActions = actionsFor(p);
  const adult = !d.adultOK && ["Adults", "Corporate team"].includes(s.cast);
  const stale =
    (s.clipKey ?? s.stillKey) &&
    signature(d, p, s) !== (s.clipKey ?? s.stillKey);
  const groups = (
    list: string[],
    v: string,
    update: (value: string) => void,
  ) => (
    <div className="switches">
      {list.map((x) => (
        <button key={x} aria-pressed={x === v} onClick={() => update(x)}>
          {x}
        </button>
      ))}
    </div>
  );
  const missing = d.shots.flatMap((x, j) =>
    readyShot(d, products, x) ? [] : [j + 1],
  );
  const exportReady =
    !events ||
    (d.format === "Photo" ? readyShot(d, products, s, true) : !missing.length);
  const badUnit =
    events &&
    !s.imported &&
    (!products.some((x) => x.slug === s.unit) ||
      (!s.source && /tiger belly|4-in-1/i.test(p.title)));
  const incomplete =
    events &&
    s.event?.venue === "Custom location" &&
    !s.event.notes.trim() &&
    !s.venuePhoto;
  const rights = (
    <label className="check">
      <input
        type="checkbox"
        checked={d.approved}
        disabled={
          !photo ||
          !!d.warning ||
          (!events &&
            !angle &&
            !d.selected &&
            /tiger belly|4-in-1/i.test(p.title))
        }
        onChange={(e) => angleInfo({ approved: e.target.checked })}
      />
      {events
        ? "Rights to all scene photos and clips, and consent for everyone shown, including"
        : "Clean original, usage rights and consent for everyone shown, including"}{" "}
      guardians for minors
    </label>
  );
  const adultCheck = (
    <label className="check">
      <input
        type="checkbox"
        checked={d.adultOK}
        onChange={(e) => {
          patch({
            adultOK: e.target.checked,
            shots: d.shots.map((b) =>
              !e.target.checked && ["Adults", "Corporate team"].includes(b.cast)
                ? { ...b, action: safeActions.at(-1)! }
                : b,
            ),
          });
          show([]);
        }}
      />
      I verified adult use is allowed on this equipment
    </label>
  );
  function selectStory(index: number) {
    const item = supports(p, index)
      ? p
      : products.find((x) => supports(x, index));
    if (!item) {
      tell("No matching listing available.");
      return;
    }
    if (
      item !== p &&
      !confirm(
        "Use " +
          item.title +
          " for this story? This replaces the current shot plan and takes.",
      )
    )
      return;
    const initial =
      item === p ? d : { ...fresh(item), history: d.history, custom: d.custom };
    const result = story(item, index, initial.adultOK);
    if (item !== p) {
      describe(undefined);
      consent(false);
    }
    set({
      ...initial,
      goal: result.goal,
      world: worlds.findIndex((w) => w[0] === result.idea.theme),
    });
    show([result.idea],item,initial.angle);
    select(0);
    tell(result.idea.name + " · " + item.title);
  }
  function adjust(kind: string) {
    const idea = refine(
      { ...d.idea, beats: d.shots.map((x) => brief(d, p, x).beat) },
      p,
      kind,
      i,
    );
    const b = idea.beats[i];
    if (kind === "Action only" && adult)
      b.action =
        safeActions.slice(-6)[
          (safeActions.slice(-6).indexOf(s.action) + 1) % 6
        ];
    if (b.cast === "Nobody") {
      b.action = s.equipment;
      b.reaction = "Hold on the product.";
    }
    if (
      kind === "People only" &&
      !d.adultOK &&
      ["Adults", "Corporate team"].includes(b.cast)
    )
      b.action = safeActions.at(-1)!;
    patch({
      idea,
      shots: d.shots.map((x, j) => (j === i ? { ...x, ...b } : x)),
    });
    tell(kind + " applied to " + s.name + ".");
  }
  function png() {
    run("Preparing cutout", async () => {
      const { out } = await plate(s.source ?? photo!, s, "Transparent");
      const f =
        "convertToBlob" in out
          ? await out.convertToBlob()
          : await new Promise<Blob>((ok, no) =>
              out.toBlob((b) => (b ? ok(b) : no(Error("PNG unavailable.")))),
            );
      download(f, p.slug + ".png");
    });
  }
  function audition() {
    run("Previewing effect", async () => {
      const c = new AudioContext();
      try {
        await c.resume();
        const node = c.createBufferSource();
        node.buffer = (await import("./produce")).effect(d.idea.sound);
        node.connect(c.destination);
        await new Promise<void>((ok) => {
          node.onended = () => ok();
          node.start();
        });
      } finally {
        await c.close();
      }
    });
  }
  function importMedia(item:Item){
 if(!item.url||locked)return;
 const assetUrl=item.url;
 if(!confirm("Apply this "+item.kind+" to the open project? The current export will clear. Download any work you need first."))return;
 run("Opening library item",async signal=>{
 const response=await fetch(assetUrl,{signal,credentials:"omit"});if(!response.ok)throw Error("Open Library again to renew access.");
 const media=await response.blob();signal.throwIfAborted();
 const uploaded=new File([media],item.title,{type:media.type});
 if(item.kind==="audio"){patch({music:uploaded});goto("Finish");viewAs("Sound")}
 else{
 const matched=products.find(x=>"rental:"+x.slug===item.id||(item.id==="room"&&x.slug==="facility"))||p;
 if(events){
 if(s.imported)throw Error("Choose an editable scene or add a new scene first.");
 const scenes=d.shots.map((x,j)=>j===i?{...x,unit:matched.slug,source:uploaded,action:actionsFor(matched)[0],still:undefined,clip:undefined,stillKey:undefined,clipKey:undefined}:x);
 patch({shots:scenes,approved:false});goto("Place")
 }else{
 const variants=d.custom[matched.slug]||[];
 const custom={...d.custom,[matched.slug]:[...variants,{file:uploaded,label:item.title,features:"",approved:false}]};
 set({...fresh(matched),custom,angle:variants.length+1,history:d.history});show([]);describe(undefined);consent(false);goto("Photo")
 }
 }
 markUsed(true);tell("Applied "+item.title+".")
 })
 }
  const seed=trendBrief(trend);
  const blob = s.clip || s.still;
  if (!ready) return <p>Opening Creative Studio…</p>;
  return (
    <IdeaContext.Provider value={{product:p.title,category:p.category,theme:events?s.event?.weather:(tab==="Direct"?d.idea.theme:worlds[d.world]?.[0]),venue:events?s.event?.venue:undefined,image:d.format==="Photo",seconds:s.seconds,empty:s.cast==="Nobody"||d.goal==="No people"}}><main className="jjxStudio">
      <header>
        <Link aria-label="Social Posts" href="/admin/social-posts">
          <ArrowLeft />
        </Link>
        <h1>{events ? "Event Journey" : "Creative Studio"}</h1>
        <small>{saveStatus}</small>
      </header>
      <nav>
        {(events ? ["Place", "Extras", "Crowd", "Render", "Finish"] : tabs).map(
          (t, j) => {
            const Icon = events
              ? [ImageIcon, SlidersHorizontal, Star, Camera, Clapperboard][j]
              : [ImageIcon, Lightbulb, Clapperboard, SlidersHorizontal, Star][
                  j
                ];
            return (
              <button key={t} aria-pressed={tab === t} onClick={() => goto(t)}>
                <Icon size={18} />
                {t}
              </button>
            );
          },
        )}
      </nav>
      {(busy || notice || d.pending) && (
        <div className="banner" role="status">
          <span>
            {busy ||
              notice ||
              "A shot is pending. Recover before paying again."}
          </span>
          {busy ? (
            <button onClick={() => task.current?.abort()}>Stop</button>
          ) : d.pending ? (
            <>
              <button
                onClick={() =>
                  run("Recovering", (signal) =>
                    take(signal, d.pending!.still, d.pending),
                  )
                }
              >
                Recover free
              </button>
              <button
                onClick={() => {
                  if (
                    confirm(
                      "Forget this job? It may still be billed. Check Replicate before starting another.",
                    )
                  ) {
                    patch({ pending: undefined }, false);
                    tell("");
                  }
                }}
              >
                Forget
              </button>
            </>
          ) : (
            <button aria-label="Dismiss" onClick={() => tell("")}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
      <div className={zoom ? "desk zoom" : "desk"}>
        <aside>
          {photo ? (
            <Stage
              key={i}
              file={photo}
              shot={s}
              edit={art}
              tool={tool}
              size={size}
              backdrop={d.backdrop}
              bg={d.bg}
              disabled={locked}
              change={change}
              error={message}
            />
          ) : (
            <div className="stage">Choose a photo</div>
          )}
          <div className="rail">
            <button
              className="zoomButton"
              aria-label={zoom ? "Shrink preview" : "Expand preview"}
              onClick={() => enlarge(!zoom)}
            >
              <strong>{s.imported || p.title}</strong>
              {zoom ? <X size={15} /> : <ArrowUpRight size={15} />}
            </button>
            {events ? (
              <div className="sceneRail">
                <select
                  aria-label="Current scene"
                  value={i}
                  disabled={locked}
                  onChange={(ev) => {
                    patch({ index: +ev.target.value }, d.format === "Photo");
                    tell("");
                  }}
                >
                  {d.shots.map((x, j) => (
                    <option key={j} value={j}>
                      {j + 1} · {x.imported || x.event?.venue}{" "}
                      {readyShot(d, products, x) ? "✓" : ""}
                    </option>
                  ))}
                </select>
                <div className="pair">
                  <button
                    aria-label="Previous scene"
                    disabled={locked || i === 0}
                    onClick={() =>
                      patch({ index: i - 1 }, d.format === "Photo")
                    }
                  >
                    ←
                  </button>
                  <button
                    aria-label="Next scene"
                    disabled={locked || i === d.shots.length - 1}
                    onClick={() =>
                      patch({ index: i + 1 }, d.format === "Photo")
                    }
                  >
                    →
                  </button>
                </div>
              </div>
            ) : (
              <div className="shots">
                {d.shots.map((x, j) => (
                  <button
                    disabled={locked}
                    key={j}
                    aria-pressed={i === j}
                    onClick={() =>
                      patch({ index: j }, d.format === "Photo" && i !== j)
                    }
                  >
                    {j + 1} {x.name}
                    <small>
                      {x.clip ? "AI · " : ""}
                      {x.seconds}s
                    </small>
                  </button>
                ))}
              </div>
            )}{" "}
            <small>
              {s.clip && !art
                ? s.imported
                  ? "Imported"
                  : "AI clip"
                : s.still
                  ? "AI still + effects"
                  : events
                    ? "Reference"
                    : "Local preview"}{" "}
              · {duration}s total
            </small>
          </div>
        </aside>
        <section>
          {tab === "Direct" && groups(sub, toolPage, section)}
          {tab === "Finish" &&
            groups(["Copy", "Sound", "Export"], view, viewAs)}
          <div className="pane" ref={panel}>
            <fieldset disabled={locked}>
              {seed && s.action!==seed.action && <div>
                <strong>{seed.name}</strong>
                <p>{seed.hook}</p>
                {s.imported||s.cast==="Nobody"||d.goal==="No people"||(s.event&&(s.event.crowd==="Setup only"||pausedPlay(s.event))) ? <small>Choose a scene with people to use this direction.</small> :
                  <button className="primary" onClick={()=>{
                    if((blob||d.renders.length||d.draft)&&!confirm("Replace this scene’s direction? Review and render again before exporting."))return;
                    change({action:seed.action});
                    goto(events?"Crowd":"Direct");
                    if(!events)section("Action");
                    tell("Applied "+seed.name+" to scene "+(i+1)+".");
                  }}>Apply to scene {i+1}</button>}
              </div>}
              {incoming&&incoming.kind!=="video"&&!used&&<button className="primary" onClick={()=>importMedia(incoming)}>Apply {incoming.title}</button>}
              {blob&&!s.imported&&((events&&tab==="Render")||(tab==="Direct"&&toolPage==="Render"))&&<SaveMedia key={i+"-"+blob.size} media={blob} title={p.title+" · "+(s.clip?"clip":"still")} prompt={s.action}/>}
              {events && tab !== "Finish" && (
                <>
                  <EventControls
                    key={i}
                    tab={tab}
                    products={products}
                    project={d}
                    p={p}
                    clips={clips}
                    imports={imports}
                    onImported={()=>markUsed(true)}
                    incoming={!used&&incoming?.kind==="video"&&incoming.url?{title:incoming.title,url:incoming.url}:undefined}
                    patch={patch}
                    go={goto}
                    file={file}
                    run={run}
                    notice={message}
                  />
                  {tab === "Render" && !s.imported && (
                    <>
                      {badUnit && (
                        <p className="warn">
                          Choose an available rental and a clean photo in Place
                          before rendering.
                        </p>
                      )}
                      {incomplete && (
                        <p className="warn">
                          Describe the custom venue or upload its photo in
                          Place.
                        </p>
                      )}
                      {stale && (
                        <p className="warn">
                          Settings changed. Make a new still before animation.
                        </p>
                      )}
                      {!d.approved && rights}
                      <button
                        className="primary"
                        disabled={
                          !photo || !d.approved || badUnit || incomplete
                        }
                        onClick={() => paid(true)}
                      >
                        Stage event photo · ~$0.04
                      </button>
                      <button
                        disabled={
                          !photo ||
                          !d.approved ||
                          !readyShot(d, products, s, true)
                        }
                        onClick={() => paid(false)}
                      >
                        Animate 5 seconds · ~$0.30
                      </button>
                      <small>
                        Review the staged photo for believable scale, safe play
                        and correct equipment before animation. AI may change
                        details and counts.
                      </small>
                      {blob && (
                        <button
                          onClick={() =>
                            download(
                              blob,
                              "event-" + (i + 1) + (s.clip ? ".mp4" : ".jpg"),
                            )
                          }
                        >
                          Download {s.clip ? "clip" : "still"}
                        </button>
                      )}
                      {s.clip && (
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                "Discard this clip and keep its opening photo?",
                              )
                            )
                              change({ clip: undefined, clipKey: undefined });
                          }}
                        >
                          Remove clip
                        </button>
                      )}
                      <div className="pair">
                        <button onClick={() => goto("Place")}>
                          Manage scenes
                        </button>
                        <button
                          onClick={() => {
                            viewAs("Export");
                            goto("Finish");
                          }}
                        >
                          Finish reel →
                        </button>
                      </div>
                      <details>
                        <summary>Review AI directions</summary>
                        <p>{direction(brief(d, p, s), !!s.still)}</p>
                      </details>
                    </>
                  )}
                </>
              )}
              {tab === "Photo" && (
                <>
                  {wanted && wanted !== p && (
                    <button onClick={() => source(wanted)}>
                      Switch to {wanted.title}
                    </button>
                  )}
                  <div className="pair">
                    <Select
                      label="Collection"
                      value={filter}
                      list={[
                        "All",
                        ...products.map(
                          (x) => categoryNames[x.category] || x.category,
                        ),
                      ]}
                      change={filterBy}
                    />
                    <Field
                      label="Find a rental"
                      value={q}
                      change={search}
                      placeholder="Try slide"
                    />
                  </div>
                  <label>
                    Attraction · {visible.length} matches
                    <select
                      value={visible.includes(p) ? p.slug : ""}
                      onChange={(e) =>
                        source(products.find((x) => x.slug === e.target.value)!)
                      }
                    >
                      <option value="" disabled>
                        Choose an attraction
                      </option>
                      {visible.map((x) => (
                        <option key={x.slug} value={x.slug}>
                          {x.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="pair">
                    <label>
                      Photo angle
                      <select
                        value={angle ? "u" + d.angle : d.selected || "cover"}
                        onChange={(e) => {
                          const v = e.target.value;
                          source(
                            p,
                            /^u\d+$/.test(v) ? +v.slice(1) : 0,
                            v === "cover" || /^u\d+$/.test(v) ? "" : v,
                          );
                        }}
                      >
                        <option value="cover">Listing cover</option>
                        {angles.map((a, j) => (
                          <option key={j} value={a.url}>
                            {a.label || "View " + (j + 2)}
                          </option>
                        ))}
                        {custom.map((a, j) => (
                          <option key={j} value={"u" + (j + 1)}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Upload
                      label="+ Add original"
                      change={(f) =>
                        file(f, (img) =>
                          source(p, custom.length + 1, "", {
                            ...d.custom,
                            [p.slug]: [
                              ...custom,
                              {
                                label: img.name,
                                file: img,
                                approved: false,
                                features: "",
                              },
                            ],
                          }),
                        )
                      }
                    />
                  </div>
                  {risk && (
                    <p className="warn">
                      {d.warning ||
                        (!angle &&
                        !d.selected &&
                        /tiger belly|4-in-1/i.test(p.title)
                          ? "Possible screenshot or watermark. Choose a clean original."
                          : quality)}
                    </p>
                  )}
                  {rights}
                  <button
                    className="primary"
                    onClick={() => {
                      goto("Ideas");
                      recommend(0, "Surprise me");
                    }}
                  >
                    Explore ideas <ArrowRight />
                  </button>
                  <Link
                    href={
                      "/admin/social-posts/studio?event=1&item=" +
                      encodeURIComponent(p.slug)
                    }
                  >
                    Stage a real-world event →
                  </Link>
                  <details>
                    <summary>Photo notes &amp; limits</summary>
                    <p>
                      {p.age} · {p.description}
                    </p>
                    <Field
                      label="Visible features or blocked areas"
                      value={d.features}
                      change={(features) => angleInfo({ features })}
                      max={400}
                      multi
                    />
                    {adultCheck}
                    <button onClick={() => source(p)}>
                      Reset to listing cover
                    </button>
                    {angle && (
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              "Remove this uploaded original from this device’s studio?",
                            )
                          )
                            source(p, 0, "", {
                              ...d.custom,
                              [p.slug]: custom.filter((a) => a !== angle),
                            });
                        }}
                      >
                        Remove original
                      </button>
                    )}
                  </details>
                </>
              )}
              {tab === "Ideas" && (
                <>
                  <div className="pair">
                    <Select
                      label="Creative mode"
                      value={d.mode}
                      list={[
                        "Surprise me",
                        "Help me create",
                        "Direct it myself",
                      ]}
                      change={(mode) => {
                        patch({ mode }, false);
                        show([]);
                        if (mode === "Direct it myself") goto("Direct");
                      }}
                    />
                    <Select
                      label="Goal"
                      value={d.goal}
                      list={goals}
                      change={(goal) => {
                        patch({ goal }, false);
                        show([]);
                      }}
                    />
                  </div>
                  <div className="line">
                    <strong>{worlds[d.world]?.[0] || "Choose for me"}</strong>
                    <Themes single value={worlds[d.world]?.[0]} change={(v)=>{
                      patch({world:worlds.findIndex(w=>w[0]===v)},false);
                      show([]);
                    }}/>
                  </div>
                  {d.world>=0&&<button type="button" onClick={()=>{patch({world:-1},false);show([])}}>Choose for me</button>}
                  <label>
                    Story collection
                    <select
                      value=""
                      onChange={(e) => selectStory(+e.target.value)}
                    >
                      <option value="" disabled>
                        Browse 15 ready-made ads…
                      </option>
                      {stories.map((row, j) => (
                        <option key={j} value={j}>
                          {supports(p, j) ? "★ " : ""}
                          {row[1]} · {row[0]}
                        </option>
                      ))}
                    </select>
                  </label>
                  {d.mode === "Help me create" && (
                    <Field
                      label="Describe the ad"
                      value={d.brief}
                      change={(brief) => patch({ brief }, false)}
                      placeholder="Funny dad watching a water slide"
                      multi
                      max={500}
                    />
                  )}
                  <div className="pair">
                    <button
                      className="primary"
                      onClick={() => recommend(activeIdea ? d.variant + 1 : 0)}
                    >
                      <Sparkles size={16} />
                      {activeIdea ? "Shuffle" : "Get ideas"} · free
                    </button>
                    <button disabled={!photo || !d.approved} onClick={assist}>
                      Analyze photo · paid
                    </button>
                  </div>
                  {!d.approved && (
                    <small>Approve rights in Photo for AI tools.</small>
                  )}
                  {activeIdea?<HistoryNav label="Studio idea history" index={batch} count={batches.length} onMove={revisit}/>:batches.length>0&&<button type="button" onClick={()=>revisit(0)}>Earlier ideas · {batches.length} {batches.length===1?"set":"sets"}</button>}
                  {suggestions.length===5&&<details><summary>See all {suggestions.length} ideas</summary>
                   {suggestions.map((opt,j)=><button type="button" key={j} aria-pressed={ideaAt===j} onClick={()=>select(j)}>{j+1}. {opt.hook} · {opt.beats[1].action}</button>)}
                   <button type="button" onClick={()=>recommend(d.variant+1)}>Refresh 5 · free</button></details>}
                  {activeIdea && (
                    <article>
                      <div className="line">
                        <button
                          disabled={suggestions.length < 2}
                          aria-label="Previous idea"
                          onClick={() =>
                            select(
                              (ideaAt + suggestions.length - 1) %
                                suggestions.length,
                            )
                          }
                        >
                          <ArrowLeft size={17} />
                        </button>
                        <strong>
                          {ideaAt + 1}/{suggestions.length} · {activeIdea.theme}
                        </strong>
                        <button
                          disabled={suggestions.length < 2}
                          aria-label="Next idea"
                          onClick={() =>
                            select((ideaAt + 1) % suggestions.length)
                          }
                        >
                          <ArrowRight size={17} />
                        </button>
                      </div>
                      <h2>{activeIdea.hook}</h2>
                      <p>
                        {activeIdea.beats[1].cast} ·{" "}
                        {activeIdea.beats[1].action}
                      </p>
                      <small>{activeIdea.why}</small>
                      <div className="line">
                        <button
                          className="primary"
                          onClick={() => accept(activeIdea)}
                        >
                          Use this idea
                        </button>
                        <button
                          aria-label="Favorite idea"
                          onClick={() => feedback(activeIdea, 1)}
                        >
                          <Star size={16} />
                        </button>
                        <button
                          aria-label="Pass idea"
                          onClick={() => feedback(activeIdea, -1)}
                        >
                          <ThumbsDown size={16} />
                        </button>
                      </div>
                    </article>
                  )}
                  <small>
                    Local effects are free. Optional AI costs about $0.04 per
                    still or $0.30 per clip.
                  </small>
                </>
              )}
              {tab === "Direct" && (
                <>
                  {toolPage === "People" && (
                    <>
                      <Select
                        label="Who’s in this shot?"
                        value={s.cast}
                        list={people}
                        change={(cast) =>
                          change({
                            cast,
                            ...(cast === "Nobody"
                              ? {
                                  actor: "Off",
                                  action: s.equipment,
                                  reaction: "Hold on the product.",
                                }
                              : !d.adultOK &&
                                  ["Adults", "Corporate team"].includes(cast)
                                ? { action: safeActions.at(-1)! }
                                : s.cast === "Nobody"
                                  ? { action: safeActions[0] }
                                  : {}),
                          })
                        }
                      />
                      {s.cast !== "Nobody" && (
                        <div className="pair">
                          <Select
                            label="Role"
                            value={s.role}
                            list={roles}
                            change={(role) => change({ role })}
                          />
                          <Select
                            label="Mood"
                            value={s.mood}
                            list={moods}
                            change={(mood) => change({ mood })}
                          />
                        </div>
                      )}
                      <p>{p.age}</p>
                      {adultCheck}
                      <small>
                        {d.adultOK
                          ? "Use separate turns for adults."
                          : "Adults stay on the sidelines."}{" "}
                        People directions guide AI. Choose an illustrated actor
                        in Art for free motion.
                      </small>
                      <button onClick={() => section("Action")}>
                        Choose action <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                  {toolPage === "Action" && (
                    <>
                      <Select
                        label={adult ? "Sideline action" : "Suggested movement"}
                        value={s.action}
                        list={
                          s.cast === "Nobody"
                            ? [
                                s.equipment,
                                "Reveal a product detail",
                                "Trace the silhouette with light",
                                "Hold still for the final reveal",
                              ]
                            : adult
                              ? safeActions.slice(-6)
                              : safeActions
                        }
                        change={(action) => change({ action })}
                      />
                      <Field
                        label="Direct the action"
                        value={s.action}
                        change={(action) => change({ action })}
                        max={350}
                        multi
                      />
                      <Field
                        label="Reaction or payoff"
                        value={s.reaction}
                        change={(reaction) => change({ reaction })}
                        max={220}
                        multi
                      />
                      <div className="pair">
                        <Select
                          label="Seconds"
                          value={String(s.seconds)}
                          list={Array.from({ length: 9 }, (_, j) =>
                            String(j + 2),
                          )}
                          change={(v) => change({ seconds: +v })}
                        />
                        <label>
                          Quick change
                          <select
                            value=""
                            onChange={(e) => adjust(e.target.value)}
                          >
                            <option disabled value="">
                              Refine shot…
                            </option>
                            {[
                              "People only",
                              "Action only",
                              "Setting only",
                              "Funnier",
                              "More emotional",
                              "More realistic",
                              "More outrageous",
                            ].map((k) => (
                              <option key={k}>{k}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <small>
                        Directions guide AI. For free movement, add an
                        illustrated actor in Art.
                      </small>
                      <button onClick={() => section("Art")}>
                        <Paintbrush size={16} /> Edit attraction
                      </button>
                    </>
                  )}
                  {toolPage === "Art" && (
                    <>
                      {s.clip && (
                        <p className="warn">
                          Editing the opening. The existing clip still plays
                          until replaced or removed.
                        </p>
                      )}
                      <div className="pair">
                        <Select
                          label="Animated accent"
                          list={effects}
                          value={s.effect}
                          change={(effect) => {
                            change({ effect });
                            chooseTool("Effect");
                          }}
                        />
                        <Select
                          label="Surface"
                          list={materials}
                          value={s.material}
                          change={(material) => change({ material })}
                        />
                      </div>
                      <div className="pair">
                        <Select
                          label="Touch tool"
                          list={[
                            "Effect",
                            "Paint",
                            "Lock",
                            "Restore",
                            "Cut out",
                            "Start",
                            "End",
                          ]}
                          value={tool}
                          change={chooseTool}
                        />
                        <Select
                          label="Illustrated actor"
                          list={[
                            "Off",
                            "Bounce",
                            "Glide",
                            "Walk",
                            "Wave",
                            "Clap",
                            "Dance",
                            "Shoot",
                          ]}
                          value={s.actor}
                          change={(actor) => {
                            change({
                              actor,
                              ...(actor !== "Off" && s.cast === "Nobody"
                                ? { cast: "Original cartoon characters" }
                                : {}),
                            });
                            chooseTool("Start");
                          }}
                        />
                      </div>
                      <small>
                        {tool === "Effect"
                          ? "Tap the preview to place the accent."
                          : tool === "Start" || tool === "End"
                            ? "Tap to set the actor’s " +
                              tool.toLowerCase() +
                              " point."
                            : tool === "Paint"
                              ? "Brush where the surface finish should apply."
                              : tool === "Lock"
                                ? "Brush areas to protect from local effects. AI may change them."
                                : tool === "Restore"
                                  ? "Brush to restore the photo."
                                  : "Brush away unwanted background."}
                      </small>
                      {["Start", "End", "Effect"].includes(tool) ? (
                        <label>
                          Scale · {Math.round(s.scale * 100)}%
                          <input
                            type="range"
                            min={0.45}
                            max={2}
                            step={0.05}
                            value={s.scale}
                            onChange={(e) => change({ scale: +e.target.value })}
                          />
                        </label>
                      ) : (
                        <label>
                          Brush · {size}px
                          <input
                            type="range"
                            min={8}
                            max={260}
                            value={size}
                            onChange={(e) => resize(+e.target.value)}
                          />
                        </label>
                      )}
                      <div className="pair">
                        <button
                          disabled={!s.marks.length}
                          onClick={() =>
                            change({ marks: s.marks.slice(0, -1) })
                          }
                        >
                          <RotateCcw size={15} />
                          Undo stroke
                        </button>
                        <button disabled={!photo || !d.approved} onClick={png}>
                          <Download size={15} />
                          Cutout PNG
                        </button>
                      </div>
                      <div className="pair">
                        <Select
                          label="All backgrounds"
                          value={d.backdrop}
                          list={d.bg ? settings : settings.slice(0, -1)}
                          change={(backdrop) => patch({ backdrop })}
                        />
                        <Upload
                          label="Add background"
                          change={(f) =>
                            file(f, (bg) =>
                              patch({
                                bg,
                                backdrop: "Custom photo",
                                approved: false,
                              }),
                            )
                          }
                        />
                      </div>
                      <small>
                        New backgrounds remove edge whites. Use Cut out for
                        other areas. PNG saves the styled product alone.
                      </small>
                      <button
                        onClick={() =>
                          change({
                            marks: [],
                            material: "Original",
                            actor: "Off",
                            effect: "None",
                            scale: 1,
                            x: 0.5,
                            y: 0.38,
                            from: [0.28, 0.6],
                            to: [0.6, 0.69],
                          })
                        }
                      >
                        Reset shot art
                      </button>
                    </>
                  )}
                  {toolPage === "Camera" && (
                    <>
                      <div className="pair">
                        <Select
                          label="Movement"
                          value={s.camera}
                          list={cameras}
                          change={(camera) => change({ camera })}
                        />
                        <Select
                          label="Ad style"
                          value={d.idea.style}
                          list={styles}
                          change={(style) =>
                            changeIdea({ style: style as Idea["style"] })
                          }
                        />
                      </div>
                      <Field
                        label="Ad theme"
                        value={d.idea.theme}
                        max={150}
                        change={(theme) => changeIdea({ theme })}
                      />
                      <Field
                        label="Setting & atmosphere"
                        value={s.environment}
                        multi
                        change={(environment) => change({ environment })}
                      />
                      <Field
                        label="Inflatable motion & details"
                        value={s.equipment}
                        max={220}
                        multi
                        change={(equipment) => change({ equipment })}
                      />
                      <div className="pair">
                        <Upload
                          label="Shot photo"
                          change={(f) =>
                            file(f, (source) => {
                              if (
                                blob &&
                                !confirm(
                                  "Remove the current take and use this photo?",
                                )
                              )
                                return;
                              patch({
                                approved: false,
                                shots: d.shots.map((x, j) =>
                                  i === j
                                    ? {
                                        ...x,
                                        source,
                                        still: undefined,
                                        clip: undefined,
                                        stillKey: undefined,
                                        clipKey: undefined,
                                        marks: [],
                                      }
                                    : x,
                                ),
                              });
                            })
                          }
                        />
                        <button
                          disabled={!s.source}
                          onClick={() => {
                            if (
                              !blob ||
                              confirm(
                                "Discard the take and restore the main photo?",
                              )
                            )
                              change({
                                source: undefined,
                                still: undefined,
                                clip: undefined,
                                stillKey: undefined,
                                clipKey: undefined,
                                marks: [],
                              });
                          }}
                        >
                          Use main photo
                        </button>
                      </div>
                      <button onClick={() => section("Render")}>
                        <Camera size={16} />
                        Review direction
                      </button>
                    </>
                  )}
                  {toolPage === "Render" && (
                    <>
                      <h2>
                        {s.name} · {d.idea.theme}
                      </h2>
                      <p>
                        {s.cast} · {s.action}
                      </p>
                      {stale && (
                        <p className="warn">
                          Directions changed. The previous take is still in use.
                        </p>
                      )}
                      {!d.approved && rights}
                      <div className="pair">
                        <button
                          disabled={!photo || !d.approved}
                          onClick={() => paid(true)}
                        >
                          AI still · ~$0.04
                        </button>
                        <button
                          className="primary"
                          disabled={!photo || !d.approved}
                          onClick={() => paid(false)}
                        >
                          AI clip · ~$0.30
                        </button>
                      </div>
                      <small>
                        Make a still first to add people. Clips animate the
                        opening for 5s, then fit your timing. Clips replace
                        local motion.
                      </small>
                      {blob && (
                        <div className="pair">
                          <button
                            onClick={() =>
                              download(
                                blob,
                                "take-" +
                                  (i + 1) +
                                  (s.clip
                                    ? ".mp4"
                                    : blob.type === "image/png"
                                      ? ".png"
                                      : ".jpg"),
                              )
                            }
                          >
                            Download take
                          </button>
                          <button
                            onClick={() => {
                              if (confirm("Discard this take?"))
                                change(
                                  s.clip
                                    ? { clip: undefined, clipKey: undefined }
                                    : { still: undefined, stillKey: undefined },
                                );
                            }}
                          >
                            Remove {s.clip ? "clip" : "still"}
                          </button>
                        </div>
                      )}
                      <details>
                        <summary>Full clip direction</summary>
                        <p>{direction(brief(d, p, s), true)}</p>
                      </details>
                      <button onClick={() => goto("Finish")}>
                        Finish ad <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                </>
              )}
              {tab === "Finish" && (
                <>
                  {view === "Copy" && (
                    <>
                      {d.shots.map((b, j) => (
                        <Field
                          key={j}
                          label={
                            events
                              ? "Scene " + (j + 1) + " text"
                              : [
                                  "Opening hook",
                                  "Action text",
                                  "Call to action",
                                ][j]
                          }
                          value={b.text}
                          max={100}
                          change={(text) =>
                            patch({
                              shots: d.shots.map((x, k) =>
                                k === j ? { ...x, text } : x,
                              ),
                              idea: {
                                ...d.idea,
                                ...(j === 0
                                  ? { hook: text }
                                  : j === 2
                                    ? { cta: text }
                                    : {}),
                              },
                            })
                          }
                        />
                      ))}
                      <Field
                        label="Social caption"
                        value={d.caption}
                        max={2000}
                        multi
                        change={(caption) =>
                          patch({ caption, draft: undefined }, false)
                        }
                      />
                      <button onClick={() => viewAs("Sound")}>
                        <Volume2 size={16} /> Add sound
                      </button>
                    </>
                  )}
                  {view === "Sound" && (
                    <>
                      <div className="pair">
                        <Select
                          label="Music bed"
                          value={d.music ? "Uploaded" : d.idea.music}
                          list={["", ...music]}
                          change={(music) =>
                            patch({
                              music: undefined,
                              idea: { ...d.idea, music },
                            })
                          }
                        />
                        <Upload
                          label="Upload music"
                          accept="audio/*"
                          change={(f) => file(f, (music) => patch({ music }))}
                        />
                      </div>
                      {d.music ? (
                        <BlobView type="audio" file={d.music} />
                      ) : (
                        d.idea.music && (
                          <audio
                            controls
                            src={"/journey-music/" + d.idea.music + ".mp3"}
                          />
                        )
                      )}
                      <label>
                        Music in export · {d.volume}%
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={d.volume}
                          onChange={(e) => patch({ volume: +e.target.value })}
                        />
                      </label>
                      <div className="pair">
                        <Select
                          label="Action sound"
                          list={sounds}
                          value={d.idea.sound}
                          change={(sound) => changeIdea({ sound })}
                        />
                        <button
                          disabled={d.idea.sound === "None"}
                          onClick={audition}
                        >
                          Hear effect
                        </button>
                      </div>
                      <Field
                        label="Narration script"
                        value={d.idea.voice}
                        max={600}
                        multi
                        change={(voice) => changeIdea({ voice })}
                      />
                      <small>
                        Record or upload narration to include it in the reel.
                        Audio ends at {duration}s.
                      </small>
                      <div className="pair">
                        <Recorder
                          save={(voice) => patch({ voice })}
                          error={message}
                        />
                        <Upload
                          label="Upload voice"
                          accept="audio/*"
                          change={(f) => file(f, (voice) => patch({ voice }))}
                        />
                      </div>
                      {d.voice && (
                        <>
                          <BlobView file={d.voice} type="audio" />
                          <button onClick={() => patch({ voice: undefined })}>
                            Remove voice
                          </button>
                        </>
                      )}
                    </>
                  )}
                  {view === "Export" && (
                    <>
                      {groups(
                        events
                          ? ["Reel", "Photo"]
                          : ["Reel", "Photo", "Carousel"],
                        d.format,
                        (format) => {
                          if (format !== d.format) patch({ format });
                        },
                      )}
                      <small>
                        720 × 1280 ·{" "}
                        {d.format === "Reel"
                          ? duration + "s with audio"
                          : d.format === "Photo"
                            ? "Selected shot only"
                            : "All three shots in order"}
                      </small>
                      {!d.approved && rights}
                      {events && d.format === "Reel" && (
                        <Select
                          label="Video quality"
                          list={[
                            "High · larger download",
                            "Compact · draft size",
                          ]}
                          value={
                            d.highQuality
                              ? "High · larger download"
                              : "Compact · draft size"
                          }
                          change={(v) =>
                            patch({ highQuality: v.startsWith("High") })
                          }
                        />
                      )}
                      {events && !exportReady && (
                        <p className="warn">
                          {d.format === "Photo"
                            ? "Select a staged photo to export."
                            : "Still need current clips for scenes " +
                              missing.join(", ") +
                              ". Render each one or import an MP4."}
                        </p>
                      )}
                      {!events &&
                        d.shots.some(
                          (b) =>
                            (b.clipKey || b.stillKey) &&
                            (b.clipKey || b.stillKey) !== signature(d, p, b),
                        ) && (
                          <p className="warn">
                            Earlier AI takes are still active. Review changed
                            shots before export.
                          </p>
                        )}
                      <button
                        className="primary"
                        disabled={!photo || !d.approved || !exportReady}
                        onClick={exportAd}
                      >
                        Make {d.format} · free
                      </button>
                      {!!d.renders.length && (
                        <>
                          <Results files={d.renders} />
 {d.renders.map((file,j)=><SaveMedia key={j+"-"+file.size} media={file} title={events?"Event Journey":p.title+" · "+d.format+(d.renders.length>1?" "+(j+1):"")} prompt={d.shots.map(b=>b.action).join(" ")}/>)}
                          {d.draft ? (
                            <Link href={"/admin/social-posts/" + d.draft}>
                              Open saved draft <ArrowUpRight size={16} />
                            </Link>
                          ) : d.renders.reduce((a, f) => a + f.size, 0) >
                            4000000 ? (
                            <p>
                              Over 4 MB. Download here
                              {events && d.highQuality
                                ? " or choose Compact and export again."
                                : " or shorten the reel for draft storage."}
                            </p>
                          ) : (
                            <>
                              <label className="check">
                                <input
                                  type="checkbox"
                                  checked={approved}
                                  onChange={(e) => consent(e.target.checked)}
                                />
                                I reviewed safety, equipment accuracy,
                                permissions and music rights.
                              </label>
                              <button
                                disabled={
                                  !approved || !d.approved || !d.caption.trim()
                                }
                                onClick={saveDraft}
                              >
                                Save social draft
                              </button>
                              <small>
                                Requires a caption. Media URLs will be public.
                                No automatic posting.
                              </small>
                            </>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
              {tab === "Results" && (
                <>
                  <h2>
                    {d.idea.theme} · {d.goal}
                  </h2>
                  <small>
                    {stats.used} drafts · estimated completed AI takes $
                    {stats.spend.toFixed(2)} · excludes analysis and failed
                    attempts
                  </small>
                  <div className="pair">
                    {(
                      ["views", "responses", "inquiries", "spend"] as const
                    ).map((k) => (
                      <label key={k}>
                        {
                          {
                            views: "Views",
                            responses: "Engagements",
                            inquiries: "Booking inquiries",
                            spend: "Cost ($)",
                          }[k]
                        }
                        <input
                          type="number"
                          min={0}
                          step={k === "spend" ? 0.001 : 1}
                          value={stats[k] || ""}
                          placeholder="0"
                          onChange={(e) =>
                            patch(
                              {
                                history: track(d, p, {
                                  [k]: Math.max(0, +e.target.value),
                                }).history,
                              },
                              false,
                            )
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <div className="pair">
                    <button
                      onClick={() =>
                        set(track(d, p, { success: stats.success + 1 }))
                      }
                    >
                      Good take · {stats.success}
                    </button>
                    <button
                      onClick={() =>
                        set(track(d, p, { failure: stats.failure + 1 }))
                      }
                    >
                      Bad take · {stats.failure}
                    </button>
                  </div>
                  <small>
                    Enter actual totals for this rental, theme and goal. Your
                    feedback guides new ideas on this device.
                  </small>
                  <details>
                    <summary>Recent combinations · {d.history.length}</summary>
                    {d.history.map((a, j) => (
                      <button
                        disabled={
                          a.title !== p.title ||
                          !worlds.some((w) => w[0] === a.theme)
                        }
                        key={j}
                        onClick={() => {
                          const world = worlds.findIndex(
                            (w) => w[0] === a.theme,
                          );
                          patch({ goal: a.goal, world }, false);
                          show(
                            options(
                              p,
                              a.goal,
                              world,
                              0,
                              d.history,
                              [],
                              d.adultOK,
                              "",
                              d.features,
                            ),
                          );
                          select(0);
                          goto("Ideas");
                        }}
                      >
                        {a.title} · {a.theme} · {a.inquiries} leads
                      </button>
                    ))}
                  </details>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Clear this device’s studio project, uploaded originals and preferences?",
                        )
                      ) {
                        const next = fresh(p);
                        trail.clear();
                        set(next);
                        void persist(next);
                        show([]);
                        describe(undefined);
                        goto("Photo");
                      }
                    }}
                  >
                    Clear device project &amp; history
                  </button>
                </>
              )}
            </fieldset>
          </div>
        </section>
      </div>
    </main></IdeaContext.Provider>
  );
}
