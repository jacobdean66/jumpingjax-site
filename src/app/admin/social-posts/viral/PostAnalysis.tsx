import { useEffect, createContext, useContext, useRef, useState } from "react";
import { postLink } from "@/lib/viral/profiles";
import type { Access } from "@/lib/viral/post-access";
import { playFor, trendBrief } from "@/lib/viral/plays";
import { sampleMedia } from "./inspection";
import s from "./Panel.module.css";

export type Post = {
  account: string;
  url: string;
  title: string;
  published: string | null;
  metrics?: Record<string, unknown>;
  views?: number;
  likes?: number;
  comments?: number;
};
export const PostChoice = createContext<{
  post?: Post;
  select: (p: Post) => void;
  analyze: (p?: Post) => void;
} | null>(null);

export function CopyLink({
  url,
  onPick,
}: {
  url: string;
  onPick?: () => void;
}) {
  const [status, tell] = useState("");
  const field = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        disabled={!url}
        onClick={async () => {
          onPick?.();
          try {
            await navigator.clipboard.writeText(url);
            tell("Copied");
          } catch {
            tell("Select and copy the link");
            requestAnimationFrame(() => field.current?.select());
          }
        }}
      >
        Copy link
      </button>
      {status && <small role="status">{status}</small>}
      {status && status !== "Copied" && (
        <input
          aria-label="Copy manually"
          ref={field}
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}
export function PostActions({ post }: { post: Post }) {
  const choice = useContext(PostChoice);
  if (!choice) return null;
  return (
    <div className={s.line}>
      <CopyLink url={post.url} onPick={() => choice.select(post)} />
      <button
        type="button"
        className={s.primary}
        onClick={() => choice.analyze(post)}
      >
        Analyze post
      </button>
    </div>
  );
}
function local(time: string | null) {
  if (!time) return "";
  const d = new Date(time);
  if (!Number.isFinite(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function PostAnalysis({
  account,
  url,
  set,
  run,
}: {
  account: string;
  url: string;
  set: (url: string) => void;
  run: (action: string, fields: Record<string, unknown>) => void;
}) {
  const { post } = useContext(PostChoice)!;
  const target = post?.account || account;

  const [message, tell] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const valid = postLink(target, url.trim());
  const same = post?.url === url;
  return (
    <div className={s.box}>
      <small>{target || "Select a competitor or a post first."}</small>
      <label>
        Post link
        <input
          type="url"
          required
          name="url"
          ref={input}
          value={url}
          onChange={(ev) => {
            set(ev.target.value);
            tell("");
          }}
          placeholder="Paste an individual post link"
        />
      </label>
      <div className={s.line}>
        <button
          type="button"
          onClick={async () => {
            try {
              set((await navigator.clipboard.readText()).trim());
              tell("");
            } catch {
              input.current?.focus();
              tell("Paste directly into the Post link field.");
            }
          }}
        >
          Paste link
        </button>
        <CopyLink key={url} url={valid ? url : ""} />
      </div>
      {message && <small role="status">{message}</small>}
      {url && !valid && (
        <p role="alert">
          Choose the matching profile and enter a post link from that platform.
        </p>
      )}
      {valid && (
        <Evidence
          key={JSON.stringify([target, url])}
          target={target}
          url={valid.url}
          post={same ? post : undefined}
          run={run}
        />
      )}
    </div>
  );
}
async function call<T>(body: object): Promise<T> {
  const response = await fetch("/api/social-posts/viral", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw Error();
  return response.json();
}
type Sample = Awaited<ReturnType<typeof sampleMedia>>;
function Evidence({
  target,
  url,
  post,
  run,
}: {
  target: string;
  url: string;
  post?: Post;
  run: (action: string, fields: Record<string, unknown>) => void;
}) {
  const [access, read] = useState<Access>();
  const [caption, write] = useState(post?.title || "");
  const [time, date] = useState(local(post?.published || null));
  const [busy, status] = useState("");
  const [error, warn] = useState("");
  const [clip, preview] = useState("");
  const [sample, measure] = useState<Sample>();
  const [origin, source] = useState("");
  const [ai, review] = useState<Record<string, string>>();
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip);
    },
    [clip],
  );
  async function video(file: Blob, label: string) {
    preview(URL.createObjectURL(file));
    measure(undefined);
    review(undefined);
    source(label);
    try {
      measure(await sampleMedia(file, status));
    } catch {
      warn("Couldn’t read this clip. Try an H.264 MP4 or a shorter recording.");
    }
  }
  async function check() {
    status("Checking post access…");
    warn("");
    try {
      const result = await call<Access>({
        action: "checkPost",
        competitor: target,
        url,
      });
      read(result);
      if (result.caption && !caption) write(result.caption);
      if (result.published && !time) date(local(result.published));
      if (result.video && !clip) {
        status("Reading accessible video…");
        try {
          const response = await fetch(result.video, {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(25000),
          });
          if (!response.ok || !response.body) throw Error();
          const reader = response.body.getReader(),
            parts: BlobPart[] = [];
          let size = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > 60000000) {
              await reader.cancel();
              throw Error();
            }
            parts.push(value.slice());
          }
          await video(
            new Blob(parts, {
              type: response.headers.get("content-type") || "video/mp4",
            }),
            "Linked video",
          );
        } catch {
          warn("Video access or size prevented sampling. Choose a clip below.");
        }
      }
    } catch {
      warn("Post lookup failed. You can still add a video or notes.");
    } finally {
      status("");
    }
  }
  async function deeper() {
    if (
      !sample ||
      !confirm(
        "Send up to six frames, the caption or notes and up to 30 seconds of audio to the configured AI provider? Confirm permission for this media. Provider charges may apply.",
      )
    )
      return;
    status("Reviewing samples…");
    warn("");
    try {
      review(
        await call<Record<string, string>>({
          action: "reviewMedia",
          frames: sample.frames,
          audio: sample.audio,
          caption,
        }),
      );
    } catch {
      warn("AI review failed. Your local analysis is still available.");
    } finally {
      status("");
    }
  }
  const metrics: Record<string, number> = {};
  for (const name of [
    "views",
    "likes",
    "comments",
    "shares",
    "reactions",
  ] as const) {
    const value =
      access?.metrics[name] ??
      post?.metrics?.[name] ??
      (name !== "reactions" && name !== "shares" ? post?.[name] : undefined);
    if (typeof value === "number" && Number.isFinite(value) && value >= 0)
      metrics[name] = value;
  }
  const interactions =
    (metrics.likes ?? metrics.reactions ?? 0) +
    (metrics.comments || 0) +
    (metrics.shares || 0);
  const engagement = Object.keys(metrics).length
    ? Object.entries(metrics)
        .map(([k, v]) => v.toLocaleString() + " " + k)
        .join(" · ") +
      (metrics.views && Object.keys(metrics).length > 1
        ? " · " +
          ((100 * interactions) / metrics.views).toFixed(1) +
          " reported interactions per 100 views"
        : "")
    : "No engagement figures available.";
  const words = caption.trim().split(/\s+/).filter(Boolean);
  const action =
    /\b(book|reserve|call|message|visit|click|order|contact|join|comment|share|tag|follow)\b/i.exec(
      caption,
    );
  const copy = words.length
    ? words.length +
      " words · " +
      (action
        ? "Possible call to action — “" + action[0] + "”"
        : "No clear action verb detected. Try a direct booking invitation.")
    : "No caption or notes supplied.";
  const key =
    playFor([caption, ai?.visuals, ai?.speech].join(" ")) ||
    (sample && sample.metrics.openingMotion >= 6 ? "rhythm" : "gifts");
  const idea = trendBrief(key)!;
  const direction = ai?.jumpingJax || idea.text;
  const evidence = sample
    ? origin +
      " · " +
      sample.frames.length +
      " preview frames · " +
      sample.analysis.samples +
      " motion samples"
    : access?.source
      ? access.source + " post details only. Video not analyzed."
      : "Link and notes only. Video not analyzed.";
  const analysis = {
    evidence,
    captionReview: copy,
    engagement,
    ...sample?.analysis,
    ...(ai ? { aiReview: ai } : {}),
    jumpingJax: direction,
  };
  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        run("saveCompetitorPost", {
          competitor: target,
          quick:
            (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("name") ===
            "quick"
              ? key
              : undefined,
          url,
          description: caption.trim() || access?.caption || "Video sample",
          published: time ? new Date(time).toISOString() : null,
          metrics: { ...metrics, ...sample?.metrics },
          analysis,
        });
      }}
    >
      <fieldset disabled={!!busy} className={s.stack}>
        <div className={s.line}>
          <button type="button" className={s.primary} onClick={check}>
            {access ? "Check again" : "Check post & preview"}
          </button>
          <a href={url} target="_blank" rel="noreferrer">
            Open original ↗
          </a>
        </div>
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        {access && (
          <>
            <p>
              {access.source
                ? access.source + " details retrieved."
                : access.login
                  ? "Facebook requested sign-in. No post details retrieved."
                  : "Couldn’t retrieve post details."}{" "}
              {!access.video && "No readable video file returned."}
            </p>
            {access.caption && access.caption !== caption && (
              <details>
                <summary>Retrieved caption</summary>
                <p>{access.caption}</p>
                <button
                  type="button"
                  onClick={() => write(access.caption || "")}
                >
                  Use caption
                </button>
              </details>
            )}
            {access.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={access.image}
                alt="Post preview"
                referrerPolicy="no-referrer"
                onError={(e) => (e.currentTarget.hidden = true)}
              />
            )}
            {access.frame && (
              <details>
                <summary>Try platform preview</summary>
                <iframe
                  loading="lazy"
                  className={s.profile}
                  src={access.frame}
                  title="Original post"
                  referrerPolicy="no-referrer"
                  allowFullScreen
                />
                <small>
                  A player can work even if the platform blocks video analysis.
                </small>
              </details>
            )}
          </>
        )}
        <label>
          Choose video or screen recording
          <input
            type="file"
            accept="video/*"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              e.target.value = "";
              warn("");
              status("Opening clip…");
              try {
                await video(file, "Selected file");
              } finally {
                status("");
              }
            }}
          />
        </label>
        <small>
          Use media you have permission to analyze. Local checks keep the file
          on this device.
        </small>
        {clip && <video controls playsInline src={clip} />}
        <strong role="status">{evidence}</strong>
        {sample && (
          <>
            <div className={s.frames}>
              {sample.frames.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src} alt={"Sample " + (i + 1)} />
              ))}
            </div>
            <p>
              {sample.metrics.duration}s · {sample.metrics.width} ×{" "}
              {sample.metrics.height} · {sample.metrics.sceneChanges} possible
              cuts or large movements
            </p>
            <p>{sample.analysis.audio}</p>
            <p>{sample.analysis.tips.join(" ")}</p>
          </>
        )}
        <label>
          Caption or notes
          <textarea
            name="description"
            rows={3}
            maxLength={2000}
            value={caption}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <p>{copy}</p>
        <p>{engagement}</p>
        {sample && (
          <button type="button" onClick={deeper}>
            Optional AI review · frames & speech
          </button>
        )}
        {ai &&
          Object.entries(ai)
            .filter(([k]) => k !== "jumpingJax")
            .map(([k, v]) => (
              <p key={k}>
                <strong>{k.replace(/([A-Z])/g, " $1")} </strong>
                {v}
              </p>
            ))}
        {(caption.trim() || sample) && (
          <div className={s.box}>
            <strong>Jumping Jax version</strong>
            <p>{direction}</p>
            <button type="submit" name="quick">
              Save & open this direction in Quick Ad →
            </button>
          </div>
        )}
        <label>
          Publication time (optional)
          <input
            type="datetime-local"
            name="published"
            value={time}
            onChange={(e) => date(e.target.value)}
          />
        </label>
        <button className={s.primary} disabled={!sample && !caption.trim()}>
          Save and analyze
        </button>
      </fieldset>
    </form>
  );
}
