import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SETUP_PHOTO_MAX_BYTES } from "./setup-photo";

export const SETUP_PHOTO_BUCKET = "rental-setup-photos";
const BOOKING_BYTES = 64 * 1024;
const MULTIPART_BYTES = SETUP_PHOTO_MAX_BYTES + BOOKING_BYTES + 16 * 1024;

export class BookingBodyError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

async function readBounded(req: Request, limit: number) {
  if (Number(req.headers.get("content-length")) > limit) throw new BookingBodyError("Request body is too large", 413);
  const reader = req.body?.getReader();
  if (!reader) throw new BookingBodyError("Missing booking request.");
  const chunks: Uint8Array[] = [];
  let count = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > limit) {
        void reader.cancel().catch(() => {});
        throw new BookingBodyError("Request body is too large", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, count);
}

export async function readRentalBookingBody(req: Request): Promise<{ body: unknown; photo: File | null }> {
  const type = req.headers.get("content-type") ?? "";
  const multipart = /^multipart\/form-data\s*;/i.test(type);
  const bytes = await readBounded(req, multipart ? MULTIPART_BYTES : BOOKING_BYTES);
  let payload: string;
  let photo: File | null = null;
  if (multipart) {
    const data = await new Response(new Uint8Array(bytes), { headers: { "Content-Type": type } }).formData();
    const booking = data.get("booking");
    const file = data.get("setup_photo");
    if (typeof booking !== "string" || !(file instanceof File) || data.getAll("booking").length !== 1 || data.getAll("setup_photo").length !== 1) {
      throw new BookingBodyError("Invalid booking photo submission.");
    }
    if (Buffer.byteLength(booking) > BOOKING_BYTES || file.size > SETUP_PHOTO_MAX_BYTES) {
      throw new BookingBodyError("Use a setup photo no larger than 3 MB.", 413);
    }
    payload = booking;
    photo = file;
  } else {
    payload = bytes.toString("utf8");
  }
  return { body: JSON.parse(payload), photo };
}

export async function normalizeSetupPhoto(file: File) {
  const error = () => new BookingBodyError("Choose a JPG, PNG, or WebP setup photo up to 3 MB, or remove it to continue without a photo.");
  if (!file.size || file.size > SETUP_PHOTO_MAX_BYTES) throw error();
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) throw error();
    return await image.rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 78 }).toBuffer();
  } catch {
    throw error();
  }
}

export function setupPhotoPath(id: string) {
  if (!/^\d{1,19}$/.test(id)) return null;
  return `${id}/setup.jpg`;
}

export async function saveSetupPhoto(db: SupabaseClient, id: string, bytes: Buffer): Promise<"saved" | "existing" | "unavailable"> {
  const path = setupPhotoPath(id);
  if (!path) return "unavailable";
  try {
    const bucket = await db.storage.getBucket(SETUP_PHOTO_BUCKET);
    if (bucket.error || bucket.data?.public !== false) return "unavailable";
    const store = db.storage.from(SETUP_PHOTO_BUCKET);
    const { error } = await store.upload(path, bytes, { contentType: "image/jpeg", upsert: false });
    if (!error) return "saved";
    const existing = await store.exists(path);
    return !existing.error && existing.data ? "existing" : "unavailable";
  } catch {
    return "unavailable";
  }
}
