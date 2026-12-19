import { type NextRequest, NextResponse } from "next/server";

import { ADMIN_SESSION_COOKIE, verifyAdminSessionValue } from "@/lib/admin/delivery-auth";

import { CANONICAL_PRODUCTION_SITE_URL, resolveEmailSiteUrl } from "@/lib/site-url";

const LEGACY_PUBLIC_HOSTS = new Set([
  "jumpingjaxllc.net",
  "www.jumpingjaxllc.net",
]);

const SENSITIVE_QUERY_PARAMETERS = new Set([
  "access_token",
  "api_key",
  "auth",
  "authorization",
  "code",
  "confirmation_token",
  "id_token",
  "key",
  "password",
  "refresh_token",
  "secret",
  "session",
  "session_token",
  "state",
  "token",
]);

export function proxy(request: NextRequest) {
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const session = verifyAdminSessionValue(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
    if (session.ok && session.identity.readOnly === true) {
      return NextResponse.json({ error: "This agent browser session permits reading and local form filling. Submission requires the booking approval workflow." }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }
  }
  const legacyAdminToken = request.nextUrl.searchParams.get("token");
  if (
    request.nextUrl.pathname.startsWith("/admin") &&
    legacyAdminToken &&
    request.nextUrl.pathname !== "/api/admin/legacy-session"
  ) {
    const bridge = new URL("/api/admin/legacy-session", process.env.NODE_ENV === "production" ? resolveEmailSiteUrl() : request.url);
    bridge.searchParams.set("token", legacyAdminToken);
    const returnTo = request.nextUrl.clone();
    returnTo.searchParams.delete("token");
    bridge.searchParams.set("return_to", `${returnTo.pathname}${returnTo.search}`);
    const response = NextResponse.redirect(bridge, 307);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  const suppliedHost = request.headers.get("host")?.replace(/:\d+$/, "").toLowerCase() ?? "";
  if (!LEGACY_PUBLIC_HOSTS.has(request.nextUrl.hostname.toLowerCase()) &&
      !LEGACY_PUBLIC_HOSTS.has(suppliedHost)) {
    return NextResponse.next();
  }

  const destination = request.nextUrl.clone();
  const canonical = new URL(CANONICAL_PRODUCTION_SITE_URL);
  destination.protocol = canonical.protocol;
  destination.hostname = canonical.hostname;
  destination.port = "";

  for (const key of [...destination.searchParams.keys()]) {
    if (SENSITIVE_QUERY_PARAMETERS.has(key.toLowerCase())) {
      destination.searchParams.delete(key);
    }
  }

  return NextResponse.redirect(destination, 308);
}

export const config = {
  matcher: "/:path*",
};
