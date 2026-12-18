type Query = Partial<
  Record<
    | "keyword"
    | "industry"
    | "location"
    | "competitor"
    | "platform"
    | "from"
    | "to"
    | "audience"
    | "format"
    | "topic",
    string
  >
>;
type Settings = {
  location?: string;
  industry?: string;
  audience?: string;
  competitors?: string[];
  topics?: string[];
};
type Connections = Partial<
  Record<
    | "youtubeKey"
    | "redditToken"
    | "instagramId"
    | "instagramToken"
    | "facebookId"
    | "facebookToken"
    | "tiktokToken",
    string
  >
>;
type Item = {
  title: string;
  url: string;
  platform: string;
  published: string | null;
  description: string;
  thumbnail?: string;
  embed?: string;
  metrics: Record<string, number | undefined>;
  competitor?: string;
  format?: string;
  eventAt?: string;
  author?: string;
};

function plain(s = "") {
  return s
    .replace(/&(#\d+|amp|quot|apos|lt|gt|nbsp);/g, (_, k: string) =>
      k.startsWith("#")
        ? String.fromCharCode(Number(k.slice(1)))
        : (
            { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<
              string,
              string
            >
          )[k] || " ",
    )
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
}
const secure = (url?: string) =>
  url?.startsWith("https://") ? url : undefined;
const stamp = (seconds: number) => new Date(seconds * 1000).toISOString();
const has = (text: string, keyword: string) =>
  text.toLowerCase().includes(keyword.toLowerCase());
async function get(url: string, token?: string, body?: object) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "SocialPosts/1.0 (public research reader)",
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  return response;
}

export async function trends(): Promise<Item[]> {
  const xml = await (
    await get("https://trends.google.com/trending/rss?geo=US")
  ).text();
  return xml
    .split("<item>")
    .slice(1)
    .map((block) => {
      const tag = (name: string) =>
        plain(block.split("<" + name + ">")[1]?.split("</" + name + ">")[0]);
      const title = tag("title"),
        traffic = tag("ht:approx_traffic");
      return {
        title,
        platform: "trends",
        url:
          "https://trends.google.com/trends/explore?geo=US&q=" +
          encodeURIComponent(title),
        description:
          "US search traffic " + traffic + " · " + tag("ht:news_item_title"),
        metrics: {
          searchFloor: parseInt(traffic.replaceAll(",", "")) || undefined,
        },
        published: new Date(tag("pubDate")).toISOString(),
        format: "topic",
      };
    });
}

async function events(): Promise<Item[]> {
  const data = await (
    await get(
      "https://discovergreenwood.com/wp-json/tribe/events/v1/events?per_page=50",
    )
  ).json();
  return data.events.map((e: Record<string, string>) => ({
    title: plain(e.title),
    url: e.url,
    description: e.start_date + " ET · Greenwood, SC · " + plain(e.description),
    published: e.date_utc.replace(" ", "T") + "Z",
    eventAt: e.utc_start_date.replace(" ", "T") + "Z",
    metrics: {},
    platform: "events",
    format: "event",
  }));
}

// Hosts are constants. Competitor URLs only supply identifiers.
export function identify(value: string) {
  const key = value
    .trim()
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\/$/, "");
  const match =
    /^(?:(dailymotion|youtube|instagram|facebook|reddit)\.com\/(?:channel\/|user\/|u\/)?)?(@?[\w.-]{1,80})$/i.exec(
      key,
    );
  if (!match || /^\.+$/.test(match[2])) return;
  return {
    platform: match[1]?.toLowerCase() || "youtube",
    id: match[2].replace(/^@/, ""),
  };
}

async function daily(term: string, user?: string): Promise<Item[]> {
  const params = new URLSearchParams({
    fields:
      "id,title,created_time,views_total,thumbnail_url,duration,owner.screenname,allow_embed,likes_total,description,owner.followers_total",
    limit: "30",
    sort: "recent",
    ...(term ? { search: '"' + term.replaceAll('"', "") + '"' } : {}),
  });
  const { list } = await (
    await get(
      "https://api.dailymotion.com/" +
        (user ? "user/" + user + "/" : "") +
        "videos?" +
        params,
    )
  ).json();
  return list.map((v: Record<string, string | number>) => ({
    title: plain(String(v.title)),
    platform: "dailymotion",
    published: stamp(Number(v.created_time)),
    url: "https://www.dailymotion.com/video/" + v.id,
    description: plain(String(v.description || "")),
    author: v["owner.screenname"],
    thumbnail: secure(String(v.thumbnail_url)),
    embed: v.allow_embed
      ? "https://www.dailymotion.com/embed/video/" + v.id
      : undefined,
    format: "video",
    metrics: {
      views: v.views_total,
      likes: v.likes_total,
      followers: v["owner.followers_total"],
      duration: v.duration,
    },
  }));
}

