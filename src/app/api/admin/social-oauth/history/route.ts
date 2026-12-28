import { NextRequest, NextResponse } from "next/server";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { resolveActiveBoundMetaPageForPublicationTarget as bound } from "@/lib/social-posts/oauth/social-meta-asset-binding-service";
import { loadMetaPageAccessTokenForPublicationTarget as credential } from "@/lib/social-posts/oauth/social-oauth-token-loader";
import { SOCIAL_META_OAUTH_GRAPH_VERSION } from "@/lib/social-posts/oauth/social-meta-oauth-client";
import { historyScanner } from "@/lib/social-posts/social-history.mjs";

const scanner = historyScanner();
const respond = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
const refused = () => respond({ error: "Verify owner access and the current Facebook Page connection." }, 403);

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin || !req.headers.get("content-type")?.startsWith("application/json") ||
      !(await verifyAdminOwnerAccess()).ok) return refused();
  try {
    const { target, id, facts } = await req.json();
    if (typeof target !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(target) ||
        (id !== undefined && (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id))) ||
        typeof facts !== "string" || facts.length > 500) return refused();
    const page = await bound(target);
    if (!page.ok) return refused();
    const { pageId, sessionId, bindingId } = page;
    const load = () => credential({ publicationTargetId: target, pageId, sessionId });
    const grant = await load();
    if (!grant.ok || grant.pageId !== pageId) return refused();
    const scope = JSON.stringify([target, pageId, sessionId, bindingId, grant.credentialRefId, facts]);
    const valid = async () => {
      if (req.signal.aborted || !(await verifyAdminOwnerAccess()).ok) return false;
      const active = await bound(target);
      return active.ok && active.pageId === pageId && active.sessionId === sessionId && active.bindingId === bindingId;
    };
    const result = await scanner.scan({ scope, pageId, id, facts, valid,
      read: async (path: string, query: Record<string, string>) => {
        const url = new URL("https://graph.facebook.com/" + SOCIAL_META_OAUTH_GRAPH_VERSION + path);
        url.search = new URLSearchParams(query).toString();
        const response = await fetch(url, { method: "GET", headers: { Authorization: "Bearer " + grant.accessToken },
          signal: AbortSignal.any([req.signal, AbortSignal.timeout(8000)]), cache: "no-store", redirect: "error", credentials: "omit" });
        return { status: response.status, body: await response.json() };
      }
    });
    const latest = await load();
    if (!latest.ok || latest.credentialRefId !== grant.credentialRefId || !(await valid())) return refused();
    if (result.done) scanner.forget(result.id, scope);
    return respond(result);
  } catch {
    return respond({ error: "Scan interrupted. Verify Page read access and start again. No post was created." }, 409);
  }
}
