"use client";
import {
  PostChoice,
  PostActions,
  PostAnalysis,
  CopyLink,
  type Post,
} from "./PostAnalysis";
import { useContext, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Radar,
  Users,
  ChartNoAxesCombined,
  Film,
  Settings,
  ExternalLink,
  Sparkles,
  History,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { profileLink } from "@/lib/viral/profiles";
import Weekly from "./Weekly";
import Tracker from "./Tracker";
import { businessProfiles, type Business } from "@/lib/viral/market";
import s from "./Panel.module.css";
import Trending from "./Trending";
import { HistoryNav, useSuggestions } from "../marketing/SuggestionHistory";

type Fields = Record<string, unknown>;
type SettingsData = Record<string, string | number | string[]> & {
  topics: string[];
  competitors: string[];
  business: string;
};
type Entry = {
  id: string;
  created: string;
  item: {
    title: string;
    description: string;
    url: string;
    published: string | null;
    platform: string;
    metrics: Fields;
    embed?: string;
    eventAt?: string;
    thumbnail?: string;
    video?: string;
    analysis?: Fields;
    competitor?: string;
    occasion?: { theme: string; game: string; link: string; date: string };
  };
  score: {
    total: number;
    parts: Record<string, number>;
    confidence: string;
    tips: string[];
    missing: string[];
    evidence?: Record<string, string>;
  };
  draft?: Fields;
  preview?: string;
  metrics?: Record<string, number>;
  postId?: string;
  sceneReady?: boolean;
};
type Data = {
  directory?: Business[];
  calendar?: string;
  settings: SettingsData;
  history: Entry[];
  status: string[];
  insights: string[];
  versions: { id: string; created: string; settings: SettingsData }[];
  snapshots?: {
    id: string;
    created: string;
    title: string;
    metrics?: Fields;
    brief?: string;
  }[];
  usage: number;
  matched?: string[];
  searchId?: string;
};
const tabs = [
  ["Discover", Radar],
  ["Competitors", Users],
  ["My video", Film],
  ["Results", ChartNoAxesCombined],
  ["History", History],
  ["Settings", Settings],
] as const;
const outcomes = [
  "views",
  "likes",
  "comments",
  "shares",
  "saves",
  "watchTime",
  "visits",
  "inquiries",
  "bookings",
  "revenue",
];
const date = (v: string) =>
  new Date(v).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const label = (v: string) =>
  v
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
const secure = (v?: string) => (v && /^https:\/\//i.test(v) ? v : undefined);
function Values({ value }: { value: unknown }) {
  if (value == null) return null;
  if (Array.isArray(value))
    return (
      <ol>
        {value.map((v, i) => (
          <li key={i}>
            <Values value={v} />
          </li>
        ))}
      </ol>
    );
  if (typeof value === "object")
    return (
      <dl className={s.values}>
        {Object.entries(value)
          .filter(([, v]) => v != null)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{label(k)}</dt>
              <dd>
                <Values value={v} />
              </dd>
            </div>
          ))}
      </dl>
    );
  return <span>{String(value)}</span>;
}

