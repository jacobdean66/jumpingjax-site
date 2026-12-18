import { PostChoice, PostActions } from "./PostAnalysis";
import { useContext, useEffect, useState } from "react";
import { profileLink } from "@/lib/viral/profiles";
import type { Snapshot } from "@/lib/viral/week";
import s from "./Panel.module.css";
type Report = Snapshot & { profiles: { name: string; urls: string[] }[] };
const stamp = (time: string) =>
  new Date(time).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export default function Weekly({
  account,
  pick,
  version,
}: {
  account: string;
  pick: (v: string) => void;
  version: string;
}) {
  const choice = useContext(PostChoice);
  const [report, set] = useState<Report>();
  const [refresh, check] = useState(0);
  const [busy, loading] = useState(true);
  const [failed, fail] = useState(false);
  const [limit, more] = useState(12);
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(45000),
    ]);
    fetch("/api/social-posts/viral", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "weeklyActivity", refresh: refresh > 0 }),
      signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const v = await r.json();
        if (!Array.isArray(v.posts) || !v.profiles) throw Error();
        if (!controller.signal.aborted) {
          set(v);
          fail(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) loading(false);
      });
    return () => controller.abort();
  }, [refresh, version]);
  const profiles = report?.profiles || [];
  const owner = (a: string) => profiles.find((p) => p.urls.includes(a));
  const selected = owner(account);
  const matches = (a: string) =>
    !account || (selected ? selected.urls.includes(a) : a === account);
  const posts = (report?.posts || []).filter((p) => matches(p.account));
  const checks = Object.entries(report?.coverage || {}).filter(([a]) =>
    matches(a),
  );
  const readable = checks.filter(([, status]) => status === "Checked").length;
  return (
    <section className={s.card} aria-label="Weekly activity">
      <div className={s.line}>
        <h3>Last 7 days</h3>
        <button
          disabled={busy}
          onClick={() => {
            loading(true);
            check((n) => n + 1);
          }}
        >
          {busy ? "Checking…" : "Refresh"}
        </button>
      </div>
      {failed && (
        <p role="alert">
          Couldn’t refresh activity. Try again or open a profile below.
        </p>
      )}
      {report && (
        <>
          <select
            aria-label="Weekly activity by business"
            value={selected?.urls[0] || account}
            onChange={(e) => {
              more(12);
              pick(e.target.value);
            }}
          >
            <option value="">All competitors</option>
            {profiles.map((p) => (
              <option key={p.name} value={p.urls[0]}>
                {p.name} ·{" "}
                {report.posts.filter((t) => p.urls.includes(t.account))
                  .length ||
                  (p.urls.some((a) => report.coverage[a] === "Checked")
                    ? "0 found"
                    : "Limited access")}
              </option>
            ))}
            {Object.keys(report.coverage)
              .filter((a) => !owner(a))
              .map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
          </select>
          <div>
            <strong className={s.quote}>
              {posts.length} recent {posts.length === 1 ? "post" : "posts"}
            </strong>
            <p>
              <small>Checked {stamp(report.checked)} ET · Newest first</small>
            </p>
          </div>
          {posts.slice(0, limit).map((p) => (
            <div
              className={s.weekPost}
              key={p.url}
              data-picked={choice?.post?.url === p.url}
              onClickCapture={() => choice?.select(p)}
            >
              <div>
                <strong>{owner(p.account)?.name || p.account}</strong>
                <p>
                  <small>
                    {profileLink(p.account)?.platform} · {stamp(p.published)} ET
                  </small>
                </p>
              </div>
              <button
                type="button"
                aria-pressed={choice?.post?.url === p.url}
                onClick={() => choice?.select(p)}
              >
                {p.title || "Select post"}
              </button>
              <div className={s.line}>
                <small>
                  {(["views", "likes", "comments"] as const)
                    .flatMap((k) =>
                      typeof p[k] === "number"
                        ? [p[k].toLocaleString("en-US") + " " + k]
                        : [],
                    )
                    .join(" · ")}
                </small>
                <a href={p.url} target="_blank" rel="noreferrer">
                  Open post ↗
                </a>
              </div>
              <PostActions post={p} />
            </div>
          ))}
          {posts.length > limit && (
            <button onClick={() => more(limit + 12)}>Show more posts</button>
          )}
          {!posts.length && (
            <p>No dated posts found in accessible sources this week.</p>
          )}
          <details key={account} open={!!account && !posts.length}>
            <summary>
              Source access · {readable} of {checks.length} profiles checked
            </summary>
            <p>
              Public YouTube feeds work without sign-in. Meta may limit other
              businesses’ Facebook and Instagram posts even with your Page
              connected. Unavailable profiles may still have activity.
            </p>
            {checks.map(([a, status]) => (
              <div key={a} className={s.line}>
                <div>
                  <strong>{owner(a)?.name || a}</strong>
                  <p>
                    <small>{status}</small>
                  </p>
                </div>
                <a href={profileLink(a)?.url} target="_blank" rel="noreferrer">
                  {profileLink(a)?.platform} ↗
                </a>
              </div>
            ))}
          </details>
          {account && (
            <button onClick={() => pick("")}>All weekly activity</button>
          )}
        </>
      )}
    </section>
  );
}
