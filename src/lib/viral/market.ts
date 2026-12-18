import extras from "./extra-profiles.json";
import seeds from "./market.json";

export type Business = (typeof seeds)[number] & {
  notes?: string;
  pinned?: boolean;
  hidden?: boolean;
  updated?: string;
};

export function directory(changes: Business[] = []) {
  const businesses = new Map<string, Business>(seeds.map((r) => [r.id, r]));
  for (const row of changes) businesses.set(row.id, row);
  return [...businesses.values()];
}

export function updateDirectory(changes: Business[] = [], input: Business) {
  function clean(value: unknown, length = 150) {
    return typeof value === "string" ? value.trim().slice(0, length) : "";
  }
  const id = clean(input.id, 40);
  const city = clean(input.city);
  const name = clean(input.name);
  const miles = Number(input.miles);
  const url = clean(input.url, 500);
  const social = clean(input.social);
  const phone = clean(input.phone, 30);
  if (
    !/^[\w-]+$/.test(id) ||
    !name ||
    !city ||
    !Number.isInteger(miles) ||
    miles < 0 ||
    miles > 100
  )
    throw Error("Entry needs a name, city and distance within 100 miles.");
  if (
    url &&
    (!URL.canParse(url) ||
      !/^https:\/\//i.test(url) ||
      new URL(url).username ||
      new URL(url).password)
  )
    throw Error("Entry needs a secure https website link.");
  if (
    social &&
    !/^https:\/\/(www\.)?(instagram|facebook|youtube|reddit|dailymotion)\.com\/(channel\/|user\/|u\/)?@?[\w.-]{1,80}\/?$/i.test(
      social,
    )
  )
    throw Error(
      "Entry needs a direct social profile URL without tracking parameters.",
    );
  if (phone && !/^[+\d ().-]+$/.test(phone))
    throw Error("Entry needs a valid phone number.");
  const others = changes.filter((r) => r.id !== id);
  if (others.length >= 150) throw Error("Entry limit reached.");
  return [
    ...others,
    {
      id,
      name,
      city,
      miles,
      url,
      social,
      phone,
      price: clean(input.price),
      services: clean(input.services, 250),
      notes: clean(input.notes, 800),
      pinned: !!input.pinned,
      hidden: !!input.hidden,
      updated: new Date().toISOString(),
    },
  ];
}

export function businessProfiles(changes: Business[] = []) {
  return directory(changes)
    .filter((b) => !b.hidden)
    .map((b) => {
      const other = (extras as Record<string, string[]>)[b.id] || [];
      const primary = b.social;
      const urls = [...new Set([primary, ...other].filter(Boolean))];
      return { name: b.name, urls };
    })
    .filter((b) => b.urls.length);
}
