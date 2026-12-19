import { studio } from "@/lib/social-posts/party-cast";
import { readStyle, gameDayProvider, isGameDay } from "@/lib/social-posts/scene-ideas";
import { sceneCorrection } from "@/lib/social-posts/scene-correction";
import { isRoomPhoto } from "@/lib/social-posts/play-scene";
import { gameDayImage, venueImage, venuePlate, partyFrame } from "@/lib/social-posts/venue-render";
import { fetchPeopleLayer, storeVenueAsset } from "@/lib/social-posts/social-media-storage";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/session";
import { socialPostAdminSchemaGuardResponse } from "@/lib/social-posts/social-post-admin-schema-guard";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import {
  socialPostGetAuthErrorResponse,
  socialPostGetClientErrorResponse,
  socialPostGetErrorResponse,
} from "@/lib/social-posts/social-post-get-api-response";
import { getImageGenerationStatus } from "@/lib/social-posts/image-engine";
import {
  findSocialPostAssetByPrediction,
  updateSocialPostAsset,
} from "@/lib/social-posts/social-post-assets";
import {
  isSupabaseSocialMediaPublicUrl,
  persistSocialMediaFromRemoteUrl,
} from "@/lib/social-posts/social-media-storage";
import {
  getSocialPostById,
  updateSocialPostImageGenerationStatus,
} from "@/lib/social-posts/social-post-data";
import { verifySocialMediaImageFromUrl } from "@/lib/social-posts/social-media-image-verification";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function normalizeProviderStatus(status: string): string {
  if (status === "starting" || status === "processing") return "processing";
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "canceled") return "failed";
  return "processing";
}

