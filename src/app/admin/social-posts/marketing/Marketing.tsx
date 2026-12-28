"use client";
import { HistoryNav, useSuggestions } from "./SuggestionHistory";
import Themes from "./Themes";
import Ideas, { IdeaContext, advance } from "./Ideas";
import { five } from "@/lib/social-posts/idea-deck";
import BrowserHistory from "./BrowserHistory";
import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  Heart,
  ImageIcon,
  Images,
  Lightbulb,
  MapPin,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Target,
  ThumbsDown,
  Upload,
  X,
} from "lucide-react";
import {
  type Desk,
  type Item,
  type Feedback,
  briefs,
  rankedBriefs,
  quickProfiles,
  chooseProfile,
  engines,
  type Engine,
  emptyFeedback,
  shotPrompt,
  resultScore,
  frameTime,
} from "@/lib/social-posts/marketing";
import { SOCIAL_CAMPAIGNS as campaigns } from "@/lib/social-posts/social-campaigns";
import Passport from "./Passport";
import QuoteCheck from "./QuoteCheck";
import { api, readDesk, saveFile } from "./api";
import { download } from "../studio/project";
import "./marketing.css";

const root = "/admin/social-posts";
const tabs = ["Create", "Library", "Campaigns", "Calendar", "Performance"];
const icons = [Sparkles, Images, Target, CalendarDays, ChartNoAxesCombined];
const currency = (x: number) => "$" + x.toFixed(x > 0 && x < 0.1 ? 3 : 2);
const stamp = (x: string) =>
  new Date(x).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const assetLink = (id: string, event = false) =>
  root +
  "/studio?" +
  (event ? "event=1&" : "") +
  "asset=" +
  encodeURIComponent(id);
