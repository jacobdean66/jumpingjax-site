import { NextRequest, NextResponse } from "next/server";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { createPublicationTarget, listPublicationTargets } from "@/lib/social-posts/social-publication-target-store";
import { resolveActiveBoundMetaPageForPublicationTarget } from "@/lib/social-posts/oauth/social-meta-asset-binding-service";
import { loadConnectedMetaOAuthSession } from "@/lib/social-posts/oauth/social-oauth-token-loader";
import { instagramTarget, matchesMetaTarget } from "@/lib/social-posts/oauth/social-instagram-target";

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin || !(await verifyAdminOwnerAccess()).ok) {
    return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  }
  const form = await req.formData();
  const source = String(form.get("publication_target_id") ?? "").trim();
  const assetId = String(form.get("discovered_asset_id") ?? "").trim();
  const back = (target: string, success: boolean) => {
    const url = new URL("/admin/social-posts/publication-execution", req.url);
    url.searchParams.set("publicationTargetId", target);
    url.searchParams.set("meta_assets", success ? "instagram_setup" : "setup_failed");
    url.searchParams.set("meta_assets_message", success
      ? "Instagram selected. Connect Meta for this account, then discover and bind it."
      : "Instagram setup could not be verified. Check the Page binding and discover assets again.");
    return NextResponse.redirect(url, { status: 303 });
  };
  if (!source || !assetId) return NextResponse.json({ error: "Select a Page and account." }, { status: 400 });
  const session = await loadConnectedMetaOAuthSession(source);
  if (!session.ok) return back(source, false);
  const { data, error } = await createServiceRoleClient().from("social_meta_discovered_assets")
    .select("*").eq("discovered_asset_id", assetId).eq("oauth_session_id", session.session.session_id).maybeSingle();
  if (error || !data) return back(source, false);
  const page = await resolveActiveBoundMetaPageForPublicationTarget(source);
  if (!page.ok) return back(source, false);
  const target = instagramTarget(source, page.pageId, session.session.session_id, data);
  if (!target) return back(source, false);
  const current = await loadConnectedMetaOAuthSession(source);
  if (!current.ok || current.session.session_id !== session.session.session_id) return back(source, false);

  // The unique platform/type/external ID constraint also covers two simultaneous submissions.
  const created = await createPublicationTarget(target);
  if (created.ok) return back(created.value.targetId, true);
  const targets = await listPublicationTargets();
  if (targets.ok) {
    const matches = targets.value.filter(row => row.metadata.parentPageTargetId === source && matchesMetaTarget(row, data));
    if (matches.length === 1) return back(matches[0].targetId, true);
  }
  return back(source, false);
}
