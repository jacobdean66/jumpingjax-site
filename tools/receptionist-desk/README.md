# Jumping Jax Receptionist

The staff pages live at `/admin/receptionist` and `/admin/customers`. Apply both the receptionist desk and customer cards migrations in order before releasing the website. Only server routes use the service role. Existing Call Intake remains owner-only.

## Customer cards and payments

The durable customer identifier is `public.jjx_customers.id` (UUID). Use it for customer-specific payment associations after the customer and payment method have been verified. A contact match alone is insufficient. Shared phone numbers and emails can refer to multiple customers. Customer edits use revision checks.

The service-only projection `receptionist_customer_cards(p text,e text)` returns up to 50 candidates. It exposes id, internal admin href, name, address, brand and last4. The last two are currently null. The payments service may supply those two display fields from its own verified association by UUID. Keep processor tokens, full account numbers and verification codes out of this table, the browser response, staff notes and the learning library.

The customer card shows matching phone and email histories as possible matches. Event addresses remain separate from the saved customer address. The ledger displays posted booking payments. Contact preference does not authorize outreach.

## Call controls

Owner settings select the default and after-hours behavior. Use Eastern time. Overnight windows belong to the day the shift begins. An empty initial configuration uses enquiries only. Modes are chosen at admission and settings expire after 60 seconds without a valid refresh. The existing full-service flow retains its own approvals and checks. Enquiries only uses public facts. Human routing requests a transfer through the existing authenticated service. An accepted request still needs connection verification.

Owners can send one of five prompts for the next eligible turn. The instruction expires after 30 seconds in the phone worker and is discarded at hangup. The phone service acknowledges queuing, not playback. Staff review notes are never spoken.

## Phone integration

The private Contabo release pairs the media patch with connector.mjs and routing.mjs. Use a distinct random 32-byte hex RECEPTIONIST_DESK_HMAC_KEY on both sides. Set RECEPTIONIST_DESK_ORIGIN to the canonical HTTPS origin on the media worker. The private RECEPTIONIST_DESK_ENABLED switch defaults off. Check the website endpoints and migration first. Enable on a test worker and verify the revision acknowledgment and transfer destination before turning on real traffic. Disable the switch and restart the worker to return to the previous call path.

Only admitted calls can reach the connector. Polling runs every ten seconds at idle and approximately every two seconds on calls. Events use best-effort delivery. Reconcile missed events against carrier records before relying on counts. The only recognition response is a possible prior contact and a verification requirement. Never use that flag to disclose a name, address, balance or payment method.

## Checks

Run `node --import tsx --test src/lib/receptionist/desk/*.test.mts src/lib/admin/front-desk-navigation.test.mts`. Test with synthetic contacts and a simulated transfer destination. Verify the approved retention schedule before production. Deleting a session cascades to its review actions. The existing private callback queue is separate.
