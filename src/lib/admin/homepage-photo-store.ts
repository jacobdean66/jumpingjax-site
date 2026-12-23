import "server-only";
import { randomUUID, createHash } from "node:crypto";
import sharp from "sharp";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  HOMEPAGE_PHOTO_MANIFEST, HOMEPAGE_PHOTO_SCHEDULE_MANIFEST, MAX_HOMEPAGE_PHOTO_BYTES, activeHomepagePhoto,
  parseHomepagePhotoSetting, photoObjectPath, validPhotoDate, isMissingHomepagePhoto,
  resolveHomepagePlan, MAX_SCHEDULED_HOMEPAGE_PHOTOS,
  type HomepagePhoto, type HomepagePhotoSetting, type HomepagePhotoPlan,
} from "@/lib/homepage-photo";
import { easternDate } from "@/lib/holiday-hours";

const BUCKET = "site-settings";

export async function loadHomepagePhoto(): Promise<HomepagePhotoSetting> {
  try {
    const storage = createServiceRoleClient().storage.from(BUCKET);
    const plan = await storage.download(HOMEPAGE_PHOTO_SCHEDULE_MANIFEST);
    if (!plan.error && plan.data) return parseHomepagePhotoSetting(JSON.parse(await plan.data.text()));
    if (!isMissingHomepagePhoto(plan.error)) return { kind: "unavailable" };
    // Keep the original file untouched. On rollback the prior release still
    // sees its original photo, and a later re-upgrade recovers the schedule.
    const legacy = await storage.download(HOMEPAGE_PHOTO_MANIFEST);
    if (legacy.error || !legacy.data) {
      return isMissingHomepagePhoto(legacy.error) ? { kind: "default" } : { kind: "unavailable" };
    }
    return parseHomepagePhotoSetting(JSON.parse(await legacy.data.text()));
  } catch { return { kind: "unavailable" }; }
}

async function privateStorage() {
  const storage = createServiceRoleClient().storage;
  const result = await storage.getBucket(BUCKET);
  if (result.error || result.data?.public !== false) throw new Error("Private website settings storage is unavailable.");
  return storage.from(BUCKET);
}

export async function normalizeHomepagePhoto(file: File) {
  const invalid = () => new Error("Choose a valid JPG, PNG or WebP photo up to 3 MB.");
  if (!file.size || file.size > MAX_HOMEPAGE_PHOTO_BYTES) throw invalid();
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if (!["jpeg","png","webp"].includes(meta.format ?? "") || (meta.pages ?? 1) !== 1) throw invalid();
    const normalized = await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 86 }).toBuffer({ resolveWithObject: true });
    if (normalized.data.length > MAX_HOMEPAGE_PHOTO_BYTES) throw invalid();
    return normalized;
  } catch { throw invalid(); }
}

export function homepagePhotoRevision(setting: HomepagePhotoSetting) {
  return createHash("sha256").update(JSON.stringify(setting)).digest("hex");
}
async function loadForEdit(expected?: string) {
  const setting = await loadHomepagePhoto();
  const plan = resolveHomepagePlan(setting);
  if (!plan) throw new Error("Photo storage is unavailable. Refresh and try again.");
  const revision = homepagePhotoRevision(setting);
  if (expected !== undefined && expected !== revision) throw new Error("Homepage photos changed. Refresh before saving.");
  return { setting, plan, revision };
}
function checkEnd(value: string, min: string) {
  if (!value) return null;
  if (!validPhotoDate(value) || value < min) throw new Error("Show through must be on or after the start date.");
  return value;
}
async function savePlan(plan: HomepagePhotoPlan, expected: string) {
  await loadForEdit(expected);
  const storage = await privateStorage();
  const saved = await storage.upload(HOMEPAGE_PHOTO_SCHEDULE_MANIFEST, Buffer.from(JSON.stringify(plan)), { contentType: "application/json", upsert: true });
  if (saved.error) throw new Error("Homepage photos could not be saved. Refresh and try again.");
  const confirmed = await loadHomepagePhoto();
  if (homepagePhotoRevision(confirmed) !== homepagePhotoRevision(plan)) throw new Error("Photo change could not be confirmed. Refresh and check the homepage.");
}

