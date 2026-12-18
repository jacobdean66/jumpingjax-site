import { isRoomPhoto } from "@/lib/social-posts/play-scene";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/session";
import { socialPostAdminSchemaGuardResponse } from "@/lib/social-posts/social-post-admin-schema-guard";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import { buildSocialPostAdminRateLimitClientKey } from "@/lib/social-posts/social-post-admin-rate-limit-core";
import {
  buildImageDirectorPrompt,
  isInvitationArtworkCategory,
  normalizeImageStudioPresetValue,
} from "@/lib/social-posts/image-director";
import {
  regenerateImageConcept,
  startImageConceptGenerations,
} from "@/lib/social-posts/image-concepts";
import { resolveImageGenerationMode } from "@/lib/social-posts/image-engine";
import {
  createSocialPostAsset,
  findLatestSocialPostConceptAsset,
  findOrCreateSocialPostSourceAsset,
  findSocialPostAssetByPrediction,
  updateSocialPostAsset,
} from "@/lib/social-posts/social-post-assets";
import { getSocialCampaign } from "@/lib/social-posts/social-campaigns";
import {
  buildSocialPostImageConcept,
  getSocialPostById,
  listSocialPosts,
  saveSocialPostImageConcepts,
  upsertSocialPostImageConcept,
} from "@/lib/social-posts/social-post-data";
import { resolveApprovedAssetContext } from "@/lib/social-posts/agents/approved-asset-context";
import { evaluateEditedPromptCompliance } from "@/lib/social-posts/agents/agent-compliance-gate";
import {
  complianceAllowsPaidGeneration,
  paidGenerationDeniedResponse,
} from "@/lib/social-posts/agents/generation-gate";
import { durableAgentStoreErrorResponse } from "@/lib/social-posts/agents/agent-durable-store";
import {
  beginAgentIdempotentActionAsync,
  completeAgentIdempotentActionAsync,
  failAgentIdempotentActionAsync,
  normalizeIdempotencyKey,
} from "@/lib/social-posts/agents/agent-idempotency";
import {
  paidGenerationProtectionBlock,
  protectionMetadata,
} from "@/lib/social-posts/agents/agent-protection-mode";
import { buildImageConceptGenerationFingerprint } from "@/lib/social-posts/agents/preview-fingerprint";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type GenerateConceptsRequest = {
  token?: string;
  finalImagePrompt?: string;
  imageStudioPreset?: string | null;
  imageDirectionPreset?: string | null;
  sourceImageUrl?: string | null;
  providerId?: string | null;
  mode?: "edit" | "generate" | null;
  conceptId?: "A" | "B" | "C" | "D" | null;
  idempotencyKey?: string;
};

function normalizeProviderStatus(status: string): string {
  if (status === "starting" || status === "processing") return "processing";
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "canceled") return "failed";
  return "processing";
}

