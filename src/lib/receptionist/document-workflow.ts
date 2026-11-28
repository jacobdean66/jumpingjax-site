import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isValidEmailAddress } from "@/lib/email/address";

export type DocumentReference = {
  kind: "rental" | "facility";
  bookingId: string;
  document: "invoice" | "agreement";
  agreementId?: string;
  synthetic?: boolean;
};
export type VerifiedDocument = {
  reference: DocumentReference;
  customerName: string;
  customerEmail: string;
  label: string;
  reviewUrl: string;
  subject: string;
  text: string;
  html?: string;
  verification: Record<string, unknown>;
};
type Proposal = {
  requestId: string;
  reference: DocumentReference;
  recipient: string;
  documentHash: string;
  expires: number;
};
export function documentDigest(document: VerifiedDocument) {
  return createHash("sha256").update(JSON.stringify(document)).digest("hex");
}
function signature(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}
export function prepareDocument(document: VerifiedDocument, recipient: string | undefined, secret: string, now = Date.now()) {
  const to = (recipient ?? document.customerEmail).trim();
  if (!isValidEmailAddress(to)) throw Error("Choose a valid single recipient email.");
  const proposal: Proposal = {
    requestId: randomUUID(), reference: document.reference, recipient: to,
    documentHash: documentDigest(document), expires: now + 300_000,
  };
  const payload = Buffer.from(JSON.stringify(proposal)).toString("base64url");
  return { document, recipient: to, expires: proposal.expires, confirmation: payload + "." + signature(payload, secret) };
}
export function verifyDocumentProposal(token: string, secret: string, now = Date.now()): Proposal {
  if (typeof token !== "string" || token.length > 4096) throw Error("Invalid document confirmation.");
  const [payload, supplied, extra] = token.split(".");
  const expected = signature(payload ?? "", secret);
  if (extra || !supplied || supplied.length !== expected.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) throw Error("Invalid document confirmation.");
  const proposal = JSON.parse(Buffer.from(payload, "base64url").toString()) as Proposal;
  if (!proposal.reference || !isValidEmailAddress(proposal.recipient) ||
      !Number.isFinite(proposal.expires) || proposal.expires <= now) throw Error("The document preview expired. Review it again.");
  return proposal;
}
export async function sendReviewedDocument(input: {
  confirmation: string; confirmed: boolean; enabled: boolean; secret: string;
  load: (reference: DocumentReference) => Promise<VerifiedDocument>;
  send: (input: { document: VerifiedDocument; recipient: string; messageKey: string }) => Promise<void>;
}) {
  if (!input.enabled) throw Error("Live document email is awaiting release authorization.");
  if (input.confirmed !== true) throw Error("Confirm the displayed document and recipient.");
  const proposal = verifyDocumentProposal(input.confirmation, input.secret);
  const current = await input.load(proposal.reference);
  if (documentDigest(current) !== proposal.documentHash) throw Error("The booking or document changed. Review a fresh preview before sending.");
  const messageKey = "receptionist-document-" + proposal.requestId;
  await input.send({ document: current, recipient: proposal.recipient, messageKey });
  return { ok: true, status: "provider-accepted", recipient: proposal.recipient, messageKey };
}
