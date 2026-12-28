export type SocialSource = "facebook" | "instagram";
export type SocialLink = { code: string; source: SocialSource };
export type DirectSocialLink = SocialLink & { notice: "direct-v1"; consent: true };

type Preferences = { doNotTrack?: string | null; globalPrivacyControl?: boolean };

function link(code: unknown, source: unknown): SocialLink | null {
  if (typeof code !== "string" || code.length !== 23 || !/^sm-[a-f0-9]{20}$/.test(code)) return null;
  if (source !== "facebook" && source !== "instagram") return null;
  return { code, source };
}

export function readLink(href: string, preferences: Preferences, enabled: boolean): SocialLink | null {
  if (!enabled || preferences.doNotTrack === "1" || preferences.globalPrivacyControl === true) return null;
  try {
    const url = new URL(href);
    if (url.origin !== "https://jumpingjaxllc.com" || url.username || url.password) return null;
    const params = url.searchParams;
    const booking = /^\/booking\/?$/.test(url.pathname) && !params.has("rental");
    const detail = /^\/rentals\/(?:bounce-houses|combos|inflatable-games|obstacle-courses|slides|water-slides|foam-parties|accessories|yard-games)\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(url.pathname);
    if (!booking && !detail) return null;
    for (const key of ["utm_source", "utm_campaign", "utm_medium"]) {
      if (!params.has(key) || [...params.keys()].filter(k => k.toLowerCase() === key).length !== 1) return null;
    }
    return params.get("utm_medium") === "social" ? link(params.get("utm_campaign"), params.get("utm_source")) : null;
  } catch { return null; }
}

export function browserLink(isolated: boolean) {
  if (isolated || process.env.NEXT_PUBLIC_JJX_DIRECT_SOCIAL !== "1" || typeof window === "undefined") return null;
  return readLink(window.location.href, window.navigator, true);
}

export function socialPayload(choice: SocialLink | null, current: SocialLink | null, approved: boolean) {
  if (!approved || !choice || !current || choice.code !== current.code || choice.source !== current.source) return {};
  return { social_link: { code: current.code, source: current.source, notice: "direct-v1", consent: true } };
}

export function validatedLink(value: unknown, headers: Headers, enabled: boolean): DirectSocialLink | null {
  if (!enabled || headers.get("origin") !== "https://jumpingjaxllc.com" ||
      ["dnt", "sec-gpc"].some(k => headers.has(k) && headers.get(k) !== "0")) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (Object.keys(row).sort().join(",") !== "code,consent,notice,source" || row.consent !== true || row.notice !== "direct-v1") return null;
  const pair = link(row.code, row.source);
  return pair ? { ...pair, notice: "direct-v1", consent: true } : null;
}
