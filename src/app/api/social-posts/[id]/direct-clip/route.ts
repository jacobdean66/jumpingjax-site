import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import { getSocialPostById } from "@/lib/social-posts/social-post-data";
import { directedClip } from "@/lib/social-posts/venue-video";
import { validActor, type Actor } from "@/lib/social-posts/directed-scene";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { tenant } from "@/lib/viral/store";
export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };
async function execute(req: Request, ctx: Context) {
  const auth = await verifyAdminOwnerAccess();
  const fail = (error: string, status = 400) =>
    Response.json({ error }, { status });
  if (!auth.ok || auth.identity.readOnly)
    return fail("Owner login required.", 403);
  const { id } = await ctx.params;
  const post = await getSocialPostById(id);
  if (!post || post.status !== "draft" || post.media_type !== "video")
    return fail("Open a video draft.", 409);
  const store = createServiceRoleClient().storage.from("viral-previews");
  const key = tenant() + "/director/" + post.id + "/preview.mp4";
  if (req.method === "POST") {
    const origin = req.headers.get("origin");
    if (
      origin !== "https://" + req.headers.get("host") &&
      !(
        process.env.NODE_ENV === "development" &&
        origin === "http://" + req.headers.get("host")
      )
    )
      return fail("Use the editor on this site.", 403);
    if (Number(req.headers.get("content-length")) > 4000000)
      return fail("Image too large.", 413);
    const limited = await socialPostAdminRateLimitResponse(req, {
      route: "/api/social-posts/[id]/direct-clip",
      category: "generation",
    });
    if (limited) return limited;
    try {
      const body = await req.formData();
      const photo = body.get("photo"),
        art = body.get("art"),
        seconds = Number(body.get("seconds"));
      const cast: Actor[] = JSON.parse(String(body.get("actors")));
      if (
        ![6, 8, 10].includes(seconds) ||
        !Array.isArray(cast) ||
        !cast.length ||
        cast.length > 5 ||
        !cast.every(validActor) ||
        !(photo instanceof File) ||
        photo.type !== "image/jpeg" ||
        photo.size > 2000000 ||
        !cast.some((a) => a.action !== "art" || a.travel !== 0)
      )
        return fail("Choose a moving character and a valid length.");
      const bytes = Buffer.from(await photo.arrayBuffer());
      const sticker =
        art instanceof File ? Buffer.from(await art.arrayBuffer()) : undefined;
      if (
        bytes.readUInt16BE() !== 0xffd8 ||
        (sticker && sticker.readUInt32BE() !== 0x89504e47)
      )
        return fail("Use a supported picture.");
      const clip = await directedClip(
        bytes,
        cast,
        seconds,
        sticker,
        body.get("freeze") === "1",
      );
      const { error } = await store.upload(key, clip, {
        contentType: "video/mp4",
        cacheControl: "0",
        upsert: true,
      });
      if (error)
        return fail("Could not save this cut. Try a shorter scene.", 503);
    } catch {
      return fail(
        "Could not render. Try fewer layers or a smaller image.",
        422,
      );
    }
  }
  const { data } = await store.createSignedUrl(key, 1800);
  return Response.json(
    { url: data?.signedUrl ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export { execute as POST, execute as GET };