export async function POST(req: NextRequest, context: RouteContext) {
  const route = "/api/social-posts/[id]/generate-image-concepts";
  let idemStoreKey: string | null = null;
  let fingerprint = "";

  try {
    const body = (await req.json()) as GenerateConceptsRequest;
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

    // Paid image-provider concept generation: fail closed before any
    // quota use or provider start when durable protection is unavailable.
    const protectionBlock = await paidGenerationProtectionBlock();
    if (protectionBlock) {
      return NextResponse.json(protectionBlock, { status: 503 });
    }

    const limited = await socialPostAdminRateLimitResponse(req, {
      route,
      category: "generation",
      token: body.token,
    });
    if (limited) {
      return limited;
    }

    const { id } = await context.params;
    const post = await getSocialPostById(id);

    if (!post) {
      return NextResponse.json(
        { ok: false, error: "Social post not found" },
        { status: 404 },
      );
    }

    const preset = normalizeImageStudioPresetValue(
      body.imageStudioPreset ?? body.imageDirectionPreset,
    );
    const candidateUrl =
      (typeof body.sourceImageUrl === "string" && body.sourceImageUrl.trim()
        ? body.sourceImageUrl.trim()
        : null) || post.source_image_url;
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
      postPrompt: post.prompt ?? "",
      sourceImageCategory: category,
      imageStudioPreset: preset,
    });

    const generationPrompt = body.finalImagePrompt?.trim() || builtPrompt;
    const compliance = evaluateEditedPromptCompliance({
      prompt: generationPrompt,
      caption: post.caption,
      title: post.title,
      campaignId: post.campaign_id,
      posts: await listSocialPosts(),
    });
    if (!complianceAllowsPaidGeneration(compliance)) {
      return NextResponse.json(paidGenerationDeniedResponse(compliance), {
        status: 422,
      });
    }
    const invitationArtwork = isInvitationArtworkCategory(category);
    if (isRoomPhoto(post.source_image_url) || isRoomPhoto(resolvedSourceImageUrl) ||
        (!invitationArtwork && (assetResolved.asset?.focus === "facility-parties" || post.business_focus === "facility-parties"))) {
      return NextResponse.json({ error: "Use Play scene to keep the original room intact." }, { status: 409 });
    }
    const mode = invitationArtwork
      ? "generate"
      : resolveImageGenerationMode({
          mode: body.mode,
          sourceImageUrl: resolvedSourceImageUrl,
        });
    const providerSourceImageUrl = invitationArtwork
      ? null
      : resolvedSourceImageUrl;

    fingerprint = buildImageConceptGenerationFingerprint({
      postId: id,
      prompt: generationPrompt,
      preset,
      mode,
      assetId: resolvedSourceImageUrl,
      conceptId: body.conceptId ?? null,
      providerId: body.providerId ?? null,
    });
    const idempotencyKey = normalizeIdempotencyKey(
      body.idempotencyKey ?? req.headers.get("idempotency-key"),
    );
    const clientKey = buildSocialPostAdminRateLimitClientKey(req, body.token);
    const idem = await beginAgentIdempotentActionAsync({
      clientKey,
      action: "generate-image-concepts",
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
          error:
            "An identical image-concept generation request is already in progress.",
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

    if (body.conceptId) {
      const existing = post.image_concepts.find((item) => item.id === body.conceptId);
      const concept = await regenerateImageConcept({
        basePrompt: generationPrompt,
        sourceImageUrl: providerSourceImageUrl,
        conceptId: body.conceptId,
        mode,
        providerId: body.providerId ?? undefined,
      });
      const sourceAsset = resolvedSourceImageUrl
        ? await findOrCreateSocialPostSourceAsset({
            socialPostId: id,
            sourceUrl: resolvedSourceImageUrl,
            createdBy: "image_director",
          })
        : null;
      const previousConceptAsset = await findLatestSocialPostConceptAsset({
        socialPostId: id,
        conceptId: body.conceptId,
      });
      const existingAsset = await findSocialPostAssetByPrediction({
        socialPostId: id,
        predictionId: concept.predictionId,
        assetType: "image",
      });

      if (existingAsset) {
        await updateSocialPostAsset({
          socialPostId: id,
          assetId: existingAsset.id,
          url: concept.generatedImageUrl ?? null,
          generationStatus: normalizeProviderStatus(concept.status),
        });
      } else {
        await createSocialPostAsset({
          socialPostId: id,
          parentAssetId: previousConceptAsset?.id ?? sourceAsset?.id,
          assetType: "image",
          assetStage: "concept",
          url: concept.generatedImageUrl ?? null,
          provider: concept.provider,
          generationEngine: concept.provider,
          model: concept.model,
          predictionId: concept.predictionId,
          generationStatus: normalizeProviderStatus(concept.status),
          generationPrompt: concept.prompt,
          conceptId: concept.id,
          createdBy: "image_director",
          metadata: { mode, source_image_url: resolvedSourceImageUrl },
        });
      }

      const persisted = buildSocialPostImageConcept({
        id: concept.id,
        status: normalizeProviderStatus(concept.status),
        predictionId: concept.predictionId,
        prompt: concept.prompt,
        provider: concept.provider,
        model: concept.model,
        imageUrl: concept.generatedImageUrl,
        favorite: existing?.favorite ?? false,
        rejected: false,
        createdAt: existing?.createdAt,
      });
      const updatedPost = await upsertSocialPostImageConcept(id, persisted);
      revalidatePath("/admin/social-posts");

      const responseBody = {
        ok: true,
        concepts: updatedPost.image_concepts,
        post: updatedPost,
        protection: protectionMetadata(),
        publication: {
          published: false,
          note: "Image concept regeneration started only. Nothing was published.",
        },
      };
      await completeAgentIdempotentActionAsync({
        storeKey: idemStoreKey,
        fingerprint,
        status: 200,
        body: responseBody,
      });
      return NextResponse.json(responseBody);
    }

    const concepts = await startImageConceptGenerations({
      basePrompt: generationPrompt,
      sourceImageUrl: providerSourceImageUrl,
      mode,
      providerId: body.providerId ?? undefined,
    });
    const sourceAsset = resolvedSourceImageUrl
      ? await findOrCreateSocialPostSourceAsset({
          socialPostId: id,
          sourceUrl: resolvedSourceImageUrl,
          createdBy: "image_director",
        })
      : null;

    await Promise.all(
      concepts.map(async (concept) => {
        const existingAsset = await findSocialPostAssetByPrediction({
          socialPostId: id,
          predictionId: concept.predictionId,
          assetType: "image",
        });

        if (existingAsset) {
          return updateSocialPostAsset({
            socialPostId: id,
            assetId: existingAsset.id,
            url: concept.generatedImageUrl ?? null,
            generationStatus: normalizeProviderStatus(concept.status),
          });
        }

        return createSocialPostAsset({
          socialPostId: id,
          parentAssetId: sourceAsset?.id,
          assetType: "image",
          assetStage: "concept",
          url: concept.generatedImageUrl ?? null,
          provider: concept.provider,
          generationEngine: concept.provider,
          model: concept.model,
          predictionId: concept.predictionId,
          generationStatus: normalizeProviderStatus(concept.status),
          generationPrompt: concept.prompt,
          conceptId: concept.id,
          createdBy: "image_director",
          metadata: { mode, source_image_url: resolvedSourceImageUrl },
        });
      }),
    );

    const persisted = concepts.map((concept) =>
      buildSocialPostImageConcept({
        id: concept.id,
        status: normalizeProviderStatus(concept.status),
        predictionId: concept.predictionId,
        prompt: concept.prompt,
        provider: concept.provider,
        model: concept.model,
        imageUrl: concept.generatedImageUrl,
      }),
    );
    const updatedPost = await saveSocialPostImageConcepts(id, persisted);
    revalidatePath("/admin/social-posts");

    const responseBody = {
      ok: true,
      concepts: updatedPost.image_concepts,
      post: updatedPost,
      preset,
      sourceImageCategory: category,
      protection: protectionMetadata(),
      publication: {
        published: false,
        note: "Image concept generation started only. Nothing was published.",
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
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Image concept generation failed.",
      },
      { status: 500 },
    );
  }
}
