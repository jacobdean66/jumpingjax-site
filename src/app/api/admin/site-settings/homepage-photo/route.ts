import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { removeHomepagePhoto, uploadHomepagePhoto, updateHomepagePhotoEnd, cancelScheduledHomepagePhoto, updateScheduledHomepagePhoto, getOwnerHomepagePhoto } from "@/lib/admin/homepage-photo-store";
import { MAX_HOMEPAGE_PHOTO_BYTES } from "@/lib/homepage-photo";

export const runtime = "nodejs";

function back(req: NextRequest, key: "message" | "error", message: string) {
  const target = new URL("/admin/site-settings", req.url);
  target.searchParams.set(key, message);
  target.searchParams.set("photo", "1");
  target.hash = "homepage-photo";
  return NextResponse.redirect(target, 303);
}

export async function POST(req: NextRequest) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly) return NextResponse.json({ error: "Owner sign-in required." }, { status: 401 });
  const origin = req.headers.get("origin");
  if (origin !== req.nextUrl.origin) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  if (Number(req.headers.get("content-length")) > MAX_HOMEPAGE_PHOTO_BYTES + 65536) return back(req, "error", "Choose a photo up to 3 MB.");
  try {
    // Bound the request even if the browser does not send Content-Length.
    const reader = req.body?.getReader();
    if (!reader) throw new Error("Choose a photo or remove the current one.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > MAX_HOMEPAGE_PHOTO_BYTES + 65536) {
          await reader.cancel().catch(() => undefined);
          throw new Error("Choose a photo up to 3 MB.");
        }
        chunks.push(part.value);
      }
    } finally { reader.releaseLock(); }
    const form = await new Response(new Uint8Array(Buffer.concat(chunks)), {
      headers: { "content-type": req.headers.get("content-type") ?? "" },
    }).formData();
    const action = form.get("action");
    const revision = String(form.get("revision") ?? "");
    const id = String(form.get("id") ?? "");
    if (!/^[a-f0-9]{64}$/.test(revision)) throw new Error("Refresh Website Settings before saving photos.");
    let message: string;
    if (action === "upload") {
      const photo = form.get("photo");
      if (!(photo instanceof File) || form.getAll("photo").length !== 1) throw new Error("Choose one photo to upload.");
      const result = await uploadHomepagePhoto(photo, String(form.get("alt") ?? ""), String(form.get("expiresOn") ?? ""), String(form.get("startsOn") ?? ""), revision);
      message = result === "scheduled" ? "Homepage photo scheduled." : "Homepage photo published.";
    } else if (action === "remove") {
      await removeHomepagePhoto(revision, id);
      message = "Homepage photo removed.";
    } else if (action === "save-end") {
      await updateHomepagePhotoEnd(id, String(form.get("expiresOn") ?? ""), revision);
      message = "Homepage photo show-through date saved.";
    } else if (action === "cancel-scheduled") {
      await cancelScheduledHomepagePhoto(id, revision);
      message = "Scheduled homepage photo cancelled.";
    } else if (action === "save-scheduled") {
      await updateScheduledHomepagePhoto(id, String(form.get("startsOn") ?? ""), String(form.get("expiresOn") ?? ""), revision);
      message = "Homepage photo schedule saved.";
    } else throw new Error("Choose a photo action.");
    revalidatePath("/");
    revalidatePath("/admin/site-settings");
    return back(req, "message", message);
  } catch (error) {
    return back(req, "error", error instanceof Error ? error.message : "Homepage photo could not be saved.");
  }
}

export async function GET(req: NextRequest) {
  const headers = {"Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff"};
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok) return new NextResponse(null, {status:401, headers});
  try {
    const image = await getOwnerHomepagePhoto(req.nextUrl.searchParams.get("v"));
    if (image) return new NextResponse(await image.arrayBuffer(), {headers:{...headers,"Content-Type":"image/jpeg"}});
  } catch { /* Do not disclose private storage errors. */ }
  return new NextResponse(null, {status:404, headers});
}