export async function uploadHomepagePhoto(file: File, description: string, endDate: string, startDate = "", expected?: string) {
  const today = easternDate(new Date());
  const startsOn = startDate || today;
  if (!validPhotoDate(startsOn) || startsOn < today) throw new Error("Choose today or a future start date.");
  const expiresOn = checkEnd(endDate, startsOn);
  const {plan, revision} = await loadForEdit(expected);
  if (startsOn > today && (plan.scheduled.length >= MAX_SCHEDULED_HOMEPAGE_PHOTOS ||
    plan.scheduled.some(item => item.startsOn === startsOn))) throw new Error("Choose a different start date or remove an existing scheduled photo.");
  const image = await normalizeHomepagePhoto(file);
  const row: HomepagePhoto = {
    kind: "custom", id: randomUUID(), alt: description.trim().slice(0, 180) || "Jumping Jax homepage announcement",
    width: image.info.width, height: image.info.height, expiresOn,
  };
  const storage = await privateStorage();
  const uploaded = await storage.upload(photoObjectPath(row.id), image.data, { contentType: "image/jpeg", upsert: false });
  if (uploaded.error) throw new Error("The photo could not be uploaded. The existing photo was not replaced.");
  if (startsOn > today) {
    plan.scheduled.push({startsOn, photo: row});
    plan.scheduled.sort((a,b) => a.startsOn.localeCompare(b.startsOn));
  } else plan.current = row;
  await savePlan(plan, revision);
  return startsOn > today ? "scheduled" : "published";
}
export async function updateHomepagePhotoEnd(id: string, endDate: string, expected: string) {
  const {setting, plan, revision} = await loadForEdit(expected);
  if (activeHomepagePhoto(setting)?.id !== id || plan.current.kind === "removed") throw new Error("The current photo has changed. Refresh before saving.");
  plan.current = {...plan.current, expiresOn: checkEnd(endDate, easternDate(new Date()))};
  await savePlan(plan, revision);
}
export async function removeHomepagePhoto(expected?: string, id?: string) {
  const {setting, plan, revision} = await loadForEdit(expected);
  if (id !== undefined && activeHomepagePhoto(setting)?.id !== id) throw new Error("The current photo has changed. Refresh before removing.");
  plan.current = {kind: "removed"};
  await savePlan(plan, revision);
}
export async function cancelScheduledHomepagePhoto(id: string, expected: string) {
  const {plan, revision} = await loadForEdit(expected);
  if (!plan.scheduled.some(item => item.photo.id === id)) throw new Error("That scheduled photo has changed. Refresh and try again.");
  plan.scheduled = plan.scheduled.filter(item => item.photo.id !== id);
  await savePlan(plan, revision);
}
export async function updateScheduledHomepagePhoto(id: string, startDate: string, endDate: string, expected: string) {
  const {plan, revision} = await loadForEdit(expected);
  const item = plan.scheduled.find(item => item.photo.id === id);
  if (!item) throw new Error("That scheduled photo has changed. Refresh and try again.");
  if (!validPhotoDate(startDate) || startDate <= easternDate(new Date())) throw new Error("Choose a future start date.");
  if (plan.scheduled.some(other => other.photo.id !== id && other.startsOn === startDate)) throw new Error("Another photo is already scheduled for that day.");
  item.startsOn = startDate; item.photo = {...item.photo, expiresOn: checkEnd(endDate, startDate)};
  plan.scheduled.sort((a,b) => a.startsOn.localeCompare(b.startsOn));
  await savePlan(plan, revision);
}
export async function getPublicHomepagePhoto(version: string | null, clock = () => new Date()) {
  const setting = await loadHomepagePhoto();
  const active = activeHomepagePhoto(setting, clock());
  if (!active || active.id === "default" || active.id !== version) return null;
  const { data, error } = await createServiceRoleClient().storage.from(BUCKET).download(photoObjectPath(active.id));
  if (error || !data) return null;
  const current = activeHomepagePhoto(await loadHomepagePhoto(), clock());
  return current?.id === active.id ? data : null;
}
// Authenticated owner preview of only currently registered photos; never
// serve a pending photo through the public route before its start date.
export async function getOwnerHomepagePhoto(id: string | null) {
  const plan = resolveHomepagePlan(await loadHomepagePhoto());
  if (!plan || !id || ![...(plan.current.kind === "custom" ? [plan.current.id] : []),
    ...plan.scheduled.map(item => item.photo.id)].includes(id)) return null;
  const {data,error} = await createServiceRoleClient().storage.from(BUCKET).download(photoObjectPath(id));
  return error ? null : data;
}
