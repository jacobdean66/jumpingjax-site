import { encodeJourney } from "@/lib/social-posts/journey-video";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { createSocialPost } from "@/lib/social-posts/social-post-data";
import {
  SOCIAL_MEDIA_BUCKET,
  storeVenueAsset,
} from "@/lib/social-posts/social-media-storage";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";

export const maxDuration = 60;

export async function POST(req: Request) {
  const fail = (error: string, status = 400) =>
    Response.json({ error }, { status });
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return fail("Owner login required.", 403);
  const origin = req.headers.get("origin"),
    host = req.headers.get("host");
  if (
    !host ||
    !(
      origin === "https://" + host ||
      (process.env.NODE_ENV === "development" && origin === "http://" + host)
    )
  )
    return fail("Use the Social Posts editor.", 403);
  const size = Number(req.headers.get("content-length"));
  if (!size || size > 4000000) return fail("Use a smaller MP4.", 413);
  const limited = await socialPostAdminRateLimitResponse(req, {
    route: "/api/social-posts/photo-journey",
    category: "draft",
  });
  if (limited) return limited;
  const form = await req.formData().catch(() => null);
  const video = form?.get("video");
  if (
    form?.get("consent") !== "yes" ||
    !(video instanceof File) ||
    video.type !== "video/mp4" ||
    video.size > 3900000
  )
    return fail("Confirm permissions and select a valid MP4.");
  const bytes = Buffer.from(await video.arrayBuffer());
  if (
    bytes.toString("ascii", 4, 8) !== "ftyp" ||
    !bytes.includes("moov") ||
    !bytes.includes("mdat")
  )
    return fail("Use a compatible MP4.");
  const encoded = await encodeJourney(bytes).catch(() => null);
  if (!encoded)
    return fail(
      "Could not convert this recording. Try making a shorter MP4.",
      422,
    );
  let path = "";
  try {
    const media = await storeVenueAsset(
      crypto.randomUUID(),
      "journey",
      "clip",
      encoded,
    );
    path = media.storagePath;
    const post = await createSocialPost({
      title:
        String(form.get("title") || "")
          .trim()
          .slice(0, 60) || "Photo Journey",
      caption: String(form.get("caption") || "").slice(0, 2000),
      media_url: media.permanentUrl,
      media_type: "video",
      post_placement: "reel",
      platforms: ["facebook", "instagram"],
    });
    return Response.json({ id: post.id }, { status: 201 });
  } catch {
    if (path) {
      const deleted = await createServiceRoleClient()
        .storage.from(SOCIAL_MEDIA_BUCKET)
        .remove([path])
        .catch(() => null);
      if (!deleted || deleted.error)
        return fail(
          "Save failed. A public video may remain in Social Media storage. Contact the administrator.",
          500,
        );
    }
    return fail(
      "Could not save this draft. Download your MP4 before leaving.",
      500,
    );
  }
}