function loaded(el: HTMLVideoElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      el.removeEventListener(event, ok);
      el.removeEventListener("error", fail);
    };
    const ok = () => {
      finish();
      resolve();
    };
    const fail = () => {
      finish();
      reject(new Error("Cannot decode this clip. Try H.264 MP4."));
    };
    const timer = setTimeout(fail, 10000);
    el.addEventListener(event, ok);
    el.addEventListener("error", fail);
  });
}
async function inspect(url: string, progress: (msg: string) => void) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas analysis unavailable on this device.");
  try {
    const ready = loaded(v, "loadeddata");
    v.src = url;
    await ready;
    const { duration, videoWidth: width, videoHeight: height } = v;
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error(
        "Missing clip duration. Export a file with a fixed duration.",
      );
    const end = Math.min(3, duration);
    const times = [...Array.from({ length: 10 }, (_, i) => (end * i) / 10)];
    if (duration > 3)
      for (let i = 0; i < 32; i++) times.push(3 + ((duration - 3) * i) / 32);
    let brightness = 0,
      contrast = 0,
      openingMotion = 0;
    const transitions: number[] = [];
    const prev = new Float32Array(48 * 48);
    for (const [index, t] of times.entries()) {
      progress("Sampling frames · " + (index + 1) + " / " + times.length);
      if (t > 0) {
        const seek = loaded(v, "seeked");
        v.currentTime = t;
        await seek;
      }
      context.drawImage(v, 0, 0, 48, 48);
      const pixels = context.getImageData(0, 0, 48, 48).data;
      let sum = 0,
        square = 0,
        delta = 0;
      for (let i = 0; i < prev.length; i++) {
        const j = i * 4;
        const y =
          0.2126 * pixels[j] + 0.7152 * pixels[j + 1] + 0.0722 * pixels[j + 2];
        delta += Math.abs(y - prev[i]);
        prev[i] = y;
        sum += y;
        square += y * y;
      }
      const avg = sum / prev.length;
      brightness += avg;
      contrast += Math.sqrt(Math.max(0, square / prev.length - avg * avg));
      delta /= prev.length;
      if (index > 0 && index < 10) openingMotion += delta / 9;
      if (index && delta > 40) transitions.push(+t.toFixed(2));
    }
    brightness = Math.round(brightness / times.length);
    contrast = Math.round(contrast / times.length);
    const tips = [
      width >= height
        ? "Preview a vertical crop and keep the subject centered."
        : "Keep captions clear of the top and bottom interface controls.",
      openingMotion < 6
        ? "Test starting directly on the action."
        : "Check that the opening action leaves the headline readable.",
      brightness < 55
        ? "Lift the shadows."
        : brightness > 205
          ? "Reduce highlight clipping."
          : contrast < 30
            ? "Add contrast behind the caption."
            : "Check text contrast on the busiest frame.",
      duration > 30
        ? "Test a tighter 15-second cut before the full version."
        : "Keep a single closing call to action.",
    ];
    return {
      metrics: {
        duration: +duration.toFixed(2),
        width,
        height,
        sceneChanges: transitions.length,
        contrast,
        brightness,
        openingMotion: +openingMotion.toFixed(2),
      },
      analysis: {
        tips,
        transitions,
        samples: times.length,
        method:
          "Sampled luminance on a 48 × 48 grid. Opening motion covers up to 3 seconds. Changes over 40/255 suggest cuts or movement. Audio and retention unknown.",
      },
    };
  } finally {
    v.removeAttribute("src");
    v.load();
  }
}
type Library = { sources: { title: string; url: string }[] };
function Opportunity({
  sources,
  entry: e,
  run,
}: {
  sources: Library["sources"];
  entry: Entry;
  run: (action: string, payload: Fields) => void;
}) {
  const { item, score, draft, id } = e;
  const choice = useContext(PostChoice);
  const post =
    choice && item.competitor && secure(item.url)
      ? {
          account: item.competitor,
          url: item.url,
          title: item.description || item.title,
          published: item.published,
        }
      : null;
  const matched = (draft?.occasion as { photo?: string } | undefined)?.photo;
  const [picked, choose] = useState("");
  const photo = matched || picked;
  const video = secure(item.video);
  const [failed, setFailed] = useState(false);
  const embed =
    item.embed &&
    /^https:\/\/(?:www\.youtube-nocookie\.com\/embed|www\.dailymotion\.com\/embed\/video)\/[a-zA-Z0-9_-]+$/.test(
      item.embed,
    )
      ? item.embed
      : undefined;
  const [play, setPlay] = useState(false);
  return (
    <article
      className={s.card}
      data-picked={post && choice?.post?.url === post.url}
      onClickCapture={() => {
        if (post) choice?.select(post);
      }}
    >
      <div className={s.line}>
        <div>
          <small>
            {item.platform} {item.competitor}{" "}
            {item.published && " · " + date(item.published)}
          </small>
          {post ? (
            <button
              type="button"
              aria-pressed={choice?.post?.url === post.url}
              onClick={() => choice?.select(post)}
            >
              {item.title}
            </button>
          ) : (
            <h3>{item.title}</h3>
          )}
        </div>
        <div className={s.score}>
          <b>{score.total}</b> Viral Score
        </div>
      </div>
      {item.occasion && (
        <p>
          <b>{item.occasion.theme}</b> · {item.occasion.date} ·{" "}
          <a href={item.occasion.link} target="_blank" rel="noreferrer">
            {item.occasion.game}
          </a>{" "}
          · Calendar match, no engagement measured
        </p>
      )}
      {video && !embed && (
        <video
          controls
          playsInline
          src={video}
          preload="metadata"
          poster={secure(item.thumbnail)}
          onError={() => setFailed(true)}
        />
      )}
      {failed && <p>Preview unavailable. Open the source to watch.</p>}
      {embed && play ? (
        <iframe allowFullScreen title={item.title} src={embed} />
      ) : (
        !video &&
        secure(item.thumbnail) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.thumbnail}
            referrerPolicy="no-referrer"
            alt=""
            loading="lazy"
            onError={(ev) => {
              ev.currentTarget.hidden = true;
            }}
          />
        )
      )}
      <div className={s.line}>
        {embed && !play && (
          <button onClick={() => setPlay(true)}>Play preview</button>
        )}
        {secure(item.url) && (
          <a href={item.url} target="_blank" rel="noopener noreferrer">
            Open source <ExternalLink size={16} />
          </a>
        )}
        <small>Collected {date(e.created)}</small>
      </div>
      {post && <PostActions post={post} />}
      {item.eventAt && <p>Event · {date(item.eventAt)}</p>}
      <p>{item.description}</p>
      {item.analysis && <Values value={item.analysis} />}
      <details>
        <summary>Source metrics</summary>
        {Object.values(item.metrics ?? {}).some((v) => v != null) ? (
          <Values value={item.metrics} />
        ) : (
          <p>No measurements available.</p>
        )}
      </details>
      <details>
        <summary>Estimated score · {score.confidence} confidence</summary>
        <p>Use this rubric to compare ideas. Audience response is uncertain.</p>
        {Object.entries(score.parts).map(([key, v]) => (
          <div key={key} className={s.part}>
            <span>{label(key)}</span>
            <progress max={100} value={v} />
            <b>{v}</b>
            <small>{score.evidence?.[key]}</small>
          </div>
        ))}
        {!!score.missing?.length && (
          <p>Missing data · {score.missing.join(", ")}</p>
        )}
      </details>
      <details open={item.platform === "local"}>
        <summary>AI recommendations & scoring tips</summary>
        <Values value={score.tips} />
      </details>
      {draft && (
        <div className={s.box}>
          {e.preview && (
            <>
              <h3>Private ad preview</h3>
              <video
                src={e.preview}
                aria-label="Seasonal ad preview"
                controls
                playsInline
                preload="metadata"
              />
              <p>Original soundtrack · review before use</p>
            </>
          )}
          <h3>Creative brief</h3>
          <Values
            value={{
              title: draft.title,
              caption: draft.caption,
              script: draft.script,
              status: draft.status,
            }}
          />
          <details>
            <summary>Independent reviews</summary>
            <Values value={draft.reviews} />
          </details>
          <details>
            <summary>Storyboard, prompts & variations</summary>
            <Values
              value={Object.fromEntries(
                Object.entries(draft).filter(
                  ([k]) =>
                    ![
                      "title",
                      "caption",
                      "script",
                      "status",
                      "versions",
                      "reviews",
                    ].includes(k),
                ),
              )}
            />
          </details>
          <details>
            <summary>Revision history</summary>
            <Values value={draft.versions} />
          </details>
        </div>
      )}
      <div className={s.line}>
        {!e.postId && (
          <button
            className={draft ? "" : s.primary}
            onClick={() => run("generate", { id })}
          >
            <Sparkles size={16} />
            {draft
              ? "Regenerate brief"
              : item.occasion
                ? "Create themed ad preview"
                : item.platform === "local"
                  ? "Improve my video"
                  : "Generate from trend"}
          </button>
        )}
        {draft && !e.postId && (
          <button className={s.primary} onClick={() => run("draft", { id })}>
            Save as social draft
          </button>
        )}
        {e.postId && !e.sceneReady && (
          <details className={s.box}>
            <summary>Prepare video in Studio</summary>
            <p>
              Prepare a 6–10 second scene from a catalog photo. The full script
              stays visible in the editor. No render starts.
            </p>
            <select
              disabled={!!matched}
              aria-label="Catalog photo"
              value={photo}
              onChange={(ev) => choose(ev.target.value)}
            >
              <option value="">Select a photo</option>
              {sources.map((x) => (
                <option key={x.url} value={x.url}>
                  {x.title}
                </option>
              ))}
            </select>
            {photo && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- Show the exact selected source without fetching a resized copy. */}
                <img
                  src={photo}
                  alt="Selected Studio source"
                  style={{ width: "100%" }}
                />
                <button onClick={() => run("studio", { id, url: photo })}>
                  Prepare scene
                </button>
              </>
            )}
          </details>
        )}
        {e.postId && (
          <>
            <a href={"/admin/social-posts/" + encodeURIComponent(e.postId)}>
              Open saved draft →
            </a>
            {e.sceneReady && (
              <a
                href={
                  "/admin/social-posts/" +
                  encodeURIComponent(e.postId) +
                  "?engine=modal"
                }
              >
                Open in Modal video →
              </a>
            )}
          </>
        )}
      </div>
    </article>
  );
}

