import { postLink } from "./profiles";
export const week = 7 * 86400000;
export type Activity = {
  account: string;
  url: string;
  published: string;
  title: string;
  views?: number;
  likes?: number;
  comments?: number;
};
export type Snapshot = {
  checked: string;
  posts: Activity[];
  coverage: Record<string, string>;
};
export function recent(posts: Activity[], now: number) {
  const unique = new Map<string, Activity>();
  for (const p of posts) {
    const time = Date.parse(p.published);
    const link = postLink(p.account, p.url);
    if (!link || !Number.isFinite(time) || time < now - week || time > now)
      continue;
    const url = link.url.replace(
      /youtube\.com\/shorts\/([\w-]+)/,
      "youtube.com/watch?v=$1",
    );
    if (!unique.has(url)) unique.set(url, p);
  }
  return [...unique.values()].sort(
    (a, b) => Date.parse(b.published) - Date.parse(a.published),
  );
}
export function uploads(xml: string, account: string, channel: string) {
  if (!xml.includes("<feed ") || !xml.includes("/channel/" + channel))
    throw Error();
  return xml
    .split("<entry>")
    .slice(1)
    .flatMap((entry) => {
      const value = (tag: string) =>
        entry.split("<" + tag + ">")[1]?.split("</" + tag + ">")[0] || "";
      const id = value("yt:videoId");
      if (!/^[\w-]{11}$/.test(id) || value("yt:channelId") !== channel)
        return [];
      const views = entry.match(/<media:statistics views="(\d+)"/)?.[1];
      return [
        {
          account,
          title: value("title")
            .replaceAll("&amp;", "&")
            .replaceAll("&quot;", '"')
            .replaceAll("&#39;", "'")
            .slice(0, 320),
          published: value("published"),
          url: "https://www.youtube.com/watch?v=" + id,
          views: views ? Number(views) : undefined,
        },
      ];
    });
}
