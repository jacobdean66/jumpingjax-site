import { NextRequest, NextResponse } from "next/server";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { resolveActiveBoundMetaPageForPublicationTarget } from "@/lib/social-posts/oauth/social-meta-asset-binding-service";
import {
  loadConnectedMetaOAuthSession,
  loadMetaPageAccessTokenForPublicationTarget,
} from "@/lib/social-posts/oauth/social-oauth-token-loader";
import { SOCIAL_META_OAUTH_GRAPH_VERSION } from "@/lib/social-posts/oauth/social-meta-oauth-client";
import { createPageHistoryHandler } from "@/lib/social-posts/social-page-history-service";

// Owner-only and read-only. The Page credential stays in this process.
const handle = createPageHistoryHandler({
  ownerVerified: async () => (await verifyAdminOwnerAccess()).ok,
  connectedSession: loadConnectedMetaOAuthSession,
  boundPage: resolveActiveBoundMetaPageForPublicationTarget,
  pageCredential: loadMetaPageAccessTokenForPublicationTarget,
  fetch: (...args) => fetch(...args),
  graphVersion: SOCIAL_META_OAUTH_GRAPH_VERSION,
});

export async function POST(req: NextRequest) {
  let body: unknown = null;
  try { body = await req.json(); } catch {}
  const reply = await handle({
    origin: req.headers.get("origin"),
    expectedOrigin: req.nextUrl.origin,
    contentType: req.headers.get("content-type"),
    body,
    signal: req.signal,
  });
  return NextResponse.json(reply.body, {
    status: reply.status,
    headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
