import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  HOMEPAGE_PHOTO_MANIFEST, MAX_HOMEPAGE_PHOTO_BYTES, activeHomepagePhoto,
  parseHomepagePhotoSetting, photoObjectPath, validPhotoDate, isMissingHomepagePhoto,
  type HomepagePhoto, type HomepagePhotoSetting,
} from "@/lib/homepage-photo";
import { easternDate } from "@/lib/holiday-hours";

const BUCKET = "site-settings";

export async function loadHomepagePhoto(): Promise<HomepagePhotoSetting> {
  try {
    const storage = createServiceRoleClient().storage.from(BUCKET);
    const result = await storage.download(HOMEPAGE_PHOTO_MANIFEST);
    if (result.error || !result.data) {
      return isMissingHomepagePhoto(result.error) ? { kind: "default" } : { kind: "unavailable" };
    }
    return parseHomepagePhotoSetting(JSON.parse(await result.data.text()));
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

export async function uploadHomepagePhoto(file: File, description: string, endDate: string) {
  const expiresOn = endDate || null;
  if (expiresOn && (!validPhotoDate(expiresOn) || expiresOn < easternDate(new Date()))) {
    throw new Error("Choose today or a future date for the photo to remain visible through.");
  }
  const image = await normalizeHomepagePhoto(file);
  const row: HomepagePhoto = {
    kind: "custom", id: randomUUID(), alt: description.trim().slice(0, 180) || "Jumping Jax homepage announcement",
    width: image.info.width, height: image.info.height, expiresOn,
  };
  const storage = await privateStorage();
  const uploaded = await storage.upload(photoObjectPath(row.id), image.data, { contentType: "image/jpeg", upsert: false });
  if (uploaded.error) throw new Error("The photo could not be uploaded. The existing photo was not replaced.");
  const saved = await storage.upload(HOMEPAGE_PHOTO_MANIFEST, Buffer.from(JSON.stringify(row)), { contentType: "application/json", upsert: true });
  if (saved.error) throw new Error("The photo could not be published. The existing photo was not replaced.");
  const confirmed = await loadHomepagePhoto();
  if (confirmed.kind !== "custom" || confirmed.id !== row.id) throw new Error("Photo was saved but publication could not be confirmed. Refresh and check the homepage.");
  // Old objects stay private; the only public route resolves the current manifest.
}

export async function removeHomepagePhoto() {
  const storage = await privateStorage();
  const saved = await storage.upload(HOMEPAGE_PHOTO_MANIFEST, Buffer.from(JSON.stringify({kind: "removed"})), { contentType: "application/json", upsert: true });
  if (saved.error) throw new Error("The homepage photo could not be removed.");
  if ((await loadHomepagePhoto()).kind !== "removed") throw new Error("Photo removal could not be confirmed. Refresh and check the homepage.");
}

export async function getPublicHomepagePhoto(version: string | null) {
  const setting = await loadHomepagePhoto();
  if (setting.kind !== "custom" || version !== setting.id || !activeHomepagePhoto(setting)) return null;
  const { data, error } = await createServiceRoleClient().storage.from(BUCKET).download(photoObjectPath(setting.id));
  if (error || !data) return null;
  // Avoid serving replacement or removed bytes if a concurrent change happened during download.
  const current = await loadHomepagePhoto();
  if (current.kind !== "custom" || current.id !== setting.id || !activeHomepagePhoto(current)) return null;
  return data;
}
