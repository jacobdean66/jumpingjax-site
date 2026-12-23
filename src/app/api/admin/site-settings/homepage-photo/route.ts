import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { removeHomepagePhoto, uploadHomepagePhoto } from "@/lib/admin/homepage-photo-store";
import { MAX_HOMEPAGE_PHOTO_BYTES } from "@/lib/homepage-photo";

export const runtime = "nodejs";

function back(req: NextRequest, key: "message" | "error", message: string) {
  const target = new URL("/admin/site-settings", req.url);
  target.searchParams.set(key, message);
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
    if (action === "upload") {
      const photo = form.get("photo");
      if (!(photo instanceof File) || form.getAll("photo").length !== 1) throw new Error("Choose one photo to upload.");
      await uploadHomepagePhoto(photo, String(form.get("alt") ?? ""), String(form.get("expiresOn") ?? ""));
    } else if (action === "remove") {
      await removeHomepagePhoto();
    } else throw new Error("Choose a photo to upload or remove.");
    revalidatePath("/");
    revalidatePath("/admin/site-settings");
    return back(req, "message", action === "upload" ? "Homepage photo published." : "Homepage photo removed.");
  } catch (error) {
    return back(req, "error", error instanceof Error ? error.message : "Homepage photo could not be saved.");
  }
}