async function youtube(
  term: string,
  key: string,
  user?: string,
): Promise<Item[]> {
  async function api(endpoint: string, params: Record<string, string>) {
    return (
      await get(
        "https://www.googleapis.com/youtube/v3/" +
          endpoint +
          "?" +
          new URLSearchParams({ ...params, key }),
      )
    ).json();
  }
  const channel = user
    ? (
        await api("channels", {
          part: "statistics",
          ...(/^UC[\w-]{22}$/.test(user) ? { id: user } : { forHandle: user }),
        })
      ).items[0]
    : null;
  if (user && !channel) throw Error();
  const search = await api("search", {
    part: "snippet",
    type: "video",
    q: term,
    videoDuration: "short",
    order: channel ? "date" : "relevance",
    maxResults: "20",
    ...(channel ? { channelId: channel.id } : {}),
  });
  const id = search.items
    .map((row: { id: { videoId: string } }) => row.id.videoId)
    .join(",");
  if (!id) return [];
  const result: Item[] = [];
  for (const v of (
    await api("videos", {
      part: "statistics,contentDetails,snippet,status",
      id,
    })
  ).items) {
    const match = /^PT(?:(\d+)M)?(?:(\d+)S)?$/.exec(v.contentDetails.duration);
    if (!match) continue;
    const duration = Number(match[1] || 0) * 60 + Number(match[2] || 0);
    if (duration > 180) continue;
    const stat = v.statistics;
    result.push({
      platform: "youtube",
      title: plain(v.snippet.title),
      description: plain(v.snippet.description),
      url: "https://www.youtube.com/watch?v=" + v.id,
      published: v.snippet.publishedAt,
      format: "short video candidate",
      author: v.snippet.channelTitle,
      thumbnail: secure(v.snippet.thumbnails.medium?.url),
      embed: v.status.embeddable
        ? "https://www.youtube-nocookie.com/embed/" + v.id
        : undefined,
      metrics: {
        duration,
        views: Number(stat.viewCount),
        likes: stat.likeCount ? Number(stat.likeCount) : undefined,
        comments: stat.commentCount ? Number(stat.commentCount) : undefined,
        followers:
          channel && !channel.statistics.hiddenSubscriberCount
            ? Number(channel.statistics.subscriberCount)
            : undefined,
      },
    });
  }
  return result;
}

