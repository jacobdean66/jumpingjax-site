import { playFor, type Signal } from "./plays";

type Hit = { title: string; url: string; metric: string };
type Feed = {
  category: string;
  fallback: string;
  url: string;
  read: (body: string) => Hit[];
};
const fresh = (value: string, days: number) => {
  const age = Date.now() - Date.parse(value);
  if (!Number.isFinite(age) || age < -86400000 || age > days * 86400000)
    throw Error("Stale chart");
};
function text(value: string) {
  return value
    .replace(/&#(x?[\da-f]+);/gi, (_, code: string) =>
      String.fromCodePoint(
        code.startsWith("x") ? parseInt(code.slice(1), 16) : Number(code),
      ),
    )
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replace(/\s+/g, " ")
    .trim();
}
const music = "Music & dance",
  screen = "Movies & video",
  kids = "Books & podcasts",
  sports = "Sports",
  games = "Games & play";
function apple(
  chart: string,
  genre: string,
  category: string,
  fallback: string,
  label: string,
): Feed {
  return {
    category,
    fallback,
    url:
      "https://itunes.apple.com/us/rss/" +
      chart +
      "/limit=50/genre=" +
      genre +
      "/json",
    read(body) {
      const { feed } = JSON.parse(body);
      fresh(feed.updated.label, 3);
      return feed.entry.map(
        (
          r: { "im:name": { label: string }; id: { label: string } },
          i: number,
        ) => ({
          title: r["im:name"].label,
          url: r.id.label,
          metric: label + " #" + (i + 1),
        }),
      );
    },
  };
}
const feeds: Record<string, Feed> = {
  "Discover Greenwood": {
    category: "Local events",
    fallback: "festival",
    url: "https://discovergreenwood.com/wp-json/tribe/events/v1/events?per_page=50",
    read(body) {
      return JSON.parse(body).events.flatMap(
        (e: { title: string; url: string; utc_start_date: string }) => {
          const d = new Date(e.utc_start_date.replace(" ", "T") + "Z");
          if (!(
            d.getTime() >= Date.now() &&
            d.getTime() < Date.now() + 30 * 86400000
          ))
            return [];
          return [
            {
              title: e.title,
              url: e.url,
              metric:
                "Upcoming · " +
                d.toLocaleDateString("en-US", {
                  timeZone: "America/New_York",
                  month: "short",
                  day: "numeric",
                }),
            },
          ];
        },
      );
    },
  },
  BoardGameGeek: {
    category: games,
    fallback: "tabletop",
    url: "https://api.geekdo.com/api/hotness?domain=boardgame",
    read(body) {
      return JSON.parse(body).items.map(
        (v: { name: string; objectid: string }, i: number) => ({
          title: v.name,
          url: "https://boardgamegeek.com/boardgame/" + Number(v.objectid),
          metric: "Hot games #" + (i + 1),
        }),
      );
    },
  },
  "Apple Podcasts": apple(
    "toppodcasts",
    "1305",
    kids,
    "story",
    "US kids & family",
  ),
  Netflix: {
    category: screen,
    fallback: "cinema",
    url: "https://www.netflix.com/tudum/top10/united-states",
    read(body) {
      return body
        .split('"__typename":"Top10Data",')
        .slice(1)
        .flatMap((part) => {
          const info =
            part.split('"__typename":"Top10PulseVideo"')[1]?.slice(0, 2500) ||
            "";
          const title = info.match(/"title":"([^"]+)"/)?.[1];
          const id = part.match(/"videoId":(\d+)/)?.[1],
            rank = part.match(/"weeklyRank":(\d+)/)?.[1];
          if (
            !title ||
            !rank ||
            !id ||
            !part.startsWith('"weekEndDate"') ||
            !part.includes('"category":"MOVIES"') ||
            !/"maturityRating":"(G|PG)"/.test(info)
          )
            return [];
          fresh(part.match(/"weekEndDate":"([\d-]+)"/)?.[1] || "", 12);
          return [
            {
              title: title.replaceAll("\\'", "'"),
              url: "https://www.netflix.com/title/" + id,
              metric: "US weekly movies #" + rank,
            },
          ];
        });
    },
  },
  NHL: {
    category: sports,
    fallback: "team",
    url: "https://api-web.nhle.com/v1/standings/",
    read(body) {
      const data = JSON.parse(body);
      fresh(data.standingsDateTimeUtc || data.standings[0].date, 4);
      return data.standings.map(
        (v: {
          teamName: { default: string };
          leagueSequence: number;
          points: number;
        }) => ({
          title: v.teamName.default,
          url: "https://www.nhl.com/standings/",
          metric: "League #" + v.leagueSequence + " · " + v.points + " points",
        }),
      );
    },
  },
  "Apple Music": {
    category: music,
    fallback: "rhythm",
    url: "https://rss.marketingtools.apple.com/api/v2/us/music/most-played/50/songs.json",
    read(body) {
      const { feed } = JSON.parse(body);
      fresh(feed.updated, 3);
      return feed.results.flatMap(
        (
          v: {
            name: string;
            artistName: string;
            url: string;
            contentAdvisoryRating?: string;
          },
          i: number,
        ) =>
          v.contentAdvisoryRating
            ? []
            : [
                {
                  title: v.name + " · " + v.artistName,
                  url: v.url,
                  metric: "US most played #" + (i + 1),
                },
              ],
      );
    },
  },
  Wikipedia: {
    category: "Pop culture",
    fallback: "cinema",
    url: "https://api.wikimedia.org/feed/v1/wikipedia/en/featured/",
    read(body) {
      const { mostread } = JSON.parse(body);
      fresh(mostread.date, 5);
      return mostread.articles
        .filter((a: { description: string }) =>
          /\b(film|tournament|animated|television series|video game|musical|sports event)\b/i.test(
            a.description,
          ),
        )
        .map(
          (v: { normalizedtitle: string; title: string; views: number }) => ({
            title: v.normalizedtitle,
            url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(v.title),
            metric: v.views.toLocaleString("en-US") + " daily views",
          }),
        );
    },
  },
  "AP college basketball": {
    category: sports,
    fallback: "hoops",
    url: "https://ncaa-api.henrygd.me/rankings/basketball-men/d1/associated-press",
    read(body) {
      const data = JSON.parse(body);
      fresh(data.updated.replace(/^Through Games /i, "").replace(".", ""), 14);
      return data.data.map(
        (v: { SCHOOL: string; RANK: string; RECORD: string }) => ({
          title: v.SCHOOL.replace(/ \(\d+\)$/, ""),
          url: "https://www.ncaa.com/rankings/basketball-men/d1/associated-press",
          metric: "AP #" + v.RANK + " · " + v.RECORD,
        }),
      );
    },
  },
  "Apple TV": apple("topmovies", "4410", screen, "cinema", "US family movies"),
  "Spotify via Kworb": {
    category: music,
    fallback: "rhythm",
    url: "https://kworb.net/spotify/country/us_daily.html",
    read(body) {
      fresh(
        body
          .match(/United States - (\d{4}\/\d\d\/\d\d)/)?.[1]
          ?.replaceAll("/", "-") || "",
        4,
      );
      return [
        ...body.matchAll(
          /<td class="np">(\d+)<\/td>\s*<td[^>]*>[^<]*<\/td>\s*<td class="text mp"><div><a [^>]+>([^<]+)<\/a> - <a href="\.\.\/track\/(\w+)\.html">([^<]+)/g,
        ),
      ].map(([, rank, artist, id, title]) => ({
        title: title + " · " + artist,
        url: "https://open.spotify.com/track/" + id,
        metric: "US daily #" + rank,
      }));
    },
  },
  "Apple Books": apple(
    "toppaidebooks",
    "11086",
    kids,
    "story",
    "US paid kids’ books",
  ),
  Billboard: {
    category: music,
    fallback: "rhythm",
    url: "https://www.billboard.com/charts/hot-100/",
    read(body) {
      const date = body.match(/Week of (\w+ \d+, \d{4})/)?.[1] || "";
      fresh(new Date(Date.parse(date) - 5 * 86400000).toISOString(), 16);
      return [
        ...body.matchAll(
          /<h3[^>]*id="title-of-a-story"[^>]*u-max-width-397[^>]*>\s*([^<]+)/g,
        ),
      ].map((m, i) => ({
        title: m[1],
        url: "https://www.billboard.com/charts/hot-100/",
        metric: "Hot 100 #" + (i + 1),
      }));
    },
  },
  Deezer: {
    category: music,
    fallback: "rhythm",
    url: "https://api.deezer.com/chart/0/tracks?limit=50",
    read(body) {
      return JSON.parse(body).data.flatMap(
        (
          v: {
            title: string;
            artist: { name: string };
            link: string;
            explicit_lyrics: boolean;
          },
          i: number,
        ) =>
          v.explicit_lyrics
            ? []
            : [
                {
                  title: v.title + " · " + v.artist.name,
                  url: v.link,
                  metric: "Tracks #" + (i + 1),
                },
              ],
      );
    },
  },
  Shazam: {
    category: music,
    fallback: "rhythm",
    url: "https://www.shazam.com/charts/top-200/united-states",
    read(body) {
      return [
        ...body.matchAll(
          /aria-label="([^"]*)" href="(\/song\/[^"]+)"[^>]*>[^<]+/g,
        ),
      ].map((m, i) => ({
        title: m[1],
        url: "https://www.shazam.com" + m[2],
        metric: "US Top 200 #" + (i + 1),
      }));
    },
  },
  "Kworb video": {
    category: screen,
    fallback: "cinema",
    url: "https://kworb.net/youtube/trending/us.html",
    read(body) {
      fresh(body.match(/United States \| (\d{4}-\d\d-\d\d)/)?.[1] || "", 3);
      return [
        ...body.matchAll(
          /<tr[^>]*><td>(\d+)<\/td><td>[^<]*<\/td><td[^>]*><div><a href="https:\/\/youtu.be\/([\w-]{11})"[^>]*>([^<]+)/g,
        ),
      ].map(([, rank, id, title]) => ({
        title,
        url: "https://www.youtube.com/watch?v=" + id,
        metric: "US trending #" + rank,
      }));
    },
  },
};
export function chartSources() {
  return Object.fromEntries(
    Object.entries(feeds).map(([source, feed]) => [
      source,
      async () => {
        const suffix =
          source === "NHL"
            ? new Date(Date.now() - 86400000).toISOString().slice(0, 10)
            : source === "Wikipedia"
              ? new Date(Date.now() - 86400000)
                  .toISOString()
                  .slice(0, 10)
                  .replaceAll("-", "/")
              : "";
        const r = await fetch(feed.url + suffix, {
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
        });
        if (!r.ok) throw Error();
        const hits = feed.read(await r.text());
        if (!hits.length) throw Error();
        const rows: Signal[] = [];
        for (const h of hits) {
          const title = text(h.title);
          const key = playFor(title, feed.fallback);
          if (
            !key ||
            !title ||
            title.length > 95 ||
            !URL.canParse(h.url) ||
            !h.url.startsWith("https://") ||
            /\b(explicit|nude|sexy|fuck|shit|bitch|ass|drugs?|porn|whiskey|beer|wine|drunk|weed|vodka|slut|rape|suicide|dead|violent|terror|psychopath|zombie|knife|satan|guns?|strip club)\b/i.test(
              title,
            )
          )
            continue;
          rows.push({ ...h, title, key, source, category: feed.category });
          if (rows.length === 5) break;
        }
        return rows;
      },
    ]),
  );
}
