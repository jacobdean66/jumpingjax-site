Receptionist document connector

POST /api/internal/receptionist/documents adds a separate credential boundary for the owner-operated receptionist. Authentication requires RECEPTIONIST_DOCUMENTS_TOKEN with 43–128 base64url characters. Configure a newly enrolled protected credential in the website runtime and the receptionist broker. Existing Command Center gateway credentials do not authorize this endpoint. Keep the credential outside repositories, vault notes and browser code.

Search accepts action search, kind rental or facility, field name/email/id, and query. It searches both current and historical records without status filtering, returns at most 20 matches and indicates additional results. A booking must be selected explicitly before preview.

Preview accepts action preview, reference with kind/bookingId/document and optional agreementId, and optional recipient. The document is invoice or agreement. The default email comes from the current booking record. An alternate recipient applies only to this proposed email and does not edit customer contact details. Invoice loading reuses existing invoice calculations and payment-ledger reconciliation. Existing agreement versions and customer document paths are reused. Preparing a missing agreement remains the staff agreement workflow.

The preview includes booking/customer identity, review URL, document label, content and verification details. It issues a five-minute signed confirmation bound to the exact document digest and recipient. Private signing URLs and confirmation values are sensitive and must stay out of shared memory notes and model prompts.

Send accepts action send, the original confirmation, and confirmed true. The sender reloads the document and rejects changed invoice/payment/agreement/recipient state. It uses the existing durable booking-email outbox and provider idempotency key. Ambiguous prior pending/network outcomes block creation of new send proposals until reconciled. Saved invoice and email-history bookkeeping use the existing invoice store. Provider acceptance is reported independently of inbox delivery.

Live sending additionally requires RECEPTIONIST_DOCUMENTS_SEND_ENABLED=1 after the existing release authorization. The default leaves live sending gated. Test with captured recipients before enabling real delivery. The scoped deployment must verify search, past/current booking identity, preview, booking email, alternate recipient, payment changes, agreement versions and duplicate/lost response recovery against a test booking and email sink.

This change does not enroll the website credential, activate live customer sends or complete Command Center document search/preview controls. Those depend on deploying the connector and wiring its protected client. The current receptionist test has truthful route guidance and reports that this connection is pending.

Validation includes captured-recipient workflow tests for default and alternate email, exact confirmation, expiry, recipient tampering, payment changes, stable retry identity, release gating, rental/facility and agreement/invoice references. These tests make zero provider calls. Type checking and linting are performed separately.
