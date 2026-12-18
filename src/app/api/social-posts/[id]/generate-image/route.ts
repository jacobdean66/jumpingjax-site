import { playSources } from "@/lib/social-posts/play-sources";
import { persistSocialMediaFromRemoteUrl } from "@/lib/social-posts/social-media-storage";
import { studio } from "@/lib/social-posts/party-cast";
import { readStyle, gameDayProvider, isGameDay } from "@/lib/social-posts/scene-ideas";
import { correctedImageDirection, samePostFrame, sceneCorrection } from "@/lib/social-posts/scene-correction";
import { peopleDirection, isRoomPhoto, scenePrefix } from "@/lib/social-posts/play-scene";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/session";
import { socialPostAdminSchemaGuardResponse } from "@/lib/social-posts/social-post-admin-schema-guard";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import {
  buildImageDirectorPrompt,
  isInvitationArtworkCategory,
  normalizeImageStudioPresetValue,
} from "@/lib/social-posts/image-director";
import { resolveImageGenerationMode, startImageGeneration } from "@/lib/social-posts/image-engine";
import { resolvePostMediaFormat } from "@/lib/social-posts/social-media-format-variants";
import {
  createSocialPostAsset,
  findOrCreateSocialPostSourceAsset,
  findSocialPostAssetByPrediction,
  updateSocialPostAsset,
} from "@/lib/social-posts/social-post-assets";
import { getSocialCampaign } from "@/lib/social-posts/social-campaigns";
import {
  getSocialPostById,
  listSocialPosts,
  startSocialPostImageGeneration,
} from "@/lib/social-posts/social-post-data";
import { resolveApprovedAssetContext } from "@/lib/social-posts/agents/approved-asset-context";
import { evaluateEditedPromptCompliance } from "@/lib/social-posts/agents/agent-compliance-gate";
import {
  AGENT_INPUT_LIMITS,
  AgentInputValidationError,
  boundOptionalText,
} from "@/lib/social-posts/agents/agent-input-bounds";
import { durableAgentStoreErrorResponse } from "@/lib/social-posts/agents/agent-durable-store";
import {
  beginAgentIdempotentActionAsync,
  completeAgentIdempotentActionAsync,
  failAgentIdempotentActionAsync,
  normalizeIdempotencyKey,
} from "@/lib/social-posts/agents/agent-idempotency";
import { buildSocialPostAdminRateLimitClientKey } from "@/lib/social-posts/social-post-admin-rate-limit-core";
import {
  complianceAllowsPaidGeneration,
  paidGenerationDeniedResponse,
} from "@/lib/social-posts/agents/generation-gate";
import {
  paidGenerationProtectionBlock,
  protectionMetadata,
} from "@/lib/social-posts/agents/agent-protection-mode";
import { buildImageGenerationFingerprint } from "@/lib/social-posts/agents/preview-fingerprint";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type GenerateImageRequest = {
  catalogOnly?: boolean;
  token?: string;
  finalImagePrompt?: string;
  editFrame?: string;
  imageDirectionPreset?: string | null;
  sourceImageUrl?: string | null;
  mode?: "edit" | "generate" | null;
  idempotencyKey?: string;
};

function normalizeProviderStatus(status: string): string {
  if (status === "starting" || status === "processing") return "processing";
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "canceled") return "failed";
  return "processing";
}