const queryTab = (tab: string) => root + "?view=" + tab.toLowerCase();
const stock: Desk = {
  items: [],
  jobs: [],
  feedback: {},
  posts: [],
  warnings: [],
  archive: false,
};
function Media({ item, small = false }: { item: Item; small?: boolean }) {
  if (!item.url) return <Lightbulb />;
  if (item.kind === "video")
    return small ? (
      <Film />
    ) : (
      <video controls playsInline src={item.url} preload="metadata" />
    );
  if (item.kind === "audio")
    return small ? <Play /> : <audio controls src={item.url} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img loading="lazy" alt={item.title} src={item.url} />;
}
async function mediaFile(item: Item) {
  if (!item.url) throw Error("Choose a saved file.");
  const r = await fetch(item.url);
  if (!r.ok)
    throw Error("Refresh the library to renew access or use a saved original.");
  return r.blob();
}
async function capture(item: Item, percent: number) {
  const file = await mediaFile(item);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(
        () => reject(Error("Frame unavailable. Check that the clip plays.")),
        20000,
      );
      video.onerror = () => {
        clearTimeout(t);
        reject(Error("Could not read the clip."));
      };
      video.onloadedmetadata = () => {
        video.currentTime = frameTime(percent, video.duration);
      };
      video.onseeked = () => {
        clearTimeout(t);
        resolve();
      };
      video.src = url;
    });
    const c = document.createElement("canvas");
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext("2d")!.drawImage(video, 0, 0);
    return await new Promise<Blob>((ok, no) =>
      c.toBlob(
        (b) => (b ? ok(b) : no(Error("Frame failed."))),
        "image/jpeg",
        0.94,
      ),
    );
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
const features = [
  [
    "Creative Studio",
    "Direct people, action and effects",
    "/studio",
    Clapperboard,
  ],
  [
    "Event Journey",
    "Stage a venue or join 5s clips",
    "/studio?event=1",
    MapPin,
  ],
  [
    "Photo Journey",
    "Make a timeline or age sequence",
    "/photo-journey",
    Images,
  ],
  ["Image ad", "Stage a new photo from references", "image", ImageIcon],
  [
    "Video editor",
    "Combine clips and add music",
    "/studio?event=1&imports=1",
    Scissors,
  ],
  ["Surprise me", "Try a Jumping Jax concept", "surprise", Sparkles],
  ["Viral ideas", "Find a new hook", "?view=viral", Lightbulb],
  ["Play scenes", "Stage a rental or party room", "/new", Play],
  ["Modal video", "Review advanced rendering", "?view=modal", Film],
] as const;
import { trendBrief } from "@/lib/viral/plays";
function matchingPhoto(images: Item[], campaign: string) {
  return images.find(
    (x) =>
      (x.id === "room" && campaign === "birthday-parties") ||
      x.metadata?.category ===
        (
          {
            "schools-daycares": "obstacle-courses",
            "summer-water-slides": "water-slides",
            "church-events": "combos",
            "backyard-fun": "bounce-houses",
          } as Record<string, string>
        )[campaign],
  );
}
export default function Marketing({
  initial,
  trend,
  reviewDirection,
}: {
  initial: string;
  trend?: string;
  reviewDirection?: string;
}) {
  const seed = trendBrief(trend);
  const prefill = useRef(seed);

  const router = useRouter();
  const [desk, set] = useState(stock),
    [loading, load] = useState(true),
    [tab, toggle] = useState(initial),
    [busy, status] = useState(""),
    [notice, tell] = useState("");
  const [selected, select] = useState(""),
    [filter, filterBy] = useState("All"),
    [q, search] = useState(""),
    [limit, more] = useState(12),
    [panel, open] = useState(seed ? "quick" : "");
  const [campaign, choose] = useState(seed?.campaign || "birthday-parties"),
    [title, name] = useState(
      reviewDirection
        ? "Jumping Jax · Post remix"
        : seed?.name || "Jumping Jax party",
    ),
    [theme, setTheme] = useState(""),
    [prompt, write] = useState(reviewDirection || seed?.text || ""),
    [caption, copy] = useState(""),
    [sources, photos] = useState<string[]>([]),
    [mode, quality] = useState("Standard"),
    [engine, model] = useState<Engine>("Seedance 720p"),
    [seconds, time] = useState(5),
    [image, still] = useState(false),
    [at, seek] = useState(100),
    [ideaIndex, next] = useState<number | null>(null);
  const [stats, edit] = useState<Feedback>(emptyFeedback),
    [month, pickMonth] = useState(""),
    [date, pickDay] = useState("");
  const task = useRef(false),
    scroller = useRef<HTMLDivElement>(null),
    file = useRef<HTMLInputElement>(null),
    request = useRef(0);
  const refresh = useCallback(async () => {
    const seq = ++request.current;
    try {
      const data = await readDesk();
      if (seq === request.current) {
        set(data);
        if (prefill.current) {
          const photo = matchingPhoto(
            data.items.filter((x) => x.kind === "image" && x.url),
            prefill.current.campaign,
          );
          prefill.current = undefined;
          if (photo) photos((old) => (old.length ? old : [photo.id]));
        }
      }
      return data;
    } finally {
      load(false);
    }
  }, []);
  useEffect(() => {
    refresh().catch(() => tell("Library unavailable. Refresh to try again."));
    const back = () => {
      const t = new URL(location.href).searchParams.get("view");
      toggle(
        tabs.concat("Renders").find((x) => x.toLowerCase() === t) || "Create",
      );
      open("");
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [refresh]);
  const jobs = desk.jobs.filter(
    (j) =>
      (!j.link || j.source_id?.startsWith("journey:")) &&
      j.state === "processing",
  );
  const active = jobs[0]?.id;
  useEffect(() => {
    if (!active) return;
    let alive = true,
      timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      if (!alive) return;
      if (!document.hidden && !task.current)
        try {
          const r = await api({ op: "check", id: active });
          if (alive && r.state !== "processing") await refresh();
        } catch {
          if (alive) tell("Status delayed. Renders keeps your request.");
        }
      if (alive) timer = setTimeout(check, 9000);
    };
    timer = setTimeout(check, 5000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [active, refresh]);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [tab, panel, selected]);
  const item = desk.items.find((x) => x.id === selected),
    images = desk.items.filter((x) => x.kind === "image" && x.url);
  const profile = chooseProfile(mode, engine, seconds, image);
  const available = desk.items.filter(
    (x) =>
      (filter === "All" ||
        filter === x.kind ||
        filter === x.origin ||
        (filter === "Favorites" && desk.feedback[x.id]?.vote > 0)) &&
      [x.title, x.prompt, x.origin]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase().trim()),
  );
  const suggested = rankedBriefs(desk.items, desk.feedback, desk.posts);
  type Brief = (typeof briefs)[number];
  const featured = useSuggestions<Brief>("featured");
  const position = ideaIndex ?? Math.max(0, featured.entries.length - 1);
  const current = featured.entries[position] || suggested[0];
  function remember(...ideas: Brief[]) {
    next(
      featured.append(
        ...(featured.entries.length ? ideas : [current, ...ideas]),
      ),
    );
  }
  function another() {
    const last = featured.entries.at(-1) || current;
    const start = suggested.findIndex((b) => b.name === last.name);
    const fresh = suggested[(start + 1) % suggested.length];
    remember(
      fresh.name === current.name
        ? suggested[(start + 2) % suggested.length]
        : fresh,
    );
  }
  const recent = desk.posts.filter((p) => p.campaign_id === campaign);
  const timeline = desk.posts
    .filter((p) => p.scheduled_for || p.posted_at)
    .sort((a, b) =>
      (a.posted_at || a.scheduled_for || "").localeCompare(
        b.posted_at || b.scheduled_for || "",
      ),
    );
  const busyJobs = desk.jobs.filter((j) =>
    [
      "queued",
      "submitting",
      "processing",
      "pending",
      "starting",
      "saving",
      "running",
      "uncertain",
    ].includes(j.state),
  );
  function go(t: string, sub = "") {
    if (tab !== t) history.pushState(null, "", queryTab(t));
    toggle(t);
    open(sub);
    tell("");
  }
  async function run(label: string, fn: () => Promise<void>) {
    if (task.current) return;
    task.current = true;
    status(label);
    tell("");
    try {
      await fn();
    } catch (err) {
      tell(
        err instanceof Error
          ? err.message
          : "Could not finish. Check your library.",
      );
    } finally {
      task.current = false;
      status("");
    }
  }
  function inspect(x: Item) {
    go("Library", "detail");
    select(x.id);
    edit(desk.feedback[x.id] || emptyFeedback);
    seek(100);
  }
  function idea(b: (typeof briefs)[number]) {
    setTheme("");
    name(b.name);
    write(b.text);
    choose(b.campaign);
    still(false);
    if (b !== current) remember(b);
    else another();
    const picture = matchingPhoto(images, b.campaign);
    photos(picture ? [picture.id] : []);
    go("Create", "quick");
  }
  function loadCopy(text: string) {
    const match = /^Creative theme — ([^\n]{1,150})\n/.exec(text);
    setTheme(match?.[1] || "");
    write(text.slice(match?.[0].length || 0, 1600));
  }
  function editAd(x?: Item, photo = false) {
    still(photo);
    photos(x?.kind === "image" && x.url ? [x.id] : []);
    loadCopy(x?.prompt || "");
    name(x?.title.slice(0, 160) || "Jumping Jax party");
    choose(
      x?.campaign && campaigns.some((c) => c.id === x.campaign)
        ? x.campaign
        : "birthday-parties",
    );
    go("Create", "quick");
  }
  function makeDraft(x: Item) {
    name(x.title.slice(0, 160));
    loadCopy(x.prompt || x.title);
    copy(
      "Plan your next Jumping Jax event in Greenwood, SC. Check your date at jumpingjaxllc.com.",
    );
    choose(
      campaigns.some((c) => c.id === x.campaign)
        ? x.campaign!
        : "birthday-parties",
    );
    go("Library", "draft");
  }
  const refPhoto =
    panel === "draft" ? item : images.find((x) => x.id === sources[0]);
  const context = {
    campaign,
    theme,
    seconds: profile.duration,
    image: panel === "draft" ? item?.kind === "image" : image,
    product: refPhoto?.origin === "Catalog" ? refPhoto.title : undefined,
    category:
      refPhoto?.id === "room"
        ? "facility"
        : String(refPhoto?.metadata?.category || ""),
  };
  const styled = theme.trim() ? "Creative theme — " + theme.trim() + "\n" : "";
  const details = { title, prompt: styled + prompt, campaign };
  const maxPrompt = 1600 - styled.length;
  const valid =
    title.trim() &&
    title.length <= 160 &&
    prompt.trim() &&
    prompt.length <= maxPrompt;
  function freshScene(row: ReturnType<typeof five>[number]) {
    if (
      prompt.trim() &&
      !confirm("Replace your current title and direction with this scene?")
    )
      return;
    name(row.title);
    write(row.direction);
  }
  function surprise() {
    const b = suggested[featured.entries.length % suggested.length];
    const scene = five(
      "Scene",
      {
        campaign: b.campaign,
        category: b.campaign === "birthday-parties" ? "facility" : undefined,
      },
      advance("Scene"),
    )[0];
    idea({ ...b, name: scene.title, text: scene.direction });
  }
  const campaignSelect = (
    <div>
      <div className="line">
        <label htmlFor="jjx-campaign">Campaign</label>
        <Ideas kind="Campaign" change={choose} />
      </div>
      <select
        id="jjx-campaign"
        value={campaign}
        onChange={(e) => choose(e.target.value)}
      >
        {campaigns.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label}
          </option>
        ))}
      </select>
    </div>
  );
  const fields = (
    <IdeaContext.Provider value={context}>
      <div className="double">
        <div>
          <div className="line">
            <label htmlFor="jjx-title">Title</label>
            <Ideas kind="Title" value={title} change={name} max={160} />
          </div>
          <input
            id="jjx-title"
            maxLength={160}
            value={title}
            onChange={(e) => name(e.target.value)}
          />
        </div>
        {campaignSelect}
      </div>
      {["last-minute-availability", "customer-testimonials"].includes(
        campaign,
      ) && (
        <small>
          These ads require verified details before rendering. Save an idea
          while you check your source.
        </small>
      )}
      <div>
        <div className="line">
          <label htmlFor="jjx-theme">Creative theme</label>
          <Themes value={theme} change={setTheme} max={150} />
        </div>
        <input
          id="jjx-theme"
          maxLength={150}
          value={theme}
          placeholder="Mix themes or type your own"
          onChange={(e) => setTheme(e.target.value)}
        />
      </div>
      <div>
        <div className="line">
          <label htmlFor="jjx-direction">Direction</label>
          <Ideas
            kind="Direction"
            value={prompt}
            max={maxPrompt}
            change={write}
          />
        </div>
        <textarea
          id="jjx-direction"
          rows={3}
          maxLength={maxPrompt}
          value={prompt}
          onChange={(e) => write(e.target.value)}
          placeholder="What should happen in the ad?"
        />
        {prompt.length > maxPrompt && (
          <small role="alert">
            Shorten the direction by {prompt.length - maxPrompt} characters to
            fit the theme.
          </small>
        )}
      </div>
    </IdeaContext.Provider>
  );
  function upload(f: File) {
    if (
      !confirm(
        "Save this file privately to the owner library? Confirm rights and permissions, including guardian consent for minors.",
      )
    )
      return;
    run("Uploading", async () => {
      const id = await saveFile(f, f.name);
      const updated = await refresh();
      const x = updated.items.find((i) => i.id === id);
      if (!x) throw Error("Refresh to see your upload.");
      if (panel === "quick" && x.kind === "image") photos([id]);
      else inspect(x);
    });
  }
  const uploadButton = (
    <button onClick={() => file.current?.click()}>
      <Upload size={16} /> Upload
    </button>
  );
  const [cursor, resume] = useState({ source: "memory", offset: 0 });
  function recover() {
    run("Reading archive", async () => {
      let step = cursor,
        missing = 0;
      try {
        for (let i = 0; i < 10; i++) {
          const page = await api({ op: "archive", ...step });
          missing += page.missing;
          step = page.next || { source: "memory", offset: 0 };
          resume(step);
          if (!page.next) {
            tell(
              "Archive checked. Unavailable originals in this batch: " +
                missing,
            );
            return;
          }
        }
        tell(
          "Batch saved. Continue recovery for more. Unavailable originals in this batch: " +
            missing,
        );
      } finally {
        await refresh();
      }
    });
  }
  function submit() {
    if (
      !confirm(
        "Approve one " +
          profile.engine +
          " render for approximately " +
          currency(profile.estimate) +
          "? Send selected photos and directions to Replicate. Confirm clean originals and permission for everyone shown, including guardians for minors. The result saves privately.",
      )
    )
      return;
    run("Submitting once", async () => {
      const id = crypto.randomUUID();
      try {
        const r = await api({
          op: "render",
          id,
          ...details,
          mode,
          seconds,
          image,
          sources,
          engine,
          estimate: profile.estimate,
          consent: "approve-one",
        });
        go("Renders");
        tell(r.detail || "Request saved. You can leave this page.");
      } finally {
        await refresh();
      }
    });
  }
  function rate(value: Feedback) {
    run("Saving feedback", async () => {
      await api({ ...value, op: "rate", id: selected });
      edit(value);
      await refresh();
      tell("Saved. Your feedback guides new ideas.");
    });
  }
  const libraryCard = (x: Item) => (
    <button className="tile" key={x.id} onClick={() => inspect(x)}>
      <span>
        <Media item={x} small />
      </span>
      <strong>{x.title}</strong>
      <small>
        {desk.feedback[x.id]?.vote === 1 ? "★ " : ""}
        {x.origin} · {x.kind}
      </small>
    </button>
  );
  const postCard = (x: Desk["posts"][number]) => (
    <Link className="row" key={x.id} href={root + "/" + x.id}>
      <span>
        {x.title}
        <small>
          {x.status} ·{" "}
          {x.posted_at || x.scheduled_for
            ? stamp((x.posted_at || x.scheduled_for)!)
            : x.media_type}
        </small>
      </span>
      <ChevronRight size={17} />
    </Link>
  );
  const results = desk.items
    .filter((x) => desk.feedback[x.id])
    .sort(
      (a, b) =>
        resultScore(desk.feedback[b.id]) - resultScore(desk.feedback[a.id]),
    );
  const tally = (k: "bookings" | "inquiries" | "views" | "spend") =>
    results.reduce((n, x) => n + desk.feedback[x.id][k], 0);
  return (
    <main className="marketing">
      <header>
        <Link href="/admin" aria-label="Admin home">
          <ArrowLeft size={18} />
        </Link>
        <h1>Marketing Studio</h1>
        <button aria-pressed={tab === "Renders"} onClick={() => go("Renders")}>
          <Film size={16} /> Renders
          {busyJobs.length ? " · " + busyJobs.length : ""}
        </button>
      </header>
      <nav>
        {tabs.map((t, j) => {
          const Icon = icons[j];
          return (
            <button key={t} aria-pressed={t === tab} onClick={() => go(t)}>
              <Icon size={18} />
              {t}
            </button>
          );
        })}
      </nav>
      <div className="pane" ref={scroller}>
        {(busy || notice || loading || !!desk.warnings.length) && (
          <div className="bar" role="status">
            {busy ||
              notice ||
              (loading ? "Opening library…" : desk.warnings.join(" · "))}
            <button
              aria-label="Refresh"
              disabled={!!busy}
              onClick={() =>
                run("Refreshing", async () => {
                  await refresh();
                })
              }
            >
              <RefreshCw size={16} />
            </button>
          </div>
        )}
        <fieldset disabled={!!busy}>
          <input
            hidden
            ref={file}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,audio/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload(f);
            }}
          />
          {tab === "Create" && panel !== "quick" && (
            <>
              <div className="line">
                <h2>Make something</h2>
                <Link href={root + "?view=drafts"}>
                  Drafts ·{" "}
                  {desk.posts.filter((p) => p.status === "draft").length}{" "}
                  <ChevronRight size={14} />
                </Link>
              </div>
              <button className="hero" onClick={() => editAd()}>
                <Plus />
                <span>
                  Quick Ad<small>Start with a photo and a direction</small>
                </span>
                <ArrowRight />
              </button>
              <div className="tools">
                {features.map(([label, desc, path, Icon]) => {
                  const body = (
                    <>
                      <Icon size={20} />
                      <span>
                        {label}
                        <small>{desc}</small>
                      </span>
                    </>
                  );
                  return path === "image" || path === "surprise" ? (
                    <button
                      key={label}
                      onClick={() =>
                        path === "image" ? editAd(undefined, true) : surprise()
                      }
                    >
                      {body}
                    </button>
                  ) : (
                    <Link key={label} href={root + path}>
                      {body}
                    </Link>
                  );
                })}
              </div>
              <div className="line">
                <h2>For Jumping Jax</h2>
                <button onClick={another}>Another idea</button>
              </div>
              <Ideas
                kind="Scene"
                label="Jumping Jax"
                button="Explore 5 new scenes"
                context={{
                  campaign: current.campaign,
                  category:
                    current.campaign === "birthday-parties"
                      ? "facility"
                      : undefined,
                }}
                scene={(row) =>
                  idea({ ...current, name: row.title, text: row.direction })
                }
              />
              <HistoryNav
                index={position}
                count={featured.entries.length}
                onMove={next}
                label="Featured idea history"
              />
              <button className="row" onClick={() => idea(current)}>
                <span>
                  {current.name}
                  <small>{current.text}</small>
                </span>
                <ChevronRight />
              </button>
            </>
          )}
          {tab === "Create" && panel === "quick" && (
            <>
              <div className="line">
                <button aria-label="Close editor" onClick={() => open("")}>
                  <ArrowLeft size={16} />
                </button>
                <h2>{image ? "Image ad" : "Quick Ad"}</h2>
                {uploadButton}
              </div>
              <div className="double">
                {["Video", "Photo"].map((x, j) => (
                  <button
                    key={x}
                    aria-pressed={image === !!j}
                    onClick={() => {
                      still(!!j);
                      photos(sources.slice(0, 1));
                    }}
                  >
                    {x}
                  </button>
                ))}
              </div>
              <div className="sources">
                {sources.map((id, i) => {
                  const x = images.find((x) => x.id === id);
                  return x ? (
                    <button
                      key={id}
                      onClick={() => photos(sources.filter((k) => k !== id))}
                      aria-label={"Remove " + x.title}
                    >
                      <Media item={x} />
                      <X size={15} />
                      <small>{i + 1}</small>
                    </button>
                  ) : null;
                })}
                {sources.length < (image ? 3 : 1) && (
                  <label>
                    {sources.length ? "+ Reference" : "Source photo"}
                    <select
                      value=""
                      onChange={(e) => photos([...sources, e.target.value])}
                    >
                      <option disabled value="">
                        Choose photo…
                      </option>
                      {images
                        .filter((x) => !sources.includes(x.id))
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.title} · {x.origin}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
              </div>
              <Ideas
                kind="Scene"
                button="5 complete scenes"
                context={context}
                scene={freshScene}
              />
              {fields}
              {!image && (
                <div className="double">
                  <label>
                    Quality
                    <select
                      value={mode}
                      onChange={(e) => quality(e.target.value)}
                    >
                      {quickProfiles.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Duration
                    <select
                      value={profile.duration}
                      disabled={profile.engine === "Wan Fast"}
                      onChange={(e) => time(+e.target.value)}
                    >
                      <option value={5}>5 seconds</option>
                      <option value={10}>10 seconds</option>
                    </select>
                  </label>
                </div>
              )}
              {!image && mode === "Advanced" && (
                <label>
                  Engine
                  <select
                    value={engine}
                    onChange={(e) => model(e.target.value as Engine)}
                  >
                    {engines.slice(0, -1).map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
              )}
              <small>
                {profile.engine} ·{" "}
                {image ? "One image" : profile.duration + "s"} · estimated{" "}
                {currency(profile.estimate)}. Provider pricing can change.
              </small>
              <div className="double">
                <button
                  disabled={!valid}
                  onClick={() =>
                    run("Saving", async () => {
                      await api({ op: "concept", ...details });
                      await refresh();
                      tell("Idea saved to Library.");
                    })
                  }
                >
                  Save idea
                </button>
                <button
                  className="primary"
                  disabled={!valid || !sources.length}
                  onClick={submit}
                >
                  Render · ~{currency(profile.estimate)}
                </button>
              </div>
              <details>
                <summary>Full direction &amp; rights</summary>
                <p>{shotPrompt(details.prompt, mode)}</p>
                <small>
                  Use clean photos you have permission to share. Review
                  equipment, faces and safety before making a draft.
                </small>
              </details>
            </>
          )}
          {tab === "Library" && !panel && (
            <>
              <div className="line">
                <h2>Media &amp; ideas</h2>
                {uploadButton}
                <button
                  aria-label="Refresh library"
                  onClick={() =>
                    run("Refreshing", async () => {
                      await refresh();
                    })
                  }
                >
                  <RefreshCw size={17} />
                </button>
              </div>
              <div className="double">
                <label>
                  Search
                  <input
                    placeholder="Try slide"
                    value={q}
                    onChange={(e) => {
                      search(e.target.value);
                      more(12);
                    }}
                  />
                </label>
                <label>
                  Show
                  <select
                    value={filter}
                    onChange={(e) => {
                      filterBy(e.target.value);
                      more(12);
                    }}
                  >
                    {Array.from(
                      new Set([
                        "All",
                        "Favorites",
                        "image",
                        "video",
                        "audio",
                        "concept",
                        "AI Ads",
                        ...desk.items.map((x) => x.origin),
                      ]),
                    ).map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              </div>
              <small>
                {available.length} matches · Uploads and Quick Ad renders are
                private until you choose to make a public media copy.
              </small>
              {filter === "AI Ads" && (
                <>
                  <BrowserHistory refresh={refresh} />
                  <p>
                    {desk.archive
                      ? "Imported items stay in this library."
                      : "No archive items imported yet."}{" "}
                    Recovery reads up to ten records at a time and requires the
                    old database to be online. You can also upload saved videos.
                  </p>
                  <button disabled={!!busy} onClick={recover}>
                    {cursor.offset || cursor.source === "references"
                      ? "Continue recovery"
                      : "Recover archive"}
                  </button>
                </>
              )}
              {filter === "All" && (
                <button
                  onClick={() => {
                    filterBy("AI Ads");
                    search("");
                  }}
                >
                  Recover previous AI Ads
                </button>
              )}
              <div className="tiles">
                {available.slice(0, limit).map(libraryCard)}
              </div>
              {limit < available.length && (
                <button onClick={() => more(limit + 12)}>Show more</button>
              )}
              <details>
                <summary>Save a recovery copy</summary>
                <p>
                  Download a list of media, prompts, draft descriptions and
                  feedback. Download important videos separately. Private links
                  expire.
                </p>
                <button
                  onClick={() =>
                    download(
                      new Blob(
                        [
                          JSON.stringify(
                            {
                              ...desk,
                              items: desk.items.map((x) => ({
                                ...x,
                                url: x.storage_path ? undefined : x.url,
                              })),
                            },
                            null,
                            2,
                          ),
                        ],
                        { type: "application/json" },
                      ),
                      "jumping-jax-marketing.json",
                    )
                  }
                >
                  Export index
                </button>
              </details>
            </>
          )}
          {tab === "Library" && panel && (
            <div className="line">
              <button onClick={() => open("")}>← Library</button>
              <h2>{item?.title || "Select media"}</h2>
            </div>
          )}
          {tab === "Library" && panel === "detail" && item && (
            <>
              <div className="viewer">
                <Media item={item} />
              </div>
              <div className="line">
                <small>
                  {item.origin} · {item.kind}
                </small>
                <button
                  aria-label="Favorite"
                  aria-pressed={stats.vote === 1}
                  onClick={() =>
                    rate({ ...stats, vote: stats.vote === 1 ? 0 : 1 })
                  }
                >
                  <Heart size={16} />
                </button>
                <button
                  aria-label="Avoid similar"
                  aria-pressed={stats.vote === -1}
                  onClick={() =>
                    rate({ ...stats, vote: stats.vote === -1 ? 0 : -1 })
                  }
                >
                  <ThumbsDown size={16} />
                </button>
                {item.url && (
                  <button
                    aria-label="Download"
                    onClick={() =>
                      run("Downloading", async () => {
                        const f = await mediaFile(item);
                        download(
                          f,
                          item.title.replace(/[^\w-]/g, "-") +
                            "." +
                            (f.type.split("/")[1] || "bin"),
                        );
                      })
                    }
                  >
                    <Download size={17} />
                  </button>
                )}
              </div>
              <div className="double">
                {item.kind === "image" && item.url && (
                  <>
                    <button className="primary" onClick={() => editAd(item)}>
                      Animate
                    </button>
                    <button onClick={() => editAd(item, true)}>
                      Edit with AI
                    </button>
                    <Link href={assetLink(item.id)}>Creative Studio</Link>
                    <Link href={assetLink(item.id, true)}>Stage event</Link>
                  </>
                )}
                {item.kind === "video" && item.url && (
                  <Link className="primary" href={assetLink(item.id, true)}>
                    Add to Journey
                  </Link>
                )}
                {item.kind === "audio" && item.url && (
                  <>
                    <Link href={assetLink(item.id)}>Use in Studio</Link>
                    <Link href={assetLink(item.id, true)}>
                      Event soundtrack
                    </Link>
                  </>
                )}
                {item.kind === "concept" && (
                  <button onClick={() => editAd(item)}>Reuse idea</button>
                )}
                {item.url && ["image", "video"].includes(item.kind) && (
                  <button onClick={() => makeDraft(item)}>Make draft</button>
                )}
                {item.post && (
                  <Link href={root + "/" + item.post}>Open original</Link>
                )}
              </div>
              {item.kind === "video" && item.url && (
                <details>
                  <summary>Continue from a video frame</summary>
                  <label>
                    Position · {at}%
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={at}
                      onChange={(e) => seek(+e.target.value)}
                    />
                  </label>
                  <div className="double">
                    {[0, 50, 100].map((x, j) => (
                      <button
                        key={x}
                        aria-pressed={at === x}
                        onClick={() => seek(x)}
                      >
                        {["First", "Middle", "Last"][j]}
                      </button>
                    ))}
                    <button
                      onClick={() =>
                        run("Saving frame", async () => {
                          const id = await saveFile(
                            await capture(item, at),
                            item.title + " · " + at + "%",
                            item.prompt || "",
                          );
                          const updated = await refresh();
                          const x = updated.items.find((v) => v.id === id);
                          if (!x)
                            throw Error("Check Library for the saved frame.");
                          editAd(x);
                        })
                      }
                    >
                      Use frame
                    </button>
                  </div>
                </details>
              )}
              {item.prompt && (
                <details>
                  <summary>Prompt &amp; notes</summary>
                  <p>{item.prompt}</p>
                  <button onClick={() => editAd(item)}>Reuse direction</button>
                </details>
              )}
              <details>
                <summary>Record performance</summary>
                <small>
                  Enter actual totals for this asset. Keep the same results on
                  one record to avoid double counting.
                </small>
                <div className="double">
                  {(
                    [
                      "views",
                      "responses",
                      "inquiries",
                      "bookings",
                      "spend",
                    ] as const
                  ).map((k) => (
                    <label key={k}>
                      {k === "spend" ? "Spend ($)" : k}
                      <input
                        type="number"
                        step={k === "spend" ? 0.001 : 1}
                        min={0}
                        value={stats[k] || ""}
                        placeholder="0"
                        onChange={(e) =>
                          edit({ ...stats, [k]: +e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                <label>
                  What worked?
                  <textarea
                    maxLength={500}
                    value={stats.notes}
                    onChange={(e) => edit({ ...stats, notes: e.target.value })}
                  />
                </label>
                <button onClick={() => rate(stats)}>Save results</button>
              </details>
            </>
          )}
          {panel === "draft" && item && (
            <>
              {fields}
              <div className="line">
                <label htmlFor="jjx-caption">Caption</label>
                <Ideas
                  kind="Caption"
                  context={context}
                  max={2000}
                  value={caption}
                  change={copy}
                />
              </div>
              <div>
                <textarea
                  id="jjx-caption"
                  rows={4}
                  maxLength={2000}
                  value={caption}
                  onChange={(e) => copy(e.target.value)}
                />
              </div>
              <Passport
                item={item}
                title={title}
                direction={prompt}
                campaign={campaigns.find((c) => c.id === campaign)?.label}
                caption={caption}
                post={desk.posts.find((p) => p.id === item.post)}
                feedback={desk.feedback[item.id]}
              />
              <p>
                This creates a public media URL and an unpublished draft. Check
                permissions, safety, and equipment accuracy first.
              </p>
              <button
                className="primary"
                disabled={!caption.trim() || !valid}
                onClick={() => {
                  if (
                    confirm(
                      "Approve a public media link and save this draft? Nothing will post automatically.",
                    )
                  )
                    run("Saving draft", async () => {
                      const r = await api({
                        op: "draft",
                        ...details,
                        source: selected,
                        consent: "public-media",
                        caption,
                      });
                      router.push(root + "/" + r.id);
                    });
                }}
              >
                Save social draft
              </button>
            </>
          )}
          {tab === "Campaigns" && (
            <>
              <div className="line">
                <h2>Campaigns</h2>
                <Link href={root + "/campaign-planner"}>Planner →</Link>
              </div>
              {campaignSelect}
              <p>{campaigns.find((c) => c.id === campaign)?.description}</p>
              <Ideas
                kind="Scene"
                button="5 campaign scenes"
                context={{
                  campaign,
                  category:
                    campaign === "birthday-parties" ? "facility" : undefined,
                }}
                scene={(row) =>
                  idea({ campaign, name: row.title, text: row.direction })
                }
              />
              <div className="double">
                <button
                  className="primary"
                  onClick={() => {
                    editAd();
                    choose(campaign);
                    name(campaigns.find((c) => c.id === campaign)!.label);
                    write(
                      briefs.find((x) => x.campaign === campaign)?.text ||
                        campaigns.find((c) => c.id === campaign)!
                          .promptAngles[0],
                    );
                  }}
                >
                  Create for campaign
                </button>
                <Link href="/admin/campaigns">Campaign Hub</Link>
              </div>
              <h2>{recent.length} related posts</h2>
              {recent.map(postCard)}
              <Link href={root + "/memory"}>Campaign memory</Link>
              <Link href={root + "/seasonal-intelligence"}>
                Seasonal planning
              </Link>
            </>
          )}
          {tab === "Calendar" && (
            <>
              <div className="line">
                <h2>Publishing calendar</h2>
                <Link href={root + "?view=drafts"}>All drafts</Link>
              </div>
              <small>
                Greenwood time · Open a post to review the schedule.
              </small>
              <div className="double">
                <label>
                  Month
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => pickMonth(e.target.value)}
                  />
                </label>
                <label>
                  Status
                  <select
                    value={date}
                    onChange={(e) => pickDay(e.target.value)}
                  >
                    <option value="">All</option>
                    {Array.from(new Set(timeline.map((p) => p.status))).map(
                      (t) => (
                        <option key={t}>{t}</option>
                      ),
                    )}
                  </select>
                </label>
              </div>
              {!timeline.length && <p>No scheduled or published dates yet.</p>}
              {timeline
                .filter(
                  (p) =>
                    (!date || date === p.status) &&
                    (!month ||
                      new Date((p.posted_at || p.scheduled_for)!)
                        .toLocaleDateString("sv-SE", {
                          timeZone: "America/New_York",
                        })
                        .startsWith(month)),
                )
                .map(postCard)}
              <Link href={root + "/publication-scheduler"}>Scheduler</Link>
              <Link href={root + "/publication-ledger"}>
                Publication ledger
              </Link>
            </>
          )}
          {tab === "Performance" && (
            <>
              <QuoteCheck />
              <h2>Creative results</h2>
              <small>
                Owner-entered totals · {results.length} reviewed assets
              </small>
              <div className="double">
                {(["views", "inquiries", "bookings", "spend"] as const).map(
                  (k) => (
                    <article key={k}>
                      <strong>
                        {k === "spend" ? currency(tally(k)) : tally(k)}
                      </strong>
                      <small>{k}</small>
                    </article>
                  ),
                )}
              </div>
              <div className="double">
                <Link href="/admin/ad-analytics">Meta Ad Analytics</Link>
                <Link href="/admin/ad-analytics/google">
                  Google Ads &amp; SEO
                </Link>
                <Link href={root + "/publication-metrics"}>Post metrics</Link>
                <Link href={root + "/publication-learning"}>Learning</Link>
              </div>
              {results.length ? (
                <>
                  <h2>Reviewed media</h2>
                  <div className="tiles">{results.map(libraryCard)}</div>
                </>
              ) : (
                <button onClick={() => go("Library")}>
                  Choose media to rate
                </button>
              )}
            </>
          )}
          {tab === "Renders" && (
            <>
              <div className="line">
                <h2>Render center</h2>
                <button
                  onClick={() =>
                    run("Checking jobs", async () => {
                      await refresh();
                    })
                  }
                >
                  <RefreshCw size={16} />
                  Refresh
                </button>
              </div>
              <small>
                {busyJobs.length} open · Estimated Quick Ad requests{" "}
                {currency(
                  desk.jobs
                    .filter((x) => !x.link)
                    .reduce((a, x) => a + (x.estimate || 0), 0),
                )}
                . Provider invoices determine actual charges.
              </small>
              <div className="double">
                <Link href={root + "/photo-journey"}>Photo Journey</Link>
                <Link href={root + "/studio?event=1"}>Event Journey</Link>
              </div>
              {desk.jobs.map((j) => (
                <article key={j.id}>
                  <strong>{j.title}</strong>
                  <p>
                    {j.engine} · {j.state}{" "}
                    {j.estimate != null ? "· ~" + currency(j.estimate) : ""}
                  </p>
                  <small>
                    {stamp(j.created_at)} {j.detail}
                  </small>
                  {j.link ? (
                    <Link href={j.link}>Open in editor</Link>
                  ) : j.state === "ready" ? (
                    <button
                      onClick={() => {
                        const x = desk.items.find(
                          (v) => v.id === "render:" + j.id,
                        );
                        if (x) inspect(x);
                        else tell("Refresh the library to see this file.");
                      }}
                    >
                      Open result
                    </button>
                  ) : j.state === "processing" ? (
                    <button
                      onClick={() =>
                        run("Checking", async () => {
                          await api({ op: "check", id: j.id });
                          await refresh();
                        })
                      }
                    >
                      Check status · free
                    </button>
                  ) : j.state !== "failed" ? (
                    <small>
                      Check Replicate before starting another paid request.
                    </small>
                  ) : null}
                </article>
              ))}
              {!desk.jobs.length && <p>No saved render requests yet.</p>}
            </>
          )}
        </fieldset>
      </div>
    </main>
  );
}
