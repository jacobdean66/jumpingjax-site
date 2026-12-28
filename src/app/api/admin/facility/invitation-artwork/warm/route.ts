import { after } from "next/server";
import { verifyAdminAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { billableModelProtectionBlock } from "@/lib/social-posts/agents/agent-protection-mode";
import { socialPostAdminRateLimitResponse } from "@/lib/social-posts/social-post-admin-rate-limit";
import { qwenInvitationsEnabled, warmInvitationModel } from "@/lib/facility-parties/invitations/invitation-chat";

export const maxDuration = 70;
export async function POST(request: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return privateJson({ok:false}, 401);
  const rejected = validateOwnerPost(request);
  if (rejected) return rejected;
  if (!qwenInvitationsEnabled()) return privateJson({enabled:false});
  if (await billableModelProtectionBlock()) return privateJson({ok:false}, 503);
  const limited = await socialPostAdminRateLimitResponse(request, {
    route: "/api/admin/facility/invitation-artwork/warm", category: "preview",
  });
  if (limited) return limited;
  after(async () => {
    const ready = await warmInvitationModel().catch(() => false);
    if (!ready) console.warn("[invitation-qwen] warmup unavailable");
  });
  return privateJson({accepted:true}, 202);
}
