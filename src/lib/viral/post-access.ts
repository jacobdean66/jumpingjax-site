import { postLink, profileLink } from "./profiles";
import { identify } from "./sources";
import { graph, meta } from "./weekly-reader";
import { read } from "./store";
import type { Snapshot } from "./week";

export type Access = {
  caption?: string;
  published?: string;
  metrics: Record<string, number>;
  video?: string;
  image?: string;
  source?: string;
  frame?: string;
  login?: boolean;
  checked: string;
};
function cdn(value?: string) {
  if (!value || !URL.canParse(value)) return;
  const u = new URL(value);
  if (
    u.protocol === "https:" &&
    !u.port &&
    !u.username &&
    !u.password &&
    /(^|\.)(fbcdn\.net|cdninstagram\.com|facebook\.com)$/.test(u.hostname) &&
    !u.searchParams.has("access_token")
  )
    return u.href;
}
function identity(url: string) {
  const u = new URL(url);
  return (
    u.searchParams.get("story_fbid") ||
    u.searchParams.get("fbid") ||
    u.searchParams.get("v") ||
    u.pathname.split("/").filter(Boolean).at(-1)
  );
}
// Read a share redirect only on Facebook. Never follow login or arbitrary URLs.
async function facebookTarget(url: string, signal: AbortSignal) {
  let target = new URL(url);
  let login = false;
  if (target.pathname.startsWith("/share/")) {
    target.hostname = "www.facebook.com";
    const r = await fetch(target, {
      signal,
      cache: "no-store",
      redirect: "manual",
    });
    await r.body?.cancel();
    const location = r.headers.get("location");
    if (location) {
      const u = new URL(location, target);
      if (u.hostname === "www.facebook.com" && u.protocol === "https:") {
        login = u.pathname.startsWith("/login");
        const next = login ? u.searchParams.get("next") : u.href;
        if (
          next &&
          URL.canParse(next) &&
          new URL(next).hostname === "www.facebook.com"
        )
          target = new URL(next);
      }
    }
  }
  return { target, login };
}
export async function checkPost(account: string, raw: string) {
  const link = postLink(account, raw),
    profile = identify(account);
  if (
    !profile ||
    !link ||
    !profileLink(account) ||
    !/^@?[\w.-]{1,80}$/.test(profile.id) ||
    /^\.+$/.test(profile.id)
  )
    throw Error("Entry needs a valid post link.");
  const { url, platform } = link;
  const out: Access = { metrics: {}, checked: new Date().toISOString() };
  const signal = AbortSignal.timeout(13000);
  const snapshot = await Promise.resolve(
    read("schedule").eq("fingerprint", "competitor-week-v1").maybeSingle(),
  ).catch(() => null);
  const weekly = (snapshot?.data?.payload as Snapshot | undefined)?.posts?.find(
    (p) => p.account === account && postLink(account, p.url)?.url === url,
  );
  function counts(values: Record<string, unknown>) {
    for (const [k, v] of Object.entries(values))
      if (typeof v === "number" && Number.isFinite(v) && v >= 0)
        out.metrics[k] = v;
  }
  if (weekly) {
    out.source = "Weekly scan";
    out.caption = weekly.title;
    out.published = weekly.published;
    counts({
      likes: weekly.likes,
      comments: weekly.comments,
      views: weekly.views,
    });
  }
  const u = new URL(url);
  if (platform === "youtube") {
    const id = identity(url);
    if (id && /^[\w-]{11}$/.test(id)) {
      out.frame = "https://www.youtube-nocookie.com/embed/" + id;
      const key = JSON.parse(process.env.VIRAL_CONNECTIONS || "{}").youtubeKey;
      if (key)
        try {
          const r = await fetch(
            "https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=" +
              id +
              "&key=" +
              encodeURIComponent(key),
            { signal, redirect: "error", cache: "no-store" },
          );
          const video = (await r.json()).items?.[0];
          if (video) {
            out.caption = [video.snippet.title, video.snippet.description]
              .join("\n")
              .slice(0, 2000);
            out.published = video.snippet.publishedAt;
            out.source = "YouTube";
            counts({
              views: Number(video.statistics.viewCount),
              likes: Number(video.statistics.likeCount),
              comments: Number(video.statistics.commentCount),
            });
          }
        } catch {}
    }
    return out;
  }
  if (platform === "instagram")
    out.frame =
      "https://www.instagram.com/" +
      u.pathname.split("/").filter(Boolean).slice(-2).join("/") +
      "/embed/";
  if (platform === "facebook")
    out.frame =
      "https://www.facebook.com/plugins/post.php?show_text=true&href=" +
      encodeURIComponent(url);
  if (platform !== "instagram" && platform !== "facebook") return out;
  const creds = meta(signal).catch(() => null);
  const { target, login } =
    platform === "facebook"
      ? await facebookTarget(url, AbortSignal.timeout(4500)).catch(() => ({
          target: u,
          login: false,
        }))
      : { target: u, login: false };
  out.login = login;
  if (
    platform === "facebook" &&
    /\/(share\/v|videos|reel|watch)\//.test(u.pathname)
  ) {
    out.frame =
      "https://www.facebook.com/plugins/video.php?show_text=true&href=" +
      encodeURIComponent(url);
  }
  const auth = await creds;
  if (!auth) return out;
  try {
    if (
      platform === "instagram" &&
      auth.ig &&
      auth.id &&
      /^[\w.]{1,30}$/.test(profile.id)
    ) {
      const fields =
        "business_discovery.username(" +
        profile.id +
        "){media.limit(50){caption,permalink,timestamp,media_type,media_url,thumbnail_url,like_count,comments_count}}";
      const res = await graph(
        auth.id + "?fields=" + encodeURIComponent(fields),
        auth.ig,
        signal,
      );
      const v = res.business_discovery?.media?.data?.find(
        (row: { permalink: string }) =>
          row.permalink && identity(row.permalink) === identity(url),
      );
      if (v) {
        out.source = "Instagram";
        out.caption = v.caption?.slice(0, 2000);
        out.published = v.timestamp;
        if (v.media_type === "VIDEO") out.video = cdn(v.media_url);
        out.image = cdn(
          v.media_type === "VIDEO" ? v.thumbnail_url : v.media_url,
        );
        counts({ likes: v.like_count, comments: v.comments_count });
      }
    }
    if (
      platform === "facebook" &&
      auth.fb &&
      profile.id.toLowerCase() !== "me"
    ) {
      const page = target.searchParams.get("id"),
        post = target.searchParams.get("story_fbid");
      const key =
        page && post && /^\d+$/.test(page) && /^\d+$/.test(post)
          ? page + "_" + post
          : null;
      const fields = "id,message,created_time,permalink_url,full_picture";
      const res = key
        ? await graph(key + "?fields=" + fields, auth.fb, signal)
        : await graph(
            profile.id + "/posts?limit=50&fields=" + fields,
            auth.fb,
            signal,
          );
      const v = key
        ? res
        : res.data?.find(
            (row: { permalink_url: string }) =>
              row.permalink_url &&
              identity(new URL(row.permalink_url, target).href) ===
                identity(target.href),
          );
      if (v?.id && /^\d+_\d+$/.test(v.id)) {
        out.source = "Facebook";
        out.caption = v.message?.slice(0, 2000);
        out.published = v.created_time;
        out.image = cdn(v.full_picture);
        const [media, metrics] = await Promise.all([
          graph(v.id + "?fields=source", auth.fb, signal).catch(() => null),
          graph(
            v.id +
              "?fields=shares,comments.limit(0).summary(true),reactions.limit(0).summary(true)",
            auth.fb,
            signal,
          ).catch(() => null),
        ]);
        out.video = cdn(media?.source);
        counts({
          shares: metrics?.shares?.count,
          comments: metrics?.comments?.summary?.total_count,
          reactions: metrics?.reactions?.summary?.total_count,
        });
      }
    }
  } catch {
    /* Leave the actual preview and scan evidence available. */
  }
  return out;
}