function form(ev: FormEvent<HTMLFormElement>) {
  ev.preventDefault();
  return Object.fromEntries(new FormData(ev.currentTarget)) as Record<
    string,
    string
  >;
}
async function request(action: string, payload: Fields) {
  const response = await fetch("/api/social-posts/viral", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
    signal: AbortSignal.timeout(90000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || body.error)
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : "Request failed (" + response.status + "). Check your admin session.",
    );
  return body as Data & { job?: string };
}
async function waitForReviews(
  state: Data & { job?: string },
  setBusy: (message: string) => void,
  onJob: (id: string) => void,
) {
  const started = Date.now();
  while (state.job) {
    const id = state.job;
    onJob(id);
    const seconds = Math.round((Date.now() - started) / 1000);
    if (seconds > 420)
      throw new Error(
        "Review is taking longer than expected. Retry to check the same job.",
      );
    setBusy("Waiting for independent reviews · " + seconds + "s");
    await new Promise((resolve) => setTimeout(resolve, 3000));
    state = await request("poll", { id });
  }
  return state;
}
type Feed = {
  posts: Entry[];
  next: number | null;
  scans: Record<string, { message: string; created: string }>;
};
async function readPosts(
  account: string,
  offset: number,
  signal?: AbortSignal,
): Promise<Feed> {
  const response = await fetch("/api/social-posts/viral", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "competitorFeed", account, offset }),
    signal: signal || AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error();
  return response.json();
}
function CompetitorPosts({
  accounts,
  account,
  pick,
  sources,
  run,
  data,
}: {
  accounts: string[];
  account: string;
  pick: (a: string) => void;
  sources: Library["sources"];
  run: (action: string, payload: Fields) => void;
  data: Data;
}) {
  const [feed, set] = useState<Feed>();
  const [error, fail] = useState(false);
  const [retry, again] = useState(0);
  const [more, loading] = useState(false);
  const [limit, show] = useState(6);
  const [preview, view] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    readPosts(
      account,
      0,
      AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
    )
      .then((result) => {
        if (!controller.signal.aborted) set(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [account, data, retry]);
  const choice = useContext(PostChoice);
  const businesses = businessProfiles(data.directory);
  const names = new Map(
    businesses.flatMap((b) => b.urls.map((url) => [url, b.name] as const)),
  );
  const choices = [
    ...new Set([
      ...names.keys(),
      ...accounts,
      ...Object.keys(feed?.scans || {}),
      ...data.history.flatMap((e) =>
        e.item.competitor ? [e.item.competitor] : [],
      ),
      ...(account ? [account] : []),
    ]),
  ];
  const profile = profileLink(account);
  const posts = [
    ...new Map(
      (feed?.posts || [])
        .slice()
        .reverse()
        .map((e) => [e.item.url, e]),
    ).values(),
  ].reverse();
  const scan = feed?.scans[account];
  const unavailable =
    scan && /token|professional ID|Page ID|permission/i.test(scan.message);
  async function older() {
    if (feed?.next == null) return;
    loading(true);
    try {
      const result = await readPosts(account, feed.next);
      set({
        ...result,
        posts: [...feed.posts, ...result.posts],
        scans: feed.scans,
      });
      show(limit + 6);
    } catch {
      fail(true);
    } finally {
      loading(false);
    }
  }
  return (
    <section className={s.card} aria-label="Competitor posts">
      <div className={s.line}>
        <h3>Competitor posts</h3>
        <button
          onClick={() => {
            fail(false);
            again(retry + 1);
          }}
        >
          Refresh saved posts
        </button>
      </div>
      <label>
        Show posts from
        <select value={account} onChange={(e) => pick(e.target.value)}>
          <option value="">All competitors</option>
          {choices.map((c) => (
            <option key={c} value={c}>
              {names.has(c) ? names.get(c) + " · " : ""}
              {c.replace(/^https?:\/\/(www\.)?/, "")}
            </option>
          ))}
        </select>
      </label>
      <small>
        Browse every linked profile. The five-account limit applies only to
        daily scans.
      </small>
      {profile && (
        <>
          <div className={s.line}>
            <a href={profile.url} target="_blank" rel="noopener noreferrer">
              Open profile ↗
            </a>
          </div>
          {scan && !unavailable && (
            <p role="status">
              Last scan · {date(scan.created)} · {scan.message}
            </p>
          )}
          {profile.frame && (
            <>
              <button
                className={s.primary}
                aria-expanded={preview}
                onClick={() => view(!preview)}
              >
                {preview ? "Hide public posts" : "View public posts here"}
              </button>
              {preview && (
                <>
                  <iframe
                    className={s.profile}
                    title={account + " public posts"}
                    referrerPolicy="no-referrer"
                    src={profile.frame}
                  />
                  <small>
                    Inside Facebook or Instagram, use Share → Copy link on the
                    post. Then paste it into Post analysis.
                  </small>
                  <button type="button" onClick={() => choice?.analyze()}>
                    Use a link from this preview
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
      <Weekly
        account={account}
        pick={pick}
        version={data.versions[0].id + data.history.length}
      />
      {error && (
        <p role="alert">Couldn’t load saved posts. Refresh to try again.</p>
      )}
      {!feed && !error && <p>Loading saved posts…</p>}
      {feed && !posts.length && (
        <p>
          No posts saved yet.{" "}
          {account
            ? "Open the profile to see what’s public."
            : "Choose a profile to see public posts or scan an account below."}
        </p>
      )}
      {posts.length > 0 && (
        <>
          <strong>Saved posts · recently collected first</strong>
          <div className={s.cards}>
            {posts.slice(0, limit).map((entry) => (
              <Opportunity
                key={entry.id}
                entry={entry}
                sources={sources}
                run={run}
              />
            ))}
          </div>
        </>
      )}
      {limit < posts.length ? (
        <button onClick={() => show(limit + 6)}>Show more posts</button>
      ) : (
        feed?.next != null && (
          <button disabled={more} onClick={older}>
            {more ? "Loading…" : "Load older scans"}
          </button>
        )
      )}
    </section>
  );
}

export default function Panel({ sources }: Library) {
  const [data, setData] = useState<Data>();
  const searches = useSuggestions<string>("research");
  const [searchAt, setSearchAt] = useState<number | null>(null);
  function revisit(index: number) {
    void run("revisit", { id: searches.entries[index] }, index);
  }
  const [post, choosePost] = useState<Post>();
  const [postUrl, editPostUrl] = useState("");
  function selectPost(value?: Post) {
    choosePost(value);
    editPostUrl(value?.url || "");
  }
  const analysis = useRef<HTMLDetailsElement>(null);
  function analyze(post?: Post) {
    selectPost(post);
    if (analysis.current) analysis.current.open = true;
    requestAnimationFrame(() =>
      analysis.current?.scrollIntoView({ block: "start" }),
    );
  }
  const [account, pickAccount] = useState("");
  const feedAnchor = useRef<HTMLDivElement>(null);
  function showAccount(value: string) {
    selectPost(undefined);
    if (analysis.current) analysis.current.open = false;
    pickAccount(value);
    requestAnimationFrame(() =>
      feedAnchor.current?.scrollIntoView({ block: "start" }),
    );
  }
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState("Loading research…");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("All");
  const [limit, setLimit] = useState(6);
  const [clip, setClip] = useState("");
  const [selected, setSelected] = useState("");
  const retry = useRef(() => {});
  const active = useRef(false);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip);
    },
    [clip],
  );
  function navigate(t: number) {
    setTab(t);
    setLimit(6);
    setFilter("All");
    setSelected("");
    setMessage("");
    setError("");
  }
  async function run(
    action: string,
    payload: Fields = {},
    historyIndex?: number,
  ) {
    if (active.current) return;
    active.current = true;
    retry.current = () => void run(action, payload, historyIndex);
    setError("");
    setMessage("");
    if (!["load", "revisit", "business", "accounts"].includes(action))
      anchor.current?.scrollIntoView({ block: "start" });
    setBusy(
      action === "search"
        ? "Searching sources…"
        : action === "generate"
          ? "Preparing creative brief…"
          : "Updating workspace…",
    );
    try {
      if (action === "video") {
        const result = await inspect(clip, setBusy);
        payload = {
          item: {
            title: payload.title,
            description: payload.description,
            platform: "local",
            url: "",
            published: null,
            ...result,
          },
        };
      }
      const state = await waitForReviews(
        await request(action, payload),
        setBusy,
        (id) => {
          retry.current = () => void run("poll", { id });
        },
      );
      if (!Array.isArray(state.history))
        throw new Error("Incomplete workspace response.");
      setData(state);
      if (action === "load" && location.hash === "#competitors") navigate(1);
      if (action === "saveCompetitorPost") {
        showAccount(String(payload.competitor));
        setMessage("Post saved.");
      }
      if (action === "calendar") {
        navigate(0);
        setSelected(state.history[0]?.id || "");
        setMessage("Game matched to the seasonal calendar and rental catalog.");
      }
      if (action === "search" || action === "revisit") {
        if (action === "search" && state.searchId)
          setSearchAt(searches.append(state.searchId));
        else if (historyIndex != null) setSearchAt(historyIndex);
        if (tab === 1 && action === "search") {
          showAccount(String((payload.query as Fields).competitor));
          setMessage(
            state.matched?.length
              ? "Scan complete."
              : "No new matches. " + state.status.join(" · "),
          );
          return;
        }
        navigate(0);
        setFilter("Matches");
        setMessage(
          action === "revisit"
            ? "Showing saved matches."
            : "Search complete. Check source coverage below.",
        );
      }
      if (action === "video") {
        setSelected(
          state.history.find((e) => e.item.platform === "local")?.id || "",
        );
        setMessage("Clip analyzed. See recommendations below.");
      }
      if (["generate", "draft", "poll", "studio"].includes(action)) {
        if (action === "poll") {
          navigate(0);
          setFilter("Briefs");
        } else setSelected(String(payload.id));
        setMessage(
          action === "draft"
            ? "Saved to Social Posts."
            : "Brief ready. Check reviewer feedback before saving.",
        );
      }
      if (action === "studio")
        setMessage("Scene prepared. Open the saved draft to review it.");
      if (
        ["business", "accounts", "settings", "restore", "metrics"].includes(
          action,
        )
      )
        setMessage(action === "restore" ? "Settings restored." : "Saved.");
    } catch (err) {
      anchor.current?.scrollIntoView({ block: "start" });
      setError(
        err instanceof Error ? err.message : "Could not complete the request.",
      );
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    void run("load");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const history = data?.history ?? [];
  const settings = data?.settings;
  const measured = history.filter(
    (e) => e.metrics && Object.keys(e.metrics).length,
  );
  const filtered = history.filter((e) =>
    selected
      ? e.id === selected
      : tab === 2
        ? e.item.platform === "local"
        : tab === 1
          ? !!e.item.competitor
          : filter === "Matches"
            ? !!data?.matched?.includes(e.id)
            : filter === "Trending videos"
              ? !!(e.item.embed || e.item.video)
              : filter === "Briefs"
                ? !!e.draft
                : true,
  );
  if (filter === "Top scores" || tab === 1)
    filtered.sort((a, b) => b.score.total - a.score.total);
  const more = (count: number) =>
    limit < count && (
      <button onClick={() => setLimit(limit + 6)}>
        Show more · {count - limit} left
      </button>
    );
  return (
    <div className={s.root} ref={anchor}>
      {tab !== 1 && <Trending />}
      <div className={s.line}>
        <div>
          <small>{settings?.business} · Research workspace</small>
          <h2>Research overview</h2>
        </div>
        <small>
          {history.length} saved signals · {measured.length} measured
        </small>
      </div>
      <div role="status">
        {busy && (
          <div className={s.box}>
            {busy}
            <progress />
          </div>
        )}
        {message && <p>{message}</p>}
      </div>
      {error && (
        <div role="alert" className={s.box}>
          {error} <button onClick={() => retry.current()}>Retry</button>
        </div>
      )}
      {settings && data && (
        <fieldset disabled={!!busy} className={s.stack}>
          <nav className={s.tabs}>
            {tabs.map(([name, Icon], i) => (
              <button
                key={i}
                aria-pressed={tab === i}
                onClick={() => navigate(i)}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          {tab === 0 && (
            <form
              className={s.card}
              onSubmit={(ev) => run("search", { query: form(ev) })}
            >
              <h3>Discover trends</h3>
              {data.calendar && (
                <div className={s.box}>
                  <strong>Seasonal game day</strong>
                  <p>{data.calendar}</p>
                  <button type="button" onClick={() => run("calendar")}>
                    View game and rental match
                  </button>
                </div>
              )}
              <div className={s.search}>
                <input
                  type="search"
                  name="keyword"
                  aria-label="Keyword"
                  placeholder={settings.topics[0] || "Search a topic"}
                />
                <button className={s.primary}>
                  <Search size={16} />
                  Viral search
                </button>
              </div>
              <details>
                <summary>
                  <SlidersHorizontal size={15} /> Filters & dates
                </summary>
                <div className={s.grid}>
                  <label>
                    Platform
                    <select name="platform">
                      <option value="">All platforms</option>
                      {[
                        "dailymotion",
                        "trends",
                        "events",
                        "youtube",
                        "reddit",
                        "instagram",
                        "facebook",
                        "tiktok",
                      ].map((p) => (
                        <option key={p} value={p}>
                          {p === "trends" ? "Google Trends" : label(p)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {[
                    "industry",
                    "location",
                    "competitor",
                    "audience",
                    "format",
                    "topic",
                    "from",
                    "to",
                  ].map((k) => (
                    <label key={k}>
                      {k === "topic" ? "Trending topic" : label(k)}
                      <input
                        name={k}
                        type={["from", "to"].includes(k) ? "date" : "text"}
                      />
                    </label>
                  ))}
                </div>
              </details>
              {!!data.status?.length && (
                <details open>
                  <summary>Source coverage</summary>
                  <Values value={data.status} />
                </details>
              )}
            </form>
          )}
          {tab === 1 && (
            <div
              ref={feedAnchor}
              className={s.stack}
              style={{ scrollMarginTop: "5rem" }}
            >
              <PostChoice.Provider
                value={{ post, select: selectPost, analyze }}
              >
                <details
                  ref={analysis}
                  className={s.card}
                  style={{ scrollMarginTop: "5rem" }}
                >
                  <summary>
                    Post analysis{post ? " · " + post.title.slice(0, 55) : ""}
                  </summary>
                  <PostAnalysis
                    key={JSON.stringify([account, post?.account, post?.url])}
                    account={account}
                    url={postUrl}
                    set={editPostUrl}
                    run={run}
                  />
                </details>
                {post && postUrl === post.url && (
                  <div className={s.selection} key={post.url}>
                    <small>{post.title}</small>
                    <div className={s.line}>
                      <CopyLink url={post.url} />
                      <button type="button" onClick={() => analyze(post)}>
                        Post analysis
                      </button>
                      <button
                        type="button"
                        aria-label="Clear selected post"
                        onClick={() => selectPost(undefined)}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                )}
                <CompetitorPosts
                  key={account}
                  account={account}
                  pick={showAccount}
                  accounts={settings.competitors}
                  run={run}
                  sources={sources}
                  data={data}
                />
              </PostChoice.Provider>
            </div>
          )}
          {tab === 1 && (
            <Tracker
              changes={data.directory}
              version={data.versions[0].id}
              accounts={settings.competitors}
              run={run}
              viewWeek={showAccount}
            />
          )}
          {tab === 5 && (
            <form
              key={JSON.stringify(settings) + tab}
              className={s.card}
              onSubmit={(ev) => {
                const changes: Fields = form(ev);
                for (const key of ["topics"])
                  if (typeof changes[key] === "string")
                    changes[key] = changes[key]
                      .split(/\n/)
                      .map((x) => x.trim())
                      .filter(Boolean);
                for (const key of ["threshold", "revisions"])
                  if (key in changes) changes[key] = Number(changes[key]);
                void run("settings", { settings: { ...settings, ...changes } });
              }}
            >
              <h3>Research settings</h3>
              <small>Review jobs in the last 24 hours · {data.usage}</small>
              <div className={s.grid}>
                {[
                  "business",
                  "industry",
                  "location",
                  "audience",
                  "threshold",
                  "revisions",
                ].map((k) => (
                  <label key={k}>
                    {label(k)}
                    <input
                      name={k}
                      defaultValue={settings[k]}
                      min={0}
                      max={k === "revisions" ? 1 : 100}
                      type={
                        ["threshold", "revisions"].includes(k)
                          ? "number"
                          : "text"
                      }
                    />
                  </label>
                ))}
              </div>
              {["brand", "facts", "cta", "topics"].map((k) => (
                <label key={k}>
                  {k === "topics"
                    ? "Topics · one per line"
                    : k === "cta"
                      ? "Call to action"
                      : label(k)}
                  <textarea
                    name={k}
                    rows={k === "topics" ? 6 : 3}
                    defaultValue={
                      k === "topics" ? settings.topics.join("\n") : settings[k]
                    }
                  />
                </label>
              ))}
              <button className={s.primary}>Save settings</button>
            </form>
          )}
          {tab === 1 && data.insights.length > 0 && (
            <details className={s.card}>
              <summary>Account insights</summary>
              <Values value={data.insights} />
            </details>
          )}
          {tab === 2 && (
            <form className={s.card} onSubmit={(ev) => run("video", form(ev))}>
              <h3>Analyze my video</h3>
              <p>
                Frames stay in this browser. The title, notes and measurements
                go into research history. Reopen your file to preview it again
                later.
              </p>
              <input
                aria-label="Choose a video"
                type="file"
                accept="video/*"
                onChange={(ev) => {
                  const f = ev.target.files?.[0];
                  setClip(f ? URL.createObjectURL(f) : "");
                  setSelected("");
                }}
              />
              {clip && <video controls playsInline src={clip} />}
              <label>
                Clip title
                <input name="title" required />
              </label>
              <label>
                Opening line, captions or transcript
                <textarea name="description" rows={3} />
              </label>
              <button className={s.primary} disabled={!clip}>
                Analyze clip
              </button>
            </form>
          )}
          {tab === 0 && (
            <div className={s.line}>
              <h3>Content opportunities</h3>
              <div className={s.line}>
                {[
                  ...(data.matched ? ["Matches"] : []),
                  "All",
                  "Top scores",
                  "Trending videos",
                  "Briefs",
                ].map((k) => (
                  <button
                    key={k}
                    aria-pressed={!selected && filter === k}
                    onClick={() => {
                      setFilter(k);
                      setSelected("");
                      setLimit(6);
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          )}
          {tab === 0 &&
            searches.entries.length > 0 &&
            (filter === "Matches" && data.matched && !selected ? (
              <HistoryNav
                index={searchAt ?? 0}
                count={searches.entries.length}
                onMove={revisit}
                label="Viral search history"
              />
            ) : (
              <button type="button" onClick={() => revisit(0)}>
                Earlier searches · {searches.entries.length}
              </button>
            ))}
          {(tab === 0 || tab === 2) && (
            <>
              {selected && (
                <button onClick={() => setSelected("")}>
                  View all opportunities
                </button>
              )}
              {!filtered.length && <p>No matching research yet.</p>}
              <div className={filtered.length > 1 ? s.cards : s.stack}>
                {filtered.slice(0, limit).map((entry) => (
                  <Opportunity
                    sources={sources}
                    key={entry.id}
                    entry={entry}
                    run={run}
                  />
                ))}
              </div>
              {more(filtered.length)}
            </>
          )}
          {tab === 3 && (
            <>
              <h3>Performance analytics</h3>
              <p>
                Compare the initial score with cumulative first-party results.
                Leave unknown values blank.
              </p>
              {!measured.length && <p>No measured outcomes yet.</p>}
              {measured.map((e) => (
                <div className={s.box} key={e.id}>
                  <b>
                    {e.item.title} · {e.score.total}/100
                  </b>
                  <Values value={e.metrics} />
                </div>
              ))}
              {history.slice(0, limit).map((e) => (
                <details key={e.id} className={s.card}>
                  <summary>Record results · {e.item.title}</summary>
                  <form
                    onSubmit={(ev) => {
                      const metrics = Object.fromEntries(
                        Object.entries(form(ev))
                          .filter(([, v]) => v !== "")
                          .map(([k, v]) => [k, Number(v)]),
                      );
                      void run("metrics", { id: e.id, metrics });
                    }}
                  >
                    <div className={s.grid}>
                      {outcomes.map((k) => (
                        <label key={k}>
                          {k === "watchTime" ? "Watch time (s)" : label(k)}
                          <input
                            type="number"
                            step={
                              ["revenue", "watchTime"].includes(k) ? "any" : 1
                            }
                            min={0}
                            defaultValue={e.metrics?.[k]}
                            name={k}
                          />
                        </label>
                      ))}
                    </div>
                    <button className={s.primary}>Save results</button>
                  </form>
                </details>
              ))}
              {more(history.length)}
            </>
          )}
          {tab === 4 && (
            <>
              <h3>Learning history</h3>
              <details className={s.card}>
                <summary>Previous observations and briefs</summary>
                <p>
                  Restore the recorded outcomes and any unsaved brief. Linked
                  Social Posts stay unchanged.
                </p>
                {data.snapshots?.map((v) => (
                  <div key={v.id} className={s.box}>
                    <strong>{v.title}</strong>
                    <small>
                      Before {date(v.created)} · {v.brief || "No brief"}
                    </small>
                    <Values value={v.metrics} />
                    <button
                      onClick={() => {
                        if (window.confirm("Restore this version?"))
                          void run("rollback", { id: v.id });
                      }}
                    >
                      Restore version
                    </button>
                  </div>
                ))}
              </details>
              <Values value={data.insights} />
              {data.versions.map((v) => (
                <details key={v.id} className={s.card}>
                  <summary>Settings · {date(v.created)}</summary>
                  <Values value={v.settings} />
                  <button onClick={() => run("restore", { id: v.id })}>
                    Restore settings
                  </button>
                </details>
              ))}
              {history.slice(0, limit).map((e) => (
                <div key={e.id} className={s.card}>
                  <small>
                    {date(e.created)} · {e.score.total}/100
                  </small>
                  <h3>{e.item.title}</h3>
                  <Values value={e.metrics} />
                  <button
                    onClick={() => {
                      navigate(0);
                      setSelected(e.id);
                      anchor.current?.scrollIntoView();
                    }}
                  >
                    View evidence & brief
                  </button>
                </div>
              ))}
              {more(history.length)}
            </>
          )}
        </fieldset>
      )}
    </div>
  );
}
