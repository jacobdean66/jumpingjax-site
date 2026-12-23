import { easternDate, holidayHoursActive, HOLIDAY_END } from "./holiday-hours";

export const MAX_HOMEPAGE_PHOTO_BYTES = 3 * 1024 * 1024;
export const HOMEPAGE_PHOTO_MANIFEST = "homepage-photo/current.json";
export const HOMEPAGE_PHOTO_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export type HomepagePhoto = {
  kind: "custom"; id: string; alt: string; width: number; height: number; expiresOn: string | null;
};
export type HomepagePhotoSetting = HomepagePhoto | { kind: "default" | "removed" | "unavailable" };

export function validPhotoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseHomepagePhotoSetting(value: unknown): HomepagePhotoSetting {
  if (!value || typeof value !== "object") return { kind: "unavailable" };
  const row = value as Omit<Partial<HomepagePhoto>, "kind"> & { kind?: unknown };
  if (row.kind === "removed") return { kind: "removed" };
  if (row.kind !== "custom" || typeof row.id !== "string" || !HOMEPAGE_PHOTO_UUID.test(row.id) ||
    typeof row.alt !== "string" || !row.alt.trim() || row.alt.length > 180 ||
    typeof row.width !== "number" || !Number.isInteger(row.width) || row.width < 1 || row.width > 1600 ||
    typeof row.height !== "number" || !Number.isInteger(row.height) || row.height < 1 || row.height > 1600 ||
    (row.expiresOn !== null && (typeof row.expiresOn !== "string" || !validPhotoDate(row.expiresOn)))) {
    return { kind: "unavailable" };
  }
  return { kind: "custom", id: row.id, alt: row.alt, width: row.width, height: row.height, expiresOn: row.expiresOn };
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

export function activeHomepagePhoto(setting: HomepagePhotoSetting, now = new Date()) {
  if (setting.kind === "default" && holidayHoursActive(now)) return {
    src: "/marketing/holiday-hours-2026-2027.jpg",
    alt: "Jumping Jax Holiday Hours flyer, December 21, 2026 through January 4, 2027. Full accessible schedule below.",
    width: 504, height: 628, expiresOn: HOLIDAY_END,
  };
  if (setting.kind !== "custom" || (setting.expiresOn && easternDate(now) > setting.expiresOn)) return null;
  return { src: `/api/homepage-photo?v=${setting.id}`, alt: setting.alt, width: setting.width, height: setting.height, expiresOn: setting.expiresOn };
}