async function social(
  platform: string,
  term: string,
  c: Connections,
  user?: string,
) {
  const items: Item[] = [];
  if (platform === "reddit") {
    const res = await (
      await get(
        "https://oauth.reddit.com/search?" +
          new URLSearchParams({
            q: [term, user ? "author:" + user : ""].join(" "),
            sort: "new",
            limit: "30",
          }),
        c.redditToken,
      )
    ).json();
    for (const { data: v } of res.data.children)
      if (!v.over_18)
        items.push({
          platform,
          title: plain(v.title),
          description: plain(v.selftext),
          published: stamp(v.created_utc),
          url: "https://www.reddit.com" + v.permalink,
          author: v.author,
          format: v.is_video ? "video" : "post",
          metrics: { netVotes: v.score, comments: v.num_comments },
        });
  } else if (platform === "tiktok") {
    const res = await (
      await get(
        "https://open.tiktokapis.com/v2/video/list/?fields=id,share_url,title,video_description,duration,view_count,like_count,comment_count,share_count,create_time",
        c.tiktokToken,
        { max_count: 20 },
      )
    ).json();
    for (const v of res.data.videos)
      items.push({
        platform,
        title: plain(v.title),
        description: plain(v.video_description),
        published: stamp(v.create_time),
        url: v.share_url,
        format: "video",
        metrics: {
          duration: v.duration,
          views: v.view_count,
          likes: v.like_count,
          shares: v.share_count,
          comments: v.comment_count,
        },
      });
  } else if (platform === "instagram") {
    const fields =
      "media.limit(25){caption,permalink,media_type,media_url,thumbnail_url,media_product_type,like_count,comments_count,timestamp}";
    const query = user
      ? "business_discovery.username(" +
        user +
        "){followers_count," +
        fields +
        "}"
      : fields;
    const res = await (
      await get(
        "https://graph.facebook.com/v27.0/" +
          c.instagramId +
          "?fields=" +
          encodeURIComponent(query),
        c.instagramToken,
      )
    ).json();
    const account = user ? res.business_discovery : res;
    for (const v of account.media.data)
      if (user || v.media_product_type === "REELS")
        items.push({
          platform,
          title: plain(v.caption).slice(0, 90) || "Instagram post",
          description: plain(v.caption),
          url: v.permalink,
          published: v.timestamp,
          format:
            v.media_product_type === "REELS"
              ? "reel video"
              : v.media_type === "VIDEO"
                ? "video"
                : "photo",
          thumbnail: secure(
            v.media_type === "VIDEO" ? v.thumbnail_url : v.media_url,
          ),
          metrics: {
            likes: v.like_count,
            comments: v.comments_count,
            followers: account.followers_count,
          },
        });
  } else {
    if (user) {
      try {
        const posts = await (
          await get(
            "https://graph.facebook.com/v27.0/" +
              user +
              "/posts?fields=message,created_time,permalink_url,full_picture&limit=25",
            c.facebookToken,
          )
        ).json();
        for (const v of posts.data)
          if (secure(v.permalink_url))
            items.push({
              platform,
              title: plain(v.message).slice(0, 90) || "Facebook post",
              description: plain(v.message),
              published: v.created_time,
              url: v.permalink_url,
              thumbnail: secure(v.full_picture),
              format: "post",
              metrics: {},
            });
      } catch {
        /* Some accounts only permit video access. */
      }
    }
    const res = await get(
      "https://graph.facebook.com/v27.0/" +
        (user || c.facebookId) +
        "/videos?fields=description,created_time,permalink_url,length&limit=25",
      c.facebookToken,
    )
      .then((r) => r.json())
      .catch((err) => {
        if (items.length) return { data: [] };
        throw err;
      });
    for (const v of res.data)
      if (v.permalink_url && (user || v.permalink_url.includes("/reel/")))
        items.push({
          platform,
          title: plain(v.description).slice(0, 90) || "Reel",
          description: plain(v.description),
          url:
            secure(v.permalink_url) ||
            "https://www.facebook.com" + v.permalink_url,
          published: v.created_time,
          format: v.permalink_url.includes("/reel/") ? "reel video" : "video",
          metrics: { duration: v.length },
        });
  }
  return items;
}

