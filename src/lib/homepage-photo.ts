import { easternDate, HOLIDAY_START, HOLIDAY_END } from "./holiday-hours";

export const MAX_HOMEPAGE_PHOTO_BYTES = 3 * 1024 * 1024;
export const MAX_SCHEDULED_HOMEPAGE_PHOTOS = 24;
export const HOMEPAGE_PHOTO_MANIFEST = "homepage-photo/current.json"; // legacy, retained for rollback
export const HOMEPAGE_PHOTO_SCHEDULE_MANIFEST = "homepage-photo/schedule.json";
export const HOMEPAGE_PHOTO_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export type HomepagePhoto = {
  kind: "custom"; id: string; alt: string; width: number; height: number; expiresOn: string | null;
};
export type CurrentHomepagePhoto = HomepagePhoto | { kind: "default"; expiresOn?: string | null } | { kind: "removed" };
export type ScheduledHomepagePhoto = { startsOn: string; photo: HomepagePhoto };
export type HomepagePhotoPlan = { kind: "schedule"; current: CurrentHomepagePhoto; scheduled: ScheduledHomepagePhoto[] };
export type HomepagePhotoSetting = CurrentHomepagePhoto | HomepagePhotoPlan | { kind: "unavailable" };

export function validPhotoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function validEnd(value: unknown): value is string | null {
  return value === null || (typeof value === "string" && validPhotoDate(value));
}
function parseCurrent(value: unknown): CurrentHomepagePhoto | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Omit<Partial<HomepagePhoto>, "kind"> & { kind?: unknown };
  if (row.kind === "removed") return { kind: "removed" };
  if (row.kind === "default") return row.expiresOn === undefined ? { kind: "default" } :
    validEnd(row.expiresOn) ? { kind: "default", expiresOn: row.expiresOn } : null;
  if (row.kind !== "custom" || typeof row.id !== "string" || !HOMEPAGE_PHOTO_UUID.test(row.id) ||
    typeof row.alt !== "string" || !row.alt.trim() || row.alt.length > 180 ||
    typeof row.width !== "number" || !Number.isInteger(row.width) || row.width < 1 || row.width > 1600 ||
    typeof row.height !== "number" || !Number.isInteger(row.height) || row.height < 1 || row.height > 1600 ||
    !validEnd(row.expiresOn)) return null;
  return { kind: "custom", id: row.id, alt: row.alt, width: row.width, height: row.height, expiresOn: row.expiresOn };
}
export function parseHomepagePhotoSetting(value: unknown): HomepagePhotoSetting {
  if (!value || typeof value !== "object") return { kind: "unavailable" };
  const row = value as { kind?: unknown; current?: unknown; scheduled?: unknown };
  if (row.kind !== "schedule") return parseCurrent(value) ?? { kind: "unavailable" };
  const current = parseCurrent(row.current);
  if (!current || !Array.isArray(row.scheduled) || row.scheduled.length > MAX_SCHEDULED_HOMEPAGE_PHOTOS) return { kind: "unavailable" };
  const dates = new Set<string>();
  const ids = new Set<string>(current.kind === "custom" ? [current.id] : []);
  const scheduled: ScheduledHomepagePhoto[] = [];
  for (const item of row.scheduled) {
    const photo = parseCurrent(item?.photo);
    const startsOn = item?.startsOn;
    if (!photo || photo.kind !== "custom" || typeof startsOn !== "string" || !validPhotoDate(startsOn) ||
      (photo.expiresOn && photo.expiresOn < startsOn) || dates.has(startsOn) || ids.has(photo.id))
      return { kind: "unavailable" };
    dates.add(startsOn); ids.add(photo.id); scheduled.push({ startsOn, photo });
  }
  return { kind: "schedule", current, scheduled: scheduled.sort((a,b) => a.startsOn.localeCompare(b.startsOn)) };
}

export function isMissingHomepagePhoto(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const result = error as { status?: unknown; statusCode?: unknown; message?: unknown };
  return Number(result.status) === 404 || Number(result.statusCode) === 404 ||
    (typeof result.message === "string" && /^object not found\.?$/i.test(result.message.trim()));
}
export function photoObjectPath(id: string) {
  if (!HOMEPAGE_PHOTO_UUID.test(id)) throw new Error("Invalid homepage photo identifier.");
  return `homepage-photo/${id}.jpg`;
}

// Resolve by Greenwood local dates. Once a queued photo starts, it replaces
// the preceding photo even after its own expiry (no older flyer reappears).
export function resolveHomepagePlan(setting: HomepagePhotoSetting, now = new Date()): HomepagePhotoPlan | null {
  if (setting.kind === "unavailable") return null;
  if (setting.kind !== "schedule") return { kind: "schedule", current: setting, scheduled: [] };
  const today = easternDate(now);
  const started = setting.scheduled.filter(item => item.startsOn <= today).at(-1);
  return { kind: "schedule", current: started?.photo ?? setting.current,
    scheduled: setting.scheduled.filter(item => item.startsOn > today) };
}
export function activeHomepagePhoto(setting: HomepagePhotoSetting, now = new Date()) {
  const current = resolveHomepagePlan(setting, now)?.current;
  const day = easternDate(now);
  if (current?.kind === "default") {
    const expiresOn = current.expiresOn === undefined ? HOLIDAY_END : current.expiresOn;
    if (day < HOLIDAY_START || (expiresOn && day > expiresOn)) return null;
    return { id: "default", src: "/marketing/holiday-hours-2026-2027.jpg",
      alt: "Jumping Jax Holiday Hours flyer, December 21, 2026 through January 4, 2027. Full accessible schedule below.",
      width: 504, height: 628, expiresOn };
  }
  if (current?.kind !== "custom" || (current.expiresOn && day > current.expiresOn)) return null;
  return { id: current.id, src: `/api/homepage-photo?v=${current.id}`, alt: current.alt, width: current.width, height: current.height, expiresOn: current.expiresOn };
}
