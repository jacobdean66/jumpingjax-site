import { createContext, useContext, useRef, useState } from "react";
import { postLink } from "@/lib/viral/profiles";
import s from "./Panel.module.css";

export type Post = {
  account: string;
  url: string;
  title: string;
  published: string | null;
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
    <form
      className={s.box}
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!valid) return;
        const data = new FormData(ev.currentTarget);
        const time = String(data.get("published") || "");
        run("saveCompetitorPost", {
          competitor: target,
          url: valid.url,
          description: data.get("description"),
          published: time ? new Date(time).toISOString() : null,
        });
      }}
    >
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
      <label>
        Caption or notes
        <textarea
          key={url}
          name="description"
          rows={3}
          maxLength={2000}
          required
          defaultValue={same ? post?.title : ""}
        />
      </label>
      <label>
        Publication time (optional)
        <input
          key={url}
          type="datetime-local"
          name="published"
          defaultValue={same ? local(post?.published || null) : ""}
        />
      </label>
      <button className={s.primary} disabled={!valid}>
        Save and analyze
      </button>
    </form>
  );
}
