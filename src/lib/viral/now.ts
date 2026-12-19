import { chartSources } from "./charts";
import { playFor, type Signal, type Snapshot } from "./plays";
import { trends } from "./sources";
type Candidate = Omit<Signal, "key"> & { key?: string };
async function json(url: string) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(7000),
    redirect: "error",
    cache: "no-store",
  });
  if (!r.ok) throw Error();
  return r.json();
}
async function games(): Promise<Candidate[]> {
  const data = await json(
    "https://apis.roblox.com/explore-api/v1/get-sorts?device=computer&country=US&sessionId=" +
      crypto.randomUUID(),
  );
  const out: Candidate[] = [];
  for (const chart of data.sorts) {
    const name = (
      {
        "top-trending": "Trending",
        "up-and-coming": "Rising",
        "top-playing-now": "Playing now",
      } as Record<string, string>
    )[chart.sortId];
    if (typeof name !== "string") continue;
    for (const [i, g] of chart.games.entries()) {
      if (
        !["minimal", "mild"].includes(g.contentMaturity) ||
        g.isSponsored ||
        !Number.isSafeInteger(g.rootPlaceId)
      )
        continue;
      out.push({
        title: g.name,
        url: "https://www.roblox.com/games/" + g.rootPlaceId,
        source: "Roblox",
        metric: name + " #" + (i + 1),
      });
    }
  }
  return out;
}
async function apps(): Promise<Candidate[]> {
  const { feed } = await json(
    "https://itunes.apple.com/us/rss/topfreeapplications/limit=100/genre=6014/json",
  );
  if (!recent(feed.updated.label, 2)) throw Error();
  return feed.entry.flatMap(
    (
      e: {
        "im:name": { label: string };
        id: { attributes: { "im:id": string } };
      },
      i: number,
    ) => {
      const id = e.id.attributes["im:id"];
      return /^\d+$/.test(id)
        ? [
            {
              title: e["im:name"].label,
              url: "https://apps.apple.com/us/app/id" + id,
              source: "App Store",
              metric: "US free games #" + (i + 1),
            },
          ]
        : [];
    },
  );
}
function recent(d: string | null, days: number) {
  const age = Date.now() - Date.parse(d || "");
  return age >= -3600000 && age < 86400000 * days;
}
async function videos(key: string): Promise<Candidate[]> {
  const { items } = await json(
    "https://www.googleapis.com/youtube/v3/videos?chart=mostPopular&regionCode=US&part=snippet&maxResults=50&key=" +
      encodeURIComponent(key),
  );
  return items.flatMap(
    (
      e: { id: string; snippet: { publishedAt: string; title: string } },
      i: number,
    ) =>
      recent(e.snippet.publishedAt, 7) && /^[\w-]{11}$/.test(e.id)
        ? [
            {
              title: e.snippet.title,
              url: "https://www.youtube.com/watch?v=" + e.id,
              source: "YouTube",
              metric: "US popular #" + (i + 1),
            },
          ]
        : [],
  );
}
async function searches(): Promise<Candidate[]> {
  return (await trends())
    .filter((e) => recent(e.published, 2))
    .map((e) => ({
      title: e.title,
      url: e.url,
      source: "Google Trends",
      metric: e.metrics.searchFloor
        ? e.metrics.searchFloor.toLocaleString("en-US") + "+ US searches"
        : "US searches",
    }));
}
export function mix(groups: Candidate[][]) {
  const signals: Signal[] = [];
  const used = new Set<string>();
  const queues = groups.map((group) =>
    group.map((row) => ({ ...row, key: row.key || playFor(row.title) })),
  );
  while (queues.some((q) => q.length)) {
    for (const q of queues) {
      while (q.length) {
        const row = q.shift()!;
        const identity = row.category
          ? row.source + "|" + row.title.toLowerCase()
          : row.key;
        if (
          !identity ||
          !row.key ||
          used.has(identity) ||
          !row.title.trim() ||
          row.title.length > 95
        )
          continue;
        used.add(identity);
        signals.push({ ...row, key: row.key });
        break;
      }
    }
  }
  return signals;
}
export async function trendList(): Promise<Snapshot> {
  let key = "";
  try {
    key = JSON.parse(process.env.VIRAL_CONNECTIONS || "{}").youtubeKey;
  } catch {}
  const sources: Record<string, () => Promise<Candidate[]>> = {
    Roblox: games,
    "Google Trends": searches,
    ...(key ? { YouTube: () => videos(key) } : {}),
    "App Store": apps,
    ...chartSources(),
  };
  const unavailable: string[] = [];
  const groups = await Promise.all(
    Object.entries(sources).map(async ([name, read]) => {
      try {
        return await read();
      } catch {
        unavailable.push(name);
        return [];
      }
    }),
  );
  return {
    checked: new Date().toISOString(),
    signals: mix(groups),
    unavailable,
  };
}