export async function POST(req: NextRequest, context: RouteContext) {
  const route = "/api/social-posts/[id]/generate-image";
  let idemStoreKey: string | null = null;
  let fingerprint = "";

  try {
    const body = (await req.json()) as GenerateImageRequest;
    const auth = await verifyAdminAccess(body.token);

    if (!auth.ok) {
      return NextResponse.json(
        { ok: false, error: "Invalid admin login" },
        { status: 401 },
      );
    }

    if (auth.role !== "owner" || auth.identity.readOnly || req.headers.get("sec-fetch-site")==="cross-site") {
      return NextResponse.json({ok:false,error:"Owner login required."},{status:403});
    }
    const schemaGuard = await socialPostAdminSchemaGuardResponse();
    if (schemaGuard) {
      return schemaGuard;
    }

    const protectionBlock = await paidGenerationProtectionBlock();
    if (protectionBlock) {
      return NextResponse.json(protectionBlock, { status: 503 });
    }

    const { id } = await context.params;
    const post = await getSocialPostById(id);

    if (!post) {
      return NextResponse.json(
        { ok: false, error: "Social post not found" },
        { status: 404 },
      );
    }

    const limited = await socialPostAdminRateLimitResponse(req, {
      route,
      category: "generation",
      token: body.token,
    });
    if (limited) {
      return limited;
    }

    const preset = normalizeImageStudioPresetValue(body.imageDirectionPreset);
    const candidateUrl =
      (typeof body.sourceImageUrl === "string" && body.sourceImageUrl.trim()
        ? body.sourceImageUrl.trim()
        : null) ||
      post.source_image_url ||
      null;
    const assetResolved = resolveApprovedAssetContext(candidateUrl);
    if (!assetResolved.ok) {
      return NextResponse.json(
        { ok: false, error: assetResolved.error, code: "unapproved_asset" },
        { status: 400 },
      );
    }

    const resolvedSourceImageUrl = assetResolved.asset?.url ?? null;
    const category = assetResolved.asset?.category ?? null;
    const campaignName =
      getSocialCampaign(post.campaign_id)?.label ??
      (post.campaign_id ? post.campaign_id : null);

    const { prompt: builtPrompt } = buildImageDirectorPrompt({
      originalSourceImageUrl: resolvedSourceImageUrl,
      campaignName,
      postPrompt: (post.prompt ?? "").slice(0, AGENT_INPUT_LIMITS.prompt),
      sourceImageCategory: category,
      imageStudioPreset: preset,
      platforms: post.platforms,
      postPlacement: post.post_placement,
      formatVariantId: post.format_variant_id,
    });

    const editedPrompt = boundOptionalText(
      body.finalImagePrompt,
      "finalImagePrompt",
      AGENT_INPUT_LIMITS.prompt,
    );
    const generationPrompt = editedPrompt || builtPrompt;

    if (post.media_type === "video" && post.goal?.startsWith(scenePrefix) && (
      post.status !== "draft" || post.media_url ||
      ["starting", "processing"].includes(post.image_generation_status ?? "") ||
      !resolvedSourceImageUrl || resolvedSourceImageUrl !== post.source_image_url ||
      assetResolved.asset?.assetKind !== "product" || body.mode !== "edit" || generationPrompt !== post.prompt
    )) {
      return NextResponse.json({ error: "Reload this draft and review the selected photo and prompt before rendering." }, { status: 409 });
    }

    const playScene = post.media_type === "video" && post.goal?.startsWith(scenePrefix);
    const room = isRoomPhoto(resolvedSourceImageUrl);
    if ((room || isRoomPhoto(post.source_image_url) ||
      (assetResolved.asset?.focus === "facility-parties" && assetResolved.asset.assetKind !== "theme-artwork") ||
      (post.business_focus === "facility-parties" && !isInvitationArtworkCategory(category))) &&
      (!room || !playScene || body.editFrame !== undefined)) {
      return NextResponse.json({ error: "Use Play scene with the original indoor photo. Facility backgrounds cannot be regenerated." }, { status: 409 });
    }
    const catalogOnly = body.catalogOnly === true;
    if (catalogOnly && (auth.role !== "owner" || !playScene || room || body.editFrame !== undefined ||
      !playSources().some(item => item.category !== "facility" && item.url === resolvedSourceImageUrl))) {
      return NextResponse.json({error:"Select a current rental catalog photo and review it as owner."},{status:409});
    }
    const editFrame = body.editFrame;
    if (editFrame !== undefined && (!playScene || !sceneCorrection(generationPrompt) ||
      post.image_generation_status !== "succeeded" || !editFrame || editFrame !== post.generated_image_url ||
      !samePostFrame(editFrame, id, process.env.NEXT_PUBLIC_SUPABASE_URL))) {
      return NextResponse.json({ error: "The frame changed. Reload to review the latest image." }, { status: 409 });
    }
    const providerPrompt = room ? peopleDirection(post.goal!.slice(scenePrefix.length), sceneCorrection(generationPrompt)) : playScene ? correctedImageDirection(generationPrompt) : generationPrompt;
    let compliance;
    try {
      const posts = await listSocialPosts();
      compliance = evaluateEditedPromptCompliance({
        prompt: providerPrompt,
        caption: post.caption,
        title: post.title,
        campaignId: post.campaign_id,
        posts,
      });
    } catch (error) {
      return NextResponse.json(
        {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "Authoritative compliance specifications could not be loaded.",
          code: "compliance_specs_unavailable",
        },
        { status: 503 },
      );
    }

    // Models cannot override: quarantine and block both deny paid generation.
    if (!complianceAllowsPaidGeneration(compliance)) {
      return NextResponse.json(paidGenerationDeniedResponse(compliance), {
        status: 422,
      });
    }

    const mediaFormat = resolvePostMediaFormat({
      platforms: post.platforms,
      placement: post.post_placement,
      formatVariantId: post.format_variant_id,
    });
    const invitationArtwork = isInvitationArtworkCategory(category);
    const mode = invitationArtwork || room
      ? "generate"
      : resolveImageGenerationMode({
          mode: body.mode,
          sourceImageUrl: resolvedSourceImageUrl,
        });
    const providerSourceImageUrl = invitationArtwork || room
      ? null
      : editFrame ?? resolvedSourceImageUrl;

    fingerprint = buildImageGenerationFingerprint({
      postId: id,
      prompt: generationPrompt,
      preset,
      mode,
      assetId: catalogOnly ? "catalog-still:" + resolvedSourceImageUrl : editFrame ?? assetResolved.asset?.url ?? null,
      aspectRatio: mediaFormat.aspectRatio,
    });
    const idempotencyKey = normalizeIdempotencyKey(
      body.idempotencyKey ?? req.headers.get("idempotency-key"),
    );
    const clientKey = buildSocialPostAdminRateLimitClientKey(req, body.token);
    const idem = await beginAgentIdempotentActionAsync({
      clientKey,
      action: "generate-image",
      idempotencyKey,
      fingerprint,
    });
    if (idem.kind === "replay") {
      return NextResponse.json(idem.body, { status: idem.status });
    }
    if (idem.kind === "in_progress") {
      return NextResponse.json(
        {
          ok: false,
          error: "An identical image generation request is already in progress.",
          code: "duplicate_in_progress",
          retryAfterSeconds: idem.retryAfterSeconds,
          protection: protectionMetadata(),
        },
        {
          status: 409,
          headers: { "Retry-After": String(idem.retryAfterSeconds) },
        },
      );
    }
    idemStoreKey = idem.storeKey;

    const style = readStyle(sceneCorrection(generationPrompt));
    const local = room && (style.cartoon ? studio : isGameDay(style.notes) ? gameDayProvider : null);
    const result = catalogOnly ? {
      provider:"catalog-still", model:"catalog-still", predictionId:"catalog-still-"+crypto.randomUUID(),
      status:"succeeded", generatedImageUrl:(await persistSocialMediaFromRemoteUrl({
        postId:id,remoteUrl:resolvedSourceImageUrl!,kind:"image"
      })).permanentUrl,
    } : local ? {
      provider: local, model: local, predictionId: local + "-" + crypto.randomUUID(),
      status: "processing", generatedImageUrl: null,
    } : await startImageGeneration({
      prompt: providerPrompt,
      sourceImageUrl: providerSourceImageUrl,
      mode,
      aspectRatio: room ? "16:9" : mediaFormat.replicateAspectRatio,
    });
    if (room) {
      result.generatedImageUrl = null;
      if (normalizeProviderStatus(result.status) === "succeeded") result.status = "processing";
    }

    const sourceAsset = resolvedSourceImageUrl
      ? await findOrCreateSocialPostSourceAsset({
          socialPostId: id,
          sourceUrl: resolvedSourceImageUrl,
          createdBy: "image_director",
        })
      : null;
    const existingAsset = await findSocialPostAssetByPrediction({
      socialPostId: id,
      predictionId: result.predictionId,
      assetType: "image",
    });

    if (existingAsset) {
      await updateSocialPostAsset({
        socialPostId: id,
        assetId: existingAsset.id,
        url: result.generatedImageUrl ?? null,
        generationStatus: normalizeProviderStatus(result.status),
      });
    } else {
      await createSocialPostAsset({
        socialPostId: id,
        parentAssetId: sourceAsset?.id,
        assetType: "image",
        assetStage: "generated",
        url: result.generatedImageUrl ?? null,
        provider: result.provider,
        generationEngine: result.provider,
        model: result.model,
        predictionId: result.predictionId,
        generationStatus: normalizeProviderStatus(result.status),
        generationPrompt,
        createdBy: "image_director",
        metadata: {
          mode,
          locked_room: room ? resolvedSourceImageUrl : null,
          source_image_url: providerSourceImageUrl,
          post_placement: post.post_placement,
          format_variant_id: mediaFormat.variantId,
          aspect_ratio: mediaFormat.aspectRatio,
          recommended_width: mediaFormat.recommendedWidth,
          recommended_height: mediaFormat.recommendedHeight,
        },
      });
    }

    const updatedPost = await startSocialPostImageGeneration(id, {
      originalImageUrl: resolvedSourceImageUrl,
      generationPrompt,
      provider: result.provider,
      model: result.model,
      predictionId: result.predictionId,
      status: normalizeProviderStatus(result.status),
      generatedImageUrl: result.generatedImageUrl,
    });

    revalidatePath("/admin/social-posts");

    const responseBody = {
      ok: true,
      post: updatedPost,
      predictionId: result.predictionId,
      status: normalizeProviderStatus(result.status),
      generatedImageUrl: result.generatedImageUrl,
      provider: result.provider,
      model: result.model,
      mode,
      aspectRatio: mediaFormat.aspectRatio,
      formatVariantId: mediaFormat.variantId,
      recommendedDimensions: `${mediaFormat.recommendedWidth}x${mediaFormat.recommendedHeight}`,
      asset: assetResolved.asset,
      compliance,
      protection: protectionMetadata(),
      publication: {
        published: false,
        note: "Image generation started only after compliance allow. Nothing was published.",
      },
    };

    await completeAgentIdempotentActionAsync({
      storeKey: idemStoreKey,
      fingerprint,
      status: 200,
      body: responseBody,
    });
    return NextResponse.json(responseBody);
  } catch (error) {
    if (idemStoreKey) {
      await failAgentIdempotentActionAsync(idemStoreKey);
    }
    const storeUnavailable = durableAgentStoreErrorResponse(error);
    if (storeUnavailable) return storeUnavailable;
    if (error instanceof AgentInputValidationError) {
      return NextResponse.json(
        { ok: false, error: error.message },
        { status: 400 },
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Image generation failed.",
      },
      { status: 500 },
    );
  }
}
