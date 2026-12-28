import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { paidGenerationProtectionBlock } from "@/lib/social-posts/agents/agent-protection-mode";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import { inspirationRequest, inspiredArtwork } from "@/lib/facility-parties/invitations/inspired-artwork";

export const maxDuration = 100;

export async function POST(request: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return privateJson({ error: "Sign in to design invitations." }, 401);
  const rejected = validateOwnerPost(request);
  if (rejected) return rejected;
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 4_100_000) return privateJson({ error: "Choose a smaller picture." }, 413);
  const parsed = inspirationRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "Check your theme, description and picture, then try again." }, 400);
  const { action } = parsed.data;
  try {
    if (action === "generate" && (await paidGenerationProtectionBlock() || !process.env.REPLICATE_API_TOKEN?.trim())) {
      return privateJson({ error: "New artwork is unavailable right now. You can still search or upload a picture." }, 503);
    }
    const limited = await socialPostAdminRateLimitResponse(request, {
      route: "/api/admin/facility/invitation-artwork/inspire",
      category: action === "generate" ? "generation" : action === "status" ? "polling" : "preview",
    });
    if (limited) return privateJson({ error: "Please wait a moment before trying again." }, limited.status);
    const { body, status } = await inspiredArtwork(parsed.data, auth.identity.id, undefined, request.signal);
    return privateJson(body, status);
  } catch {
    return privateJson({ error: action === "checkCast" ? "Couldn’t check the picture. Review the names against the preview." : action === "cast" ? "Couldn’t find a reliable cast. Check the theme or enter names below." : action === "ideas" ? "Couldn’t prepare five ideas. Your pictures are still here. Try again." : action === "style"
      ? "Couldn’t prepare this artwork. Try a picture at least 240 pixels on each side."
      : "Couldn’t finish the new artwork. Your instructions are still here. Try again or upload a picture." }, 503);
  }
}