export async function discover(
  settings: Settings,
  query: Query = {},
  c: Connections = {},
) {
  const status: string[] = [],
    jobs: Promise<Item[]>[] = [];
  const term = (
    query.keyword ||
    query.topic ||
    query.industry ||
    query.audience ||
    ""
  )
    .trim()
    .slice(0, 120);
  const selected = query.platform?.toLowerCase() || "all";
  const location = query.location || settings.location || "";
  const needs: Record<string, string | false> = {
    youtube: !c.youtubeKey && "YouTube Data API key (duration candidates only)",
    instagram:
      !(c.instagramToken && c.instagramId) &&
      "Instagram professional ID and Graph token with media access",
    facebook:
      !(c.facebookId && c.facebookToken) &&
      "Facebook Page ID and authorized Page token",
    tiktok:
      !c.tiktokToken && "TikTok video.list consent (connected account only)",
    reddit: !c.redditToken && "Reddit OAuth and commercial permission",
    events:
      !(
        /greenwood/i.test(location) && /\bsc\b|south carolina/i.test(location)
      ) && "Local calendar available in Greenwood, SC only",
  };
  function schedule(platform: string, competitor?: string, user?: string) {
    if (selected !== "all" && selected !== platform) return;
    const label = competitor || platform;
    if (needs[platform]) {
      status.push(label + " · " + needs[platform]);
      return;
    }
    const search =
      term ||
      (!competitor && ["youtube", "dailymotion", "reddit"].includes(platform)
        ? settings.topics?.[0]?.slice(0, 120) || ""
        : "");
    jobs.push(
      (async () => {
        try {
          const rows =
            platform === "events"
              ? await events()
              : platform === "trends"
                ? await trends()
                : platform === "dailymotion"
                  ? await daily(search, user)
                  : platform === "youtube"
                    ? await youtube(search, c.youtubeKey!, user)
                    : await social(platform, search, c, user);
          const matches = rows
            .filter((v) => {
              const date = (v.eventAt || v.published || "").slice(0, 10);
              const text = [v.title, v.description, v.author, v.format].join(
                " ",
              );
              const format = query.format?.toLowerCase();
              return (
                secure(v.url) &&
                (!query.from || date >= query.from) &&
                (!query.to || (date && date <= query.to)) &&
                (!format ||
                  format === "all" ||
                  has(v.format || "", format) ||
                  (/short|reel/.test(format) &&
                    (v.metrics.duration ?? Infinity) <= 180)) &&
                [
                  search,
                  query.topic,
                  query.industry,
                  query.location,
                  query.audience,
                ].every(
                  (x) =>
                    !x ||
                    has(text, x) ||
                    (platform === "events" && x === query.location),
                )
              );
            })
            .map((v) => ({ ...v, competitor }));
          status.push(
            label +
              " · " +
              matches.length +
              " matches in " +
              rows.length +
              " sampled" +
              (platform === "youtube"
                ? " (Shorts eligibility unconfirmed)"
                : ""),
          );
          return matches;
        } catch (e) {
          status.push(
            label +
              " · " +
              (e instanceof Error && /^HTTP \d+$/.test(e.message)
                ? e.message
                : "source unavailable") +
              " · retry later",
          );
          return [];
        }
      })(),
    );
  }
  if (!query.competitor)
    for (const platform of [
      "trends",
      "events",
      "dailymotion",
      "youtube",
      "reddit",
      "instagram",
      "facebook",
      "tiktok",
    ])
      schedule(platform);
  const accounts = [
    ...new Set(
      query.competitor ? [query.competitor] : settings.competitors || [],
    ),
  ];
  if (accounts.length > 5)
    status.push("Only the first five accounts scanned per run");
  for (const value of accounts.slice(0, 5)) {
    const account = identify(value);
    if (account) schedule(account.platform, value, account.id);
    else
      status.push(value + " · enter a supported profile URL or YouTube handle");
  }
  const results = await Promise.all(jobs);
  const byUrl = new Map<string, Item>();
  // Round robin keeps each source represented in capped histories.
  for (let i = 0; i < Math.max(...results.map((batch) => batch.length)); i++)
    for (const batch of results) {
      const row = batch[i];
      if (row && (row.competitor || !byUrl.has(row.url)))
        byUrl.set(row.url, row);
    }
  if (!status.length) status.push("No compatible sources selected");
  return { items: Array.from(byUrl.values()), status };
}

export function competitors(items: Item[], settings: Settings) {
  return (settings.competitors || []).flatMap((name) => {
    const rows = Array.from(
      new Map(
        items.filter((v) => v.competitor === name).map((v) => [v.url, v]),
      ).values(),
    );
    if (!rows.length) return [name + " · No observations yet"];
    const dates = rows
      .map((v) => Date.parse(v.published || ""))
      .filter(Number.isFinite);
    const days = (Math.max(...dates) - Math.min(...dates)) / 86400000;
    const frequency =
      days > 0
        ? (((dates.length - 1) * 7) / days).toFixed(1) + " posts/week in sample"
        : "insufficient dates";
    const metric = ["views", "likes", "comments", "netVotes"].find((k) =>
      rows.some((v) => Number.isFinite(v.metrics[k])),
    );
    const best = metric
      ? rows
          .filter((v) => Number.isFinite(v.metrics[metric]))
          .sort((a, b) => b.metrics[metric]! - a.metrics[metric]!)
      : [];
    const formats = [...new Set(rows.map((v) => v.format).filter(Boolean))];
    const promo = best.find((v) =>
      /\b(sale|offer|save|discount|special|holiday|christmas|summer)\b|% off/i.test(
        v.title + " " + v.description,
      ),
    );
    const middle = Math.floor(best.length / 2);
    const median = metric
      ? (best[middle].metrics[metric]! +
          best[Math.floor((best.length - 1) / 2)].metrics[metric]!) /
        2
      : null;
    const gap = settings.topics?.find((t) =>
      rows.every((v) => !has(v.title + " " + v.description, t)),
    );
    return [
      name +
        " · " +
        rows.length +
        " observed · " +
        frequency +
        " · " +
        formats.join(", "),
      ...(metric
        ? [
            "Top by " +
              metric +
              " (" +
              best[0].metrics[metric] +
              ", median " +
              median +
              ") · " +
              best[0].title +
              " " +
              best[0].url,
          ]
        : ["No comparable engagement metrics"]),
      ...(promo
        ? ["Seasonal or offer signal, sales unverified · " + promo.url]
        : []),
      ...(gap ? ["Absent in sample · test an original angle on " + gap] : []),
    ];
  });
}