export async function GET(req: NextRequest, context: RouteContext) {
  const route = "/api/social-posts/[id]/image-status";

  try {
    const token = req.nextUrl.searchParams.get("token");
    const auth = await verifyAdminAccess(token);

    if (!auth.ok) {
      return socialPostGetAuthErrorResponse(route);
    }

    const schemaGuard = await socialPostAdminSchemaGuardResponse();
    if (schemaGuard) {
      return schemaGuard;
    }

    const limited = await socialPostAdminRateLimitResponse(req, {
      route,
      category: "polling",
      token,
    });
    if (limited) {
      return limited;
    }

    const { id } = await context.params;
    const post = await getSocialPostById(id);

    if (!post) {
      return socialPostGetClientErrorResponse(
        "Social post not found",
        route,
        "post_not_found",
        404,
      );
    }

    const room = isRoomPhoto(post.source_image_url) || isRoomPhoto(post.original_image_url);
    const retry = room && post.status === "draft" && post.image_generation_status === "failed" &&
      post.image_generation_provider === "replicate" && post.prompt === post.image_generation_prompt &&
      post.image_prediction_id && req.nextUrl.searchParams.get("predictionId") === post.image_prediction_id &&
      req.nextUrl.searchParams.get("recover") === "1";
    if (!retry && (room || post.image_generation_provider === "catalog-still") && ["succeeded", "failed", "canceled"].includes(post.image_generation_status ?? "")) {
      return NextResponse.json({ ok: true, status: post.image_generation_status, post,
        error: post.error_message, generatedImageUrl: post.generated_image_url });
    }
    if (!post.image_prediction_id) {
      const generatedImageUrl = post.generated_image_url;
      const status = post.image_generation_status;
      const verification =
        status === "succeeded" && generatedImageUrl
          ? await verifySocialMediaImageFromUrl({
              imageUrl: generatedImageUrl,
              placement: post.post_placement,
              formatVariantId: post.format_variant_id,
              platforms: post.platforms,
            })
          : null;

      return NextResponse.json({
        ok: true,
        post,
        status,
        generatedImageUrl,
        provider: post.image_generation_provider,
        model: post.image_generation_model,
        predictionId: null,
        verification,
      });
    }

    const local = room && (post.image_generation_provider === studio || post.image_generation_provider === gameDayProvider)
      ? post.image_generation_provider : null;
    const statusResult = local ? { status: "succeeded", generatedImageUrl: null, predictionId: post.image_prediction_id,
      error: null as string | null, provider: local, model: local } : await getImageGenerationStatus(post.image_prediction_id);
    let normalizedStatus = normalizeProviderStatus(statusResult.status);

    let generatedImageUrl =
      statusResult.generatedImageUrl ?? post.generated_image_url;
    let generatedImageSourceUrl = post.generated_image_source_url;
    let storagePath: string | null = null;

      const asset = await findSocialPostAssetByPrediction({
        socialPostId: id,
        predictionId: post.image_prediction_id,
        assetType: "image",
      });
      if (!asset) {
        throw new Error("Generated image asset not found.");
      }
    if (room || asset.metadata?.locked_room) {
      generatedImageUrl = null;
      generatedImageSourceUrl = null;
      if (normalizedStatus === "succeeded") {
        let failure = "The original photo or the generated group is unavailable. The room is unchanged.";
        try {
          if (!room || !asset.metadata?.locked_room || asset.metadata.locked_room !== post.source_image_url) {
            throw new Error("Missing locked photo");
          }
          const key = crypto.randomUUID();
          const style = readStyle(sceneCorrection(post.image_generation_prompt));
          let image: Buffer;
          if (local === studio && style.cartoon) {
            failure = "The cartoon could not be drawn. Retry for free.";
            image = await partyFrame(await venuePlate(1080),1080,style.notes).png().toBuffer();
          } else {
            let layers;
            if (local === gameDayProvider && !style.cartoon && isGameDay(style.notes)) {
              failure = "Game Day could not be assembled. Your free preview is still available.";
              layers = await gameDayImage();
            } else {
              if (!statusResult.generatedImageUrl) throw new Error("Missing foreground");
              failure = "The generated group could not be downloaded. Try the free recovery while it is available.";
              const foreground = await fetchPeopleLayer(statusResult.generatedImageUrl);
              failure = "The people could not be separated from their background. Try the free Game Day preset.";
              layers = await venueImage(foreground, style.cartoon);
            }
            failure = "The group could not be saved to storage. Retry saving for free.";
            await storeVenueAsset(id, key, "cast", layers.cast);
            image = layers.image;
          }
          failure = "The finished picture could not be saved to storage. Retry saving for free.";
          const saved = await storeVenueAsset(id, key, "locked", image);
          generatedImageUrl = saved.permanentUrl;
          storagePath = saved.storagePath;
        } catch {
          normalizedStatus = "failed";
          statusResult.error = failure;
        }
      }
    } else if (
      normalizedStatus === "succeeded" &&
      generatedImageUrl &&
      !isSupabaseSocialMediaPublicUrl(generatedImageUrl)
    ) {
      const persisted = await persistSocialMediaFromRemoteUrl({
        postId: id,
        remoteUrl: generatedImageUrl,
        kind: "image",
      });
      generatedImageSourceUrl = persisted.sourceUrl;
      generatedImageUrl = persisted.permanentUrl;
      storagePath = persisted.storagePath;
    }

    let updatedPost = post;
    if (
      normalizedStatus !== post.image_generation_status ||
      generatedImageUrl !== post.generated_image_url ||
      generatedImageSourceUrl !== post.generated_image_source_url ||
      statusResult.error
    ) {
      await updateSocialPostAsset({
        socialPostId: id,
        assetId: asset.id,
        url: generatedImageUrl,
        sourceUrl: generatedImageSourceUrl,
        storagePath: storagePath ?? undefined,
        provider: statusResult.provider ?? undefined,
        generationEngine: statusResult.provider ?? undefined,
        model: statusResult.model ?? undefined,
        generationStatus: normalizedStatus,
        notes: statusResult.error ?? undefined,
      });
      updatedPost = await updateSocialPostImageGenerationStatus(id, {
        expectedPrediction: post.image_prediction_id,
        status: normalizedStatus,
        generatedImageUrl,
        generatedImageSourceUrl,
        errorMessage: statusResult.error,
      });
      revalidatePath("/admin/social-posts");
    }

    let verification = null;
    if (normalizedStatus === "succeeded" && generatedImageUrl) {
      verification = await verifySocialMediaImageFromUrl({
        imageUrl: generatedImageUrl,
        placement: updatedPost.post_placement,
        formatVariantId: updatedPost.format_variant_id,
        platforms: updatedPost.platforms,
      });
    }

    return NextResponse.json({
      ok: true,
      post: updatedPost,
      status: normalizedStatus,
      generatedImageUrl,
      provider: statusResult.provider,
      model: statusResult.model,
      predictionId: statusResult.predictionId,
      error: statusResult.error,
      verification,
    });
  } catch (error) {
    return socialPostGetErrorResponse(error, route, 500, "image_status_failed");
  }
}
