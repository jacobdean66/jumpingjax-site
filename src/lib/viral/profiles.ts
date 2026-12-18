export function profileLink(value: string) {
  const match =
    /^(?:https?:\/\/)?(?:www\.)?(instagram|facebook|youtube|reddit|dailymotion)\.com\/((?:channel\/|user\/|u\/)?@?[\w.-]{1,80})\/?$/i.exec(
      value,
    );
  if (!match)
    return /^@?[\w.-]{1,80}$/.test(value)
      ? {
          url: "https://www.youtube.com/@" + value.replace(/^@/, ""),
          frame: "",
          platform: "youtube",
        }
      : undefined;
  const platform = match[1].toLowerCase(),
    name = match[2];
  const url = "https://www." + platform + ".com/" + name;
  return {
    platform,
    url,
    frame:
      platform === "instagram"
        ? url + "/embed/"
        : platform === "facebook"
          ? "https://www.facebook.com/plugins/page.php?href=" +
            encodeURIComponent(url) +
            "&tabs=timeline&adapt_container_width=true&small_header=true&hide_cover=true&show_facepile=false&height=520"
          : "",
  };
}
export function postLink(account: string, raw: string) {
  const platform = profileLink(account)?.platform;
  if (!platform || !URL.canParse(raw)) return;
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.hostname.replace(/^(www|m)\./, "") !== platform + ".com"
  )
    return;
  if (
    platform === "instagram" &&
    !/^\/(?:[\w.]+\/)?(?:p|reels?|tv)\/[\w-]+\/?$/.test(u.pathname)
  )
    return;
  if (
    platform === "facebook" &&
    !/\/(posts|videos|reel|share|watch|photo|permalink\.php|story\.php|photo\.php)(\/|$)/.test(
      u.pathname,
    )
  )
    return;
  for (const k of Array.from(u.searchParams.keys()))
    if (!["id", "fbid", "story_fbid", "v"].includes(k))
      u.searchParams.delete(k);
  u.hash = "";
  return { url: u.href, platform };
}
