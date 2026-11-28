import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prepareDocument, sendReviewedDocument, verifyDocumentProposal } from "@/lib/receptionist/document-workflow";
import { assertNoUnresolvedDocumentSend, deliverDocument, loadDocument, searchBookings, validReference } from "@/lib/receptionist/document-store";
import { rateLimit } from "@/lib/rate-limit";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const shared = process.env.COMMAND_CENTER_JAX_TOKEN?.trim();
  const secret = process.env.RECEPTIONIST_DOCUMENTS_TOKEN?.trim() ||
    (shared ? createHmac("sha256", shared).update("jumpingjax-receptionist-documents-v1").digest("base64url") : undefined);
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
      if (!body.reference.synthetic) await assertNoUnresolvedDocumentSend(body.reference);
      return reply(200, prepareDocument(await loadDocument(body.reference), body.recipient, secret));
    }
    if (body.action === "capture") {
      const proposal = verifyDocumentProposal(body.confirmation, secret);
      if (proposal.reference.synthetic !== true || !/^[^@\s]+@example\.(?:com|org|net)$/i.test(proposal.recipient)) return reply(400, { error: "Capture requires a synthetic booking and fictional example email." });
      let captured: unknown;
      const receipt = await sendReviewedDocument({
        confirmation: body.confirmation, confirmed: body.confirmed, enabled: true, secret, load: loadDocument,
        send: async input => { captured = { recipient: input.recipient, subject: input.document.subject, text: input.document.text, messageKey: input.messageKey }; },
      });
      return reply(200, { ...receipt, status: "captured", syntheticOnly: true, captured });
    }
    if (body.action === "send" && process.env.RECEPTIONIST_DOCUMENTS_SEND_ENABLED !== "1") return reply(403, { error: "Live customer email awaits release authorization." });
    if (body.action === "send" && verifyDocumentProposal(body.confirmation, secret).reference.synthetic) return reply(400, { error: "Use capture for synthetic documents." });
    if (body.action === "send") return reply(200, await sendReviewedDocument({
      confirmation: body.confirmation, confirmed: body.confirmed, secret,
      enabled: process.env.RECEPTIONIST_DOCUMENTS_SEND_ENABLED === "1",
      load: loadDocument, send: deliverDocument,
    }));
    return reply(400, { error: "Choose search, preview or send." });
  } catch (error) {
    const message = error instanceof Error && /^(Choose a|No existing|The document|The booking|A prior|Prior email|Confirm the)/.test(error.message)
      ? error.message : "The document request could not be verified. Review the booking, document and recipient before retrying the same request.";
    return reply(409, { error: message });
  }
}
