import { resolveEmailSiteUrl } from "@/lib/site-url";
import { NextResponse } from "next/server";

import {
  ADMIN_SESSION_COOKIE,
  createAdminSessionValue,
  verifyAdminDeliveryToken,
} from "@/lib/admin/delivery-auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const trustedOrigin = process.env.NODE_ENV === "production" ? resolveEmailSiteUrl() : req.url;
  const auth = verifyAdminDeliveryToken(url.searchParams.get("token"));
  if (!auth.ok) {
    const response = NextResponse.redirect(new URL("/admin", trustedOrigin), 303);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  const sessionValue = createAdminSessionValue(auth.identity);
  if (!sessionValue) {
    return NextResponse.json({ error: "Admin session is unavailable" }, { status: 503 });
  }

  const requestedReturn = url.searchParams.get("return_to") ?? "/admin";
  const returnTo =
    requestedReturn.startsWith("/admin") && !requestedReturn.startsWith("//")
      ? requestedReturn
      : "/admin";
  const response = NextResponse.redirect(new URL(returnTo, trustedOrigin), 303);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: sessionValue,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
