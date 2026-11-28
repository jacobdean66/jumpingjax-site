import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prepareDocument, sendReviewedDocument } from "@/lib/receptionist/document-workflow";
import { assertNoUnresolvedDocumentSend, deliverDocument, loadDocument, searchBookings, validReference } from "@/lib/receptionist/document-store";
import { rateLimit } from "@/lib/rate-limit";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.RECEPTIONIST_DOCUMENTS_TOKEN?.trim();
  const reply = (status: number, value: unknown) => NextResponse.json(value, { status, headers: { "Cache-Control": "no-store" } });
  if (!secret || !/^[A-Za-z0-9_-]{43,128}$/.test(secret)) return reply(503, { error: "Document integration is not configured." });
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest("Bearer " + secret))) return reply(401, { error: "Authorization required." });
  const limited = rateLimit(request, { scope: "receptionist-documents", limit: 30, windowMs: 60000 });
  if (limited) return limited;
  try {
    const raw = await request.text();
    if (raw.length > 8192) return reply(413, { error: "Request too large." });
    const body = JSON.parse(raw);
    if (body.action === "search") return reply(200, await searchBookings(body));
    if (body.action === "preview") {
      if (!validReference(body.reference) || (body.recipient !== undefined && typeof body.recipient !== "string")) return reply(400, { error: "Choose a valid booking and recipient." });
      await assertNoUnresolvedDocumentSend(body.reference);
      return reply(200, prepareDocument(await loadDocument(body.reference), body.recipient, secret));
    }
    if (body.action === "send") return reply(200, await sendReviewedDocument({
      confirmation: body.confirmation, confirmed: body.confirmed, secret,
      enabled: process.env.RECEPTIONIST_DOCUMENTS_SEND_ENABLED === "1",
      load: loadDocument, send: deliverDocument,
    }));
    return reply(400, { error: "Choose search, preview or send." });
  } catch {
    return reply(409, { error: "The document request could not be verified. Review the booking, document and recipient before retrying the same request." });
  }
}
